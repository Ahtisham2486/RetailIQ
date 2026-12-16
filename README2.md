# RetailIQ: Local Run and Free Render Deployment

This guide covers running RetailIQ locally and deploying its frontend, API, and ML service with the repository's Render Blueprint. MongoDB runs separately on MongoDB Atlas.

> **Free-plan warning:** Free hosting is for evaluation, not production. Render service availability, resource limits, signup checks, and payment-card requirements can change; free services may sleep when idle and have limited memory. Atlas Free is also limited. If a provider asks you to add a payment method and you want to keep a strict $0 budget, stop and do not enter it. Check the current provider terms before creating resources.

## Requirements

- Git
- Docker Desktop with Docker Compose, for the recommended local run
- Node.js 22 and Python 3.12+ only if running tests or services directly on your computer
- A GitHub account with this repository pushed to a branch
- Render and MongoDB Atlas accounts
- Optional Google OAuth credentials if Google sign-in is required

## Run locally with Docker Compose

Run these commands in PowerShell from the repository root.

### 1. Prepare private local settings

Create `.env` only if you do not already have one:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
```

Set different random values for `JWT_SECRET`, `INTERNAL_API_KEY`, and `MONGO_PASSWORD`. Generate a candidate by running this command separately for each value:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Use an alphanumeric value for `MONGO_PASSWORD`, because the Compose MongoDB URI includes it directly. Keep `.env` private; never commit it or share its secrets. Google OAuth and the assistant's optional LLM key can stay blank for a basic local run.

### 2. Build and start the application

```powershell
docker compose --env-file .env config --quiet
docker compose --env-file .env up --build -d
docker compose --env-file .env ps
```

Wait until `mongo`, `ml-service`, `backend`, and `frontend` show **healthy**. Then open [http://localhost:8080](http://localhost:8080) and check the health endpoints:

```powershell
Invoke-WebRequest -UseBasicParsing http://localhost:8080/healthz
Invoke-RestMethod http://localhost:8080/api/health
```

If port 8080 is already in use, use another port in the current PowerShell window:

```powershell
$env:WEB_PORT = '8081'
docker compose --env-file .env up --build -d
Invoke-WebRequest -UseBasicParsing http://localhost:8081/healthz
Invoke-RestMethod http://localhost:8081/api/health
```

Open [http://localhost:8081](http://localhost:8081). The port override is temporary and applies only to that PowerShell window.

### 3. Sign in and add demo data

On a new database, register an account in the app. To use the local demo login, register:

- Email: `demo@retailiq.local`
- Password: `RetailIQ-Demo-2026!`

Then seed that account with synthetic products and sales:

```powershell
docker compose --env-file .env exec -T backend node scripts/seed-demo.js demo@retailiq.local --with-sales
```

The seed command requires the account to exist first and refuses to seed an account that already has products. Do not add `--reset` unless you deliberately want to delete that account's products, sales, and forecasts. The demo credentials and data are for local evaluation only; change the password and remove synthetic data before any public use.

### 4. Useful Docker commands

```powershell
docker compose --env-file .env config --quiet
docker compose --env-file .env up --build -d
docker compose --env-file .env ps
docker compose --env-file .env logs --tail 100
docker compose --env-file .env logs -f backend
docker compose --env-file .env logs -f ml-service
docker compose --env-file .env restart backend
docker compose --env-file .env down
```

`down` stops the services but preserves the MongoDB volume. To permanently remove the local database and all its data:

```powershell
docker compose --env-file .env down --volumes
```

## Run locally without Docker

Use three terminals and a local MongoDB instance or a MongoDB Atlas URI. Set `MONGO_URI`, `JWT_SECRET`, and `INTERNAL_API_KEY` in `backend\.env`; the backend and ML service must use the same internal key.

### Backend terminal

```powershell
if (!(Test-Path .\backend\.env)) { Copy-Item .\backend\.env.example .\backend\.env }
notepad .\backend\.env
Set-Location .\backend
npm ci
npm run dev
```

### ML service terminal

```powershell
Set-Location .\ml-service
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:INTERNAL_API_KEY = 'the-same-value-as-backend'
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### Frontend terminal

```powershell
Set-Location .\frontend
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite proxies `/api` requests to the backend at port 5000. The backend's `ML_SERVICE_URL` should be `http://localhost:8000`.

## Run tests and build checks

With Docker Compose running, this runs the complete backend suite, including its MongoDB integration test:

```powershell
docker compose --env-file .env exec -T backend node --test
```

Run the ML tests from the ML service directory after installing its requirements:

```powershell
Set-Location .\ml-service
.\.venv\Scripts\python.exe -m pytest -q .\tests
Set-Location ..
```

Build the frontend for production:

```powershell
Set-Location .\frontend
npm ci
npm run build
Set-Location ..
```

Validate Docker configuration without starting containers:

```powershell
docker compose --env-file .env config --quiet
```

## API endpoints

The browser uses the same-origin `/api` proxy. Health checks are public; other routes require login, and state-changing requests require CSRF verification.

