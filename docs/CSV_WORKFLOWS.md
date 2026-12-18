# RetailIQ CSV and sales workflows

All endpoints below require the signed-in owner session and the normal CSRF token for writes. Every catalog, movement, sale, and import record is scoped to `owner`.

## Supplier inventory

Open **Inventory → Import supplier CSV**. Preview detects the supported headings, validates rows, and indicates whether a SKU/barcode will create a product or add received stock to an existing one. Confirming the preview revalidates the file, creates products when needed, updates selling and purchase costs, increments stock, and adds a stock movement with supplier and purchase date. Exact file fingerprints are recorded to block repeat imports. Invalid rows are skipped and can be downloaded from the preview as `supplier-import-errors.csv`.

Required columns: `product_name`, `sku`, `purchase_price`, `selling_price`, `quantity`. Accepted common aliases include `product name`, `name`, `cost`, `unit_cost`, `price`, `unit_price`, `qty`, and `stock`. Optional columns: `supplier` / `supplier_name`, `barcode`, `category`, `date` / `purchase_date`, `reorder_level` / `min_stock`.

Supplier import is capped at 10,000 rows and request bodies at 12 MB. Quantity and reorder level are non-negative whole numbers; prices are non-negative. SKU duplicates inside one file are rejected row by row. Existing products match by SKU first, then barcode. Incoming quantity is treated as received quantity and is added to current on-hand stock.

## Sales entry and history imports

The Sales page supports recording one transaction with multiple products. The backend recomputes prices and totals from the owner’s catalog, checks available stock with atomic conditional updates, stores one sale line per product with a shared transaction ID, and records stock movements. Payment methods are cash, card, UPI, bank transfer, or other. Discount and tax are transaction amounts in INR. Sales history can be filtered with `from`, `to`, `sku`, and `paymentMethod` query parameters.

For historical CSVs, preview then import from Sales. Accepted headers include the legacy `date,sku,quantity,unit_price` and the sample format `transaction_id,sale_date,sku,product_name,quantity_sold,unit_selling_price,unit_cost_price,discount,tax,payment_method`. `date` uses `YYYY-MM-DD`; SKUs must already exist. Historical import checks and deducts stock, stores line cost/profit, and records movements. Duplicate identical lines require confirmation. A successful file fingerprint cannot be imported again unless undone; undo restores stock and removes that batch’s sales and movements.

CSV inputs are limited to 50,000 sales rows and 6 MB. The UI currently limits browser-selected sales CSVs to 5 MB. For large files, split them into batches below these limits.

## Included datasets

- [`supplier_inventory.csv`](../backend/sample-data/supplier_inventory.csv): 20 Indian retail products, four suppliers, purchase costs in INR, and received quantities sized to cover the sample sales plus closing stock.
- [`store_sales.csv`](../backend/sample-data/store_sales.csv): 1,120 dated line items across 120 days and 20 shared SKUs, with transaction IDs, costs, payment types, and occasional discounts.
- `supplier_inventory_template.csv` and `store_sales_template.csv`: header-only import templates.

The files are deterministic synthetic examples, not real supplier/customer records. To regenerate the datasets and their browser-download copies, run `npm --prefix backend run retail-datasets` from the project root. Import the supplier inventory first, then historical sales; their shared SKUs and stock totals are designed to support this order.

## Data and analytics notes

Dashboard revenue and sales trends aggregate owner-scoped Sale documents. Gross profit uses stored line profit where available and falls back to the line’s saved cost, then current product cost for legacy sales. Profit margin is gross profit divided by recorded revenue. Inventory value uses current on-hand stock times current product cost. Existing records remain readable; new sale fields are optional/defaulted for compatibility.

MongoDB transactions are not required by the current deployment. Inventory writes use conditional atomic stock updates and compensating rollback if recording the sale/movement batch fails. Keep the database on a replica set if you later choose to wrap multi-document operations in native transactions.
