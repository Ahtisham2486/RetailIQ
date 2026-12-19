# RetailIQ

RetailIQ is a retail operations and decision-support application for independent store owners. It combines catalog and barcode lookup, stock control, supplier purchasing, sales imports, demand forecasting, dashboard analytics, a grounded assistant, optional video analytics, and an in-person billing/POS workflow.

Use [README2.md](./README2.md) for developer setup, API details, CSV schemas, deployment operations, the code tour, and the engineering/audit reference.

## Run locally with Docker Compose

### Requirements

- Git
- Docker Desktop with Docker Compose (or Docker Engine with the Compose plugin)
- Node.js 22 and Python 3.12+ only if running tests or services directly on the host

### Configure and start

From the repository root in PowerShell:

```powershell
Copy-Item .env.example .env
```

Edit `.env`. Set different random values for `JWT_SECRET`, `INTERNAL_API_KEY`, and `MONGO_PASSWORD`. Generate each value separately:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Use an alphanumeric MongoDB password because the local Compose URI embeds it. Keep `.env` private; never commit it or share its contents. Then validate and start the services:

```powershell
docker compose --env-file .env config --quiet
docker compose --env-file .env up --build -d
docker compose --env-file .env ps
```

Wait for `mongo`, `ml-service`, `backend`, and `frontend` to show **healthy**, then open [http://localhost:8080](http://localhost:8080). Register a disposable local account. Verify Nginx and the API:

```powershell
Invoke-WebRequest -UseBasicParsing http://localhost:8080/healthz
Invoke-RestMethod http://localhost:8080/api/health
```

If port 8080 is occupied, set a temporary port for the current PowerShell session:

```powershell
$env:WEB_PORT = '8081'
docker compose --env-file .env up --build -d
```

Then open [http://localhost:8081](http://localhost:8081). The MongoDB `mongo_data` volume persists across `docker compose down`; do not use `down --volumes` unless you intend to delete that local database.

### Add synthetic demo data

After registering a disposable local account, seed it with synthetic products and sales:

```powershell
docker compose --env-file .env exec -T backend node scripts/seed-demo.js your@email.com --with-sales
```

The seed command requires the account to exist and refuses an account that already has products. Avoid `--reset` unless you deliberately want to delete that local account's products, sales, and forecasts.

Regenerate the CSV examples from the repository root with:

```powershell
npm --prefix backend run retail-datasets
```

The canonical synthetic files are in [`sample-data/`](./sample-data/). To demonstrate linked inventory and history, import either `supplier_inventory.csv` or `product_catalog.csv` (not both), then import `sales.csv`. Historical sales imports deduct stock. The `invalid_*_import.csv` files include valid rows; preview them only and do not confirm them in a shared or production account.

## Store-owner workflows

### Catalog and barcode lookup

Create products manually or import a CSV with `name`, `sku`, and `price`; barcode, category, cost, stock, minimum stock, and lead time are optional. SKU and barcode uniqueness are scoped to the signed-in owner. Opening quantities create stock-ledger movements.

Search by product name, SKU, or barcode. A USB/Bluetooth scanner that types into the focused search field is recommended for checkout. Camera scanning depends on browser support, HTTPS, permissions, and lighting. An unknown scan can prefill a new product, but the owner must still provide its name, SKU, and price.

Editing product details does not change stock. Use **Inventory → Adjust stock**, POS, or purchase-order receipt to make auditable inventory changes.

### Billing and POS

Open **POS**, search or scan products, add multiple items, and adjust quantities, per-item discounts, GST (0%, 5%, 12%, 18%, or 28%), tax-inclusive/exclusive mode, and an optional bill discount. Select Cash, UPI, Card, or Other. Cash checkout calculates change from the amount received.

The server loads current catalog prices, validates stock, and recalculates totals. Checkout writes the invoice, linked sales, stock deductions, and before/after stock movements in one MongoDB transaction. An idempotency key protects retrying a checkout. Invoice numbers are sequential per owner account.

Invoice history supports search, filters, pagination, printing, PDF download, and voiding. A void retains the invoice audit record, restores stock once, writes reversal movements, and excludes linked voided sales from analytics. MongoDB Atlas or another replica set is required for these transactions.

Cash, UPI, Card, and Other are payment records only. RetailIQ does not authorize or capture payments through a gateway. GST calculations do not provide GSTIN, HSN/SAC, or jurisdiction-specific legal invoice configuration.

### Sales, inventory, and purchasing

- **Sales import:** Preview a CSV before importing. Required sales data includes a valid date, existing SKU, positive quantity, and unit price. Imports deduct stock and create stock movements; undoing an import restores stock and removes that batch's sales/movements. Do not import historical transactions and also ring those same transactions through POS.
- **Inventory:** Review low-stock, stock-out risk, slow-moving items, and movement history. Adjustments require a reason and cannot make stock negative.
- **Suppliers and purchase orders:** Create supplier records, draft orders, mark them ordered, and record partial or full receipts. Only received units increase stock. RetailIQ records the workflow; it does not transmit orders, pay suppliers, or track shipments.
- **Dashboard:** View sales, inventory, billed revenue/count/average, payment-method mix, billed trends, top billed products, and operational alerts. POS sales are counted once.
- **Forecast:** Generate 1–30 days of demand forecasts and compare predictions with actual sales. A compact Ridge model is compared against simple baselines; results are decision support, not guarantees.
- **Assistant:** Ask account-grounded questions about sales, stock risk, and products. Template responses work without an LLM provider key.
- **Video analytics:** Optional upload and allowlisted RTSP workflows return approximate aggregate counts and occupancy indicators, not identity analytics.

## Google sign-in (optional)

Google OAuth uses a server-side authorization-code flow. Configure `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` in the backend environment, and register the exact callback URI with Google Cloud. The email/password flow remains available when Google settings are absent. Never commit OAuth secrets.

## Deployment

The repository's [`render.yaml`](./render.yaml) defines the frontend, Express API, and Python ML service; MongoDB Atlas provides persistent data. Use synthetic data for demonstrations. Render free services may sleep and have limited memory; video and model workloads may exceed free-tier limits. Review [Render's free-service terms](https://render.com/docs/free) and [MongoDB Atlas Free-tier guidance](https://www.mongodb.com/docs/atlas/tutorial/deploy-free-tier-cluster/) before provisioning.

Follow the deployment checklist, environment-variable reference, live-health procedure, and current release note in [README2.md](./README2.md#render-and-mongodb-atlas).

## Security and limitations

- Each owner account is currently one store; staff roles and multi-store tenancy are not implemented.
- Records are owner-scoped. The browser does not connect directly to MongoDB or the ML service.
- State-changing requests use CSRF protection; session cookies are HttpOnly and production cookies are Secure.
- Use unique secrets, restrict Atlas network access where possible, and never publish `.env`, connection strings, keys, or passwords.
- Uploaded video files and container-local files are temporary. Keep important business data in persistent storage and maintain backups.
- Forecasts, reorder suggestions, and video counts are estimates. Payment processing, legal tax-invoice configuration, high availability, and tested backup restoration are not provided by this prototype.

## Tests

Run backend tests, ML tests, frontend build, Docker configuration checks, and the optional replica-set integration tests using the commands in [README2.md](./README2.md#tests-and-builds). Do not use a production account or database for test writes.
