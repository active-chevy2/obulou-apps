import asyncio
import base64
import hashlib
import hmac
import ipaddress
import json
import logging
import os
import re
import secrets
import socket
import time
from pathlib import Path
from urllib.parse import urljoin, urlsplit

import httpx
from dotenv import load_dotenv
from fastapi import APIRouter, FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)

CAPTCHA_SECRET = (os.environ.get("CAPTCHA_SECRET") or "").strip().encode() or secrets.token_bytes(32)
TRUST_PROXY = os.environ.get("TRUST_PROXY", "true").lower() == "true"

FETCH_TIMEOUT_S = 10
MAX_REDIRECTS = 5
MAX_HTML_BYTES = 2 * 1024 * 1024
MAX_CONCURRENT_CHECKS = 10
RATE_WINDOW_S = 60
RATE_MAX_CHECKS = 30
RATE_MAX_CHALLENGES = 60
CAPTCHA_TTL_S = 5 * 60
CAPTCHA_MIN_SOLVE_S = 1.2
MAX_USED_NONCES = 20000
MAX_RATE_ENTRIES = 10000

rate_store: dict[str, tuple[int, float]] = {}
used_nonces: dict[str, float] = {}
check_semaphore = asyncio.Semaphore(MAX_CONCURRENT_CHECKS)


class ApiError(Exception):
    def __init__(self, status_code: int, message: str, headers: dict | None = None):
        self.status_code = status_code
        self.message = message
        self.headers = headers or {}


def err_response(e: ApiError) -> JSONResponse:
    return JSONResponse({"error": e.message}, status_code=e.status_code, headers={"Cache-Control": "no-store", **e.headers})


def client_ip(request: Request) -> str:
    if TRUST_PROXY:
        fwd = request.headers.get("x-forwarded-for", "").strip()
        if fwd:
            return fwd.split(",")[0].strip()
        real = request.headers.get("x-real-ip", "").strip()
        if real:
            return real
    return request.client.host if request.client else "unknown"


def check_rate(bucket: str, max_requests: int) -> None:
    now = time.time()
    entry = rate_store.get(bucket)
    if not entry or now > entry[1]:
        if len(rate_store) >= MAX_RATE_ENTRIES:
            rate_store.pop(next(iter(rate_store)), None)
        rate_store[bucket] = (1, now + RATE_WINDOW_S)
        return
    if entry[0] >= max_requests:
        retry = max(1, int(entry[1] - now))
        raise ApiError(429, "Too many requests. Please try again shortly.", {"Retry-After": str(retry)})
    rate_store[bucket] = (entry[0] + 1, entry[1])


def sign(data: str) -> str:
    return hmac.new(CAPTCHA_SECRET, data.encode(), hashlib.sha256).hexdigest()


def b64url_encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def b64url_decode(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def render_captcha_svg(expression: str) -> str:
    width, height = 156, 42
    palette = ["#0f172a", "#1e293b", "#1d4ed8", "#334155", "#0369a1"]
    rnd = secrets.SystemRandom()
    parts = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">',
        '<rect width="100%" height="100%" rx="6" fill="#f8fafc"/>',
    ]
    for _ in range(4):
        parts.append(
            f'<line x1="{rnd.randint(0, width)}" y1="{rnd.randint(0, height)}" x2="{rnd.randint(0, width)}" '
            f'y2="{rnd.randint(0, height)}" stroke="{rnd.choice(palette)}" stroke-opacity="0.22" stroke-width="1.2"/>'
        )
    for _ in range(14):
        parts.append(
            f'<circle cx="{rnd.randint(4, width - 4)}" cy="{rnd.randint(4, height - 4)}" r="1.1" '
            f'fill="{rnd.choice(palette)}" fill-opacity="0.28"/>'
        )
    step = (width - 24) // len(expression)
    for idx, ch in enumerate(expression):
        x = 14 + idx * step + rnd.randint(-2, 2)
        y = 28 + rnd.randint(-3, 3)
        parts.append(
            f'<text x="{x}" y="{y}" fill="{rnd.choice(palette)}" font-family="monospace, sans-serif" '
            f'font-size="{rnd.randint(19, 22)}" font-weight="700" transform="rotate({rnd.randint(-11, 11)} {x} {y})">{ch}</text>'
        )
    parts.append("</svg>")
    return "data:image/svg+xml;base64," + base64.b64encode("".join(parts).encode()).decode()


