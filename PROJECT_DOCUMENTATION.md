# RetailIQ — Project, Deployment, and Operations Guide

## 1. What RetailIQ is

RetailIQ is a full-stack retail operations and decision-support application. It includes:

- owner-scoped product and catalog management;
- CSV sales import with preview, validation, duplicate review, undo, and import history;
- dashboard KPIs, trends, category performance, and risk summaries;
- inventory risk, reorder, slow-moving/dead-stock, adjustment, and stock-movement workflows;
- suppliers and purchase-order draft, order, receive, and cancel workflows;
- demand forecasts backed by the Python ML service;
- an account-scoped assistant grounded in database/calculated/rule/forecast facts;
- optional video upload/live-camera analysis workflows.

This repository is a product prototype, not a guarantee of financial or inventory outcomes. Forecasts and reorder suggestions are decision support and should be reviewed by an operator.

## 2. Architecture

```text
Browser
  -> React/Vite frontend
  -> Nginx same-origin /api proxy
  -> Node/Express API
       -> MongoDB Atlas or local MongoDB
       -> FastAPI ML service (forecast/video)
```

The browser is not given direct MongoDB or ML-service access. Backend routes use signed-in owner identity and account-scoped queries. State-changing routes use CSRF validation. The API-to-ML route uses a shared internal key.

| Component | Runtime | Local responsibility |
|---|---|---|
| `frontend/` | React 19, Vite, Nginx | UI and same-origin API proxy |
| `backend/` | Node.js 22, Express 5, Mongoose | Authentication and application APIs |
| `ml-service/` | Python 3.12, FastAPI | Forecasting and optional video analysis |
| MongoDB | MongoDB 7 / Atlas | Persistent application data |

## 3. Repository and deployment history

The repository was moved from `Ahtisham2486/koshurProject` to `Ahtisham2486/RetailIQ`. Current remotes should target the moved repository.

Render services in the project are deployed as Docker web services:

| Render role | Service name used in this project |
|---|---|
| Frontend | `retialiq` |
| Backend/API | `retialiq-api` |
| ML | `retialiq-ml` |

The public frontend URLs observed during deployment include:

- `https://retialiq.onrender.com`
- `https://retail-iq-ofbb.onrender.com`

The API public URL observed for the new blueprint services is `https://retialiq-api.onrender.com`.

Render Blueprint configuration is in `render.yaml`. The frontend Docker image is built in `frontend/Dockerfile` and served by Nginx using `frontend/nginx.conf.template`.

### Important Render deployment settings

Frontend environment variables:

- `BACKEND_URL=https://retialiq-api.onrender.com`
- `BACKEND_HOST=retialiq-api.onrender.com`

API environment variables include:

- `NODE_ENV=production`
- `MONGO_URI`
- `JWT_SECRET`
- `INTERNAL_API_KEY`
- `ML_SERVICE_URL=https://retialiq-ml.onrender.com`
- `APP_ORIGIN` containing the approved frontend origins

ML environment variables include:

- `INTERNAL_API_KEY`, matching the API
- optional `RTSP_ALLOWED_HOSTS`

Never store real passwords or API keys in source control or this document.

## 4. How the current deployment was diagnosed and corrected

The initial deployed frontend could load static assets while `/api/*` returned 508 “Loop Detected”. The diagnosis was that Nginx was routing `/api/` to the wrong/itself instead of the API service.

The correction was:

1. Confirmed `retialiq-api.onrender.com/api/health` returned 200.
2. Set frontend `BACKEND_URL` to `https://retialiq-api.onrender.com`.
3. Set frontend `BACKEND_HOST` to `retialiq-api.onrender.com`.
4. Changed the Nginx upstream Host header to `${BACKEND_HOST}`.
5. Committed and pushed the fix so Render auto-deployed it.
6. Verified frontend `/api/health` returned 200.
7. Verified API, ML, and frontend services were Live in the Render dashboard.

