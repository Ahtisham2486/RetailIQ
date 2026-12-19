# RetailIQ CSV and sample-data workflows

All import endpoints require an authenticated account and the normal CSRF token for writes. Catalog, movement, sale, and import records are scoped to the signed-in owner. Sample files contain synthetic data only.

## Import behavior

### Product catalog

The Products page accepts `name`, `sku`, and `price`; optional columns are `barcode`, `category`, `cost`, `stock`, `min_stock`, and `lead_time_days`. Imports are limited to 5,000 rows. Existing SKUs and barcodes are rejected row by row. Opening quantities create opening-stock movements.

### Supplier inventory

The Inventory page accepts `product_name`, `sku`, `purchase_price`, `selling_price`, and `quantity`. Optional columns include `barcode`, `category`, `supplier`/`supplier_name`, `date`/`purchase_date`, and `reorder_level`/`min_stock`. Common aliases such as `name`, `cost`, `price`, `qty`, and `stock` are accepted. Imports are limited to 10,000 rows. Quantities and reorder levels must be non-negative whole numbers; prices must be non-negative. Duplicate SKUs within one file are rejected. Existing products match by SKU, then barcode. Received quantity is added to stock; this import does not create Supplier records.

### Historical sales

The Sales page accepts `date,sku,quantity,unit_price` or extended headers such as `transaction_id,sale_date,sku,product_name,quantity_sold,unit_selling_price,unit_cost_price,discount,tax,payment_method`. Dates must be valid `YYYY-MM-DD` dates, SKUs must already exist, and quantities must be positive whole numbers. The API accepts up to 50,000 rows and 6 MB; the browser currently caps selected files at 5 MB.

Preview does not write data. Import revalidates the file, creates owner-scoped Sale rows, atomically decrements available stock per product, and creates stock movements. Duplicate rows require confirmation; an identical successful file is blocked until its import is undone. Undo removes that batch's sales/movements, restores its stock, and clears saved forecasts. Import only after catalog/opening stock setup. Do not import a transaction history and also enter the same sales through POS.

### Billing/POS

There is no invoice CSV import endpoint. POS creates invoices, linked Sale rows, stock deductions, and stock movements in one MongoDB transaction. Void retains the invoice and reverses the linked sale/stock movement once. Payment methods are recorded only; no payment gateway is connected. POS transactions require MongoDB Atlas or another replica set.

## Included sample datasets

The canonical files are in the repository-root [`sample-data/`](../sample-data/) directory. Regenerate the data and the small set of frontend download copies with:

```powershell
npm --prefix backend run retail-datasets
```

The data is deterministic except for its date window: `sales.csv` covers 120 days ending yesterday (UTC). Each product's supplier opening quantity is sized to cover those sales and leave a closing balance. Six products finish at or below their reorder level to exercise low-stock views.

| File | Intended use | Import status |
|---|---|---|
| [`suppliers.csv`](../sample-data/suppliers.csv) | Fictional supplier master/reference data | Manual supplier form only; no supplier CSV endpoint |
| [`supplier_inventory.csv`](../sample-data/supplier_inventory.csv) | Creates products and opening stock with supplier references | Importable; import before `sales.csv` |
| [`purchase_orders.csv`](../sample-data/purchase_orders.csv) | Example order lines and workflow statuses | Reference only; create orders through Purchasing |
| [`sales.csv`](../sample-data/sales.csv) | 120-day, 1,120-line sales history shared with the inventory SKUs | Importable after catalog/stock setup; deducts stock |
| [`sales_history.csv`](../sample-data/sales_history.csv) | Daily SKU-level rollup for reporting exercises | Report-only; not a sales import format |
| [`billing_transactions.csv`](../sample-data/billing_transactions.csv) | Fictional invoice examples across supported GST rates and payment methods | Reference only; no invoice import endpoint |
| [`billing_customers.csv`](../sample-data/billing_customers.csv) | Fictional customer names linked to example invoice references | Reference only; no customer import endpoint |
| [`low_stock_products.csv`](../sample-data/low_stock_products.csv) | Opening-stock quantities that finish below the reorder threshold | Report-only |
| [`product_catalog.csv`](../sample-data/product_catalog.csv) | Alternate product/opening-stock setup with catalog-import headers | Importable alternative to `supplier_inventory.csv`; do not import both |
| [`invalid_supplier_import.csv`](../sample-data/invalid_supplier_import.csv) | Missing names, bad prices/dates, negative quantities, and duplicate SKUs | Preview only; it includes valid rows that would be written if confirmed |
| [`invalid_sales_import.csv`](../sample-data/invalid_sales_import.csv) | Invalid date, negative quantity/discount, unknown SKU, and a valid control row | Preview only; it includes a valid row that would deduct stock if confirmed |

`supplier_inventory.csv` and `product_catalog.csv` describe the same opening catalog. Use one or the other, never both. Import `supplier_inventory.csv` before `sales.csv` for the integrated workflow. `sales_history.csv`, `billing_transactions.csv`, and `purchase_orders.csv` are separate reporting/reference examples, not additional sales to import. `invalid_*_import.csv` files are for previewing validation; their valid control rows make importing them unsafe for a shared account.

The Sales and Inventory pages serve generated download copies from `frontend/public/sample-data/`. The root `sample-data/` files remain the canonical source. See [`sample_data_dictionary.md`](../sample-data/sample_data_dictionary.md) for field meanings and relationships.

## Consistency and analytics notes

Dashboard sales and forecast inputs aggregate owner-scoped Sale documents. POS-linked Sale rows are included once; dashboard billing metrics separately aggregate issued invoices and do not add invoice revenue a second time to sales totals. Voided POS Sale rows are excluded from sales and forecasting analytics. Historical CSV sales create Sale rows and are counted as imported sales.

POS checkout/void use native MongoDB transactions, so use Atlas or a replica set. Other existing sales, supplier-import, and stock workflows use conditional atomic stock updates with compensating cleanup on failure; they are not all multi-document MongoDB transactions.
