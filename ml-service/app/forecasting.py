"""Demand forecasting: baselines vs a Ridge regression, with time-aware evaluation.

Key ideas (read these first):
  * Data is a daily series of units sold. Missing days are filled with 0.
  * We NEVER shuffle. The model is trained on the past and tested on the most recent days.
  * We compare against simple baselines. If the ML model does not beat them, we say so.
"""
import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

MIN_DAYS = 42                       # below this we do not trust a trained model
EVAL_HORIZON = 7                    # each test forecast looks 7 days ahead
BASELINES = ["naive", "moving_avg_7", "seasonal_naive"]
ALL_MODELS = BASELINES + ["ridge"]  # order matters: on a tie, the simpler model wins


def build_series(history, as_of):
    """history: [{'date': 'YYYY-MM-DD', 'qty': 3}, ...] -> continuous daily Series."""
    s = pd.Series({pd.Timestamp(h["date"]): float(h["qty"]) for h in history}).sort_index()
    end = max(pd.Timestamp(as_of), s.index.max())
    return s.reindex(pd.date_range(s.index.min(), end, freq="D"), fill_value=0.0)


def row_features(values, next_date):
    """Clues for predicting ONE next day, using only values known before it."""
    v = np.asarray(values, dtype=float)
    weekday = np.zeros(7)
    weekday[next_date.day_of_week] = 1.0
    return np.concatenate(([v[-1], v[-7], v[-7:].mean()], weekday))  # yesterday, same day last week, 7-day mean


def fit_ridge(s, end):
    """Train using ONLY s[:end]. Row t uses values before t, so nothing leaks from the future."""
    X = [row_features(s.values[:t], s.index[t]) for t in range(7, end)]
    y = [s.values[t] for t in range(7, end)]
    model = make_pipeline(StandardScaler(), Ridge(alpha=1.0))
    model.fit(np.array(X), np.array(y))
    return model


def predict_recursive(model, values, last_date, horizon):
    """Predict day by day; each prediction becomes a 'known' value for the next step."""
    vals, out = list(values), []
    for h in range(1, horizon + 1):
        pred = max(0.0, float(model.predict([row_features(vals, last_date + pd.Timedelta(days=h))])[0]))
        out.append(pred)
        vals.append(pred)
    return out


def baseline_forecast(name, values, horizon):
    v = list(values)
    if name == "naive":
        return [v[-1]] * horizon
    if name == "moving_avg_7":
        return [float(np.mean(v[-7:]))] * horizon
    if name == "seasonal_naive":  # same weekday last week
        return [v[-7 + ((h - 1) % 7)] for h in range(1, horizon + 1)]
    raise ValueError(name)


def error_metrics(actual, predicted):
    a, p = np.asarray(actual, dtype=float), np.asarray(predicted, dtype=float)
    err = a - p
    total = float(a.sum())
    return {
        "mae": round(float(np.mean(np.abs(err))), 3),
        "rmse": round(float(np.sqrt(np.mean(err ** 2))), 3),
        "wape": round(float(np.abs(err).sum() / total), 4) if total > 0 else None,
    }


def evaluate(s):
    """Time-based evaluation. Returns (metrics_by_model, split_index, test_days).

    Train: s[:split].  Test: the last `test_days` days, scored with 7-day-ahead forecasts
    made from several origins inside the test window (rolling origin).
    """
    n = len(s)
    requested_test_days = min(14, max(7, n // 5))
    # Evaluate complete seven-day horizons so the reported window matches the scored rows.
    test_days = max(7, (requested_test_days // EVAL_HORIZON) * EVAL_HORIZON)
    split = n - test_days
    model = fit_ridge(s, split)  # has never seen the test window

    actual = []
    preds = {m: [] for m in ALL_MODELS}
    for origin in range(split, n - EVAL_HORIZON + 1, EVAL_HORIZON):
        hist = s.values[:origin]
        actual.extend(s.values[origin:origin + EVAL_HORIZON])
        for b in BASELINES:
            preds[b].extend(baseline_forecast(b, hist, EVAL_HORIZON))
        preds["ridge"].extend(predict_recursive(model, hist, s.index[origin - 1], EVAL_HORIZON))
    return {m: error_metrics(actual, preds[m]) for m in ALL_MODELS}, split, test_days


def pick_model(metrics):
    scored = [(metrics[m]["wape"], i, m) for i, m in enumerate(ALL_MODELS) if metrics[m]["wape"] is not None]
    return min(scored)[2] if scored else "moving_avg_7"


def forecast_product(item, horizon, as_of):
    s = build_series(item["history"], as_of)
    warnings, metrics, split, test_days, ml_beats = [], {}, None, None, None

    if len(s) < MIN_DAYS or s.sum() == 0:
        chosen = "moving_avg_7"
        warnings.append(f"Not enough history (need {MIN_DAYS}+ days). Using a simple 7-day average, not a trained model.")
    else:
        metrics, split, test_days = evaluate(s)
        chosen = pick_model(metrics)
        base = [metrics[b]["wape"] for b in BASELINES if metrics[b]["wape"] is not None]
        if not base:
            warnings.append("No sales in the recent test window, so accuracy cannot be measured. Using a simple 7-day average.")
        if base and metrics["ridge"]["wape"] is not None:
            ml_beats = metrics["ridge"]["wape"] < min(base)
            if not ml_beats:
                warnings.append("The ML model did not beat the best simple baseline, so the baseline is used.")

    if chosen == "ridge":
        values = predict_recursive(fit_ridge(s, len(s)), s.values, s.index[-1], horizon)  # retrain on all data
    else:
        values = baseline_forecast(chosen, s.values, horizon)

    forecast = [{"date": (s.index[-1] + pd.Timedelta(days=h)).strftime("%Y-%m-%d"), "qty": round(float(v), 1)}
                for h, v in enumerate(values, start=1)]
    return {"id": item["id"], "name": item["name"], "n_days": len(s), "chosen_model": chosen,
            "ml_beats_baseline": ml_beats, "metrics": metrics, "forecast": forecast, "warnings": warnings,
            "train_days": split, "test_days": test_days}