API deployment initially failed because `MONGO_URI` was missing from the Render API environment. It was added through Render Environment, followed by a rebuild and deploy.

## 5. Local deployment

The recommended local path is Docker Compose:

```powershell
Copy-Item .env.example .env
# Edit .env and set unique secrets.
docker compose --env-file .env config --quiet
docker compose --env-file .env up --build -d
docker compose --env-file .env ps
```

Open `http://localhost:8080`.

Useful demo login:

- email: `demo@retailiq.local`
- password: `RetailIQ-Demo-2026!`

The demo account and credentials are synthetic/local evaluation data. They should not be relied on for production.

## 6. Validation performed

### Automated

- Frontend production build.
- Backend Node test suite.
- Nginx/Docker Compose configuration checks.
- Backend private-route unauthenticated checks.
- Backend auth, CSRF, origin, malformed JSON, and payload tests.

### Live deployed account

The live account `uahtisham44@gmail.com` was used to verify:

- login;
- `/api/auth/me`;
- dashboard;
- products, sales, inventory, suppliers, purchase orders, forecasts, video, and assistant read endpoints.

Live create/update/delete and workflow tests covered:

- product create/update/delete;
- supplier create/update/delete;
- purchase-order create/place/receive;
- stock adjustment;
- sales CSV preview/import/undo;
- assistant;
- forecast generation;
- logout.

Temporary records created during live endpoint testing were cleaned up.

### Demo account

The demo account was used to verify login, read endpoints, forecast generation, sales preview/import/undo, and assistant behavior. Demo credentials and seeded data should be documented as synthetic.

## 7. Recent implementation changes

- assistant answers are point-oriented and evidence/facts are de-duplicated;
- login and register include password visibility controls;
- login includes one-click demo-data access;
- frontend/API proxy Host routing was corrected;
- Render API origin allowlist includes deployed frontend origins;
- forecast upstream errors include actionable status/detail;
- health endpoint now reports database and ML dependency status;
- auth cookies are request-aware for local HTTP and production HTTPS;
- page and shell branding was updated toward Retialiq.

## 8. Suggested future improvements

Prioritized improvements:

1. Replace Render's legacy duplicate services with one canonical frontend/API/ML blueprint and remove obsolete services.
2. Add a release/deploy health dashboard with commit SHA, environment, database, ML, and dependency status.
3. Add automated Playwright UI coverage for login, registration, demo login, dashboard, and critical workflows.
4. Add role and organization/team tenancy if the app will support more than one store owner.
5. Add audit history for products, inventory adjustments, purchase orders, imports, and account actions.
6. Add API contract documentation (OpenAPI/Swagger) and generated client types.
7. Add observable backend metrics, structured request IDs, log correlation, and alerting.
8. Add forecast backtesting confidence bands and freshness/error reporting in the UI.
9. Harden secret handling: rotate exposed secrets and use environment/secret-manager ownership per environment.
10. Add retention/cleanup policies for uploaded videos and temporary analysis files.

## 9. Security cleanup and operational cautions

- Real `.env`, database URIs, JWT secrets, internal keys, OAuth secrets, LLM keys, and passwords must not be committed or pasted into tickets/chat/logs.
- Secrets that have appeared in terminal/browser/tool output should be rotated.
- Restrict MongoDB Atlas network access where possible.
- Use HTTPS cookies and exact allowed origins in production.
- Free Render instances may sleep; first requests can be delayed.
- Video/RTSP workloads may exceed free-instance limits.

## 10. Canonical deployment topology

The canonical hosted topology for future work is:

- frontend: `retialiq`
- API: `retialiq-api`
- ML: `retialiq-ml`

Legacy `koshur-retailiq-*` services are not the canonical target and should only remain until
traffic, custom domains, environment variables, and rollback needs are migrated and explicitly
verified. Removing legacy services is an account-side Render operation and should be performed
after the canonical services have been proven healthy.

Credential rotation and secret replacement must be performed in the owner Render/MongoDB/OAuth
accounts. The repository cannot rotate or prove provider credentials.
