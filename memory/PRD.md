# Obulou Apps - PRD

## Original problem statement
Merge 5 separate repos (rel-me-checker, offline-totp-viewer, mutaqr, llm-model-inspector, extrachivo) into ONE web app with an app launcher to choose between sub-apps. Use Material UI, Open Graph preview compatibility and PWA ability. User wants a new git repo for the merged app.

## Decisions (user)
- Name: Obulou Apps, domain https://apps.obulou.com
- MutaQR rating/Discord webhook feature: dropped
- Launcher home + one route per tool

## Architecture
- Frontend: React (CRA+craco), MUI v9, react-router, lazy-loaded tool pages. Service worker + manifest (PWA), per-route OG HTML generated at build (`scripts/postbuild-og.js`).
- Backend: FastAPI, only for rel="me" checker (/api/challenge, /api/check): HMAC math captcha, rate limits, SSRF-safe fetch (IP-pinned, SNI, per-hop revalidation). Upstream errors use 424/408 (ingress replaces 5xx bodies).
- No DB used (Mongo env kept from template).

## Implemented (2026-12)
- Launcher, app shell (back, tool switcher, theme toggle system/light/dark, install button)
- 5 tools ported to React/MUI: rel-me Checker, TOTP Viewer (WebCrypto), MutaQR (jsQR + qrcode, EN/BM), LLM Model Inspector, ExtraChivo
- PWA assets, OG/Twitter meta, robots, sitemap, README, NOTICE
- Testing: backend 31/31, frontend verified (iteration_1); TOTP upload bug fixed

## Backlog
- P1: Dockerfile/compose for self-hosting; serve per-route OG HTML in prod host config
- P2: MutaQR SVG in DuitNow-card layout; BM translation of tool hero text; push repo to GitHub via platform
