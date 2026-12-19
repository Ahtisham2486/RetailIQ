# RetailIQ Engineering, API, and Operations Handbook

This file consolidates the project's developer/deployment guide, API reference, CSV documentation, code tour, engineering audit, tenancy decision, and presentation notes. The user-facing overview and local quick start are in [README.md](./README.md).

## 1. Architecture and data flow

```text
Browser
  -> React/Vite frontend served by Nginx
  -> same-origin /api proxy
  -> Node.js/Express API
       -> MongoDB Atlas or local replica set
       -> private FastAPI service for forecasts/video analysis
```

The browser does not connect directly to MongoDB or the ML service. Authenticated API operations scope database access to the signed-in owner's ID. State-changing requests use CSRF validation. Backend-to-ML requests use a shared internal key; live RTSP access is disabled unless the destination host is allowlisted.

| Component | Runtime | Responsibility |
|---|---|---|
| `frontend/` | React 19, Vite, Nginx | Operations UI and same-origin API proxy |
| `backend/` | Node.js 22, Express 5, Mongoose | Authentication, owner-scoped application APIs, business workflows |
| `ml-service/` | Python 3.12+, FastAPI, scikit-learn, OpenCV | Demand forecasting and optional aggregate video analytics |
| MongoDB | MongoDB 7 or Atlas | Persistent user, catalog, sales, invoice, inventory, and analytics data |

Billing uses the existing owner account as the store boundary. Checkout recalculates amounts from current product data and writes the invoice, linked Sale records, stock deductions, movement snapshots, and invoice sequence inside a transaction. Idempotency keys protect retries. Voiding preserves the invoice, restores stock once, adds reversal movements, and marks linked sales voided. POS Sale rows are counted once in sales analytics; invoice-only metrics are not added a second time.

## 2. Run services directly on the host

Docker Compose is the recommended local workflow in [README.md](./README.md). For direct development, use three terminals plus a local MongoDB replica set or Atlas:

### Backend

```powershell
if (!(Test-Path .\backend\.env)) { Copy-Item .\backend\.env.example .\backend\.env }
notepad .\backend\.env
Set-Location .\backend
npm ci
npm run dev
```

Set `MONGO_URI`, a strong random `JWT_SECRET`, and `INTERNAL_API_KEY` in `backend\.env`. Keep `APP_ORIGIN=http://localhost:5173` for Vite. The ML service must use the same internal key.

### ML service

```powershell
Set-Location .\ml-service
py -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
$env:INTERNAL_API_KEY = 'same-private-value-as-backend'
uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### Frontend

```powershell
Set-Location .\frontend
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173). Vite proxies `/api` to the backend at port 5000; set the backend's `ML_SERVICE_URL` to `http://localhost:8000`.

## 3. Tests and builds

Run from the repository root in PowerShell:

```powershell
npm --prefix backend test
Push-Location .\ml-service
.\.venv\Scripts\python.exe -m pytest -q .\tests
Pop-Location
npm --prefix frontend run build
npm --prefix frontend run test:e2e
docker compose --env-file .env config --quiet
```

Database-backed auth, commerce, purchase-order, and billing integration tests require a disposable MongoDB replica set. They only run when `RETAILIQ_TEST_MONGO_URI` points to an isolated database whose name ends in `_test`. With the local Compose replica set, the following command derives a separate test database from the local URI, runs the integration tests, and drops only that test database afterward:

```powershell
docker compose --env-file .env run --build --rm --no-deps --entrypoint node backend --input-type=module -e "const uri = new URL(process.env.MONGO_URI); uri.pathname = '/retailiq_audit_test'; process.env.RETAILIQ_TEST_MONGO_URI = uri.href; const { spawnSync } = await import('node:child_process'); let result; try { result = spawnSync(process.execPath, ['--test', 'test/auth.integration.test.js', 'test/commerce.integration.test.js', 'test/operations.integration.test.js', 'test/billing.integration.test.js'], { stdio: 'inherit', env: process.env }); } finally { const mongoose = (await import('mongoose')).default; await mongoose.connect(uri.href); await mongoose.connection.dropDatabase(); await mongoose.disconnect(); } process.exit(result?.status ?? 1);"
```

