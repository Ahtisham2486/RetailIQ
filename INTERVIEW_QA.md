# RetailIQ Interview Questions and Answers

This guide is for project demonstrations, technical interviews, and viva presentations. Answers describe the current implementation honestly and distinguish implemented behavior from future work.

## Product and business questions

### 1. What problem does RetailIQ solve?

Small and medium shop owners often manage product lists, sales files, stock counts, and supplier orders in separate spreadsheets or notebooks. RetailIQ puts the catalog, imported sales, inventory movements, purchasing workflow, and sales/stock insights in one owner-scoped application. It helps an owner find products, notice low stock, record stock changes, and plan supplier replenishment.

### 2. Who is the intended user?

An independent store owner or a small team that needs practical product, checkout, inventory, and supplier management without the complexity of a large enterprise resource-planning system. The current tenancy model is one store per owner account; it does not yet provide staff roles or multiple branches.

### 3. How does an owner add products?

The owner can add a product manually, including a name, SKU, price, optional barcode, category, cost, opening stock, minimum-stock alert, and supplier lead time. For a larger catalog, the owner can import a CSV, inspect rejected rows, and export the current catalog later. Initial stock is recorded as an opening movement. Sales imports support a preview, flag exact repeated rows, prevent re-importing a tracked successful file, and provide batch history with an owner-scoped undo. Undo removes the batch sales and clears saved forecasts so they can be regenerated from corrected data.

### 4. Why use a barcode instead of a QR code?

Retail products commonly arrive with UPC/EAN barcodes, and inexpensive USB or Bluetooth scanners decode them and type the value like a keyboard. That makes barcode scanning fast and reliable at a counter without special software or camera permissions. QR codes can store a product's internal identifier and the web camera scanner supports QR where the browser supports it, but QR is not a replacement for supplier-provided retail identifiers.

### 5. What is the recommended scanning setup?

For a medium shop, use a basic USB/Bluetooth barcode scanner that behaves as a keyboard. Focus the Product Catalog or POS search box and scan; the code is searched as a SKU/barcode, and most scanners can send Enter automatically. The POS adds a matching product to the current cart. This is generally more dependable than camera scanning in a busy shop because it avoids lighting, permission, and browser-support issues.

### 6. What happens when a scanned barcode is not found?

The catalog shows a no-match message and offers to add the scanned value as a new product's barcode. The owner still enters the product name, SKU, and price before saving. This reduces repeated typing while preventing an unknown scan from creating an incomplete product record.

### 7. How does RetailIQ help with stock control?

Owners can set a minimum stock level and supplier lead time, filter products that need reordering or are out of stock, and inspect stock-out risk and slow-moving inventory. The dashboard also calls attention to low stock, overdue purchase orders, recent stock movements, and sales-import rejections. Manual adjustments require a reason and produce before/after stock movement records. The inventory view is decision support; it does not automatically change stock or place supplier orders.

### 8. How are supplier deliveries handled?

The owner saves supplier details, creates a draft purchase order with quantities and unit costs, marks it ordered after the supplier confirms, and records delivered quantities. Partial deliveries are supported. Only received units increase on-hand stock; the purchase order updates product cost and creates a stock-ledger event. The owner can cancel an open order, but cancellation does not undo already received stock.

### 9. Does a purchase order get sent to a supplier?

No. RetailIQ records the order and receiving workflow, but does not email or transmit a purchase order, process supplier payments, handle supplier invoices, or track shipping. Customer invoices are created separately through the in-person POS; payment gateway integration remains out of scope.

### 10. Does RetailIQ include checkout or payments?

RetailIQ now has an in-person POS workflow that searches/scans products, manages a cart, calculates line/bill discounts and supported GST rates, records a payment method and amount tendered, and issues a printable/downloadable invoice. Checkout validates stock and atomically creates the invoice, linked sales, and stock movements. However, the payment method is only recorded; there is no UPI/card/payment-gateway authorization, capture, settlement, or refund. The invoice also lacks configurable GSTIN/HSN/SAC and jurisdiction-specific legal fields.

