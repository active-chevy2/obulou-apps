# PWA / SEO static assets served by frontend + redirect-SSRF check
import json
import pytest
import requests
from test_relme_api import BASE_URL, check

ASSETS = [
    ("/manifest.webmanifest", ("application/manifest+json", "application/json")),
    ("/sw.js", ("javascript",)),
    ("/pwa-192.png", ("image/png",)),
    ("/pwa-512.png", ("image/png",)),
    ("/og-image.png", ("image/png",)),
    ("/favicon.svg", ("image/svg+xml",)),
    ("/robots.txt", ("text/plain",)),
    ("/sitemap.xml", ("xml",)),
]


@pytest.mark.parametrize("path,types", ASSETS)
def test_asset(path, types):
    r = requests.get(BASE_URL + path, timeout=20)
    ct = r.headers.get("content-type", "")
    assert r.status_code == 200
    assert any(t in ct for t in types), (path, ct)
    assert "<div id=\"root\">" not in r.text[:3000], f"{path} served SPA index.html"


def test_manifest_json():
    j = requests.get(BASE_URL + "/manifest.webmanifest", timeout=20).json()
    assert j.get("name") and j.get("start_url") and j.get("display")
    sizes = {i["sizes"] for i in j["icons"]}
    assert "192x192" in sizes and "512x512" in sizes
    for i in j["icons"]:
        assert requests.get(BASE_URL + "/" + i["src"].lstrip("/"), timeout=20).status_code == 200


def test_redirect_to_private_blocked():
    r, _, _ = check("https://httpbin.org/redirect-to?url=http://127.0.0.1/")
    print(r.status_code, r.text[:200])
    # httpbin itself may refuse internal targets (upstream 403); either way no internal content is returned
    j = r.json()
    assert (400 <= r.status_code < 500 and "html" not in j) or j.get("status") == 403


def test_mastodon_has_rel_me():
    r, _, _ = check("mastodon.social/@Gargron")
    assert r.status_code == 200, r.text[:200]
    assert 'rel="me"' in r.json()["html"] or "rel=\"me" in r.json()["html"]
