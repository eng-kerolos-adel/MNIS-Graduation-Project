"""Forecasting and baseline models.

One explainable model family is used everywhere: a robust harmonic regression
on log(1 + signals) with a linear trend, two yearly harmonics and day-of-week
effects. Days that look like outbreaks are down-weighted and the model is
re-fitted (the same idea as the Farrington method used by public-health
agencies), so past outbreaks do not inflate the "normal" baseline.

Forecasts add a damped short-term correction: when the last days run above or
below the seasonal baseline, that gap (and its slope) carries into the next
days and fades out, which lets a growing outbreak keep growing in the forecast
without exploding.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta

import numpy as np

_YEAR = 365.25
PERSISTENT_PHI = 0.98


def design(dates: list[date], origin: date) -> np.ndarray:
    t = np.array([(d - origin).days for d in dates], dtype=float)
    doy = np.array([d.timetuple().tm_yday for d in dates], dtype=float)
    cols = [np.ones_like(t), t / _YEAR]
    for k in (1, 2):
        cols.append(np.sin(2 * np.pi * k * doy / _YEAR))
        cols.append(np.cos(2 * np.pi * k * doy / _YEAR))
    weekday = np.array([d.weekday() for d in dates])
    for wd in range(1, 7):
        cols.append((weekday == wd).astype(float))
    return np.column_stack(cols)


@dataclass
class Fit:
    beta: np.ndarray  # (P, N)
    sigma: np.ndarray  # (N,) residual sd on the log scale
    origin: date
    weights: np.ndarray  # (D, N) 0 where a training day was treated as an outbreak

    def mu(self, dates: list[date]) -> np.ndarray:
        """Expected log1p signals (D, N)."""
        return design(dates, self.origin) @ self.beta


def fit(dates: list[date], y: np.ndarray, rounds: int = 3, cutoff: float = 2.0) -> Fit:
    """Fits every column of y (D, N) at once, re-weighting outbreak-like days away."""
    origin = dates[0]
    X = design(dates, origin)
    Y = np.log1p(np.maximum(y, 0))
    W = np.ones_like(Y)
    beta = np.zeros((X.shape[1], Y.shape[1]))
    sigma = np.ones(Y.shape[1])
    for _ in range(rounds):
        for j in range(Y.shape[1]):
            w = W[:, j]
            Xw = X * w[:, None]
            beta[:, j] = np.linalg.lstsq(Xw, Y[:, j] * w, rcond=None)[0]
        resid = Y - X @ beta
        dof = np.maximum(W.sum(axis=0) - X.shape[1], 1)
        sigma = np.sqrt(((resid**2) * W).sum(axis=0) / dof)
        sigma = np.maximum(sigma, 0.05)
        W = (resid / sigma <= cutoff).astype(float)  # drop days far above normal
    return Fit(beta, sigma, origin, W)


def to_counts(mu_log: np.ndarray, sigma: np.ndarray) -> np.ndarray:
    """Mean signals from the log-scale mean (log-normal mean correction)."""
    return np.maximum(np.expm1(mu_log + 0.5 * sigma**2), 0)


@dataclass
class Forecast:
    dates: list[date]
    mean: np.ndarray  # (H, N)
    lower: np.ndarray  # (H, N) 95% interval
    upper: np.ndarray


def forecast(model: Fit, hist_dates: list[date], y: np.ndarray, horizon: int, phi: float = 0.88) -> Forecast:
    """Forecasts `horizon` days after the last history day, with a damped short-term correction."""
    last = hist_dates[-1]
    future = [last + timedelta(days=h) for h in range(1, horizon + 1)]
    recent_dates = hist_dates[-7:]
    resid = np.log1p(np.maximum(y[-7:], 0)) - model.mu(recent_dates)  # (7, N)
    slope = np.clip(np.polyfit(np.arange(7), resid, 1)[0], -0.12, 0.12)
    # Level at the last day from the whole week's gap (less noisy than the last day or two).
    level = resid.mean(axis=0) + 3 * slope
    # While a series is clearly abnormal (7-day z >= 3) its level persists instead of
    # reverting to normal: an outbreak in progress must not be forecast to vanish next week.
    z_recent = resid.mean(axis=0) / model.sigma * np.sqrt(7)
    abnormal = z_recent >= 3.0
    # Precautionary rule: during an active anomaly a noisy week (e.g. a low Friday) is not
    # read as improvement; a decline is only forecast once it shows up in the data.
    slope = np.where(abnormal, np.maximum(slope, 0.0), slope)
    level = np.where(abnormal, np.maximum(level, resid.mean(axis=0)), level)
    phis = np.where(abnormal, PERSISTENT_PHI, phi)[None, :]
    h = np.arange(1, horizon + 1)[:, None]
    adjust = level[None, :] * phis**h + slope[None, :] * phis * (1 - phis**h) / (1 - phis)
    mu = model.mu(future) + adjust
    spread = model.sigma[None, :] * np.sqrt(1 + 0.04 * h)  # uncertainty grows with the horizon
    mean = to_counts(mu, model.sigma)
    lower = np.maximum(np.expm1(mu - 1.96 * spread), 0)
    upper = np.expm1(mu + 1.96 * spread)
    return Forecast(future, mean, lower, upper)


def backtest(dates: list[date], y: np.ndarray, holdout: int = 28) -> dict[str, float]:
    """Fits on everything before the last `holdout` days and scores the forecast of those days."""
    train_d, test_y = dates[:-holdout], y[-holdout:]
    model = fit(train_d, y[:-holdout])
    fc = forecast(model, train_d, y[:-holdout], holdout)
    abs_err = np.abs(fc.mean - test_y).sum()
    total = max(test_y.sum(), 1e-9)
    inside = ((test_y >= fc.lower) & (test_y <= fc.upper)).mean()
    return {"wape": float(abs_err / total), "intervalCoverage": float(inside), "holdoutDays": holdout}