These tests create temporary users and records and clean up their fixtures; the command then drops only the dedicated `_test` database. Never point tests at production or any database containing user data. Playwright's live login/logout checks are skipped unless dedicated disposable test credentials are configured as `E2E_BASE_URL`, `E2E_DEMO_EMAIL`, and `E2E_DEMO_PASSWORD`. Google OAuth, physical scanner hardware, payment gateways, legal tax invoice compliance, backups/restoration, and production write workflows require separate validation.

For dependency checks:

```powershell
npm --prefix backend audit --omit=dev --audit-level=high
npm --prefix frontend audit --audit-level=high
```

## 4. API reference

Base path: `/api`. Successful responses use `{"success":true,"data":...}`; errors use `{"success":false,"message":"...","code":"..."}`. Protected endpoints require the HttpOnly `accessToken` cookie. State-changing authenticated requests also require the CSRF cookie/header pair (`X-CSRF-Token`); checkout additionally requires an `Idempotency-Key`.

### Public routes

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Basic API health |
| GET | `/health/details` | API, database, and ML dependency status |
| GET | `/auth/csrf` | Issue CSRF challenge |
| GET | `/auth/providers` | Enabled sign-in providers |
| GET | `/auth/google` | Start optional Google OAuth |
| GET | `/auth/google/callback` | Complete Google OAuth |
| POST | `/auth/register` | Register account |
| POST | `/auth/login` | Start session |

### Authenticated routes

| Method | Path | Purpose |
|---|---|---|
| GET | `/auth/me` | Current account |
| POST | `/auth/logout` | End session |
| GET/POST | `/products` | List/create catalog products |
| GET/PUT/DELETE | `/products/:id` | Read/update/delete product |
| GET | `/products/export.csv` | Export catalog |
| POST | `/products/import` | Import product CSV |
| GET/POST | `/sales` | List/create sales |
| GET | `/sales/imports` | Sales import history |
| POST | `/sales/import/preview` | Preview sales CSV |
| POST | `/sales/import` | Import sales CSV |
| POST | `/sales/imports/:importId/undo` | Undo imported batch |
| POST | `/billing/checkout` | Create invoice and deduct stock |
| GET | `/billing/invoices` | Search/filter/paginate invoices |
| GET | `/billing/invoices/:id` | Read one invoice |
| POST | `/billing/invoices/:id/void` | Void invoice and reverse stock once |
| GET | `/inventory/risks` | Stock risk insights |
| GET | `/inventory/slow-moving` | Slow/dead stock |
| GET | `/inventory/movements` | Stock movement ledger |
| POST | `/inventory/adjustments` | Reason-coded stock adjustment |
| POST | `/inventory/import/preview`, `/inventory/import` | Preview/import supplier inventory CSV |
| GET/POST | `/suppliers` | List/create suppliers |
| PUT/DELETE | `/suppliers/:id` | Update/delete supplier |
| GET/POST | `/purchase-orders` | List/create purchase orders |
| POST | `/purchase-orders/:id/order` | Mark order submitted |
| POST | `/purchase-orders/:id/receive` | Record partial/full receipt |
| POST | `/purchase-orders/:id/cancel` | Cancel open order |
| GET | `/forecasts` | Saved forecasts |
| GET | `/forecasts/evaluation` | Compare matured forecasts with actuals |
| GET | `/forecasts/:productId` | Product forecast |
| POST | `/forecasts/generate` | Generate forecasts |
| GET | `/dashboard` | Dashboard data |
| POST | `/assistant/chat` | Grounded assistant response |
| GET/POST | `/video` and `/video/*` | Video upload/history and authorized live-camera workflows |

The ML service is private to the application. Its routes include `GET /health`, `POST /forecast`, `POST /video/upload`, `POST /video/live`, `GET /video/live/{session_id}`, and `POST /video/live/{session_id}/stop`.

### Billing request and transaction behavior

`POST /billing/checkout` accepts product IDs and quantities, not trusted client totals:

```json
{
  "items": [
    { "productId": "65a000000000000000000001", "quantity": 2, "discountAmount": 1.5, "taxRate": 18 }
  ],
  "taxMode": "exclusive",
  "billDiscount": 2,
  "paymentMethod": "cash",
  "amountReceived": 250,
  "customerName": "Optional",
  "customerPhone": "Optional"
}
```

Supported `taxMode` values are `exclusive` and `inclusive`; GST rates are 0%, 5%, 12%, 18%, or 28%. `paymentMethod` is `cash`, `upi`, `card`, or `other`. Cash requires tender to cover the total; non-cash tender must equal the total. The backend reads the owner's current catalog and recalculates totals to paise precision. Invoice numbers are sequential per owner (`INV-000001`, ...). MongoDB must support transactions; standalone MongoDB is rejected instead of risking partial checkout/void.

Send an 8–128 character `Idempotency-Key` and reuse the identical key/body when retrying an uncertain request. Reusing the key with a different body returns `409 IDEMPOTENCY_KEY_REUSED`. Invoice history supports `page`, `limit`, `q`, `status`, `from`, and `to`; supplied date filters use `YYYY-MM-DD` and are inclusive. Voiding retains the invoice and its snapshots.

Historical `POST /sales/import` revalidates input, writes Sale rows, conditionally deducts stock, and creates stock movements. Import only after catalog/opening stock setup; do not import a sale and also ring the same transaction through POS.

## 5. CSV workflows and synthetic data

Canonical synthetic datasets live in `sample-data/`. Regenerate the data and frontend download copies with:

```powershell
npm --prefix backend run retail-datasets
```

| Dataset | Purpose and import status |
|---|---|
| `suppliers.csv` | Fictional supplier reference; create real supplier records through Purchasing |
| `supplier_inventory.csv` | Importable supplier inventory, product catalog, and opening stock |
| `product_catalog.csv` | Alternative importable catalog/opening-stock file; do not import with supplier inventory |
| `sales.csv` | Importable 120-day historical sales; deducts stock |
| `sales_history.csv` | Daily SKU rollup for reporting only |
| `purchase_orders.csv` | Purchase order examples for reference only |
| `billing_transactions.csv`, `billing_customers.csv` | Invoice/customer examples for reference only; no invoice CSV importer |
| `low_stock_products.csv` | Report-only example after the integrated sales import |
| `invalid_supplier_import.csv`, `invalid_sales_import.csv` | Preview validation only; each contains valid control rows |
| `supplier_inventory_template.csv`, `sales_template.csv` | Header-only import templates |

`supplier_inventory.csv` and `product_catalog.csv` define the same opening SKUs and stock. Use only one. For the connected demo, import supplier inventory first and then `sales.csv`; the sales history deducts stock and six products finish at or below reorder level. `sales_history.csv`, billing examples, and purchase orders are not additional import batches. Do not confirm an `invalid_*` file: its valid rows would be written.

### Import schemas

| Import | Required columns | Optional/behavior |
|---|---|---|
| Product catalog | `name,sku,price` | `barcode,category,cost,stock,min_stock,lead_time_days`; up to 5,000 rows; new products' opening quantities create movements; matching SKUs update only fields present in the file and preserve current stock |
| Supplier inventory | `product_name,sku,purchase_price,selling_price,quantity` | `barcode,category,supplier/supplier_name,date/purchase_date,reorder_level/min_stock`; accepts common aliases; up to 10,000 rows; adds received quantity but does not create Supplier records |
| Historical sales | `date,sku,quantity,unit_price` | Extended headings include transaction ID, product name, cost, discount, tax, payment method; up to 50,000 rows and 6 MB at API (browser file picker caps at 5 MB); requires existing SKU and positive whole quantity |

Sales and supplier-inventory previews do not write data; their imports revalidate before saving. The Products catalog import validates each row and immediately adds new SKUs or updates matching SKUs. Catalog imports never change stock for existing products; use Inventory adjustments or supplier receipts to change on-hand quantities. Duplicate rows, identifiers, and previously imported files are flagged or blocked. Undoing a sales import restores stock and clears saved forecasts that may depend on the batch. All imported data is synthetic and for disposable local/demo accounts.

### Data dictionary