def generate_challenge() -> dict:
    rnd = secrets.SystemRandom()
    a, b = rnd.randint(12, 29), rnd.randint(1, 11)
    add = rnd.random() < 0.5
    answer = a + b if add else a - b
    nonce = secrets.token_hex(16)
    iat = time.time()
    payload = b64url_encode(
        json.dumps({"n": nonce, "iat": iat, "exp": iat + CAPTCHA_TTL_S, "h": sign(f"{nonce}:{answer}")}).encode()
    )
    return {"token": f"{payload}.{sign(payload)}", "image": render_captcha_svg(f"{a}{'+' if add else '-'}{b}=?")}


def verify_captcha(token: str, answer: str, honeypot: str) -> None:
    if honeypot and honeypot.strip():
        raise ApiError(403, "Automated submission rejected.")
    if not token or "." not in token:
        raise ApiError(400, "Missing anti-bot verification token.")
    answer = (answer or "").strip()
    if not answer:
        raise ApiError(400, "Please enter the anti-bot answer.")
    if not re.fullmatch(r"-?\d{1,3}", answer):
        raise ApiError(403, "Incorrect anti-bot answer. Please try again.")
    parts = token.split(".")
    if len(parts) != 2 or not parts[0] or not parts[1]:
        raise ApiError(400, "Invalid anti-bot token format.")
    if not hmac.compare_digest(parts[1], sign(parts[0])):
        raise ApiError(403, "Invalid anti-bot verification signature.")
    try:
        data = json.loads(b64url_decode(parts[0]))
        nonce, iat, exp, h = data["n"], float(data["iat"]), float(data["exp"]), data["h"]
    except Exception:
        raise ApiError(400, "Malformed anti-bot token payload.")
    now = time.time()
    if now > exp:
        raise ApiError(403, "Anti-bot challenge expired. Please solve the new challenge.")
    if now - iat < CAPTCHA_MIN_SOLVE_S:
        raise ApiError(429, "Submitted too quickly. Please wait a moment and try again.")
    if nonce in used_nonces:
        raise ApiError(403, "Anti-bot challenge already used. Please solve the new challenge.")
    if not hmac.compare_digest(h, sign(f"{nonce}:{int(answer)}")):
        raise ApiError(403, "Incorrect anti-bot answer. Please try again.")
    for k in [k for k, v in used_nonces.items() if v < now]:
        used_nonces.pop(k, None)
    if len(used_nonces) >= MAX_USED_NONCES:
        used_nonces.pop(next(iter(used_nonces)), None)
    used_nonces[nonce] = exp


def normalise_input_url(raw: str) -> str:
    raw = (raw or "").strip()
    if not raw:
        return ""
    if re.match(r"^[a-zA-Z][a-zA-Z\d+\-.]*://", raw):
        return raw
    return "https://" + raw


def is_blocked_ip(addr: str) -> bool:
    try:
        ip = ipaddress.ip_address(addr.split("%")[0])
    except ValueError:
        return True
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped:
            return is_blocked_ip(str(ip.ipv4_mapped))
        if ip in ipaddress.ip_network("64:ff9b::/96"):
            return is_blocked_ip(str(ipaddress.IPv4Address(int(ip) & 0xFFFFFFFF)))
        for net in ("64:ff9b:1::/48", "2001::/32", "2002::/16", "2001:db8::/32", "100::/64", "fec0::/10"):
            if ip in ipaddress.ip_network(net):
                return True
    return (not ip.is_global) or ip.is_multicast or ip.is_reserved or ip.is_loopback or ip.is_link_local or ip.is_private


async def validate_and_resolve(url: str) -> tuple[str, str, list[str]]:
    try:
        parts = urlsplit(url)
        host = parts.hostname
        parts.port  # noqa: B018 - raises on invalid port
    except ValueError:
        raise ApiError(400, "Invalid URL format.")
    if parts.scheme not in ("http", "https"):
        raise ApiError(400, "Only http:// and https:// URLs are allowed.")
    if parts.username or parts.password:
        raise ApiError(400, "URLs with embedded credentials are not allowed.")
    if not host:
        raise ApiError(400, "Missing hostname in URL.")
    try:
        ipaddress.ip_address(host)
        if is_blocked_ip(host):
            raise ApiError(403, "Access to private or local IP addresses is blocked.")
        return url, host, [host]
    except ValueError:
        pass
    clean = host.rstrip(".")
    if "." not in clean:
        raise ApiError(400, "Single-label or internal hostnames are not allowed.")
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(host, parts.port or (443 if parts.scheme == "https" else 80), type=socket.SOCK_STREAM)
    except Exception:
        raise ApiError(424, f"Could not resolve domain: {host}")
    addrs = list(dict.fromkeys(i[4][0] for i in infos))
    if not addrs:
        raise ApiError(424, f"No DNS records found for: {host}")
    if any(is_blocked_ip(a) for a in addrs):
        raise ApiError(403, "Access to private or local network addresses is blocked.")
    return url, host, addrs


