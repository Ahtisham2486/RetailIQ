# Code tour: read in this order

## 1. How one request travels
Browser page -> `frontend/src/api.js` (adds the token) -> Vite proxy -> `backend/app.js` -> `routes/index.js`
-> `middleware/auth.js` (who are you?) -> route -> **controller** (reads the request) -> **service** (the logic)
-> **model** (MongoDB) -> JSON back -> React state -> screen.
Errors anywhere go to `middleware/errorHandler.js`, which always answers `{ success:false, message, code }`.

## 2. Backend reading order
| # | File | Learn |
|---|---|---|
| 1 | `server.js`, `app.js` | start-up, middleware order |
| 2 | `middleware/errorHandler.js`, `utils/AppError.js` | one place for all errors |
| 3 | `models/User.js`, `controllers/auth.controller.js` | hashing, JWT |
| 4 | `middleware/auth.js` | `protect` sets `req.user` |
| 5 | `models/Product.js`, `controllers/product.controller.js` | owner on every query, allowlist, pagination |
| 6 | `services/csv.service.js`, `controllers/sale.controller.js` | validate, preview, then import |
| 7 | `services/analytics.service.js` | Mongo aggregation ($group by day/product) |
| 8 | `services/inventory.service.js` | days left, risk rules, reorder formula (pure functions) |
| 9 | `controllers/dashboard.controller.js` | combining services |
| 10 | `services/forecast.service.js` | Node calls Python |
| 11 | `services/assistant.service.js` | sanitize, intent, facts, LLM, validate |
| 12 | `test/*.test.js` | how each rule is proven |

## 3. Python reading order (`ml-service/app/forecasting.py`)
`build_series` -> `row_features` -> `fit_ridge` -> `predict_recursive` -> `baseline_forecast` -> `error_metrics`
-> `evaluate` (time-based split) -> `pick_model` -> `forecast_product`. Then `main.py` (the API) and `tests/`.

## 4. Frontend reading order
`main.jsx` -> `AuthContext.jsx` -> `ProtectedRoute.jsx` -> `api.js` -> `hooks/useApi.js` -> `Layout.jsx`
-> `pages/Login.jsx` -> `pages/Products.jsx` -> `pages/Sales.jsx` -> `pages/Dashboard.jsx` -> `pages/Forecast.jsx` -> `pages/Assistant.jsx`.

## 5. Your viva notebook (answer in your own words)
1. Why does every query include `owner: req.user._id`? What would happen without it?
2. Why is the password stored as a hash, and why `select: false`?
3. Why do we pick fields one by one (`pick`) instead of saving `req.body`?
4. Why does the CSV import validate twice (preview, then import)?
5. Why is analysis "as of" the latest sale date, not today's date?
6. How is "days of stock left" calculated, and how does it become High/Medium/Low risk?
7. Explain the reorder formula and what each part means. Why is it called decision support?
8. What is a baseline? Why compare the ML model with it?
9. Why must time-series data never be shuffled? Where in `forecasting.py` do you avoid it?
10. What do MAE, RMSE and WAPE mean? Which one do we use to choose a model, and why?
11. What does the assistant do before and after calling the LLM? Why check the numbers?
12. How does the app stop one user from reading another user's data? Where is it tested?
13. Why is the Python service separate from Node? What happens if it is down?
14. What are the limits of this prototype? (Say them before the judges ask.)
