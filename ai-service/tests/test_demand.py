import pytest

from app.demand import baseline, metrics, rolling


def test_metrics():
    assert metrics([]) is None
    assert metrics([(0, 2)])["wape"] is None
    assert metrics([(1, 2), (3, 2)]) == dict(mae=1, rmse=1, wape=0.5, n=2)


def test_past_only():
    values = list(range(112))
    values[105] = None
    observed = []

    def predict(train, horizon):
        observed.append(len(train))
        assert train == values[:len(train)]
        return baseline(train, horizon, "weekly")

    result = rolling(values, 7, predict, 56)
    assert result["folds"] == observed == [91, 98, 105]
    assert result["scores"]["n"] == 20
    assert result["scores"]["mae"] == pytest.approx(7)


def test_censored():
    assert baseline([None] * 60, 7, "last") == []
    assert baseline([1, None, 3], 7, "mean7") == [2] * 7
    assert baseline([1, 2, 3, 4, 5, 6, 7] * 8, 14, "weekly") == list(range(1, 8)) * 2
