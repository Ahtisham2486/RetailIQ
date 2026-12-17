# Engineering Audit and Improvement Record

## Executive assessment

RetailIQ is a substantial full-stack prototype with working owner-scoped CRUD, analytics, forecasting, purchasing, assistant, and video surfaces. The repository has meaningful test coverage for auth, CSV, analytics rules, and unauthenticated route protection. The highest-priority remaining production concerns are operational: secret rotation, canonical deployment topology, comprehensive release automation, and telemetry.

## Architecture observed

- React/Vite SPA served by Nginx.
- Express API with Mongoose/MongoDB.
- FastAPI ML/video service.
- Docker Compose for local deployment.
- Render for hosted frontend/API/ML.
- MongoDB Atlas for hosted persistence.
- Cookie/JWT authentication plus CSRF and origin checks.

## Critical/serious findings

### 1. CSRF challenge was not bound to an authenticated JWT session

Impact: an authenticated challenge could be replaced with an unrelated CSRF challenge, weakening session binding even though cookie/header equality was checked.

Implemented:

- Protected state-changing requests now require the CSRF cookie/header pair to match `req.authCsrf` from the access-token payload.
- `/api/auth/csrf` reuses the access-token CSRF claim when an access cookie is valid.
- Public pre-login challenges remain random and usable for login/register.
- Added a smoke test for mismatched authenticated challenges.

### 2. Production secrets must be treated as compromised if exposed outside secret storage

Impact: credentials in terminal transcripts, screenshots, local `.env`, or chat can be reused.

Repository finding:

- `.env` and `backend/.env` are ignored and not tracked.
- Only `.env.example` files are tracked.

Operational requirement:

- Rotate any credentials previously copied into logs, chat, screenshots, or terminal output.
- Configure real values only through Render secret/environment settings and local ignored `.env` files.

### 3. Duplicate/legacy Render services increase configuration drift

Impact: environment variables, deploys, and public URLs can point to stale services.

Recommendation:

- designate one canonical frontend, API, and ML service;
- remove or suspend legacy duplicates after traffic/config migration;
- document one public URL for each role.

## Additional findings

- MongoDB models contain owner/tenant indexes and several query-specific indexes.
- Owner scoping is used broadly in application queries.
- Public/private route separation is explicit.
- Password hashes use bcrypt 12 rounds.
- Duplicate MongoDB values are generally converted to friendly conflicts.
- The ML service should remain internal and key-protected.
- Video upload/live endpoints need stronger operational/resource controls for public use.
- No automatic UI E2E suite or CI workflow was found in the repository.
- Local and hosted deployment documentation exists but should be kept synchronized with canonical services.

## Implemented in this audit pass

- Authenticated CSRF challenge binding to JWT session claim.
- Authenticated CSRF mismatch test.
- Verified frontend build.
- Verified backend test suite.

## Verification

- Backend smoke suite: passed with the new CSRF binding test.
- Backend full suite: passed 39, failed 0, skipped 1 at the time of the audit pass.
- Frontend production build: passed.
- Environment files: real `.env` files are ignored and examples/templates are tracked.

## Scores (current, evidence-based)

| Area | Score |
|---|---:|
| Code quality | 8/10 |
| Backend architecture | 8/10 |
| Frontend architecture | 8/10 |
| Security | 8/10 |
| Performance | 7/10 |
| Database design | 8/10 |
| Scalability | 7/10 |
| Production readiness | 7/10 |

These scores are evidence-based, not a claim that every section is 9/10. Reaching 9/10 in
every section requires GitHub Actions runs to be green, authenticated UI E2E coverage,
Redis-backed distributed controls, canonical single-service Render topology, production
telemetry/alerting, and tested disaster recovery; those items are not yet fully verified.

## Essential remaining work

1. Rotate exposed credentials and remove sensitive data from transcripts/screenshots.
2. Canonicalize Render services and add deploy CI.
3. Add Playwright or equivalent authenticated UI E2E tests.
4. Add CI for backend tests, ML tests, frontend build, secret scanning, and Docker builds.
5. Add request IDs and structured production logging/alerting.
6. Add API OpenAPI documentation and schema contract tests.
7. Strengthen video upload/RTSP controls and resource limits.
8. Reconcile README/Render names and environment variables.
9. Consider an account/team/session model if multi-store roles are required.

## Optional high-value features

- exportable operational reports;
- stock exception digest;
- purchase-order receiving mobile workflow;
- forecast confidence/last-evaluation status;
- data freshness indicators;
- alert subscriptions;
- audit log for inventory, imports, and purchasing.
