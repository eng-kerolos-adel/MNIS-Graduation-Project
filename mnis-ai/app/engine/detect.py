"""Early warning: finds governorate x syndrome series running above normal.

For every series the baseline model is fitted on history that ends two weeks
ago (so a current outbreak cannot hide inside its own baseline), and the last
14 days are compared with what was expected:

* 7-day excess z-score: how far the last week sits above expected, in standard
  errors of the model.
* CUSUM (k = 0.5, h = 6): accumulates small daily excesses, so slow-building
  outbreaks are caught early; it also dates the probable onset.
* Week-over-week growth of the observed signals.

Rules then turn the numbers into a level (WATCH / HIGH / CRITICAL).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

import numpy as np

from . import models

GUARD_DAYS = 14
CUSUM_K = 0.5
CUSUM_H = 6.0  # tuned on synthetic runs: ~0.3 false WATCH alerts per scan of 162 series
MIN_EXCESS = 5.0  # ignore tiny absolute excesses in very small series
MIN_EXPECTED_FOR_HIGH = 15.0

LEVEL_ORDER = {"CRITICAL": 3, "HIGH": 2, "WATCH": 1}


@dataclass
class SeriesSignal:
    index: int
    observed7: float
    expected7: float
    excess7: float
    ratio: float
    z7: float
    cusum: float
    onset: date | None
    growth_pct: float
    level: str | None
    score: float


def classify(z7: float, cusum: float, ratio: float, excess: float, expected7: float = 100.0) -> str | None:
    if excess < MIN_EXCESS:
        return None
    level = None
    if z7 >= 5.0 and ratio >= 1.5:
        level = "CRITICAL"
    elif z7 >= 3.5 or (cusum >= 8.0 and ratio >= 1.3):
        level = "HIGH"
    elif z7 >= 3.0 or cusum >= CUSUM_H:
        level = "WATCH"
    # In very small series (under ~2 expected signals a day) a handful of extra
    # cases looks dramatic statistically; keep those at WATCH for a human to judge.
    if level and expected7 < MIN_EXPECTED_FOR_HIGH:
        level = "WATCH"
    return level


def scan(dates: list[date], y: np.ndarray) -> list[SeriesSignal]:
    """Scores every column of y (D, N) over the last GUARD_DAYS days."""
    train_dates, recent_dates = dates[:-GUARD_DAYS], dates[-GUARD_DAYS:]
    model = models.fit(train_dates, y[:-GUARD_DAYS])
    mu = model.mu(recent_dates)  # (14, N)
    obs = y[-GUARD_DAYS:]
    z = (np.log1p(obs) - mu) / model.sigma[None, :]
    expected = models.to_counts(mu, model.sigma)

    out: list[SeriesSignal] = []
    for j in range(y.shape[1]):
        o7, e7 = float(obs[-7:, j].sum()), float(expected[-7:, j].sum())
        z7 = float(z[-7:, j].mean() * np.sqrt(7))
        s, cusum, run_start, onset = 0.0, 0.0, None, None
        for i in range(GUARD_DAYS):
            prev = s
            s = max(0.0, s + float(z[i, j]) - CUSUM_K)
            if s > 0 and prev == 0:
                run_start = recent_dates[i]
            if s == 0:
                run_start = None
            cusum = s
        if cusum >= CUSUM_H:
            onset = run_start
        prev7 = float(obs[:7, j].sum())
        growth = (o7 - prev7) / prev7 * 100 if prev7 > 0 else 0.0
        ratio = o7 / e7 if e7 > 0 else 1.0
        excess = o7 - e7
        level = classify(z7, cusum, ratio, excess, e7)
        score = max(z7, 0) * 10 + min(cusum, 20) * 2 + max(growth, 0) * 0.1
        out.append(SeriesSignal(j, o7, e7, excess, ratio, z7, cusum, onset, growth, level, score))
    return out


def historical_episodes(dates: list[date], y: np.ndarray, threshold: float = 4.5, min_ratio: float = 1.4) -> np.ndarray:
    """How many distinct outbreak-like episodes each series had over its history (for structural advice).

    A week counts only when it is both statistically unusual (z) and materially
    large (at least 40% above expected), and only for series with enough volume
    (3+ signals a day) for the statistics to be meaningful.
    """
    model = models.fit(dates, y)
    mu = model.mu(dates)
    z = (np.log1p(y) - mu) / model.sigma[None, :]
    expected = models.to_counts(mu, model.sigma)
    kernel = np.ones(7)
    episodes = np.zeros(y.shape[1], dtype=int)
    for j in range(y.shape[1]):
        if expected[:, j].mean() < 3:
            continue
        z7 = np.convolve(z[:, j], kernel, mode="valid") / np.sqrt(7)
        ratio = np.convolve(y[:, j], kernel, mode="valid") / np.maximum(np.convolve(expected[:, j], kernel, mode="valid"), 1e-9)
        above = (z7 >= threshold) & (ratio >= min_ratio)
        # Count rising edges, at least 30 days apart.
        last = -999
        for i in range(1, len(above)):
            if above[i] and not above[i - 1] and i - last > 30:
                episodes[j] += 1
                last = i
    return episodes