| Method and path | Purpose |
|---|---|
| `GET /healthz` | Frontend/Nginx health |
| `GET /api/health` | Backend health |
| `GET /api/auth/csrf`, `GET /api/auth/providers`, `GET /api/auth/google`, `GET /api/auth/google/callback` | CSRF challenge, enabled sign-in providers, optional Google sign-in |
| `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/logout` | Account and session |
| `GET/POST /api/products`, `GET/PUT/DELETE /api/products/:id` | Product catalog |
| `POST /api/products/import`, `GET /api/products/export.csv` | Product CSV import/export |
| `GET /api/sales`, `GET /api/sales/imports`, `POST /api/sales/import/preview`, `POST /api/sales/import`, `POST /api/sales/imports/:importId/undo` | Sales and CSV imports |
| `GET /api/inventory/risks`, `GET /api/inventory/slow-moving`, `GET /api/inventory/movements`, `POST /api/inventory/adjustments` | Inventory insights and stock ledger |
| `GET/POST /api/suppliers`, `PUT/DELETE /api/suppliers/:id` | Supplier directory |
| `GET/POST /api/purchase-orders`, `POST /api/purchase-orders/:id/order`, `/receive`, `/cancel` | Purchase orders |
| `GET /api/forecasts`, `GET /api/forecasts/evaluation`, `GET /api/forecasts/:productId`, `POST /api/forecasts/generate` | Demand forecasts |
| `GET /api/dashboard`, `POST /api/assistant/chat` | Dashboard and assistant |
| `GET /api/video`, `POST /api/video/upload`, `POST /api/video/live`, `GET /api/video/live/:sessionId`, `POST /api/video/live/:sessionId/stop` | Video analysis and authorized live-camera workflows |

The ML service is an internal service called by the backend. Its routes are `GET /health`, `POST /forecast`, `POST /video/upload`, `POST /video/live`, `GET /video/live/{session_id}`, and `POST /video/live/{session_id}/stop`.

Quick health checks from PowerShell:

```powershell
Invoke-RestMethod http://localhost:8080/api/health
Invoke-RestMethod http://localhost:8080/api/auth/providers
```

## Deploy for free with Render and MongoDB Atlas

The root `render.yaml` already defines three Docker web services: React/Nginx frontend, Express API, and FastAPI ML service. MongoDB Atlas is the separate database. Use synthetic/demo data only.

### Fast path

1. **Push the repo to GitHub.** In VS Code, review Source Control and commit/push the intended code and configuration. Do not commit `.env`, API keys, or passwords. Render can only deploy commits that exist on the selected remote branch.
2. **Create Atlas database.** In MongoDB Atlas, create a free cluster, a database user, and a database named `retailiq`. Copy its `mongodb+srv://` URI and replace the username/password placeholders. URL-encode special characters in credentials. Keep this URI private.
3. **Allow database access.** In Atlas Network Access, add the Render service's outbound IP ranges if available for your service/region. Avoid `0.0.0.0/0`; that allows connections from anywhere. If you cannot safely determine a restricted rule that works for the current Render plan, stop and check provider guidance rather than making the database public.
4. **Create the Render Blueprint.** Sign in to Render, choose **New → Blueprint**, connect the GitHub repository, select the branch containing `render.yaml`, and review the three services. Keep all on **Free** if the option is available and your account confirms it is free.
5. **Enter secrets when prompted.** Set `MONGO_URI` to the Atlas URI. Generate an internal key on your computer with:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   Enter the same generated `INTERNAL_API_KEY` for both the API and ML services. Do not share or commit it. The Blueprint generates `JWT_SECRET` automatically.

6. **Deploy and wait for health checks.** All three services should become healthy. Use the actual service URLs displayed in Render. If Render assigns different URLs, update the API's `APP_ORIGIN` and `ML_SERVICE_URL`, and the frontend's `BACKEND_URL` and `BACKEND_HOST` in `render.yaml`, then commit, push, and sync the Blueprint.
7. **Verify the web service.** Replace the URL with the actual frontend URL from Render:

   ```powershell
   $webUrl = 'https://your-web-service.onrender.com'
   curl.exe -fsS "$webUrl/healthz"
   curl.exe -fsS "$webUrl/api/health"
   ```

   Open the frontend URL, register a fresh test user, and try a basic product operation. Forecasting also requires sales history and a healthy ML service.

### Free-plan tradeoffs and troubleshooting

- Free services may sleep after inactivity, causing the first request to be slow, and have limited CPU/RAM. Signup retries temporary API wake-up errors; if it still fails after about a minute, wait briefly and try again, then inspect the API service logs. This project has a Python/OpenCV ML service; video analysis and some model workloads may exceed free memory or time limits. Do not assume upgrading is free.
- Uploaded videos and container-local files are temporary. Keep database records in Atlas and export/backup important demo data yourself.
- If Render asks for a payment method or upgrade and your budget is strictly $0, stop; do not enter payment details. Provider eligibility and limits can change.
- Never share `.env`, database URIs, internal keys, OAuth secrets, or logs containing secret values.
- Google sign-in is optional. If enabled, add its credentials as protected API environment variables and register the exact redirect URI `https://<frontend-hostname>/api/auth/google/callback`.
- For code updates, push the reviewed branch connected to Render and let it redeploy. Check service logs and health endpoints after each deploy.

Check current [Render free-service details](https://render.com/docs/free), [Render Blueprint docs](https://render.com/docs/blueprint-spec), and [MongoDB Atlas free-cluster guidance](https://www.mongodb.com/docs/atlas/tutorial/deploy-free-tier-cluster/) before starting; free tiers and verification policies can change.