def charset_of(content_type: str) -> str:
    m = re.search(r"charset\s*=\s*[\"']?([^\"';\s]+)", content_type, re.I)
    return m.group(1) if m else "utf-8"


async def fetch_hop(url: str, host: str, addrs: list[str], deadline: float) -> dict:
    remaining = deadline - time.time()
    if remaining <= 0:
        raise ApiError(408, "Request timed out after 10 seconds.")
    parts = urlsplit(url)
    ip = addrs[0]
    ip_host = f"[{ip}]" if ":" in ip else ip
    port = f":{parts.port}" if parts.port else ""
    target = f"{parts.scheme}://{ip_host}{port}{parts.path or '/'}" + (f"?{parts.query}" if parts.query else "")
    headers = {
        "Host": parts.netloc.split("@")[-1],
        "User-Agent": "Mozilla/5.0 (compatible; RelMeChecker/1.2)",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Encoding": "gzip, deflate",
    }
    ext = {"sni_hostname": host} if parts.scheme == "https" else {}
    try:
        async with httpx.AsyncClient(follow_redirects=False, timeout=remaining, trust_env=False) as client:
            async with client.stream("GET", target, headers=headers, extensions=ext) as res:
                if 300 <= res.status_code < 400:
                    return {"redirect": res.headers.get("location")}
                ctype = res.headers.get("content-type", "").lower()
                if ctype and not any(t in ctype for t in ("text/html", "application/xhtml+xml", "text/plain", "application/xml")):
                    raise ApiError(415, f"Unsupported content type: {ctype.split(';')[0]}")
                buf = bytearray()
                async for chunk in res.aiter_bytes():
                    buf.extend(chunk)
                    if len(buf) > MAX_HTML_BYTES:
                        raise ApiError(413, f"Page exceeded the {MAX_HTML_BYTES // (1024 * 1024)} MB size limit.")
                try:
                    html = bytes(buf).decode(charset_of(ctype), errors="replace")
                except LookupError:
                    html = bytes(buf).decode("utf-8", errors="replace")
                return {"html": html, "status": res.status_code, "finalUrl": url}
    except ApiError:
        raise
    except httpx.TimeoutException:
        raise ApiError(408, "Request timed out after 10 seconds.")
    except Exception as exc:
        raise ApiError(424, f"Failed to fetch site: {exc}")


async def safe_fetch_html(initial: str) -> dict:
    current = initial
    deadline = time.time() + FETCH_TIMEOUT_S
    for hops in range(MAX_REDIRECTS + 1):
        url, host, addrs = await validate_and_resolve(current)
        result = await fetch_hop(url, host, addrs, deadline)
        if "redirect" in result:
            if not result["redirect"]:
                raise ApiError(424, "Redirect response missing Location header.")
            if hops == MAX_REDIRECTS:
                raise ApiError(424, "Too many redirects.")
            current = urljoin(url, result["redirect"])
            continue
        return result
    raise ApiError(424, "Too many redirects.")


app = FastAPI(title="Obulou Apps API")
api = APIRouter(prefix="/api")


@api.get("/")
async def root():
    return {"app": "Obulou Apps", "status": "ok"}


@api.get("/health")
async def health():
    return {"status": "ok"}


@api.get("/challenge")
async def challenge(request: Request):
    try:
        check_rate(f"challenge:{client_ip(request)}", RATE_MAX_CHALLENGES)
    except ApiError as e:
        return err_response(e)
    return JSONResponse(generate_challenge(), headers={"Cache-Control": "no-store"})


@api.get("/check")
async def check(request: Request, url: str = "", captchaToken: str = "", captchaAnswer: str = "", hp: str = ""):
    try:
        check_rate(f"check:{client_ip(request)}", RATE_MAX_CHECKS)
        verify_captcha(captchaToken, captchaAnswer, hp)
        target = normalise_input_url(url)
        if not target:
            raise ApiError(400, "Missing url parameter.")
        if check_semaphore.locked():
            raise ApiError(429, "Server is busy. Please try again shortly.", {"Retry-After": "5"})
        async with check_semaphore:
            result = await safe_fetch_html(target)
        return JSONResponse(result, headers={"Cache-Control": "no-store"})
    except ApiError as e:
        return err_response(e)


app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)
