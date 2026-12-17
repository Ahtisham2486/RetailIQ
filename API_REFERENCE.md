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

## Request headers

- `X-CSRF-Token`: required for state-changing authenticated requests.
- `X-Request-Id`: optional; echoed in the response and included in error logs.
- `Content-Type: application/json` for JSON requests.

## Security notes

- Every application record is account/owner scoped.
- Cookies are HttpOnly and SameSite=Lax.
- Production cookies are Secure.
- Cross-origin state changes are origin checked.
