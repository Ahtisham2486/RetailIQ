import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from app.forecasting import ALL_MODELS, build_series, evaluate, forecast_product, fit_ridge
from app.main import app


def make_history(days=120, seed=0):
    rng = np.random.default_rng(seed)
    start = pd.Timestamp("2026-01-01")
    out = []
    for i in range(days):
        d = start + pd.Timedelta(days=i)
        weekly = 1.6 if d.day_of_week >= 5 else 1.0
        qty = max(0, round(10 * weekly * (1 + 0.002 * i) + rng.normal(0, 1.0)))
        out.append({"date": d.strftime("%Y-%m-%d"), "qty": qty})
    return out, (start + pd.Timedelta(days=days - 1)).strftime("%Y-%m-%d")


def test_forecast_shape_and_values():
    history, as_of = make_history()
    r = forecast_product({"id": "p1", "name": "Rice", "history": history}, 7, as_of)
    assert len(r["forecast"]) == 7
    assert all(f["qty"] >= 0 for f in r["forecast"])
    assert r["chosen_model"] in ALL_MODELS
    assert set(r["metrics"]) == set(ALL_MODELS)


def test_split_is_time_based_and_complete():
    history, as_of = make_history()
    s = build_series(history, as_of)
    metrics, split, test_days = evaluate(s)
    assert split + test_days == len(s)          # test window is the LAST days
    assert test_days in (7, 14)
    assert split < len(s)                       # training ends before testing starts


def test_training_never_uses_test_rows():
    history, as_of = make_history()
    s = build_series(history, as_of)
    split = len(s) - 14
    changed = s.copy()
    changed.iloc[split:] = 9999.0               # corrupt the future
    a, b = fit_ridge(s, split), fit_ridge(changed, split)
    assert np.allclose(a.named_steps["ridge"].coef_, b.named_steps["ridge"].coef_)  # identical => no leakage


def test_seasonal_baseline_beats_naive_on_weekly_pattern():
    history, as_of = make_history()
    s = build_series(history, as_of)
    metrics, _, _ = evaluate(s)
    assert metrics["seasonal_naive"]["wape"] < metrics["naive"]["wape"]


def test_short_history_falls_back_with_warning():
    history, as_of = make_history(days=20)
    r = forecast_product({"id": "p1", "name": "New", "history": history}, 7, as_of)
    assert r["chosen_model"] == "moving_avg_7"
    assert r["warnings"] and r["metrics"] == {}


def test_api_forecast_and_internal_key(monkeypatch):
    history, as_of = make_history()
    body = {"horizon": 5, "as_of": as_of, "products": [{"id": "p1", "name": "Rice", "history": history}]}
    client = TestClient(app)
    monkeypatch.delenv("INTERNAL_API_KEY", raising=False)
    assert client.post("/forecast", json=body).status_code == 401
    monkeypatch.setenv("INTERNAL_API_KEY", "secret")
    assert client.post("/forecast", json=body).status_code == 401
    assert client.post("/forecast", json=body, headers={"x-internal-key": "secret"}).status_code == 200


def test_api_rejects_bad_input():
    client = TestClient(app)
    assert client.post("/forecast", json={"horizon": 99, "as_of": "2026-01-01", "products": []}).status_code == 422


def test_api_rejects_impossible_dates_duplicate_days_and_future_sales():
    client = TestClient(app)
    headers = {"x-internal-key": "test"}
    history, as_of = make_history(days=2)
    invalid_date = {"horizon": 2, "as_of": as_of, "products": [{"id": "p1", "name": "Rice", "history": [{"date": "2026-02-30", "qty": 1}]}]}
    assert client.post("/forecast", json=invalid_date, headers=headers).status_code == 422
    duplicate = {"horizon": 2, "as_of": as_of, "products": [{"id": "p1", "name": "Rice", "history": [history[0], history[0]]}]}
    assert client.post("/forecast", json=duplicate, headers=headers).status_code == 422
    future = {"horizon": 2, "as_of": history[0]["date"], "products": [{"id": "p1", "name": "Rice", "history": history}]}
    assert client.post("/forecast", json=future, headers=headers).status_code == 422


def test_product_with_no_recent_sales_is_handled():
    history = [{"date": f"2026-01-{d:02d}", "qty": 5} for d in range(1, 21)]   # sold only in January
    r = forecast_product({"id": "p1", "name": "Dead", "history": history}, 7, "2026-04-30")
    assert r["chosen_model"] == "moving_avg_7"
    assert any("No sales" in w for w in r["warnings"])
