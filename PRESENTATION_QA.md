# RetailIQ presentation Q&A

### What problem does RetailIQ address?

It brings product/catalog records, stock movements, supplier receipts and purchase orders, sales, forecasts, and point-of-sale billing into one owner-scoped workflow.

### How does POS prevent an incorrect total or overselling?

The browser sends product IDs, quantities, discount/tax settings, and payment details. The API loads the current owner-scoped catalog, validates quantities and stock, and recalculates totals to paise precision. Conditional stock updates inside a MongoDB transaction ensure concurrent checkouts cannot sell the same remaining units.

### What happens if a checkout response is lost and the cashier retries?

The client sends an `Idempotency-Key`. Retrying the identical request with that key returns the existing invoice instead of creating another invoice, sale, or stock deduction. Reusing the key with a different request is rejected.

### What does voiding an invoice do?

It keeps the invoice as an audit record, restores the associated quantities once, writes reversal stock movements, and marks linked Sale records voided. A repeated void does not restore stock again; voided sales are excluded from sales and forecasting analytics.

### How do POS analytics avoid double counting?

POS writes linked Sale rows, which are included once in the existing sales analytics. Invoice-only dashboard metrics aggregate issued invoices separately and are not added a second time to sales totals.

### Do CSV sales imports update stock?

Yes. The importer validates again at commit, deducts available stock with conditional updates, and records the sales and movements. Undo removes the imported sales/movements and restores stock. Load opening stock before importing; do not enter the same transaction history through POS as well.

### What do the sample CSV files contain?

They are generated synthetic data. `supplier_inventory.csv` and `product_catalog.csv` are alternative opening-catalog files; use only one. `sales.csv` is the importable 120-day history. `sales_history.csv`, purchase orders, customer/invoice examples, and low-stock rows are references, not extra import batches. Validation examples should be previewed only.

### Is this a payment gateway or a legally configured tax invoice system?

No. Cash/UPI/Card/Other and amount received are recorded, not authorized or captured by a gateway. GST rates are supported for calculation, but GSTIN, HSN/SAC, and jurisdiction-specific legal fields are not configured.

### Why is MongoDB Atlas or a replica set needed?

POS checkout and void update an invoice, sale records, product stock, movements, invoice sequence, and saved forecasts together. MongoDB transactions provide the all-or-nothing boundary for those operations. A standalone MongoDB deployment is rejected for POS operations.

### How is customer data isolated?

The signed-in owner ID scopes database reads and writes, including products, sales, invoices, and per-owner invoice numbers. The current model treats one owner account as one store; staff roles and multi-store accounts are not implemented.

### What should be used for a presentation or demo?

Use a local disposable account, the generated synthetic datasets, and the step-by-step [feature walkthrough](FEATURE_WALKTHROUGH.md). Do not use production for sample imports or test checkout/void activity. Report only tests and live checks actually completed for the current branch.
