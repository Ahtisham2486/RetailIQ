# RetailIQ

RetailIQ is a full-stack retail-operations and intelligence application for independent store owners. It combines a product catalog, sales imports, reason-coded stock control, supplier and purchase-order workflows, inventory insights, demand forecasts, an account-scoped assistant, and optional anonymous footfall analytics.

> **New here?** Begin with [Team quick start](#team-quick-start) to clone, run, and contribute safely. Then see [Store-owner workflow](#store-owner-workflow), [Free hobby hosting on Render](#free-hobby-hosting-on-render), or [INTERVIEW_QA.md](./INTERVIEW_QA.md).

## Team quick start

This section is for teammates who are new to Git or this project. The easiest local setup is Docker Compose: it builds the frontend, API, and ML service and starts a local MongoDB container for you.

### 1. Install the tools

- Install **Git** and **Docker Desktop** (including its Docker Compose plugin). Start Docker Desktop before running the commands below.
- Install **Node.js 22** and **Python 3.12** only if you want to run the frontend/backend/ML tests directly on your computer or use the non-Docker setup. Docker installs the application dependencies inside its images.
- Ask the repository owner to grant your GitHub account access if the repository is private. Sign in through GitHub's normal credential manager; do not put a GitHub token in a command, file, screenshot, or chat.

### 2. Clone the repository

Open PowerShell in a folder where you keep projects:

```powershell
git clone https://github.com/Ahtisham2486/koshurProject.git
Set-Location .\koshurProject
git switch main
git pull --ff-only origin main
code .
```

If `code .` is not recognized, open Visual Studio Code and choose **File → Open Folder**, then select the cloned `koshurProject` folder. Before starting work, `git status --short` should show no unexpected changes.

### 3. Make a private local environment file

Create your own `.env` from the checked-in template and open it in your editor:

```powershell
Copy-Item .env.example .env
code .env
```

Replace the placeholder values for `JWT_SECRET`, `INTERNAL_API_KEY`, and `MONGO_PASSWORD` with three different random values. Generate one value at a time in PowerShell with:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Use only letters and numbers for the local Compose `MONGO_PASSWORD` because the Compose connection string embeds it directly. Keep each generated value private and on your computer. `.env` is ignored by Git; **never use `git add -f .env`** and never send `.env` to a teammate. Each teammate should create their own local secrets. Optional Google OAuth fields can remain blank.

### 4. Build and run RetailIQ locally

From the repository root, validate the Compose configuration and start the application:

```powershell
docker compose --env-file .env config --quiet
docker compose --env-file .env up --build -d
docker compose --env-file .env ps
```

Wait until `mongo`, `ml-service`, `backend`, and `frontend` show **healthy**, then open **http://localhost:8080** and register a local account. Verify the frontend and API:

```powershell
curl.exe -fsS http://localhost:8080/healthz
curl.exe -fsS http://localhost:8080/api/health
```

If port 8080 is already in use, set a free port in the same PowerShell window before starting:

```powershell
$env:WEB_PORT = '8081'
docker compose --env-file .env up --build -d
```

Then open `http://localhost:8081` and use that port for the health checks. `docker compose --env-file .env down` stops the services but preserves the local database volume. Do not use `down --volumes` unless you intend to erase that local database.

For running components directly without Docker, follow [Run locally without Docker](#run-locally-without-docker). For tests and production-build checks, follow [Tests](#tests).

### 5. Use a feature branch for every task

Do not make feature changes directly on `main`. Start each task from the latest `main` and use a descriptive branch name:

```powershell
git switch main
git pull --ff-only origin main
git switch -c feature/short-task-name
```

Use `fix/short-bug-name` for a bug fix or `docs/short-topic` for documentation. Keep changes small, avoid editing the same files as a teammate at the same time, and run the relevant checks before committing. Inspect what will be committed:

```powershell
git status --short
git diff
```

Stage only the files for your task by name (avoid `git add .`, which can accidentally stage unrelated files). For example, if you changed the README:

```powershell
git add -- README.md
git diff --cached --check
git diff --cached
git commit -m "Describe the change"
git push -u origin feature/short-task-name
```

If you changed other files, replace `README.md` with the exact paths you edited (or list several paths after `git add --`). Replace the example branch name with your actual branch. Then open GitHub, create a **Pull Request** from your feature branch into `main`, describe what changed and how you tested it, and wait for review before merging. Render auto-deploys changes from its connected branch, so merge reviewed work to `main` rather than asking teammates to push to the production branch directly.

### 6. Keep your branch current and resolve conflicts safely

Before a long task, and again before opening a Pull Request, bring the latest `main` into your branch:

```powershell
git fetch origin
git switch main
git pull --ff-only origin main
git switch feature/short-task-name
git merge origin/main
```

If Git reports a conflict:

1. Run `git status` to see which files need attention.
2. Open each listed file and resolve the `<<<<<<<`, `=======`, and `>>>>>>>` sections. Keep the intended changes from both branches where appropriate; do not blindly choose one side.
3. Run the relevant tests, then stage the resolved files and finish the merge:

   ```powershell
   git add path\to\resolved-file
   git commit
   git push
   ```

Never use `git reset --hard`, `git push --force`, or delete another teammate's branch to get past a conflict. If you are unsure how to combine a conflict, stop and ask the teammate who changed that file before committing.

After your Pull Request is merged, update your local `main` and remove your finished local feature branch:

```powershell
git switch main
git pull --ff-only origin main
git branch -d feature/short-task-name
```

| Service | Technology | Purpose |
| --- | --- | --- |
| `frontend/` | React, Vite, Nginx | Responsive single-page application |
| `backend/` | Node.js, Express, MongoDB | Authentication, products, sales, analytics, and API |
| `ml-service/` | Python, FastAPI, scikit-learn, OpenCV | Demand forecasting and anonymous video analytics |
| `mongo` | MongoDB | Persistent application data |

### Request and data flow

The following private-network path describes the local Docker Compose deployment; the free Render request path is documented separately below.

```text
Browser ──same-origin HTTP──> Nginx (React static files + /api proxy)
                                  │
                                  └──> Express API ──> MongoDB
                                          │
                                          └──private network + internal key──> FastAPI ML service
```

The browser does not connect directly to MongoDB or the ML service. Each private API request is authenticated, and database reads/writes are filtered by the signed-in owner's ID. The ML service accepts forecast requests only from a caller with the configured internal key. Live RTSP access is disabled unless the destination host is allowlisted.

| MongoDB collection | What it stores |
| --- | --- |
| `users` | Account identity and password hash or linked Google identity |
| `products` | Store catalog, price/cost, stock, minimum stock, and lead time |
| `sales` | Imported transactions and product/date/quantity/revenue |
| `forecasts` | Recent prediction snapshots and model evaluation metadata |
| `salesimports` | Import fingerprints, row issues, and undo status |
| `suppliers` | Owner-scoped supplier contacts and purchasing terms |
| `purchaseorders` | Supplier order state and item/quantity/cost snapshots |
| `stockmovements` | Opening, adjustment, and receipt ledger events |
| `videoanalyses` | Aggregate analytics and metadata; uploaded source videos are temporary |
| `aiconversations` | Account assistant conversation history |

## Deploy with Docker Compose

The Compose deployment builds and runs the complete application. Only the web frontend is published to the host; MongoDB and the API/forecasting services stay on the private Compose network. MongoDB data is stored in the named `mongo_data` volume. The deployment is suitable for local evaluation and a single Docker host; internet access requires the production checklist below.

### Requirements

- Docker Desktop (Windows/macOS) or Docker Engine with the Compose plugin (Linux)
- Git, if you are cloning the project

### Start

From the project root:

```powershell
Copy-Item .env.example .env
```

Edit `.env` and replace all three placeholder secrets with different, randomly generated values. For example, generate secrets with Node.js:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Use one generated value for `JWT_SECRET`, another for `INTERNAL_API_KEY`, and a third for `MONGO_PASSWORD`. Keep the MongoDB password alphanumeric so it can be used safely in the connection URI. Then build and start:

```powershell
docker compose --env-file .env up --build -d
docker compose ps
```

Open **http://localhost:8080** and register an account. Set `WEB_PORT` in `.env` to use a different host port. Docker Compose waits for MongoDB, the forecasting API, and the backend health checks before starting the frontend. Google sign-in is optional; configure it as described in [Google OAuth setup](#google-oauth-setup). Use the synthetic account below only for local evaluation; never publish the demo password.

If port 8080 is already occupied, use a different port for just this PowerShell session without changing `.env`:

```powershell
$env:WEB_PORT = '8081'
docker compose --env-file .env up --build -d
```

Open **http://localhost:8081** in that case. The environment variable overrides the Compose default for this shell; open a new PowerShell session and it will no longer be set.

Useful commands:

```powershell
docker compose logs -f
docker compose logs -f backend
docker compose down
```

`docker compose down` keeps your database volume. To permanently remove the local MongoDB data as well, run `docker compose down --volumes`. Back up the MongoDB volume or use a managed MongoDB service before relying on real business data. Do not commit `.env` or publish your deployment secrets.

For an internet-facing deployment, run this stack on a Docker-capable host behind a TLS-terminating reverse proxy, and configure DNS and HTTPS there. This Compose setup is a practical single-host deployment, not a highly available or managed cloud service.

### Verify the deployment

```powershell
docker compose --env-file .env config --quiet
docker compose --env-file .env ps
Invoke-WebRequest http://localhost:8080/healthz
Invoke-RestMethod http://localhost:8080/api/health
```

All four services should report healthy. The browser route `/healthz` verifies Nginx; `/api/health` verifies the backend. If the app does not load, inspect `docker compose --env-file .env logs --tail 100 backend frontend ml-service mongo`. Check `WEB_PORT` for port conflicts before changing any service ports.

### Seed synthetic demo data

After registering an account, seed its demo products:

```powershell
docker compose exec backend node scripts/seed-demo.js your@email.com
```

To include generated sales immediately, add `--with-sales --reset`:

```powershell
docker compose exec backend node scripts/seed-demo.js your@email.com --with-sales --reset
```

The CSV generator can also be run from the host after installing backend dependencies:

```powershell
cd backend
npm ci
npm run demo-csv
```

Import `backend/sample-data/sales_demo.csv` on the Sales page. Its final rows intentionally demonstrate CSV validation errors.

## Free hobby hosting on Render

### Status and scope

The deployment configuration is committed to the repository's `main` branch. **The three-service Blueprint has not yet completed a successful deployment.** The existing one-service Render setup originally failed because the repository had no root-level `Dockerfile`. A root `Dockerfile` now builds the frontend for that service; it does not run the API or ML service. Use the Blueprint at the repository root (`render.yaml`) to deploy the complete application because it specifies all three service Dockerfiles and build contexts.

The Atlas `MONGO_URI` and shared `INTERNAL_API_KEY` must be entered directly in Render's protected environment-variable fields. A developer's local `.env` is ignored by Git and is never transferred to Render. Never send provider passwords, access tokens, database URIs, or secret keys in chat or commit them to this repository.

This is a **free-tier hobby/demo setup**, not production hosting. Use synthetic data only. Free services can sleep when idle, have limited resources and usage, and may need account verification; a free/no-card signup is not guaranteed.

### Services and request flow

The root [`render.yaml`](./render.yaml) defines three Render Docker web services in the Singapore region:

| Render service | Docker context | Purpose | Health check |
| --- | --- | --- | --- |
| `koshur-retailiq-web` | `frontend/` | Serves the built React app and proxies browser `/api/` requests to the API | `/healthz` |
| `koshur-retailiq-api` | `backend/` | Express API, authentication, and MongoDB access | `/api/health` |
| `koshur-retailiq-ml` | `ml-service/` | FastAPI forecasting and video-analysis endpoints | `/health` |

MongoDB runs separately on MongoDB Atlas Free; it is not included in the Render services. The public request flow is:

```text
Browser ──HTTPS, same-origin──> Render web/Nginx ──HTTPS /api──> Render API ──> Atlas
                                                        │
                                                        └──HTTPS + INTERNAL_API_KEY──> Render ML service
```

The browser only calls the frontend's origin. Nginx forwards `/api/` to the API, supplies the API service's `Host` header for Render routing and preserves TLS SNI. The API calls ML using `ML_SERVICE_URL` and authenticates those calls with `INTERNAL_API_KEY`. The free Render services use their public HTTPS service URLs for service-to-service calls; do not replace them with local Compose hostnames such as `backend` or `ml-service`.

### Implementation details

- `render.yaml` describes the three free Docker web services, their Dockerfile/build contexts, health-check paths, and runtime environment variables.
- The frontend image copies `frontend/nginx.conf.template` into Nginx's template directory. At container startup, the Nginx image substitutes only `PORT`, `BACKEND_URL`, and `BACKEND_HOST`; the filter is important because Nginx's own variables (for example `$http_host`) must remain intact.
- The frontend uses `BACKEND_URL` for the upstream URL and `BACKEND_HOST` for the upstream `Host` header. The Blueprint's initial values point to the default `*.onrender.com` service names shown below. If Render assigns a different hostname, update both values.
- The API accepts a comma-separated allowlist of exact `APP_ORIGIN` values for its CSRF origin check. This lets the API validate requests from the Blueprint frontend and the original `koshurproject.onrender.com` frontend.
- The root `Dockerfile` is a frontend-only compatibility build for a Render web service configured with the repository root as its Docker context. Its `.dockerignore` includes only the Dockerfile and frontend build files, excluding the local `.env` and unrelated backend/ML sources. The full three-service deployment remains defined by `render.yaml`.
- The backend, ML, and frontend Dockerfiles honor the runtime `PORT` supplied by a hosting platform and use a health check against the actual listening port. Defaults keep local Docker Compose working.
- Docker Compose remains a local option: it keeps MongoDB, API, and ML on its private Docker network, optionally accepts `APP_ORIGIN`, and preserves the incoming web host when proxying to the API.
- The ML Docker build uses pip timeouts and retries for more resilient package downloads.

### 1. Create the Atlas database

1. Sign in to MongoDB Atlas and create a free cluster. Choose a region near the Render region where available.
2. Create a **database user** for RetailIQ with access to the application database; do not use an Atlas account password as the database password.
3. Configure the Atlas network access list to allow connections from the Render service's outbound IP ranges. Avoid opening database access to every IP address; if you temporarily choose a broad rule for a short-lived demo, understand that it exposes the database to connection attempts from the internet and remove that rule as soon as possible.
4. Copy the Atlas `mongodb+srv://` connection string. Replace its username/password placeholders with the database user's credentials and use `retailiq` as the database name. Percent-encode any reserved characters in the username or password before placing them in a URI. Keep the final URI private.

Atlas Free is a small development database. It is separate from Render's filesystem, so application records in MongoDB can persist across Render restarts, subject to Atlas limits and your own backup/export practices. Do not treat a free cluster as a backup system.

### 2. Connect Render to the repository

1. Push the repository and the `render.yaml` file to a Git provider, then sign in to Render and connect that repository. Select the branch you intend to deploy.
2. In Render, create a **Blueprint** from the connected repository and select the root `render.yaml`.
3. Review the three detected services. Keep each on the **Free** plan and deploy them in the same region.
4. When Render requests values for variables marked `sync: false`, enter the Atlas URI for `MONGO_URI`. Generate a separate, strong random value for `INTERNAL_API_KEY`; enter the **identical key** for both the API and ML services. For example, generate a candidate locally with:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   Do not copy the resulting secret into source files, screenshots, issue reports, or chat. Render generates `JWT_SECRET` from the Blueprint configuration.

5. Let Render build and deploy all three services. Wait for each service's health check to pass before testing the site. If a build fails, open that service's Render logs, fix the configuration or code, push the correction, and sync/redeploy the Blueprint.

### 3. Check service names and environment variables

The Blueprint is initially configured for these default hostnames:

| Service | Default public URL | Related setting |
| --- | --- | --- |
| Web | `https://koshur-retailiq-web.onrender.com` | API `APP_ORIGIN` must include this exact origin (no trailing slash) |
| API | `https://koshur-retailiq-api.onrender.com` | Web `BACKEND_URL` includes `https://`; `BACKEND_HOST` is the hostname only |
| ML | `https://koshur-retailiq-ml.onrender.com` | API `ML_SERVICE_URL` includes `https://` |

The names may be unavailable or changed by Render. Confirm the actual URL for each service in its dashboard before testing. If any URL differs, update the corresponding values in `render.yaml` and sync the Blueprint:

- API `APP_ORIGIN` = comma-separated exact public web origins, such as `https://actual-web-name.onrender.com,https://koshurproject.onrender.com`.
- API `ML_SERVICE_URL` = full public ML URL, such as `https://actual-ml-name.onrender.com`.
- Web `BACKEND_URL` = full public API URL, such as `https://actual-api-name.onrender.com`.
- Web `BACKEND_HOST` = the API hostname only, such as `actual-api-name.onrender.com` (no scheme or path).

The other Blueprint-managed values are `NODE_ENV=production`, generated `JWT_SECRET`, prompted `MONGO_URI`, and the shared prompted `INTERNAL_API_KEY`. Render supplies `PORT` when starting each service. Keep the frontend same-origin `/api` proxy; do not point browser code directly at the API or MongoDB.

### 4. Verify the public deployment

After all three Render health checks pass, substitute the actual web hostname and run these checks from PowerShell:

```powershell
$webUrl = 'https://your-web-service.onrender.com'
curl.exe -fsS "$webUrl/healthz"
curl.exe -fsS "$webUrl/api/health"
```

The first request should return `ok`; the second should return the API health JSON. Then open `https://<web-hostname>` in a browser and register a test account. Confirm that registration/login, a protected page, and one basic product operation work. Forecast generation additionally checks the API-to-ML route and requires sales data; test it only after confirming the ML service is healthy and the shared internal key matches.

If the first request after inactivity is slow, wait for the free service to wake and retry. For failures, inspect each service's deploy/runtime logs in Render and confirm the health path, service URL, and environment values. Never include secret values when sharing logs.

### Optional Google sign-in

Google sign-in is not required for deployment. If enabling it, add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` to the API service in Render. Set the Google OAuth client's authorized redirect URI to exactly `https://<web-hostname>/api/auth/google/callback`, save the provider settings, and redeploy/restart the API. Keep the client secret private. The callback hostname must match the public web origin, because the browser enters through the frontend proxy.

### Redeployment, persistence, and free-tier limits

- To publish code changes, commit and push them to the connected branch; Render will deploy the updated service(s), or use the Blueprint dashboard to sync and deploy.
- Database records live in Atlas, not on Render's containers. Uploaded video files and other local files are temporary and must not be expected to survive restarts or redeploys.
- Free Render services can spin down when idle, and the first request afterward may be slow. Free resources and usage are limited; availability and signup verification requirements can change.
- Atlas Free is intended for development/evaluation and has capacity limits. Configure database access and backups appropriate to the data; this README's free setup is not approved for real store/customer data.
- Render may require account or payment-card verification even for a free plan. If that happens, stop rather than entering payment details unless you choose to do so yourself.

See [Render's free-instance limits](https://render.com/docs/free), [Render Blueprint specification](https://render.com/docs/blueprint-spec), and [MongoDB Atlas Free cluster information](https://www.mongodb.com/docs/atlas/tutorial/deploy-free-tier-cluster/) for current provider requirements and limits.

### Preparation and verification performed for this repository

The following work was completed locally while preparing the free deployment. It does **not** mean the three Blueprint services are running publicly:

1. Added `render.yaml` with the API, ML, and frontend service definitions, Free plans, health checks, generated JWT secret, and prompted Atlas/internal-key secrets.
2. Converted the frontend Nginx configuration to a startup template so the same image can proxy to the local Compose API or a public Render API.
3. Updated the Docker health checks and server startup commands to honor the runtime `PORT`, without removing their local defaults.
4. Added the optional `APP_ORIGIN` CSRF-origin setting and a regression test for requests arriving through the public frontend origin.
5. Kept the local Compose topology intact and configured the proxy to retain the browser's host when it forwards requests to the API.
6. Built and started the local Compose stack. Port 8080 was already occupied, so this run used `WEB_PORT=8081` in the PowerShell process; `.env` was not changed for that workaround.
7. Checked the resulting local deployment: all four Compose containers (MongoDB, ML service, API, and frontend) reported healthy; Nginx's generated configuration passed `nginx -T`; `http://localhost:8081/healthz` returned HTTP 200; and the same-origin `http://localhost:8081/api/health` request returned HTTP 200.
8. Ran the backend tests inside the running Compose backend, including the MongoDB-backed purchase-order/stock-ledger integration test: **38 passed, 0 failed, 0 skipped**. Also ran the frontend production build successfully, the ML test suite (**13 passed**), and the backend production dependency audit (**0 vulnerabilities**). Compose configuration validation and `git diff --check` passed.

To repeat the local verification (from the repository root in PowerShell):

```powershell
docker compose --env-file .env config --quiet
$env:WEB_PORT = '8081'  # This is the port used for the verification run.
docker compose --env-file .env up --build -d
docker compose --env-file .env ps
curl.exe -fsS http://localhost:8081/healthz
curl.exe -fsS http://localhost:8081/api/health
docker compose --env-file .env exec -T backend npm test
```

For code-level checks outside the container, run `npm test` and `npm audit --omit=dev --audit-level=high` from `backend/`, `npm run build` from `frontend/`, and `python -m pytest -q` from `ml-service/`. These checks validate the local application and image configuration; they do not substitute for deploying to Render and checking the actual public URLs.

## Store-owner workflow

The application is designed for store operations and inventory planning; it does not include online checkout or payment processing.

### 1. Build the catalog

Open **Products** and either create one product at a time or import a CSV. A product needs a name, a unique SKU for the signed-in store, and a price. Barcode is optional but must be unique within the store when provided. Category, cost, opening stock, minimum stock, and supplier lead time are optional. The supported CSV headers are:

```csv
name,sku,barcode,price,category,cost,stock,min_stock,lead_time_days
Tea 250g,TEA-250,8901234567890,8.50,Grocery,4.10,24,8,5
```

`name`, `sku`, and `price` are required. CSV imports accept up to 5,000 data rows; invalid or duplicate rows are reported with their row and reason, while valid rows are imported. SKU is normalized to uppercase and should remain stable because sales imports and purchase-order lines refer to it. Use **Export catalog** to download the current catalog. Opening quantities supplied during manual creation or import are recorded as opening-stock movements.

**Fast product lookup:** the catalog search accepts a name, SKU, or barcode and is focused when the page opens. A USB/Bluetooth retail barcode scanner is the recommended option for a medium shop: inexpensive scanners generally behave like a keyboard, so scan and press Enter (many scanners send Enter automatically). This avoids camera permission, lighting, focus, and browser-compatibility issues. On a supported browser over HTTPS, **Use camera** can read the common EAN/UPC, Code 128, and QR formats supported by that browser. If a scan is not in the catalog, choose **Add as new product** to prefill the scanned identifier. QR codes can carry the same internal identifier, but standard product UPC/EAN barcodes are preferable where suppliers already provide them. Scanning finds a catalog item; it does not record a sale or change stock.

Editing product details does not change stock. To preserve an audit trail, stock changes go through **Inventory → Adjust stock** or an inbound purchase-order receipt. Deleting a product removes its sales and forecast records; a product referenced by an open purchase order cannot be deleted.

### 2. Import sales

Open **Sales import**, choose a CSV with `date,sku,quantity,unit_price`, preview it, fix any invalid rows, and import. Dates must be real calendar dates, quantities must be positive, and each SKU must exist in this store's catalog. The included `backend/sample-data/sales_demo.csv` has intentionally invalid sample rows. Exact repeated rows in a file are flagged and require confirmation; a file matching a successful prior import is blocked until that import is undone. **Import history** keeps rejected-row details and lets the owner undo a batch by removing its sales records; saved forecasts are cleared because they may depend on the removed data. Sales imports do not adjust stock.

### 3. Manage stock and suppliers

- In **Inventory → Adjust stock**, select a product, enter a positive whole-number change to add units or a negative change to remove units, choose a reason (count correction, damaged, lost, return, or other), and optionally add a note. A negative adjustment cannot take stock below zero.
- In **Inventory → Movement history**, review opening stock, adjustments, and purchase receipts. Each row shows the SKU, event, signed quantity, before/after balance, reason/reference, and date.
- In **Purchasing**, add suppliers with contact details, payment terms, and typical lead time. Supplier names are unique within a store. Supplier records used by purchase-order history cannot be deleted.

### 4. Replenish from a supplier

Create a draft purchase order by selecting a supplier and one or more catalog products, quantities, and unit costs. If unit cost is left blank, the product's current cost is used. The order number is generated when omitted. Review the draft and choose **Mark ordered** when the supplier confirms it. Enter quantities actually delivered on each open line and choose **Record receipt**. Partial deliveries are supported; only received units increase stock, and repeated receipts cannot exceed the outstanding quantity. A complete receipt closes the order. Draft, ordered, and partially received orders can be cancelled; cancelling does not erase any stock already received. Received costs update each product's current cost. A purchase-order receipt also creates a stock-movement ledger entry.

The order flow does not send an order to the supplier, make a payment, or create a shipment. The owner uses the saved order details to place the real-world order and records its state in RetailIQ.

### 5. Use the insights

- **Dashboard:** sales totals and comparisons, product/category performance, inventory indicators, low-stock items, overdue purchase orders, recent stock movements, and rejected import batches.
- **Inventory → Stock-out risk:** compares recent daily sales and current stock against supplier lead time. Reorder suggestions incorporate a demand estimate, demand spread, safety stock, and a seven-day review period.
- **Inventory → Slow-moving and dead stock:** highlights products with inventory tied up and low/no recent sales.
- **Forecast:** generate 1–30 days of demand forecasts (7 days by default), inspect model/baseline metrics, and compare saved predictions with actual imported sales using MAE and WAPE.
- **Assistant:** ask account-grounded questions about revenue, stock risk, slow movers, and top products. Template responses work without a model-provider API key.
- **Video analytics:** optionally upload short clips or analyze a host explicitly allowed for RTSP. Results are approximate aggregate people counts and occupancy indicators, not identity analytics.

### Ready-to-use demo account

The running demo already includes a synthetic store account:

- **Email:** `demo@retailiq.local`
- **Password:** `RetailIQ-Demo-2026!`
- **Sample data:** 10 products and 1,100 sales records covering 120 days.
- **Forecasts:** Seven-day forecasts have already been generated for all 10 products and saved.

Sign in at **http://localhost:8080** and open Dashboard or Forecast. To retrain the forecasts with the store's latest sales, use **Generate forecasts** on the Forecast page. The models are fitted when forecasts are generated; trained model files are not stored. This shared demo login is for local evaluation only: change its password or remove the account before exposing the app to other people.

## Google OAuth setup

RetailIQ uses Google's OAuth 2.0 authorization-code flow. The browser is redirected to Google; the backend exchanges the short-lived code server-side, verifies the returned profile through Google's OpenID Connect userinfo endpoint, and creates the usual HttpOnly application session. The flow uses a random, short-lived, HttpOnly `state` cookie and constant-time state comparison. Google client secrets never go to the browser.

1. In [Google Cloud Console](https://console.cloud.google.com/), create/select a project, configure the OAuth consent screen, and add your Google account under test users while the app is in testing mode.
2. Create an OAuth client with application type **Web application**.
3. For the local Compose app, set the authorized redirect URI to exactly `http://localhost:8080/api/auth/google/callback`. For a different `WEB_PORT`, use that port instead. For production, use the public HTTPS origin, for example `https://retail.example.com/api/auth/google/callback`.
4. Copy the client ID and secret into the root `.env`:

   ```dotenv
   GOOGLE_CLIENT_ID=your-google-client-id
   GOOGLE_CLIENT_SECRET=your-google-client-secret
   GOOGLE_REDIRECT_URI=http://localhost:8080/api/auth/google/callback
   ```

5. Rebuild/restart the backend and web app: `docker compose --env-file .env up --build -d`.
6. Reopen the login page. The Google button becomes active when all three settings are present. Sign in using an allowed Google test user and check that the browser returns to the dashboard.

Google sign-in is intentionally optional. With missing settings the email/password flow remains available and the Google button is disabled. A Google address must be verified by Google; if it matches an existing RetailIQ account, the Google identity is linked to that account. The callback URI configured in Google Cloud must match `GOOGLE_REDIRECT_URI` byte-for-byte. Never commit OAuth client secrets.

## Run locally without Docker

Local development uses three terminals, plus a MongoDB instance (local or MongoDB Atlas).

1. **Backend:** copy `backend/.env.example` to `backend/.env`, set `MONGO_URI` and a long random `JWT_SECRET`, and use the same random `INTERNAL_API_KEY` in both backend and ML service. Then:

   ```powershell
   Copy-Item .\backend\.env.example .\backend\.env
   # Set MONGO_URI, JWT_SECRET, INTERNAL_API_KEY, and optional Google OAuth values in backend\.env
   Set-Location backend
   npm ci
   npm run dev
   ```

2. **Forecasting service:** install Python 3.12 or newer, then:

   ```powershell
   cd ml-service
   py -m venv .venv
   .venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   $env:INTERNAL_API_KEY = "the-same-value-as-backend"
   $env:RTSP_ALLOWED_HOSTS = "camera-hostname,192.168.1.25"
   uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```

   On macOS/Linux, activate with `source .venv/bin/activate` and export the key with `export INTERNAL_API_KEY=...`.

3. **Frontend:**

   ```powershell
   cd frontend
   npm ci
   npm run dev
   ```

   Open **http://localhost:5173**. Vite proxies `/api` requests to the backend on port 5000.

If you are upgrading an older database, back it up first and check for duplicate SKUs within each owner before allowing Mongoose to create the unique `{ owner, sku }` product index. Resolve duplicates with a deliberate data migration; do not drop the collection to silence an index error.

## Features

- Account registration and login with hashed passwords, optional Google OAuth 2.0, HttpOnly cookies, CSRF protection, and owner-scoped data.
- Product create, read, update, delete, search, pagination, and CSV import/export.
- Supplier directory and purchase orders with draft/order/cancel states, partial receiving, product-cost updates, and stock movement history.
- Reason-coded stock adjustments, opening-stock events, and an inventory audit ledger.
- CSV sales preview and import with row-level validation and paginated sales history.
- Sales dashboard, product performance, stock-out risk, slow/dead stock, and reorder suggestions.
- Demand forecasts evaluated against simple baselines using chronological (not shuffled) time splits, with transparent MAE/RMSE/WAPE metrics.
- A business assistant that can run without an LLM key; optional LLM responses are checked against data-derived facts.
- Anonymous footfall, occupancy, zone heatmaps, and dwell-time estimates from uploaded videos or allowlisted RTSP cameras.
- Responsive, route-level code-split operations-console interface and GitHub Actions for automated tests/builds.

Video analysis supports MP4/MOV/AVI uploads (100 MB, 15 minutes maximum) and authorized RTSP camera hosts. It does not perform face recognition or retain uploaded footage. Configure `RTSP_ALLOWED_HOSTS` as a comma-separated list of camera hostnames/IP addresses to enable live cameras; live camera access is disabled unless explicitly allowlisted.

### Frontend loading optimization

Application pages are loaded as separate React route chunks instead of forcing the browser to download every feature before showing the app. In the latest verified Vite production build, the shared entry chunk is about **267 kB minified (85 kB gzip)**, down from the previous all-in-one JavaScript bundle of about **712 kB minified (209 kB gzip)**. Charting code is also isolated into its own chunk and is only requested by pages that need it. Exact output sizes vary slightly with dependency versions.

## Tests

Run these commands from the project root (PowerShell):

```powershell
npm --prefix backend test
Push-Location .\ml-service
.\.venv\Scripts\python.exe -m pytest -q .\tests
Pop-Location
npm --prefix frontend run build
npm --prefix backend audit --omit=dev --audit-level=high
docker compose --env-file .env config --quiet
```

Backend tests do not require a database and include pure inventory/CSV logic, product CSV validation, auth protections, and Google OAuth configuration/state checks. The tests do not contact Google or need OAuth credentials. Run the Python test command from the `ml-service` directory so its `app` package resolves; the Python tests require dependencies from `ml-service/requirements.txt`. The frontend build verifies production compilation and reports chunk sizes. The dependency audit checks production backend dependencies. Compose config validation checks environment interpolation and deployment syntax; it does not start services.

The MongoDB-backed purchase-order/stock-ledger integration test is skipped by `npm --prefix backend test` unless `MONGO_URI` is set. With the Compose stack running, execute it against the application database with:

```powershell
docker compose --env-file .env exec -T backend node --test test/operations.integration.test.js
```

It creates a uniquely named temporary test account and operation records, checks over-receipt rejection, partial/final receiving, stock/cost changes, and movement balances, then removes the test records in a `finally` cleanup.

## Forecast model: training and evaluation

Forecasting runs in the Python FastAPI service, not in the Node API or browser. When an owner chooses **Generate forecasts**, the backend sends up to 180 days of daily sales history per product to the ML service. The service fits the model during that request, returns forecasts and evaluation metadata, and the backend stores the predictions/metrics. The fitted estimator itself is not persisted; requesting a new forecast retrains from current sales.

### Data and features

Sales are aggregated to daily unit counts. Missing dates are represented as zero sales. Products with fewer than 42 daily observations, or with no sales, use the seven-day moving-average method instead of a fitted regression. For each day the Ridge model uses only information available before that date:

1. Units sold yesterday.
2. Units sold on the same weekday one week earlier.
3. Mean units sold across the previous seven days.
4. Seven binary weekday indicators.

The feature pipeline standardizes its inputs and then fits scikit-learn `Ridge` regression (`alpha=1.0`). Forecasts are recursive: each predicted day is appended to history before the next day is predicted. Negative predicted quantities are clamped to zero. This small, regularized model is fast and easy to inspect for the short, sparse product histories typical of a small store; it is not a deep-learning model and does not promise accuracy for every product.

### Baselines, selection, and metrics

The model is compared with three transparent alternatives: the last observed day (`naive`), the trailing seven-day average (`moving_avg_7`), and the value from the same weekday in the previous week (`seasonal_naive`). Data is never shuffled. Evaluation reserves the most recent 7–14 days as a chronological holdout, trains on earlier observations, and scores rolling seven-day forecasts from origins in that holdout. The model is then fitted again on all available observations only if Ridge is selected for the final forecast.

Each method reports:

- **MAE:** average absolute error in units.
- **RMSE:** square-root mean squared error, which weights larger misses more heavily.
- **WAPE:** total absolute error divided by total actual demand; omitted when the holdout has no demand.

The winner is the available method with the lowest holdout WAPE. The listed model order breaks ties in favor of the simpler baseline. Ridge is used only when it beats the best measurable baseline; otherwise RetailIQ uses the baseline and reports that choice. If the holdout has no demand to score, the service falls back to the seven-day moving average and explains why. Forecasts are decision support, not purchase orders or guaranteed sales.

### Practical evaluation and improvement path

Use the seeded synthetic data to verify that the full pipeline trains and returns output, not to claim real-world accuracy. For a meaningful assessment, import correctly dated, representative sales; keep a separate account per store; compare the reported holdout metrics across products; and check missing-date, promotion, return, stockout, holiday, and price-change effects against business reality. The current features do not model promotions, prices, lost demand during stockouts, or product substitutions. A future model comparison should use multiple rolling time windows and a store-specific backtest before adding complexity.

## API surface

All application endpoints are under `/api`. Private routes require the authenticated HttpOnly session and owner scope; mutating requests require the CSRF header established by the frontend.

| Resource | Main routes | Purpose |
| --- | --- | --- |
| Authentication | `/auth/register`, `/auth/login`, `/auth/me`, `/auth/logout`, `/auth/google` | Email/password sessions and optional Google OAuth |
| Products | `/products`, `/products/import`, `/products/export.csv` | Catalog CRUD, CSV import/export |
| Sales | `/sales`, `/sales/imports`, `/sales/import/preview`, `/sales/import`, `/sales/imports/:importId/undo` | Sales history, duplicate-aware preview, import history, and owner-scoped undo |
| Inventory | `/inventory/risks`, `/inventory/slow-moving`, `/inventory/adjustments`, `/inventory/movements` | Stock insights, reason-coded adjustments, ledger |
| Suppliers | `/suppliers` | Owner-scoped supplier list and maintenance |
| Purchase orders | `/purchase-orders`, `/purchase-orders/:id/order`, `/purchase-orders/:id/receive`, `/purchase-orders/:id/cancel` | Draft, order, partial/full receive, and cancel lifecycle |
| Forecasts | `/forecasts`, `/forecasts/evaluation`, `/forecasts/generate`, `/forecasts/:productId` | Generate forecasts, compare matured predictions to actual sales, and inspect forecasts |
| Dashboard and assistant | `/dashboard`, `/assistant/chat` | Sales/inventory summaries and grounded Q&A |
| Video analytics | `/video` | Upload analysis, history, and allowlisted live camera work |
| Health | `/health` | Backend health status |

For exact request/response shapes, see the route and controller source under `backend/routes/` and `backend/controllers/`. API paths are relative to `/api`; the browser accesses them through the same-origin Nginx proxy.

## End-to-end feature walkthrough

Start with `docker compose --env-file .env up --build -d`; confirm all four services are healthy with `docker compose --env-file .env ps`, then open **http://localhost:8080**. Sign in using the demo account above, or create a separate account. Use a separate account to verify that one user's products, sales, forecasts, and video-analysis history are not visible to another.

| Area | What to try | Expected result |
| --- | --- | --- |
| Dashboard | Open **Dashboard** and inspect KPIs, 30-day comparison, sales trend, categories, top products, inventory health, and the action center. | Seeded revenue and charts appear; low stock, overdue orders, recent movements, and rejected imports link to follow-up pages. |
| Products | Search and paginate; add a product with opening stock, edit product details, export the catalog, or import a CSV. | Changes persist on refresh and are private to the signed-in account; CSV errors identify rejected rows. |
| Sales import | Open **Sales import**; preview `backend/sample-data/sales_demo.csv`, inspect valid/invalid rows, import, then review Import history. | Valid rows are imported, repeated uploads are blocked, rejected rows remain reviewable, and the batch can be undone. |
| Inventory | Review risk/slow stock; adjust stock with a reason; open movement history. | A valid adjustment changes stock and adds an auditable before/after ledger event. |
| Purchasing | Add a supplier, create a draft PO with a catalog item, mark it ordered, then record a partial receipt and the remaining quantity. | Only received quantities increase stock; receipt rows appear in movement history; a fully received order closes. |
| Forecast | Open **Forecast**, generate a forecast, and inspect forecast values and baseline/model evaluation. Import sales through predicted dates, then inspect accuracy comparisons. | Forecast history is compared with actual imported units by date; a new account needs sales first, and comparisons need actual data through forecast dates. |
| Assistant | Ask a question grounded in the account's sales or stock, such as which products need reordering. | Answers use available account data; without an LLM key, built-in templates remain usable. |
| Video analytics | Upload a short MP4/MOV/AVI (maximum 100 MB and 15 minutes), then inspect metrics, heatmap, and history. | Aggregated analysis is saved; the temporary source video is not. Counts are approximate and zero detections can occur. |
| Live camera | Configure `RTSP_ALLOWED_HOSTS` on the ML service and try an authorized RTSP endpoint. Try a different host to check rejection. | Only explicitly allowlisted hosts are accepted; a physical, reachable camera is required for successful capture. |
| Authentication | Sign out and verify protected routes return to login. If configured, try Google sign-in and cancel/retry the consent flow. | Sign-in/logout set and clear HttpOnly session cookies; Google cancellation and invalid state show a useful message. |

To inspect failures while testing, use `docker compose --env-file .env logs -f backend`, `docker compose --env-file .env logs -f ml-service`, or `docker compose --env-file .env logs -f frontend`. Stop the stack with `docker compose --env-file .env down`; this preserves the named MongoDB volume.

## Inspecting the database

MongoDB is not published on a host port by default. This is intentional: inspect it through the container shell instead of exposing the database to the network.

```powershell
$mongoUser = (Get-Content .env | Where-Object { $_ -match '^MONGO_USERNAME=' } | Select-Object -First 1) -replace '^MONGO_USERNAME=', ''
docker compose --env-file .env exec mongo mongosh --username $mongoUser --password --authenticationDatabase admin retailiq
```

Enter the `MONGO_PASSWORD` from `.env` at the prompt. In `mongosh`, useful read-only commands are:

```javascript
show collections
db.users.find({}, { name: 1, email: 1, role: 1, createdAt: 1 }).limit(20)
db.products.find({}, { name: 1, sku: 1, stock: 1, price: 1 }).limit(20)
db.suppliers.find({}, { name: 1, email: 1, phone: 1 }).limit(20)
db.purchaseorders.find({}, { orderNumber: 1, status: 1, expectedAt: 1, lines: 1 }).limit(20)
db.stockmovements.find({}, { sku: 1, type: 1, quantityDelta: 1, quantityBefore: 1, quantityAfter: 1, reason: 1, createdAt: 1 }).sort({ createdAt: -1 }).limit(20)
db.sales.countDocuments()
db.forecasts.countDocuments()
db.videoanalyses.countDocuments()
```

Do not query or share password hashes, session cookies, OAuth secrets, or real customer data. MongoDB Compass can connect to a database only if you deliberately configure a secure tunnel or a host-side MongoDB port; the default Compose setup does not expose one. `docker compose down` preserves data, while `docker compose down --volumes` permanently deletes the local database volume.

## Internet deployment checklist

1. Use a Docker-capable Linux host and a domain name. Configure a TLS reverse proxy (for example, Caddy, Traefik, or managed ingress) in front of the frontend container. Publish only HTTPS/443; keep MongoDB, backend, and ML service on the private Compose network. Forward the external `Host` and `X-Forwarded-Proto` headers so cookie and same-origin checks see the public HTTPS URL.
2. Create a production `.env` with unique high-entropy `JWT_SECRET`, `INTERNAL_API_KEY`, and MongoDB credentials. If the TLS proxy runs on the same host, set `WEB_PORT=127.0.0.1:8080` (or another loopback port) so the application is not directly published on every interface. Never commit `.env`.
3. For Google OAuth, register the exact HTTPS callback URI, then set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` to match the public domain.
4. Remove or change the shared demo account and synthetic records before opening access to users. Configure encrypted, tested backups and restore procedures for business data.
5. Start with `docker compose --env-file .env up --build -d`; verify `docker compose --env-file .env ps`, `https://your-domain/healthz`, Google sign-in (if enabled), and the end-to-end walkthrough above.

This is a single-host Compose deployment, not a high-availability platform. Production operations still need TLS, secret management, database backups, monitoring, and a plan for scaling the in-memory rate limiter/live-camera sessions.

## Deploy to the internet

For the simplest first public deployment, use a small Ubuntu VPS with Docker Compose and Caddy. This keeps the app deployable without exposing MongoDB or the backend directly. You need a domain name, VPS administrator access, and a server with Docker Engine/Compose installed. Use your own Git clone URL in place of the placeholder below.

1. **Point your domain to the server.** Add an `A` record for your domain (and `www` if needed) to the VPS public IPv4 address. Allow inbound ports **80 and 443** in the VPS firewall/security group; allow SSH only from trusted addresses.
2. **Install Caddy on the VPS** using the official Caddy installation instructions for your Linux distribution. Caddy will obtain and renew the HTTPS certificate automatically once DNS is pointing correctly and ports 80/443 are reachable.
3. **Clone and configure RetailIQ:**

   ```bash
   sudo mkdir -p /opt/retailiq
   sudo chown "$USER":"$USER" /opt/retailiq
   git clone <YOUR_GIT_REPOSITORY_URL> /opt/retailiq/app
   cd /opt/retailiq/app
   cp .env.example .env
   ```

   Edit `.env` on the server. Replace `JWT_SECRET`, `INTERNAL_API_KEY`, and `MONGO_PASSWORD` with three different strong random secrets; set an alphanumeric MongoDB password for the current connection-string format. Set `WEB_PORT=127.0.0.1:8080`. Do not upload or commit your development `.env`. Keep the demo account private; change/remove it and its synthetic data before opening the site publicly.

   Generate random values on the host if OpenSSL is available:

   ```bash
   openssl rand -hex 32
   ```

   Run it separately for each secret and store the values in a password manager.

4. **Configure Caddy.** Add a site block to the Caddy configuration (commonly `/etc/caddy/Caddyfile`), replacing the hostname:

   ```caddy
   retail.example.com {
       reverse_proxy 127.0.0.1:8080
   }
   ```

   Validate/reload Caddy using your Linux distribution's service manager, for example `sudo systemctl reload caddy`. The proxy must preserve the original `Host` and HTTPS protocol headers; Caddy's `reverse_proxy` does this by default.

5. **Build and start RetailIQ:**

   ```bash
   docker compose --env-file .env config --quiet
   docker compose --env-file .env up --build -d
   docker compose --env-file .env ps
   ```

6. **Verify the public app:** open `https://retail.example.com`, create a non-demo owner account, and check `https://retail.example.com/healthz` and `https://retail.example.com/api/health`. Test catalog search, a barcode scanner if available, a stock adjustment, and a purchase-order receipt. Review `docker compose --env-file .env logs --tail 100 backend frontend ml-service mongo` if anything is unhealthy.
7. **Optional Google sign-in:** register `https://retail.example.com/api/auth/google/callback` in Google Cloud, then configure the Google client settings in `.env` and recreate the backend: `docker compose --env-file .env up --build -d backend`.
8. **Before using real store data:** configure automated encrypted MongoDB backups, test a restore, set up host/security updates and monitoring, and remove all demo accounts/data. `docker compose down` keeps the database volume; `docker compose down --volumes` deletes it.

For updates, fetch the reviewed release/branch, then run `docker compose --env-file .env up --build -d` from the application directory. Back up the database before application/schema updates. A VPS outage takes the site offline; use managed database/hosting and a tested recovery plan if the store depends on continuous access.

## Configuration

The root `.env` configures Docker Compose. `backend/.env` configures the backend during local development.

| Variable | Purpose |
| --- | --- |
| `MONGO_USERNAME`, `MONGO_PASSWORD` | MongoDB root credentials for the Compose-managed database |
| `JWT_SECRET` | Signs and verifies user access tokens |
| `JWT_EXPIRES_IN` | Access-token lifetime (defaults to `1h`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | Optional Google OAuth web-client credentials and exact callback URL |
| `INTERNAL_API_KEY` | Authenticates backend requests to the private forecasting service |
| `RTSP_ALLOWED_HOSTS` | Comma-separated allowlist of camera hostnames/IPs for live video analytics; unset disables live video |
| `WEB_PORT` | Host port for the web app; defaults to `8080` |
| `LLM_API_KEY` | Optional assistant provider key; blank uses template answers |
| `LLM_MODEL` | Optional model name used when an LLM key is configured |
| `MONGO_URI` | MongoDB connection string for local backend development |
| `ML_SERVICE_URL` | Forecasting-service URL; Compose configures its internal address |
| `APP_ORIGIN` | Optional comma-separated allowlist of exact public frontend origins for CSRF checks behind a cloud proxy |

## Troubleshooting

| Symptom | Checks |
| --- | --- |
| `docker compose` reports a missing variable | Copy `.env.example` to `.env`, replace the required secret placeholders, and pass `--env-file .env` to Compose. |
| Port 8080 is already in use | Set `WEB_PORT` to another host port, then restart with `docker compose --env-file .env up -d`. |
| A service is unhealthy or the page shows API offline | Run `docker compose --env-file .env ps` and inspect `docker compose --env-file .env logs --tail 100 backend frontend ml-service mongo`. |
| Login or a protected request fails after proxy setup | Keep frontend and API same-origin, ensure the proxy forwards the original `Host` and HTTPS protocol, and sign in again to refresh session/CSRF cookies. |
| Forecast generation reports unavailable/no sales | Confirm the ML container is healthy and that the account has imported sales whose SKUs exist in its product catalog. Check backend and ML logs. |
| Google button stays disabled or callback fails | Check that all three Google variables are non-empty and the registered callback URI exactly matches `GOOGLE_REDIRECT_URI`. Google consent/testing-user settings must also allow the account. |
| CSV rows are rejected | Check the required headers, SKU spelling, date format for sales, whole-number stock/quantities, and row-level error messages. Product imports reject existing SKUs; sales imports require an existing product SKU. |
| RTSP camera connection is rejected or times out | Configure the destination hostname in `RTSP_ALLOWED_HOSTS`, verify network reachability from the ML container, and use a camera URL the store is authorized to access. |

## Limitations

- Example/demo sales are synthetic; use a properly licensed real dataset to evaluate the models for a report or business use.
- Forecasts and reorder quantities are estimates and decision support, not guarantees.
- Models are retrained on request; forecast evaluation uses recent chronological holdout data.
- Sales-import history is not a deduplication guarantee: avoid re-importing a previously successful file.
- Purchase orders record store workflow state, not supplier transmission, invoices, payments, or shipping. A cancellation preserves any quantities already received.
- Access JWTs use HttpOnly, SameSite cookies and state-changing requests require CSRF protection. The in-memory rate limiter is intended for a single backend instance.
- Google OAuth is inactive until all three Google settings are configured and the exact callback URI is registered with Google.
- Video detections use OpenCV's built-in HOG person detector. Counts, visits, zone heatmaps, and dwell time are approximate; camera access requires an explicit host allowlist.
- Backups, high availability, managed secrets, and production TLS termination must be provided by the deployment environment.
