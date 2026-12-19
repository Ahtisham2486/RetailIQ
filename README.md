# RetailIQ

RetailIQ is a full-stack retail-operations and intelligence application for independent store owners. It combines a product catalog, an in-person billing/POS workflow, sales imports, reason-coded stock control, supplier and purchase-order workflows, inventory insights, demand forecasts, an account-scoped assistant, and optional anonymous footfall analytics.

> **New here?** Begin with [Team quick start](#team-quick-start) to clone, run, and contribute safely. Then see [Store-owner workflow](#store-owner-workflow), [free Render deployment](#deploy-for-free-on-render), or [INTERVIEW_QA.md](./INTERVIEW_QA.md).

## Team quick start

This section is for teammates who are new to Git or this project. The easiest local setup is Docker Compose: it builds the frontend, API, and ML service and starts a local MongoDB container for you.

### 1. Install the tools

- Install **Git** and **Docker Desktop** (including its Docker Compose plugin). Start Docker Desktop before running the commands below.
- Install **Node.js 22** and **Python 3.12** only if you want to run the frontend/backend/ML tests directly on your computer or use the non-Docker setup. Docker installs the application dependencies inside its images.
- Ask the repository owner to grant your GitHub account access if the repository is private. Sign in through GitHub's normal credential manager; do not put a GitHub token in a command, file, screenshot, or chat.

### 2. Clone the repository

Open PowerShell in a folder where you keep projects:

```powershell
git clone https://github.com/Ahtisham2486/RetailIQ.git
Set-Location .\RetailIQ
git switch main
git pull --ff-only origin main
code .
```

If `code .` is not recognized, open Visual Studio Code and choose **File → Open Folder**, then select the cloned `RetailIQ` folder. Before starting work, `git status --short` should show no unexpected changes.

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

If you changed other files, replace `README.md` with the exact paths you edited (or list several paths after `git add --`). Replace the example branch name with your actual branch. Then open GitHub, create a **Pull Request** from your feature branch into `main`, describe what changed and how you tested it, and wait for review before merging. For the EC2 deployment, pull reviewed changes onto the server and redeploy using the steps in [README2.md](./README2.md).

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

The following private-network path describes the Docker Compose deployment used locally. The free hosted deployment is documented separately below.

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
| `invoices` | Owner-scoped POS invoices, item/price/tax snapshots, payment records, and void audit data |
| `invoicesequences` | Per-owner sequential invoice counters |
| `forecasts` | Recent prediction snapshots and model evaluation metadata |
| `salesimports` | Import fingerprints, row issues, and undo status |
| `suppliers` | Owner-scoped supplier contacts and purchasing terms |
| `purchaseorders` | Supplier order state and item/quantity/cost snapshots |
| `stockmovements` | Opening, adjustment, and receipt ledger events |
| `videoanalyses` | Aggregate analytics and metadata; uploaded source videos are temporary |
| `aiconversations` | Account assistant conversation history |

## Run locally with Docker Compose

Docker Compose builds and runs the complete application locally. Only the web frontend is published to the host; MongoDB and the API/forecasting services stay on the private Compose network. MongoDB data is stored in the named `mongo_data` volume. The local MongoDB runs as a one-member `rs0` replica set so POS checkout and void transactions can be tested atomically; startup initializes the replica set without deleting the existing data volume. For the recommended hosted Docker deployment, follow [README2.md](./README2.md).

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
npm run retail-datasets
```

This creates the interconnected synthetic datasets in [`sample-data/`](./sample-data/). On a disposable local account, use `supplier_inventory.csv` to create the catalog and opening stock, then `sales.csv` to import the 120-day history. The `invalid_sales_import.csv` and `invalid_supplier_import.csv` files are for previewing row validation; do not confirm imports because each contains valid rows too.

## Deploy for free on Render

The existing [`render.yaml`](./render.yaml) Blueprint is the fastest hosted option already configured for this project: it builds the React/Nginx frontend, Express API, and Python ML service. Use MongoDB Atlas Free for data persistence. Follow the concise [Render + Atlas steps in README2.md](./README2.md#deploy-for-free-with-render-and-mongodb-atlas).

Use synthetic/demo data only. Free services may sleep, have limited memory, and can require account/payment verification; the ML video features may exceed free resources. If you have a strict $0 budget, do not enter payment details if a provider requests them. Confirm current free-plan eligibility and limits in [Render's docs](https://render.com/docs/free) and [MongoDB Atlas Free docs](https://www.mongodb.com/docs/atlas/tutorial/deploy-free-tier-cluster/) before starting.

The Blueprint uses same-origin frontend `/api` proxying, separate health checks, and protected environment variables. Never commit `.env` or paste secrets into chat. Uploaded files are temporary; retain important data in Atlas and make separate backups.

## Store-owner workflow

The application supports in-person invoice recording and stock-aware checkout. It records the payment method and amount tendered but does not process a payment through a gateway.

### 1. Build the catalog

Open **Products** and either create one product at a time or import a CSV. A product needs a name, a unique SKU for the signed-in store, and a price. Barcode is optional but must be unique within the store when provided. Category, cost, opening stock, minimum stock, and supplier lead time are optional. The supported CSV headers are:

```csv
name,sku,barcode,price,category,cost,stock,min_stock,lead_time_days
Tea 250g,TEA-250,8901234567890,8.50,Grocery,4.10,24,8,5
```

`name`, `sku`, and `price` are required. CSV imports accept up to 5,000 data rows; invalid or duplicate rows are reported with their row and reason, while valid rows are imported. SKU is normalized to uppercase and should remain stable because sales imports and purchase-order lines refer to it. Use **Export catalog** to download the current catalog. Opening quantities supplied during manual creation or import are recorded as opening-stock movements.

**Fast product lookup:** the catalog search accepts a name, SKU, or barcode and is focused when the page opens. A USB/Bluetooth retail barcode scanner is the recommended option for a medium shop: inexpensive scanners generally behave like a keyboard, so scan and press Enter (many scanners send Enter automatically). This avoids camera permission, lighting, focus, and browser-compatibility issues. On a supported browser over HTTPS, **Use camera** can read the common EAN/UPC, Code 128, and QR formats supported by that browser. If a scan is not in the catalog, choose **Add as new product** to prefill the scanned identifier. QR codes can carry the same internal identifier, but standard product UPC/EAN barcodes are preferable where suppliers already provide them. A catalog lookup alone does not record a sale; checkout in **POS** creates the invoice and stock movement.

Editing product details does not change stock. To preserve an audit trail, stock changes go through **Inventory → Adjust stock**, POS checkout/void, or an inbound purchase-order receipt. A product referenced by an open purchase order or any retained invoice cannot be deleted.

### 2. Bill a customer at POS

Open **POS**, search by product name/SKU/barcode or scan a barcode with the focused search field, then add items to the cart. Adjust quantity, per-item discount, GST (0%, 5%, 12%, 18%, or 28%), tax-inclusive/exclusive pricing, and an optional bill discount. Select Cash, UPI, Card, or Other; enter cash received to calculate change. The server independently loads current prices, validates available stock, recalculates all amounts to paise precision, then creates the invoice, linked sales, stock deductions, and before/after stock movements in one MongoDB transaction. Checkout retries reuse an idempotency key and do not create duplicate sales.

Invoice numbers are sequential per owner account, which is the store boundary in the current single-store-per-account model. **Invoice history** supports search, status/date filters, pagination, printing, PDF download, and voiding. A voided invoice remains in the audit history; stock is restored once, a reversal movement is created, and linked sales are marked voided and excluded from analytics/forecast inputs. The local Compose MongoDB is configured as a replica set; production MongoDB must support transactions (MongoDB Atlas does). GST values are configurable per item but the app does not collect GSTIN/HSN or claim jurisdiction-specific invoice compliance.

Payment methods are recorded only. RetailIQ does not authorize or capture Cash, UPI, or Card payments through a gateway.

### 3. Import sales

Open **Sales import**, choose a CSV with `date,sku,quantity,unit_price` or the supported extended headings, preview it, fix any invalid rows, and import. Dates must be real calendar dates, quantities must be positive, and each SKU must already exist in this store's catalog. Historical imports deduct stock and create stock movements; start with opening stock, and do not also ring those same historical transactions through POS. The included `sample-data/invalid_sales_import.csv` is for previewing validation and contains a valid row, so do not confirm it in a shared or production account. Exact repeated rows in a file are flagged and require confirmation; a file matching a successful prior import is blocked until that import is undone. **Import history** keeps rejected-row details and lets the owner undo a batch by removing its sales records and restoring stock; saved forecasts are cleared because they may depend on the removed data.

### 4. Manage stock and suppliers

- In **Inventory → Adjust stock**, select a product, enter a positive whole-number change to add units or a negative change to remove units, choose a reason (count correction, damaged, lost, return, or other), and optionally add a note. A negative adjustment cannot take stock below zero.
- In **Inventory → Movement history**, review opening stock, adjustments, and purchase receipts. Each row shows the SKU, event, signed quantity, before/after balance, reason/reference, and date.
- In **Purchasing**, add suppliers with contact details, payment terms, and typical lead time. Supplier names are unique within a store. Supplier records used by purchase-order history cannot be deleted.

### 5. Replenish from a supplier

Create a draft purchase order by selecting a supplier and one or more catalog products, quantities, and unit costs. If unit cost is left blank, the product's current cost is used. The order number is generated when omitted. Review the draft and choose **Mark ordered** when the supplier confirms it. Enter quantities actually delivered on each open line and choose **Record receipt**. Partial deliveries are supported; only received units increase stock, and repeated receipts cannot exceed the outstanding quantity. A complete receipt closes the order. Draft, ordered, and partially received orders can be cancelled; cancelling does not erase any stock already received. Received costs update each product's current cost. A purchase-order receipt also creates a stock-movement ledger entry.

The order flow does not send an order to the supplier, make a payment, or create a shipment. The owner uses the saved order details to place the real-world order and records its state in RetailIQ.

### 6. Use the insights

- **Dashboard:** sales totals and comparisons, today's billed revenue/count/average bill, payment-method mix, billed daily/monthly trends, top billed products, product/category performance, inventory indicators, low-stock items, overdue purchase orders, recent stock movements, and rejected import batches. POS sales appear once in the existing sales totals and are not added a second time.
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

1. **Backend:** copy `backend/.env.example` to `backend/.env`, set `MONGO_URI` to the intended database (the template uses `retailiq`) and a long random `JWT_SECRET`, and use the same random `INTERNAL_API_KEY` in both backend and ML service. The MongoDB user must have read/write access to that database. Keep `APP_ORIGIN=http://localhost:5173` for the local Vite frontend. Then:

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
- Supplier CSV stock receipts with SKU/barcode matching, preview, deduplication, row errors, and movement history.
- Manual multi-product sales, atomic stock deduction, payment/tax/discount details, profit fields, and historical sales CSV preview/import.
- POS product search by name/SKU/barcode, multi-item cart, line/bill discounts, GST inclusive/exclusive calculations, cash/UPI/card/other records, idempotent transactional checkout, sequential invoices, printable/PDF invoice views, paginated history, and audited void/reversal flow.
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
npm --prefix frontend audit --audit-level=high
docker compose --env-file .env config --quiet
npm --prefix frontend run test:e2e -- --grep "billing preview|POS barcode|invoice history|workspace pages"
```

Backend tests do not require a database and include pure inventory/CSV logic, product CSV validation, auth protections, and Google OAuth configuration/state checks. The tests do not contact Google or need OAuth credentials. Run the Python test command from the `ml-service` directory so its `app` package resolves; the Python tests require dependencies from `ml-service/requirements.txt`. The frontend build verifies production compilation and reports chunk sizes. The dependency audit checks production backend dependencies. Compose config validation checks environment interpolation and deployment syntax; it does not start services.

The MongoDB-backed purchase-order/stock-ledger and POS transaction integration tests are skipped by `npm --prefix backend test` unless `MONGO_URI` is set. With the Compose stack running, execute them against the local replica set with:

```powershell
docker compose --env-file .env exec -T backend node --test test/operations.integration.test.js
docker compose --env-file .env exec -T backend node --test test/billing.integration.test.js
```

These tests create uniquely named temporary records, check receipt/checkout/void behavior, idempotency, taxes, invoice sequencing, owner isolation, concurrent overselling protection, analytics, and movement balances, then remove the test records in a `finally` cleanup. No production service or production data is used.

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

The winner is the available method with the lowest holdout WAPE. The listed model order breaks ties in favor of the simpler baseline. Ridge is used only when it beats the best measurable baseline; otherwise RetailIQ uses the baseline and reports that choice. If the holdout has no demand to score, the service falls back to the seven-day moving average and explains why. If the ML service cannot be reached or returns a server error, the backend saves an explicitly labeled seven-day average fallback for every product; client/configuration errors are returned for correction instead. Forecasts are decision support, not purchase orders or guaranteed sales.

### Practical evaluation and improvement path

Use the seeded synthetic data to verify that the full pipeline trains and returns output, not to claim real-world accuracy. For a meaningful assessment, import correctly dated, representative sales; keep a separate account per store; compare the reported holdout metrics across products; and check missing-date, promotion, return, stockout, holiday, and price-change effects against business reality. The current features do not model promotions, prices, lost demand during stockouts, or product substitutions. A future model comparison should use multiple rolling time windows and a store-specific backtest before adding complexity.

## API surface

All application endpoints are under `/api`. Private routes require the authenticated HttpOnly session and owner scope; mutating requests require the CSRF header established by the frontend.

| Resource | Main routes | Purpose |
| --- | --- | --- |
| Authentication | `/auth/register`, `/auth/login`, `/auth/me`, `/auth/logout`, `/auth/google` | Email/password sessions and optional Google OAuth |
| Products | `/products`, `/products/import`, `/products/export.csv` | Catalog CRUD, CSV import/export |
| Sales | `GET/POST /sales`, `/sales/imports`, `/sales/import/preview`, `/sales/import`, `/sales/imports/:importId/undo` | Manual sales, stock deduction, history, duplicate-aware CSV import, and owner-scoped undo |
| Billing/POS | `POST /billing/checkout`, `/billing/invoices`, `/billing/invoices/:id`, `/billing/invoices/:id/void` | Idempotent transactional checkout, owner-scoped invoice history, and audited reversal |
| Inventory | `/inventory/risks`, `/inventory/slow-moving`, `/inventory/adjustments`, `/inventory/movements`, `/inventory/import/preview`, `/inventory/import` | Stock insights, reason-coded adjustments, ledger, supplier CSV stock receipts |
| Suppliers | `/suppliers` | Owner-scoped supplier list and maintenance |
| Purchase orders | `/purchase-orders`, `/purchase-orders/:id/order`, `/purchase-orders/:id/receive`, `/purchase-orders/:id/cancel` | Draft, order, partial/full receive, and cancel lifecycle |
| Forecasts | `/forecasts`, `/forecasts/evaluation`, `/forecasts/generate`, `/forecasts/:productId` | Generate forecasts, compare matured predictions to actual sales, and inspect forecasts |
| Dashboard and assistant | `/dashboard`, `/assistant/chat` | Sales/inventory summaries and grounded Q&A |
| Video analytics | `/video` | Upload analysis, history, and allowlisted live camera work |
| Health | `/health` | Backend health status |

For exact request/response shapes, see the route and controller source under `backend/routes/` and `backend/controllers/`. API paths are relative to `/api`; the browser accesses them through the same-origin Nginx proxy.

CSV headers, limits, matching rules, workflows, and the included synthetic retail datasets are described in [CSV workflows](docs/CSV_WORKFLOWS.md) and the [sample data dictionary](sample-data/sample_data_dictionary.md). The Sales page includes downloadable sales template/sample links; Inventory includes the supplier dataset link. See also the [presentation summary](PRESENTATION_SUMMARY.md), [feature walkthrough](FEATURE_WALKTHROUGH.md), and [presentation Q&A](PRESENTATION_QA.md).

## End-to-end feature walkthrough

Start with `docker compose --env-file .env up --build -d`; confirm all four services are healthy with `docker compose --env-file .env ps`, then open **http://localhost:8080**. Sign in using the demo account above, or create a separate account. Use a separate account to verify that one user's products, sales, forecasts, and video-analysis history are not visible to another.

| Area | What to try | Expected result |
| --- | --- | --- |
| Dashboard | Open **Dashboard** and inspect KPIs, billing revenue/count/average, payment mix, daily/monthly billed trends, top billed products, sales trend, categories, inventory health, and the action center. | Invoice metrics reflect issued invoices; voided sales are excluded and billed transactions are counted once in sales totals. |
| Products | Search and paginate; add a product with opening stock, edit product details, export the catalog, or import a CSV. | Changes persist on refresh and are private to the signed-in account; CSV errors identify rejected rows. |
| Sales import | On a disposable local account, import `sample-data/supplier_inventory.csv`, then preview `sample-data/sales.csv`; use `sample-data/invalid_sales_import.csv` for validation only. | Sales rows deduct stock; repeated uploads are blocked, rejected rows remain reviewable, and an imported batch can be undone with stock restored. |
| POS checkout | Search a test SKU or barcode, add a product, change quantity/discount/GST, select a payment record, complete checkout, then print/download the invoice. | The API recomputes totals, assigns an owner-scoped invoice number, decrements stock once, creates one linked Sale and a before/after movement per item, and shows the persistent invoice. |
| Invoice void | Open an issued test invoice, optionally enter a reason, and void it. Try the action again or reload. | Invoice remains marked voided, stock is restored once, reversal movements are preserved, and associated sales are excluded from reporting. |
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
| `MONGO_URI` | MongoDB connection string for local backend development; the Atlas database user needs read/write access to the selected database |
| `ML_SERVICE_URL` | Forecasting-service URL; Compose configures its internal address |
| `APP_ORIGIN` | Comma-separated allowlist of exact frontend origins for CSRF checks; the backend defaults to `http://localhost:5173` outside production |

## Troubleshooting

| Symptom | Checks |
| --- | --- |
| `docker compose` reports a missing variable | Copy `.env.example` to `.env`, replace the required secret placeholders, and pass `--env-file .env` to Compose. |
| Port 8080 is already in use | Set `WEB_PORT` to another host port, then restart with `docker compose --env-file .env up -d`. |
| A service is unhealthy or the page shows API offline | Run `docker compose --env-file .env ps` and inspect `docker compose --env-file .env logs --tail 100 backend frontend ml-service mongo`. |
| Local login or registration says cross-origin requests are not allowed | Keep `APP_ORIGIN=http://localhost:5173` in `backend/.env`, open the frontend at that exact origin, and restart the backend. The backend logs sanitized API error details in its terminal. |
| Atlas reports `not allowed to do action [find] on [test.users]` | Set the database path in `MONGO_URI` to the intended database (the project default is `/retailiq`) and ensure the Atlas database user has read/write access to it. Keep `authSource=admin` for standard Atlas database users. |
| Login or a protected request fails after production proxy setup | Keep frontend and API same-origin, ensure the proxy forwards the original `Host` and HTTPS protocol, and sign in again to refresh session/CSRF cookies. |
| Forecast generation reports unavailable/no sales | Confirm the ML container is healthy and that the account has imported sales whose SKUs exist in its product catalog. Check backend and ML logs. |
| POS checkout reports transactions are required | Use MongoDB Atlas or run the local Compose `rs0` replica set. A standalone MongoDB node is intentionally not allowed for multi-document checkout/void operations. |
| Google button stays disabled or callback fails | Check that all three Google variables are non-empty and the registered callback URI exactly matches `GOOGLE_REDIRECT_URI`. Google consent/testing-user settings must also allow the account. |
| CSV rows are rejected | Check the required headers, SKU spelling, date format for sales, whole-number stock/quantities, and row-level error messages. Product imports reject existing SKUs; sales imports require an existing product SKU. |
| RTSP camera connection is rejected or times out | Configure the destination hostname in `RTSP_ALLOWED_HOSTS`, verify network reachability from the ML container, and use a camera URL the store is authorized to access. |

## Limitations

- Example/demo sales are synthetic; use a properly licensed real dataset to evaluate the models for a report or business use.
- Forecasts and reorder quantities are estimates and decision support, not guarantees.
- Models are retrained on request; forecast evaluation uses recent chronological holdout data.
- Sales-import history is not a deduplication guarantee: avoid re-importing a previously successful file.
- Invoice numbering is sequential per account (one account currently represents one store). GSTIN/HSN/SAC and jurisdiction-specific legal invoice fields are not configured.
- Payment method and amount received are recorded; no payment gateway, settlement, refund, or card/UPI authorization is integrated.
- Purchase orders record store workflow state, not supplier transmission, invoices, payments, or shipping. A cancellation preserves any quantities already received.
- Access JWTs use HttpOnly, SameSite cookies and state-changing requests require CSRF protection. The in-memory rate limiter is intended for a single backend instance.
- Google OAuth is inactive until all three Google settings are configured and the exact callback URI is registered with Google.
- Video detections use OpenCV's built-in HOG person detector. Counts, visits, zone heatmaps, and dwell time are approximate; camera access requires an explicit host allowlist.
- Backups, high availability, managed secrets, and production TLS termination must be provided by the deployment environment.