| File | Important columns | Meaning |
|---|---|---|
| `suppliers.csv` | `supplier_id,name,contact_name,email,phone,payment_terms,lead_time_days,notes` | Synthetic supplier master reference; email domains use reserved `.example` values. |
| `supplier_inventory.csv` | `supplier_id,supplier_name,product_name,sku,barcode,category,purchase_price,selling_price,quantity,reorder_level,purchase_date` | Importable opening stock receipt. Prices are INR per unit. |
| `product_catalog.csv` | `name,sku,barcode,price,category,cost,stock,min_stock,lead_time_days` | Alternative importable catalog using Products-page headers. |
| `sales.csv` | `transaction_id,sale_date,sku,product_name,quantity_sold,unit_selling_price,unit_cost_price,discount,tax,payment_method` | Importable historical sale lines. Tax is zero in this synthetic history. |
| `sales_history.csv` | `date,sku,product_name,quantity_sold,net_revenue,unit_cost_price,gross_profit,transaction_count` | Daily product rollup for reports; not an import format. |
| `purchase_orders.csv` | `order_number,supplier_id,sku,product_name,quantity,received_quantity,unit_cost,status,expected_at` | Reference lines for order/receipt states. |
| `billing_transactions.csv` | `invoice_ref,invoice_date,customer_ref,sku,quantity,unit_price,item_discount,tax_rate,tax_mode,payment_method,total,amount_received,change,status` | Fictional invoice examples; `SAMPLE-ONLY-*` are not issued invoices. |
| `billing_customers.csv` | `customer_ref,customer_name,phone,notes` | Fictional labels for example invoice references. |
| `low_stock_products.csv` | `sku,name,category,stock,min_stock,status` | Example report for products below/at reorder level after import. |
| `invalid_supplier_import.csv` | Supplier-inventory columns | Includes invalid/missing values, duplicate SKUs, and a valid control row. |
| `invalid_sales_import.csv` | Extended sales-import columns | Includes invalid dates/quantities/SKUs/prices/discounts and a valid control row. |

Supplier IDs in inventory/purchase-order examples map to `suppliers.csv`; product SKUs and barcodes are shared between the opening catalog and sales. `sales_history.csv` is aggregated from `sales.csv`; never import both. Billing customer/invoice examples and purchase orders are reference-only. Barcode examples are synthetic EAN-13-shaped values with valid check digits, not registered retail identifiers. Generated dates cover 120 complete UTC days ending yesterday. Invoice examples contain one item per invoice so totals are not repeated across multiple lines. Amounts are INR examples, not real business performance or tax advice.

## 6. Forecasting and analytics

The Python service aggregates daily unit sales, fills missing dates with zero, and fits a standardized Ridge regression (`alpha=1.0`) when sufficient history exists. Features use yesterday's sales, the same weekday a week earlier, the trailing seven-day mean, and weekday indicators. Forecasts are recursive and negative predictions are clamped to zero. Products with insufficient history use a seven-day average.

Evaluation preserves time order and compares Ridge with a last-value baseline, a trailing seven-day average, and a seasonal same-weekday baseline. It reports MAE, RMSE, and WAPE; Ridge is selected only when it beats the best measurable baseline. If the ML service is unavailable, the backend can return an explicitly labeled fallback. Forecasts are decision support; promotions, holidays, prices, stockouts, substitutions, and returns are not fully modeled.

Dashboard sales and forecast inputs aggregate owner-scoped Sale rows. POS-linked Sale records are included once. Invoice-only dashboard metrics aggregate issued invoices separately and do not add revenue to sales totals a second time. Voided POS Sale rows are excluded.

## 7. Code tour and tenancy

### Request path

`frontend/src/api.js` -> Vite/Nginx `/api` proxy -> `backend/app.js` -> routes -> authentication middleware -> controller -> service -> Mongoose model -> response. Errors are normalized by the backend error handler.

### Suggested reading order

