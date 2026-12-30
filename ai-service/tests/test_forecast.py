from fastapi.testclient import TestClient
from app.main import app
from app.forecast import Input, forecast


def fixture(xs, horizon=7):
    return dict(history=xs, asOf="2026-10-31", horizon=horizon, modelVersion="weekly-v1")


def test_synthetic():
    series = [4, 5, 6, 8, 9, 21, 25] * 16
    for horizon in (7, 14):
        result = forecast(Input(**fixture(series, horizon)))
        metrics = result["comparison"]
        assert set(metrics) == {"last", "weekly", "mean7", "holtWinters", "forest"}
        assert metrics[result["selected"]]["scores"]["mae"] == 0
        assert result["predictedQty"] == series[:horizon]
        print(horizon, result["selected"], {k: round(v["scores"]["mae"], 4) for k, v in metrics.items()})


def test_api(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "test")
    monkeypatch.setenv("AI_FORECAST", "true")
    with TestClient(app) as client:
        for op in ["train", "predict"]:
            path = "/v1/forecast/" + op
            body = fixture([None] * 10)
            assert client.post(path, json=body).status_code == 401
            result = client.post(path, json=body, headers={"Authorization": "Bearer test"}).json()
            assert result["predictedQty"] == []
            assert "NO_DATA" in result["warnings"]
            assert result["comparison"]["last"]["scores"] is None


def test_short_history():
    result = forecast(Input(**fixture([None, 1, 2, None, 3])))
    assert result["predictedQty"] == [2] * 7
    assert "INSUFFICIENT_HISTORY" in result["warnings"]
    assert "forest" not in result["comparison"]
