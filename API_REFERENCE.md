# RetailIQ API Reference

Base path: `/api`

## Response envelope

Success:

```json
{"success":true,"data":{}}
```

Error:

```json
{"success":false,"message":"Human-readable message","code":"ERROR_CODE"}
```

## Public routes

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Basic health |
| GET | `/health/details` | Database and ML dependency status |
| GET | `/auth/csrf` | Issue CSRF challenge |
| GET | `/auth/providers` | Enabled sign-in providers |
| GET | `/auth/google` | Start Google OAuth |
| GET | `/auth/google/callback` | Complete Google OAuth |
| POST | `/auth/register` | Register account |
| POST | `/auth/login` | Start session |

## Authenticated routes

Protected routes require the `accessToken` HttpOnly cookie and CSRF challenge header/cookie. State-changing requests require `X-CSRF-Token`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/auth/me` | Current account |
| POST | `/auth/logout` | End session |
| GET/POST | `/products` | List/create products |
| GET/PUT/DELETE | `/products/:id` | Read/update/delete product |
| GET | `/products/export.csv` | Export products |
| POST | `/products/import` | Import products |
| GET/POST | `/sales` | List or create sales |
| GET | `/sales/imports` | Import history |
| POST | `/sales/import/preview` | Preview CSV import |
| POST | `/sales/import` | Import CSV |
| POST | `/sales/imports/:importId/undo` | Undo import |
| POST | `/billing/checkout` | Create an invoice and atomically deduct stock |
| GET | `/billing/invoices` | Search/filter/paginate the owner's invoices |
| GET | `/billing/invoices/:id` | Read one owner-scoped invoice |
| POST | `/billing/invoices/:id/void` | Void an invoice, reverse stock, and retain the audit record |
| GET | `/inventory/risks` | Stock risks |
| GET | `/inventory/slow-moving` | Slow/dead stock |
| GET | `/inventory/movements` | Stock movement ledger |
| POST | `/inventory/adjustments` | Adjust stock |
| GET/POST | `/suppliers` | Suppliers |
| PUT/DELETE | `/suppliers/:id` | Update/delete supplier |
| GET/POST | `/purchase-orders` | Purchase orders |
| POST | `/purchase-orders/:id/order` | Mark draft ordered |
| POST | `/purchase-orders/:id/receive` | Receive quantities |
| POST | `/purchase-orders/:id/cancel` | Cancel order |
| GET | `/forecasts` | Saved forecasts |
| GET | `/forecasts/evaluation` | Forecast evaluation |
| GET | `/forecasts/:productId` | Product forecast |
| POST | `/forecasts/generate` | Generate forecasts |
| GET | `/dashboard` | Dashboard data |
| POST | `/assistant/chat` | Grounded assistant answer |
| GET/POST | `/video` | Video analyses/upload/live routes |

### Billing checkout

`POST /billing/checkout` requires both the normal `X-CSRF-Token` and an `Idempotency-Key` header (8–128 characters). Reuse the same key and identical body when retrying a request whose response may have been lost. A reused key with a different body returns `409 IDEMPOTENCY_KEY_REUSED`.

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

`taxMode` is `exclusive` or `inclusive`; GST rates are limited to 0%, 5%, 12%, 18%, or 28%. `paymentMethod` is `cash`, `upi`, `card`, or `other`. The server reads current product prices/costs and recalculates all totals; client-calculated totals are not accepted. Cash requires the amount received to cover the total and records change. Non-cash amount received must equal the total.

The authenticated account is the store boundary because the existing application has no separate Store model. Invoice numbers are sequential and unique per account (`INV-000001`, `INV-000002`, ...). Checkout writes the invoice, one linked Sale per product line, stock deductions, and stock movements in one MongoDB transaction. MongoDB must support transactions (Atlas or a replica set); standalone MongoDB returns `503 TRANSACTIONS_REQUIRED` rather than attempting a partial checkout.

Voiding is an audited status change, not deletion. The API restores stock once, adds `sale_reversal` movements, marks linked Sale records voided, and excludes them from dashboard and forecast analytics. A repeat void is idempotent. Invoice history query parameters are `page`, `limit`, `q` (invoice/customer/phone), `status` (`issued` or `voided`), `from`, and `to` (date filters are inclusive when supplied as `YYYY-MM-DD`).

### Historical sales CSV imports

`POST /sales/import` revalidates the CSV, stores valid rows as owner-scoped sales, deducts their quantities from existing stock, and creates stock movements. Import only after the catalog and opening stock are set up. Undoing an imported batch removes its sales and movements and restores the deducted stock. Invoice/POS transactions should not also be imported as historical sales.

## Request headers

- `X-CSRF-Token`: required for state-changing authenticated requests.
- `X-Request-Id`: optional; echoed in the response and included in error logs.
- `Content-Type: application/json` for JSON requests.

## Security notes

- Every application record is account/owner scoped.
- POS invoices are retained after voiding; products referenced by any invoice cannot be deleted.
- POS payment methods record cashier-entered payment details only; no card/UPI gateway is integrated.
- Invoice GST calculations do not supply a tax-registration number, HSN/SAC codes, or jurisdiction-specific legal invoice configuration.
- Cookies are HttpOnly and SameSite=Lax.
- Production cookies are Secure.
- Cross-origin state changes are origin checked.
