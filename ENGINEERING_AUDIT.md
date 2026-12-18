# RetailIQ Engineering Audit

**Audit date:** 2026-12-18

**Production change:** `c51333f` — Require internal key for forecast requests

## Executive assessment

RetailIQ's source builds as three Docker services and the local backend, ML, and frontend checks pass. A product-deletion cascade was also tightened to scope related sales and forecasts by owner. However, the deployed services could not be reached during this audit: the API, ML, and frontend health URLs returned 502 through the web probe and closed connections through a second probe. This confirms a current availability problem from this environment, but does not identify whether the cause is a failed deploy, missing Render configuration, an Atlas connection issue, or an external networking problem.

The previously fixed public ML forecast authentication issue remains fail-closed and uses constant-time key comparison. Render runtime logs and environment-variable presence are not available in this repository, so the exact cause of the current deployment outage cannot be asserted without those records.

## Prioritized findings and actions

### P1 — Forecast endpoint accepted unauthenticated requests when configuration was missing

**Impact:** A publicly reachable ML service exposed forecast computation to arbitrary callers whenever the internal key was absent. This differed from the video endpoints, which already failed closed.

**Resolution:** The forecast handler now rejects calls when the configured key or request key is missing, and compares the two with `hmac.compare_digest`. Tests cover the unset-key, wrong-key, and valid-key cases. The prior audit recorded this fix as deployed and verified; it was not rechecked against the public service during this pass.

### P1 — Deployed service availability could not be verified

The Render topology declares a frontend, API, and ML service. On 2026-12-18, requests to the configured API health endpoint, ML `/health`, and frontend `/healthz` failed (502 from the web probe; connection closed from a second probe). User-provided frontend Nginx access logs show `/` and the CSS asset returning 200 while `/api/auth/me`, `/api/auth/providers`, and `/api/auth/csrf` return 502 around 17:37 UTC. This narrows the failing path to the API upstream; those access logs do not reveal whether the upstream is unreachable, the API process is down, or the API is returning an invalid response. The prior audit dated 2026-12-17 recorded successful live checks, but that status was not reproducible during this pass.

The API requires `JWT_SECRET` and `MONGO_URI`. It now binds the HTTP port before connecting to MongoDB and retries transient connection failures with capped exponential backoff; database-operation errors return 503 while the database is unavailable. Missing required configuration remains a fatal startup error. `render.yaml` marks `MONGO_URI` and both copies of `INTERNAL_API_KEY` as manually configured (`sync: false`). The API and ML keys must match for forecast/video operations. The API's current ML health check tests only HTTP reachability, not that the internal key matches, so a connected ML health status alone does not establish that protected ML operations work.

API startup logs, frontend Nginx upstream-error logs, deploy events, and current environment-variable presence checks were not available. The exact crash cause remains unconfirmed.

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

- Backend `npm test`: 48 passed, 0 skipped, 0 failed, including MongoDB-backed integration scenarios against a temporary local database and a startup retry check with MongoDB unavailable.
- ML `pytest -q tests`: 15 passed; one Starlette/httpx deprecation warning.
- Frontend `npm run build`: passed.
- Playwright `npm run test:e2e`: 3 passed, 2 skipped (live demo credentials not configured).
- Docker builds for the backend, frontend, and ML images: passed.
- Docker Compose local stack: rebuilt successfully; frontend, API, database, and ML health checks passed.
- Live health probes for API `/api/health` and `/api/health/details`, ML `/health`, and frontend `/healthz`: unavailable from this environment (502 / connection closed).
- The product-deletion owner-isolation regression case passed against the temporary local database. The ML integration URL was isolated to a closed local port to exercise the documented forecast fallback.

## Remaining work

1. Deploy the startup-resilience fix, then inspect `retialiq-api` startup logs and frontend Nginx error logs around 2026-12-18 17:37 UTC. Confirm `MONGO_URI` is set and Atlas allows connections from Render; retries cannot correct invalid credentials or network allowlists.
2. Verify that API `MONGO_URI` and `JWT_SECRET` are set, that Atlas permits the Render service to connect, and that API/ML `INTERNAL_API_KEY` values match. Do not share secret values.
3. Re-run health and authenticated workflow checks once the services respond; configure dedicated demo credentials to exercise these checks in CI.
4. Add shared rate-limit storage before running multiple API replicas.
5. Add centralized metrics, alert delivery checks, and a documented incident response path.
6. Validate backup restoration and MongoDB recovery procedures.

## Scores

| Area | Score |
|---|---:|
| Code quality | 8/10 |
| Architecture | 8/10 |
| Security | 8/10 |
| Performance | 7/10 |
| Scalability | 7/10 |
| Production readiness | 5/10 |

Scores reflect the implemented controls and checks above. Production readiness is reduced because live health endpoints could not be reached and the outage cause is unknown. Shared rate limits, comprehensive authenticated end-to-end coverage, production telemetry, and a tested recovery exercise are also still needed for a stronger scalability and readiness assessment.