### 11. What small-shop problems are addressed, and what is still missing?

The current features help with scattered product records, barcode checkout, sequential invoice records, stock deductions/reversals, low stock, supplier orders, partial deliveries, sales reporting, and forecasts. A voided invoice remains auditable and restores stock once. Important future areas include staff permissions, multiple branches, gateway processing/refunds, legally configurable tax invoice fields, returns tied to original payments, expiry/batch tracking, offline operation, and accounting integration.

## Forecasting and analytics questions

### 12. What model is used for demand forecasting?

The Python ML service uses a scikit-learn pipeline containing `StandardScaler` and `Ridge` regression with `alpha=1.0`. It predicts daily unit demand from yesterday's units, the same weekday a week earlier, the previous seven-day average, and a seven-value weekday encoding. Forecasts are recursive and negative estimates are clamped to zero.

### 13. How is the model trained and evaluated?

Daily sales are aggregated, missing dates are filled with zero, and the most recent 7–14 days are reserved as a chronological test window. The service compares Ridge with a last-value baseline, a seven-day average, and a seasonal same-weekday baseline. It reports MAE, RMSE, and WAPE. The model is selected only when it beats the best measurable baseline by WAPE; otherwise a simple baseline is used. After selection, Ridge is refitted on all available observations for the future forecast. Separately, the Forecast page compares saved forecast snapshots with actual imported sales as predicted dates pass, reporting per-product MAE and WAPE.

The Forecast page also compares stored predictions with actual imported sales as forecast dates pass. It reports per-product MAE and WAPE, using the latest forecast snapshot available for each date. Missing sales records for an evaluated product/date are treated as zero, so this comparison is only meaningful when the imported data is complete. Separately, the Forecast page compares saved forecast snapshots with actual imported sales as predicted dates pass, reporting per-product MAE and WAPE.

### 14. Are trained model files saved?

No. The model is fitted when a forecast is requested. The application stores up to 12 recent forecast snapshots per product with the selected model, metrics, and warnings; it does not persist the fitted estimator. A later forecast request trains again from the latest sales data.

### 15. Why not use a deep-learning model?

The project's typical data is a short daily history for individual products, often with sparse or zero-demand days. A compact Ridge model and transparent baselines are fast, easy to explain, and less likely to add complexity unsupported by the available history. More complex models should be considered only after representative real data shows they improve rolling backtests.

### 16. Can the forecast be trusted as an exact order quantity?

No. It is an estimate for decision support, not a guarantee. Promotions, holidays, price changes, substitutions, returns, and stockouts can distort historical sales. The reorder suggestion also uses assumptions about demand variation, lead time, and a review period. The owner should review those assumptions and confirm orders with suppliers.

## Architecture and reliability questions

### 17. What is the application architecture?

The frontend is a React application built with Vite and served by Nginx. Nginx also proxies same-origin `/api` requests to an Express/Node backend. The backend uses MongoDB through Mongoose and calls a private FastAPI service for forecasting and video analytics. Docker Compose runs the frontend, backend, ML service, and MongoDB.

### 18. How is one store's data kept separate from another's?

Authenticated API handlers use the signed-in owner's ID in database queries and writes, including invoice lookup and per-owner invoice numbering. Product SKUs and barcodes are unique within an owner rather than globally. The browser does not connect directly to MongoDB or the ML service. The current model treats one owner account as one store; use separate accounts to verify isolation.

### 19. How are stock changes made auditable?

Opening stock, reason-coded manual adjustments, purchase-order receipts, POS checkout, and invoice voiding create stock movement records with the product/SKU, signed quantity, before/after balances, reason/reference, and timestamp. Checkout and void are MongoDB transactions; voided invoices and linked Sale rows are retained for audit, and voided sales are excluded from dashboard/forecast analytics. Products referenced by invoices cannot be deleted.