| Area | Entry points |
|---|---|
| Backend startup/errors | `backend/server.js`, `backend/app.js`, `backend/middleware/errorHandler.js`, `backend/utils/AppError.js` |
| Authentication | `backend/models/User.js`, `backend/controllers/auth.controller.js`, `backend/middleware/auth.js` |
| Products/imports | `backend/models/Product.js`, product controller, `backend/services/csv.service.js`, sale controller |
| Inventory/analytics | `backend/services/inventory.service.js`, `backend/services/analytics.service.js`, dashboard controller |
| Forecast/assistant | `backend/services/forecast.service.js`, `backend/services/assistant.service.js`, `ml-service/app/forecasting.py` |
| Billing | billing routes/controller/service, invoice and stock-movement models, billing integration tests |
| Frontend | `frontend/src/main.jsx`, `AuthContext.jsx`, `api.js`, `Layout.jsx`, then pages for Login, Products, Sales, Dashboard, Forecast, and Assistant |

For forecasting, read `build_series` -> `row_features` -> `fit_ridge` -> `predict_recursive` -> `baseline_forecast` -> `error_metrics` -> `evaluate` -> `pick_model` in `ml-service/app/forecasting.py`.

### Tenant boundary

The current product decision is one store per owner account. Persistent application records and invoice sequence numbers are owner-scoped. Staff roles, invitations, and multi-store accounts are not implemented. A future organization/team model should be an explicit migration affecting authorization, indexes, reports, imports, purchases, forecasts, and audit history—not a partial UI addition.

## 8. Render and MongoDB Atlas

The canonical topology uses three Render services and a separate Atlas database:

| Role | Render service | Primary URL |
|---|---|---|
| Frontend | `retialiq` | `https://retialiq.onrender.com` |
| API | `retialiq-api` | `https://retialiq-api.onrender.com` |
| ML | `retialiq-ml` | `https://retialiq-ml.onrender.com` |

The Koshur services were intentionally removed. Do not recreate them. `render.yaml` contains the Blueprint configuration. The frontend uses same-origin `/api` proxying. Key settings include:

- Frontend: `BACKEND_URL`, `BACKEND_HOST`.
- API: `MONGO_URI`, `JWT_SECRET`, `INTERNAL_API_KEY`, `ML_SERVICE_URL`, and exact allowed `APP_ORIGIN` values.
- ML: matching `INTERNAL_API_KEY`; optional `RTSP_ALLOWED_HOSTS`.

Set secret values only in provider secret settings. The API and ML internal keys must match. Restrict Atlas network access to the provider's documented outbound ranges where possible; avoid broad `0.0.0.0/0` rules. Do not include real URIs, keys, or passwords in this file.

### Release/deploy procedure

1. Review `git status`, tests, build output, and the exact commit before pushing.
2. Push reviewed code to the branch tracked by the Render service. The current frontend configuration tracks `main`; feature-branch pushes do not deploy automatically until merged or the service branch is changed.
3. Confirm each affected service is configured to auto-deploy on commit, or trigger deployment for the exact commit through the Render dashboard.
4. Follow build/deploy logs until status is **Live**. Confirm source commit SHA.
5. Verify frontend `GET /healthz`, proxied `GET /api/health`, API `GET /api/health/details`, and ML `GET /health`. A sleeping free service can return a transient 503; retry after it wakes and record final results.
6. Confirm frontend static download links and public login/register page rendering. A health check does not prove authenticated workflows or production writes.
7. Test login/register or business workflows only with a dedicated disposable test account. Do not use production for imports, checkout/void, stock adjustments, or other writes without an explicit safe test-data plan.
8. Inspect runtime logs for startup/database/ML errors, without copying secrets. Do not claim a deploy is verified until the status and live checks succeed.

