# RetailIQ presentation summary

## What it is

RetailIQ is a retail operations and decision-support application for a single store per owner account. It combines catalog and barcode lookup, inventory and supplier workflows, historical sales, demand forecasts, dashboard analytics, a grounded assistant, and an in-person billing/POS flow.

## Demonstration journey

1. Load a synthetic product catalog and opening quantities using either `sample-data/supplier_inventory.csv` or `sample-data/product_catalog.csv`.
2. Import `sample-data/sales.csv` to populate 120 days of sample history and forecast inputs.
3. Review dashboard sales, stock health, low-stock items, and forecasts.
4. Search or scan a product in POS, adjust quantities and discounts, select GST/tax mode, record tender, and issue an invoice.
5. Print/download the invoice, then void a disposable test invoice to demonstrate the retained audit record and one-time stock restoration.

Use the [feature walkthrough](FEATURE_WALKTHROUGH.md) for the click-by-click sequence. Use the [sample data dictionary](sample-data/sample_data_dictionary.md) to understand CSV relationships and avoid duplicate or unintended imports.

## Architecture and safeguards

- React/Vite frontend served by Nginx; same-origin `/api` requests reach the Express API.
- Express and Mongoose provide authentication, owner-scoped operations, CSV validation, sales, invoices, and inventory workflows.
- MongoDB stores account data; billing checkout and void use transactions and therefore require Atlas or a replica set.
- The Python FastAPI service provides demand forecasting and optional video analysis.
- POS totals are recalculated server-side from current catalog data. An idempotency key protects retrying checkouts; an invoice and its sales, stock, and movements commit together.
- Historical sales imports and POS share the Sale ledger. POS sales are counted once; voided sales are excluded from analytics and forecast input.

## Important limitations

- Cash, UPI, Card, and Other are payment records only; there is no payment authorization, capture, settlement, or refund integration.
- GST rates can be recorded, but GSTIN, HSN/SAC, and jurisdiction-specific legal invoice configuration are not provided.
- One owner account currently represents one store; staff roles and multi-store tenancy are not implemented.
- Forecast and reorder outputs are decision support, not guarantees.
- CSV examples are synthetic. The invalid-import examples contain valid control rows and are for Preview only.

## Validation record

Local validation for this branch:

- Backend unit/route suite: 50 passed, 0 failed; 3 database-backed tests skipped because the host shell had no MongoDB URI.
- Local MongoDB replica-set integration tests: 3 passed (billing checkout/void, purchasing and movement ledger, and supplier/sales CSV stock integration).
- ML tests: 15 passed; one upstream Starlette/httpx deprecation warning.
- Playwright: 9 passed, 2 skipped because optional live demo credentials were not configured.
- Frontend production build, all three Docker image builds, and Compose configuration validation passed.
- Local Compose services reported healthy. Frontend `/healthz`, API `/api/health`, and the supplier/sales CSV download routes returned HTTP 200.

These are local results, not a claim that the current source was redeployed or verified on Render. Check the final task report for the deployment outcome.