### 20. How is authentication protected?

Email/password accounts store hashed passwords. The app uses HttpOnly session cookies and requires a CSRF token for state-changing requests. Google OAuth 2.0 is optional and uses a server-side authorization-code flow with state validation; client credentials and real Google consent testing are required to enable it.

### 21. How is video analytics privacy handled?

The feature uses OpenCV's built-in HOG people detector for approximate aggregate counts and heatmaps; it is not facial recognition. Uploaded source video is temporary and is not retained as the analysis history. Live RTSP sources are disabled unless their hosts are explicitly allowlisted. The approximate results should not be treated as precise people tracking.

### 22. What automated tests exist?

The backend has database-free Node tests for calculations, sales/product CSV validation, authentication, and route protections, plus MongoDB-backed purchase-order and POS integration tests. POS coverage includes server-calculated GST/discounts, invoice numbering, retries, owner isolation, concurrent overselling, void reversal, and analytics. Playwright covers POS checkout, invoice history, billing calculations, and responsive readability. The Python ML service has pytest tests for forecasts and API authentication. See README for exact commands.

### 23. What has not been tested automatically?

Real Google consent/callback requires credentials; physical scanner behavior depends on scanner keyboard-wedge settings. Payment gateway processing, legal tax invoice registration/configuration, production TLS, backups, restore procedures, and the target cloud deployment still require separate validation/configuration. POS transactions require Atlas or another MongoDB replica set; standalone MongoDB is not supported for checkout.

## Deployment questions

### 24. What should I do to deploy RetailIQ?

For a public site, the simplest path is a Linux VPS with Docker Compose, a domain, and Caddy as the HTTPS reverse proxy. Point DNS to the VPS, allow inbound 80/443, clone the repository, create a production `.env` with unique secrets, bind the app to `127.0.0.1:8080`, configure Caddy to proxy the domain to that local port, and run `docker compose --env-file .env up --build -d`. Then check container health and both health endpoints over HTTPS. The exact copy-paste checklist is in the main README under **Deploy to the internet**.

### 25. Which services should be publicly exposed?

Only the HTTPS reverse proxy should accept public web traffic. MongoDB, Express, and FastAPI remain on the private Docker network. Do not publish the MongoDB port or the backend/ML ports to the internet.

### 26. What production tasks remain the owner's responsibility?

Choose and pay for the host/domain, protect SSH and cloud credentials, configure TLS and firewall rules, set strong unique secrets, remove demo accounts/data, create encrypted backups, test a restore, apply OS/security updates, and monitor service health. The included Compose deployment is a single-host setup, not a high-availability managed service.

### 27. How do I access the database?

MongoDB is intentionally not published to the host. Use `docker compose --env-file .env exec mongo mongosh ...` from the project directory, as shown in the main README. Use read-only queries for inspection and never expose password hashes, session data, OAuth secrets, or real customer information.

## Demo checklist

1. Sign in with a non-production account.
2. Open **Products**, search an existing SKU, and optionally scan a barcode with a keyboard-wedge scanner.
3. Open **POS**, scan/search, adjust quantity, discount, GST, and tender, then issue a test invoice.
4. Print or download the invoice and inspect its retained item/price/tax snapshot.
5. Void the test invoice and verify stock restoration, reversal movement, and void status.
6. Check billed revenue/payment mix/trends and verify a voided sale no longer contributes to analytics.
7. Filter **Invoice history** by status/date and inspect pagination.
8. Add a product with a test barcode and opening stock; verify it appears in the catalog.
9. Filter to **Needs reorder** or **Out of stock**, inspect a stock movement, and explain minimum-stock alerts.
10. Generate a forecast and explain the model metrics/limitations. Clarify that payments are recorded only, not gateway-processed.

See [README.md](./README.md) for setup, test commands, and public deployment instructions.
