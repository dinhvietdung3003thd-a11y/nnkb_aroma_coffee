import os
from datetime import date
from functools import partial
from secrets import compare_digest
from statistics import fmean
from typing import Literal

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from .demand import baseline, rolling

VERSION = "weekly-v1"
router = APIRouter()


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid")
    modelVersion: Literal["weekly-v1"]
    asOf: date
    horizon: Literal[7, 14]
    history: list[int | None] = Field(min_length=1, max_length=366)
    minimum: int = Field(default=56, ge=56, le=180)


def smooth(xs, horizon):
    start = next(i for i, value in enumerate(xs) if value is not None)
    level = fmean(v for v in xs[start:start + 7] if v is not None)
    trend = 0
    season = [0.0] * 7
    for i, value in enumerate(xs):
        if value is None:
            continue
        previous = level
        level = .3 * (value - season[i % 7]) + .7 * (level + trend)
        trend = .1 * (level - previous) + .9 * trend
        season[i % 7] = .2 * (value - level) + .8 * season[i % 7]
    return [max(0, level + trend * (j + 1) + season[(len(xs) + j) % 7])
            for j in range(horizon)]


def forest(xs, horizon, weekday):
    from sklearn.ensemble import RandomForestRegressor

    def features(values):
        known = [v for v in values if v is not None]
        mean = fmean(known[-7:])
        return [(weekday + len(values)) % 7, mean, known[-1]] + [
            values[-k] if values[-k] is not None else mean for k in (7, 14)
        ]

    rows = [(features(xs[:i]), y) for i, y in enumerate(xs)
            if i >= 14 and y is not None and any(x is not None for x in xs[:i])]
    model = RandomForestRegressor(n_estimators=24, max_depth=6, random_state=42, n_jobs=1)
    model.fit(*zip(*rows))
    extended = list(xs)
    for _ in range(horizon):
        extended.append(float(model.predict([features(extended)])[0]))
    return extended[-horizon:]


def forecast(data):
    xs, horizon = data.history, data.horizon
    if any(x is not None and not 0 <= x <= 10**9 for x in xs):
        raise HTTPException(422)
    valid = sum(x is not None for x in xs)
    warnings = []
    methods = {key: partial(baseline, model=key) for key in ("last", "mean7")}
    if valid < data.minimum:
        warnings.append("INSUFFICIENT_HISTORY")
    else:
        methods["weekly"] = partial(baseline, model="weekly")
        methods["holtWinters"] = smooth
        methods["forest"] = partial(forest, weekday=data.asOf.weekday() + 1 - len(xs))
    if valid < len(xs):
        warnings.append("MISSING_OR_CENSORED")
    cutoff = data.minimum if valid >= data.minimum else 7
    tests = {key: rolling(xs, horizon, fn, cutoff) for key, fn in methods.items()}
    scores = {key: run["scores"] for key, run in tests.items() if run["scores"]}
    selected = "mean7"
    if scores:
        selected = min(scores, key=lambda k: (scores[k]["mae"], scores[k]["rmse"]))
    else:
        warnings.append("NO_BACKTEST")
    if not valid:
        warnings.append("NO_DATA")
    values = methods[selected](xs, horizon)
    return dict(modelVersion=VERSION, selected=selected, trainedUntil=data.asOf,
                observations=valid, comparison=tests, warnings=warnings,
                predictedQty=[round(max(0, v), 3) for v in values])


@router.post("/v1/forecast/train")
@router.post("/v1/forecast/predict")
def run(data: Input, authorization: str = Header("")):
    token = os.getenv("AI_SERVICE_TOKEN")
    if not token or not compare_digest(authorization.encode(), f"Bearer {token}".encode()):
        raise HTTPException(401)
    if os.getenv("AI_FORECAST") != "true":
        raise HTTPException(503)
    return forecast(data)
