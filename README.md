# Obulou Apps

[![Deploy with OpenShip](https://openship.io/deploy.svg)](https://openship.io/deploy?repo=b3duZXIvcmVwbw)

<a href="https://www.aihonestybadge.com" target="_blank" rel="noopener"><img src="https://www.aihonestybadge.com/badges/ai-generated-small.svg" alt="AI Generated" height="20"></a>

> This content has been generated with the assistance of AI. We kindly ask that anyone who feels uncomfortable with AI or its users to please refrain from engaging. Thank you for your understanding.

One installable web app (PWA) that merges five privacy-first utilities behind an app launcher. Built with React + Material UI, with a small FastAPI backend used by one tool only.

Live domain: https://apps.obulou.com

| Tool | Route | Needs backend? |
| --- | --- | --- |
| rel="me" Checker | `/rel-me-checker` | Yes (`/api/challenge`, `/api/check`) |
| Offline TOTP Viewer | `/totp` | No |
| MutaQR (DuitNow QR restorer, EN/BM) | `/mutaqr` | No |
| LLM Model Inspector | `/llm-model-inspector` | No (browser talks to the API directly) |
| ExtraChivo (MHTML image extractor) | `/extrachivo` | No |

## Features

- Material UI theme with system / light / dark toggle
- PWA: `manifest.webmanifest`, service worker (`public/sw.js`, production builds only), install button, offline app shell
- Open Graph + Twitter cards: global tags in `public/index.html`; `yarn build` also writes a per-tool `build/<route>/index.html` (via `scripts/postbuild-og.js`) so link previews are tool-specific even though the app is a SPA
- Zero telemetry

## Structure

```
backend/   FastAPI (rel="me" checker: math captcha, rate limits, SSRF-safe fetch)
frontend/  React (CRA + craco), MUI
  src/tools-meta.json   single source of truth for launcher tiles + OG metadata
  src/tools/            one page per tool
  src/lib/              pure logic (TOTP, MHTML, DuitNow, ZIP, LLM export, ...)
```

## Run locally

```bash
# backend
cd backend
pip install -r requirements.txt
cp .env.example .env          # set CAPTCHA_SECRET to a long random string
uvicorn server:app --port 8001

# frontend
cd frontend
yarn install
cp .env.example .env          # REACT_APP_BACKEND_URL=http://localhost:8001
yarn start
```

Production: `yarn build`, serve `frontend/build` as static files with an SPA fallback to `index.html` (a per-tool `index.html` exists for each route so crawlers see the right Open Graph tags), and route `/api/*` to the backend.

## Environment

Backend: `CAPTCHA_SECRET` (HMAC key for captcha tokens), `TRUST_PROXY` (`true` to read `X-Forwarded-For`), `CORS_ORIGINS`.
Frontend: `REACT_APP_BACKEND_URL` (empty = same origin), `REACT_APP_SITE_URL` (public origin used in Open Graph tags).

## Notes

- MutaQR is based in part on Tukar QR by Sharul Estar (MIT). See `NOTICE.md`.
- The DuitNow validator accepts payload format indicator `01` (the EMVCo standard).
