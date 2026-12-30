"""Chronological evaluation of daily units. None denotes censored or missing demand."""
from math import sqrt
from statistics import fmean


def baseline(history, horizon, model):
    known = [x for x in history if x is not None]
    if not known:
        return []
    if model == "last":
        return [known[-1]] * horizon
    average = fmean(known[-7:])
    if model == "mean7":
        return [average] * horizon
    if model != "weekly":
        raise ValueError("unknown model")
    result = []
    for k in range(horizon):
        recent = history[(len(history) + k) % 7::7]
        result.append(next((x for x in reversed(recent) if x is not None), average))
    return result


def metrics(pairs):
    if not pairs:
        return None
    errors = [abs(a - p) for a, p in pairs]
    actual = sum(a for a, _ in pairs)
    return dict(mae=fmean(errors), rmse=sqrt(fmean(e * e for e in errors)),
                wape=sum(errors) / actual if actual else None, n=len(pairs))


def rolling(history, horizon, predict, minimum):
    pairs = []
    folds = []
    for end in range(len(history) - 3 * horizon, len(history), horizon):
        if end <= 0 or sum(v is not None for v in history[:end]) < minimum:
            continue
        estimates = predict(history[:end], horizon)
        if len(estimates) != horizon:
            raise ValueError("incomplete forecast")
        folds.append(end)
        for j, value in enumerate(estimates):
            actual = history[end + j]
            if actual is not None:
                pairs.append((actual, value))
    return dict(folds=folds, scores=metrics(pairs))