Render free services may sleep and have limited CPU/RAM. A first request may be delayed; video and model workloads may exceed free-tier limits. Review [Render free-service details](https://render.com/docs/free), [Blueprint documentation](https://render.com/docs/blueprint-spec), and [Atlas free-cluster guidance](https://www.mongodb.com/docs/atlas/tutorial/deploy-free-tier-cluster/). If a provider requires a paid plan or payment method and the budget is $0, stop rather than assuming it is free.

## 9. Engineering audit, reliability, and security

### Findings and controls

- **Forecast endpoint authentication:** previously accepted calls when its internal key was unset. The service now fails closed and uses constant-time key comparison; tests cover missing, invalid, and valid keys.
- **Startup and database availability:** the API binds its port before connecting to MongoDB and retries transient connection failures with capped backoff. Invalid required configuration remains a fatal startup error; database operations report unavailable state instead of hiding failures.
- **API/ML configuration:** API `MONGO_URI` and `JWT_SECRET` are required; API and ML `INTERNAL_API_KEY` values must match. Health reachability alone does not prove protected ML operations have a correct key.
- **Rate limits:** current in-memory limits reset on restart and are not shared across replicas. Use shared storage before scaling horizontally.
- **Video controls:** upload size/concurrency are bounded and RTSP requires an explicit host allowlist. Counts and heatmaps are approximate aggregate indicators, not identity tracking.
- **Observability and recovery:** request IDs and structured errors exist. Centralized metrics, alert delivery, backups, and tested restoration still require operational setup.
- **Security:** cookies are HttpOnly/SameSite and Secure in production; CSRF and origin checks protect mutations. Rotate any credentials that appeared in logs, screenshots, browser snapshots, or chat. Do not put secret values in Git or docs.

### Historical incident and audit context

A 2026-12-18 audit found a prior frontend `/api` 508 loop caused by an incorrect Nginx upstream; the frontend upstream/Host configuration was corrected to target the API service. A separate API startup incident was associated with missing `MONGO_URI`, which was added to Render configuration. At that audit time, public health probes were unavailable and provider logs were insufficient to identify every outage cause. These observations are historical, not evidence of current health.

That audit's production-readiness score was 5/10 while services could not be reached. Other recorded area scores were code quality 8/10, architecture 8/10, security 8/10, performance 7/10, and scalability 7/10. These are historical qualitative ratings, not a current certification.

### Current release verification

Update this subsection only after a real deployment and checks for the current commit. Record the deployed SHA, deployment status, exact health results, and any skipped/failed workflows. Distinguish read-only smoke tests from authenticated tests and production writes. A successful build or frontend health endpoint alone is not a full production verification.

### Remaining operational work

1. Configure dedicated disposable account credentials for automated end-to-end login and workflow checks.
2. Add shared rate-limit storage before running multiple API replicas.
3. Add centralized metrics, alert-delivery checks, and an incident-response path.
4. Validate encrypted backups and a restore procedure.
5. Add API contract generation and broader audit history as requirements grow.
6. Consider organization/store roles only through an explicit tenancy migration.

## 10. Interview and demo notes

### What does RetailIQ solve?

It brings a store's catalog, checkout, stock movements, supplier workflow, historical sales, and inventory insights into one owner-scoped application.

### How does POS prevent incorrect totals and overselling?

The API reloads current owner-scoped product data, validates stock, recalculates totals, and uses conditional stock updates in a MongoDB transaction. An idempotency key prevents duplicate invoices when a checkout response is retried.

### What does invoice voiding do?

It retains the invoice, restores stock once, adds reversal movements, marks linked Sale records voided, and excludes them from analytics. It is not a permanent delete.

### How is payment handled?

RetailIQ records payment method and cashier-entered tender. It does not authorize, capture, settle, or refund payments through UPI/card/payment gateways. Tax calculations do not make invoices legally configured for a particular jurisdiction.

### What is the forecast model?

A compact Ridge model is compared with transparent naive, seven-day-average, and seasonal baselines using chronological holdouts and MAE/RMSE/WAPE. It is not a guarantee or automatic purchase order.

### What are current limits?

One account represents one store; no staff roles or multi-store tenancy exist. Payment gateway processing, legal tax configuration, offline mode, high availability, and verified backup restoration are outside the current implementation.

### Local demo checklist

1. Use a disposable local account and synthetic CSVs.
2. Import one opening catalog, then import the historical sales file.
3. Review dashboard, inventory risk, movements, suppliers, and forecasts.
4. Create a test POS invoice; inspect its print/download view and invoice history.
5. Void only that local disposable invoice; verify stock restoration once and the reversal movement.
6. Explain that payment details are records only and that forecast/video outputs are estimates.

Never use production for a demo import or test checkout/void. Report only tests and live checks actually completed for the deployed commit.
