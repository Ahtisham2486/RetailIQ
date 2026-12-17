# RetailIQ Engineering Audit

**Audit date:** 2026-12-17  
**Production change:** `c51333f` — Require internal key for forecast requests

## Executive assessment

RetailIQ is a working full-stack application with a React/Vite frontend, an Express/Mongoose API, MongoDB persistence, and a FastAPI forecasting/video service. The application has owner-scoped records, cookie-based authentication with CSRF checks, health endpoints, and CI coverage for backend tests, ML tests, frontend builds, Docker builds, secret-pattern scanning, and optional live browser checks.

The most significant issue found in this pass was a fail-open authentication rule on the public ML forecast endpoint: if `INTERNAL_API_KEY` was missing, forecast calls were accepted. Forecast now fails closed and uses constant-time key comparison. The fix was deployed and verified on Render.

## Prioritized findings and actions

### P1 — Forecast endpoint accepted unauthenticated requests when configuration was missing

**Impact:** A publicly reachable ML service exposed forecast computation to arbitrary callers whenever the internal key was absent. This differed from the video endpoints, which already failed closed.

**Resolution:** The forecast handler now rejects calls when the configured key or request key is missing, and compares the two with `hmac.compare_digest`. Tests cover the unset-key, wrong-key, and valid-key cases. Deployed and verified against the public service.

### P2 — Production service configuration and access

The Render topology is configured for a frontend, API, and ML service. Live checks confirmed all three respond successfully; API detail health reported MongoDB and ML connected. A protected API route returned 401 without a session. Credentialed login, writes, and authenticated workflows were not exercised because no demo account credentials were available in this environment.

### P2 — Distributed limits and operational telemetry

Rate limits use in-memory maps, so limits reset on restart and are not shared across replicas. This is adequate for a single instance but should move to shared storage before horizontal scaling. Request IDs and structured error records exist; a production alert webhook is optional. Centralized metrics, log retention, and alert delivery were not verified.

### P3 — Video workload controls

Video upload size and concurrency are bounded, and live streams can use an RTSP host allowlist. Validate the allowlist and resource limits against the actual camera fleet before broad public use. No production video stream or upload was exercised during this audit.

### P3 — Automated browser coverage

The Playwright suite checks public login/register routes and protected-route behavior. Live demo login/logout checks are skipped unless `E2E_BASE_URL` and `E2E_DEMO_PASSWORD` are configured. Configure a dedicated disposable demo account in CI to run those checks regularly.

## Architecture and controls observed

- React 19/Vite SPA served by Nginx; `/api` is proxied to Express.
- Express 5 API with Mongoose models and MongoDB; persisted records are broadly owner-scoped with query-oriented indexes.
- FastAPI ML service for forecasting and video analysis; internal-key checks protect non-health endpoints.
- HttpOnly access cookie, CSRF cookie/header matching, origin checks, auth rate limiting, and protected API routes.
- Docker Compose local deployment and Render service configuration.
- Single-store owner tenancy is intentional. Multi-store/team support remains a planned schema and authorization migration (see `TENANCY_DECISION.md`).

## Verification performed

- Backend `npm test`: 41 passed, 1 skipped, 0 failed.
- ML `pytest -q tests`: 14 passed; one Starlette/httpx deprecation warning.
- Frontend `npm run build`: passed.
- Playwright `npm run test:e2e`: 2 passed, 2 skipped (live demo credentials not configured).
- Production frontend: HTTP 200.
- Production API health: HTTP 200; database connected.
- Production API detailed health: HTTP 200; database and ML connected.
- Protected production API route without a session: HTTP 401.
- Production ML `/health`: HTTP 200.
- Production ML `/forecast` without the internal key after deployment: HTTP 401.

## Remaining work

1. Configure dedicated demo credentials to exercise authenticated browser workflows in CI.
2. Add shared rate-limit storage before running multiple API replicas.
3. Add centralized metrics, alert delivery checks, and a documented incident response path.
4. Exercise authenticated CRUD, imports, purchase receiving, and video flows in a staging environment with disposable data.
5. Validate backup restoration and MongoDB recovery procedures.

## Scores

| Area | Score |
|---|---:|
| Code quality | 8/10 |
| Architecture | 8/10 |
| Security | 8/10 |
| Performance | 7/10 |
| Scalability | 7/10 |
| Production readiness | 8/10 |

Scores reflect the implemented controls and checks above. Shared rate limits, comprehensive authenticated end-to-end coverage, production telemetry, and a tested recovery exercise are still needed for a stronger scalability and readiness assessment.
