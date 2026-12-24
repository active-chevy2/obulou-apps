# rel="me" Checker backend API tests: health, captcha challenge, check, SSRF, replay, honeypot
import base64
import hashlib
import hmac
import json
import os
import time
from pathlib import Path

import pytest
import requests


def _env(path, key):
    for line in Path(path).read_text().splitlines():
        if line.startswith(key + "="):
            return line.split("=", 1)[1].strip().strip('"')
    return None


BASE_URL = (os.environ.get("REACT_APP_BACKEND_URL") or _env("/app/frontend/.env", "REACT_APP_BACKEND_URL")).rstrip("/")
API = BASE_URL + "/api"
SECRET = _env("/app/backend/.env", "CAPTCHA_SECRET").encode()


def sign(s):
    return hmac.new(SECRET, s.encode(), hashlib.sha256).hexdigest()


def decode(tok):
    p = tok.split(".")[0]
    return json.loads(base64.urlsafe_b64decode(p + "=" * (-len(p) % 4)))


def solve(tok):
    d = decode(tok)
    for a in range(-20, 80):
        if sign(f"{d['n']}:{a}") == d["h"]:
            return str(a)
    raise AssertionError("could not solve captcha")


def challenge():
    r = requests.get(API + "/challenge", timeout=15)
    assert r.status_code == 200
    return r.json()


def check(url, wait=1.5, answer=None, hp="", token=None):
    c = {"token": token} if token else challenge()
    if wait:
        time.sleep(wait)
    ans = answer if answer is not None else solve(c["token"])
    r = requests.get(API + "/check", params={"url": url, "captchaToken": c["token"], "captchaAnswer": ans, "hp": hp}, timeout=30)
    return r, c["token"], ans


class TestBasics:
    def test_health(self):
        r = requests.get(API + "/health", timeout=15)
        assert r.status_code == 200 and r.json() == {"status": "ok"}

    def test_challenge_shape(self):
        c = challenge()
        assert c["image"].startswith("data:image/svg+xml;base64,")
        svg = base64.b64decode(c["image"].split(",", 1)[1]).decode()
        assert "<svg" in svg
        d = decode(c["token"])
        assert {"n", "iat", "exp", "h"} <= set(d)
        assert solve(c["token"]) is not None


class TestCheck:
    def test_valid_example(self):
        r, _, _ = check("https://example.com")
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["status"] == 200 and "Example Domain" in j["html"] and j["finalUrl"].startswith("https://example.com")

    def test_replay_rejected(self):
        r, tok, ans = check("example.com")
        assert r.status_code == 200
        r2 = requests.get(API + "/check", params={"url": "example.com", "captchaToken": tok, "captchaAnswer": ans}, timeout=30)
        assert r2.status_code == 403 and "already used" in r2.json()["error"]

    def test_wrong_answer(self):
        c = challenge()
        wrong = str(int(solve(c["token"])) + 1)
        r, _, _ = check("example.com", token=c["token"], answer=wrong)
        assert r.status_code == 403

    def test_honeypot(self):
        r, _, _ = check("example.com", hp="bot")
        assert r.status_code == 403

    def test_too_fast(self):
        r, _, _ = check("example.com", wait=0)
        assert r.status_code == 429

    def test_missing_url(self):
        r, _, _ = check("")
        assert r.status_code == 400 and "url" in r.json()["error"].lower()

    def test_tampered_token(self):
        c = challenge()
        r = requests.get(API + "/check", params={"url": "example.com", "captchaToken": c["token"][:-2] + "00", "captchaAnswer": "5"}, timeout=15)
        assert r.status_code in (400, 403)

    @pytest.mark.parametrize("url", [
        "http://127.0.0.1", "http://localhost", "http://169.254.169.254/", "http://[::1]/",
        "http://10.0.0.1", "http://2130706433", "http://0x7f000001", "ftp://example.com",
        "http://user:pw@example.com", "http://[::ffff:127.0.0.1]/",
    ])
    def test_ssrf_blocked(self, url):
        r, _, _ = check(url)
        assert 400 <= r.status_code < 500, (url, r.status_code, r.text[:200])
        assert "html" not in r.json()

    def test_unresolvable_maps_to_424(self):
        r, _, _ = check("https://nonexistent-domain-xyz123abc.com")
        assert r.status_code == 424
