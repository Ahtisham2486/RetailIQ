# RetailIQ feature walkthrough

This walkthrough is for a local, disposable demo account. Do not import sample data or run destructive seed/reset commands against production.

## 1. Start a clean local demo

1. Follow the [README local setup](README.md#team-quick-start), configure a private `.env`, and start the Docker Compose stack.
2. Generate current synthetic datasets:

   ```powershell
   npm --prefix backend run retail-datasets
   ```

3. Open `http://localhost:8080` and register a disposable local account.

## 2. Load an interconnected catalog and sales history

Choose one catalog setup:

- **Supplier receipt path:** import `sample-data/supplier_inventory.csv` from **Inventory → Import supplier CSV**. This creates 20 products and opening stock with supplier references.
- **Product catalog path:** import `sample-data/product_catalog.csv` from **Products → More CSV tools → Import product list**.

Do not import both files: they define the same SKUs and quantities. If demonstrating the linked historical data, use the supplier receipt path and then import `sample-data/sales.csv` from **Sales import**. The initial quantities cover those sales and leave positive stock; six products finish at or below their reorder threshold.

Use **Preview** before importing. Historical sales imports deduct stock, create sales and movement records, and feed sales analytics/forecasting. Do not also create POS bills for those same historical transactions. `sample-data/sales_history.csv` is an aggregate reference file and is not an import file.

To demonstrate validation, preview `sample-data/invalid_supplier_import.csv` or `sample-data/invalid_sales_import.csv`. Each contains at least one valid control row, so inspect errors but do not confirm the import.

## 3. Review retail operations and forecasting

1. On **Products**, search by product name, SKU, or barcode. A USB/Bluetooth scanner that types into the focused search field is supported; camera scanning depends on the browser.
2. On **Inventory**, inspect low-stock products and movement history. Supplier inventory adds received units; it is not a supplier-master import.
3. In **Purchasing**, create a supplier and purchase order, mark it ordered, then record a partial or complete receipt. Only received units change stock.
4. On **Dashboard**, review sales trends, stock indicators, and billed-invoice metrics.
5. On **Forecast**, generate predictions after sales history exists and review the model/baseline evaluation. Results are estimates, not guarantees.

## 4. Demonstrate POS, invoice, and audit behavior

1. Open **POS**, search by product name/SKU/barcode, and add an in-stock item to the cart.
2. Change quantity, item discount, bill discount, GST rate, and inclusive/exclusive tax mode.
3. Choose a payment method. For Cash, enter the amount received; non-cash amount received must equal the total.
4. Complete checkout. The server reads current product prices and stock, assigns the next owner-scoped invoice number, and creates the invoice, linked Sale rows, stock deductions, and stock movements in one MongoDB transaction.
5. Print or download the invoice. The saved invoice preserves product/price/tax snapshots.
6. In **Invoice history**, open the disposable test invoice and void it. Verify the invoice remains in history, stock is restored once, a reversal movement exists, and the linked Sale rows are voided.

Payment methods are recorded only. No gateway authorization, capture, settlement, or refund takes place. Do not import `billing_transactions.csv`: it is a presentation reference file, not an invoice import format.
