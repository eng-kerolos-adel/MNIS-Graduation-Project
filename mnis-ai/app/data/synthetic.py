"""Synthetic national surveillance data.

MNIS does not yet hold years of national history, so the ministry AI learns from
a realistic synthetic dataset: two years of daily signals for every governorate
and syndrome with population scaling, seasonality, a weekly rhythm, a slow
trend, over-dispersed noise and a set of injected outbreaks (past ones for the
models to learn from, current ones for the early-warning system to catch).

Everything is deterministic: the noise of a given calendar day is seeded from
that day, so the same date always produces the same numbers.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import date, timedelta

import numpy as np

from ..catalog import DRUG_CLASSES, SYNDROMES
from ..geo import GOVERNORATES

SEED = 2026_12_19
HISTORY_DAYS = 730
COVERAGE = 0.25  # share of the population whose encounters flow into MNIS

G_INDEX = {g.code: i for i, g in enumerate(GOVERNORATES)}
S_INDEX = {s.key: i for i, s in enumerate(SYNDROMES)}

# Regional modifiers: vector-borne fevers concentrate in the south, enteric
# illness is higher in Upper Egypt, cardiometabolic load is higher in the cities.
_REGION_FACTOR: dict[str, dict[str, float]] = {
    "VECTOR_FEBRILE": {"metro": 0.6, "delta": 0.8, "canal": 0.9, "upper": 1.6, "frontier": 1.4},
    "ENTERIC_GI": {"metro": 0.9, "delta": 1.0, "canal": 0.9, "upper": 1.3, "frontier": 1.1},
    "CARDIOMETABOLIC": {"metro": 1.2, "delta": 1.0, "canal": 1.05, "upper": 0.9, "frontier": 0.85},
}
_DOW_FACTOR = np.array([1.04, 1.03, 1.02, 1.0, 0.74, 0.88, 1.05])  # Mon..Sun (Friday low)
_TREND_PER_YEAR = 0.03
_DISPERSION = 30.0  # gamma shape of the over-dispersion


@dataclass(frozen=True)
class InjectedOutbreak:
    governorate: str
    syndrome: str
    start_offset: int  # days before the last data day the outbreak starts
    days_to_peak: int
    duration: int
    peak_multiplier: float

    def multiplier(self, day_offset: int) -> float:
        """Multiplier for a day given as days before the last data day."""
        k = self.start_offset - day_offset  # days since the outbreak started
        if k < 0 or k > self.duration:
            return 1.0
        x = max(k, 0.01) / self.days_to_peak
        shape = 2.5
        curve = (x**shape) * math.exp(shape * (1 - x))
        return 1.0 + (self.peak_multiplier - 1.0) * curve


# Current outbreaks (still growing) and past ones (two seasons of history).
OUTBREAKS: tuple[InjectedOutbreak, ...] = (
    InjectedOutbreak("ASYUT", "ENTERIC_GI", 9, 14, 30, 2.8),
    InjectedOutbreak("DAKAHLIA", "RESPIRATORY_ILI", 6, 12, 28, 2.0),
    InjectedOutbreak("ASWAN", "VECTOR_FEBRILE", 12, 16, 35, 3.2),
    InjectedOutbreak("CAIRO", "CRITICAL_ER_SURGE", 4, 10, 20, 1.6),
    InjectedOutbreak("ASYUT", "ENTERIC_GI", 372, 9, 24, 2.3),
    InjectedOutbreak("SOHAG", "ENTERIC_GI", 395, 8, 22, 2.1),
    InjectedOutbreak("ASWAN", "VECTOR_FEBRILE", 440, 12, 30, 2.6),
    InjectedOutbreak("GHARBIA", "RESPIRATORY_ILI", 335, 10, 25, 1.9),
    InjectedOutbreak("MINYA", "ENTERIC_GI", 560, 9, 22, 2.2),
    InjectedOutbreak("ASYUT", "ENTERIC_GI", 610, 8, 20, 2.0),
    InjectedOutbreak("QENA", "VECTOR_FEBRILE", 470, 11, 28, 2.4),
    InjectedOutbreak("ALEXANDRIA", "RESPIRATORY_ILI", 700, 10, 24, 1.8),
)

# Bed occupancy baseline per governorate (share of monitored beds in use).
_BED_BASE_OVERRIDE = {"CAIRO": 0.79, "ASYUT": 0.78, "GIZA": 0.76, "ASWAN": 0.74}
# Current stock expressed as days of the recent average use (two are at risk).
_STOCK_DAYS = {
    "ANTIBIOTICS": 34, "ANTIPYRETICS": 41, "ORS": 12, "IV_FLUIDS": 20,
    "CARDIO": 58, "INSULIN": 27, "ANTIMALARIALS": 10,
}


@dataclass
class Dataset:
    end: date  # last day with data (yesterday)
    dates: list[date]
    counts: np.ndarray  # (G, S, D) daily signals, live signals included
    live: np.ndarray  # (G, S, D) the part of `counts` that came from MNIS itself
    beds_total: np.ndarray  # (G,)
    icu_total: np.ndarray  # (G,)
    bed_occupancy: np.ndarray  # (G, D) share 0..1
    icu_occupancy: np.ndarray  # (G, D) share 0..1
    drug_use: np.ndarray  # (K, D) national daily units
    drug_stock: np.ndarray  # (K,) units on hand today
    mode: str
    outbreaks: tuple[InjectedOutbreak, ...] = field(default_factory=tuple)
    # Real hospital capacity reported by MNIS for some governorates (replaces the synthetic value).
    live_capacity: dict[int, dict] = field(default_factory=dict)
    # Real national stock and 30-day dispensing per drug class (replaces the synthetic value).
    live_supply: dict[int, dict] = field(default_factory=dict)

    @property
    def live_total(self) -> int:
        return int(round(float(self.live.sum())))


def _seasonal(doy: np.ndarray, peak: int, amp: float) -> np.ndarray:
    return 1.0 + amp * np.cos(2 * np.pi * (doy - peak) / 365.25)


def expected_counts(dates: list[date]) -> np.ndarray:
    """Noise-free expected daily signals (G, S, D) without outbreaks."""
    doy = np.array([d.timetuple().tm_yday for d in dates], dtype=float)
    dow = np.array([_DOW_FACTOR[d.weekday()] for d in dates])
    years = np.array([(d - dates[0]).days / 365.25 for d in dates])
    trend = 1.0 + _TREND_PER_YEAR * years
    out = np.zeros((len(GOVERNORATES), len(SYNDROMES), len(dates)))
    for gi, g in enumerate(GOVERNORATES):
        scale = g.population_m * 10.0 * COVERAGE  # population in 100k units x coverage
        for si, s in enumerate(SYNDROMES):
            region = _REGION_FACTOR.get(s.key, {}).get(g.region, 1.0)
            out[gi, si] = scale * s.base_per_100k * region * _seasonal(doy, s.peak_day_of_year, s.seasonal_amp) * dow * trend
    return out


def generate(
    today: date,
    live_rows: list[dict] | None = None,
    mode: str = "blended",
    capacity_rows: list[dict] | None = None,
    supply_rows: list[dict] | None = None,
) -> Dataset:
    """Builds the dataset as known on `today` (data runs to yesterday)."""
    end = today - timedelta(days=1)
    dates = [end - timedelta(days=HISTORY_DAYS - 1 - i) for i in range(HISTORY_DAYS)]
    n_g, n_s, n_d = len(GOVERNORATES), len(SYNDROMES), len(dates)

    mean = expected_counts(dates)
    for ob in OUTBREAKS:
        gi, si = G_INDEX[ob.governorate], S_INDEX[ob.syndrome]
        for di in range(n_d):
            mean[gi, si, di] *= ob.multiplier(n_d - 1 - di)

    counts = np.zeros_like(mean)
    for di, d in enumerate(dates):
        rng = np.random.default_rng([SEED, d.toordinal()])
        lam = mean[:, :, di] * rng.gamma(_DISPERSION, 1.0 / _DISPERSION, size=(n_g, n_s))
        counts[:, :, di] = rng.poisson(lam)

    live = np.zeros_like(counts)
    if mode == "blended" and live_rows:
        index = {d: i for i, d in enumerate(dates)}
        for row in live_rows:
            try:
                di = index[date.fromisoformat(str(row["date"])[:10])]
                gi = G_INDEX[str(row["governorate"])]
                si = S_INDEX[str(row["syndrome"])]
                value = float(row["count"])
            except (KeyError, ValueError, TypeError):
                continue
            if value > 0 and math.isfinite(value):
                live[gi, si, di] += min(value, 10_000.0)
        counts = counts + live

    beds_total, icu_total, bed_occ, icu_occ = _hospital_load(dates, counts, mean)
    drug_use, drug_stock = _drug_supply(dates, counts)
    data = Dataset(end, dates, counts, live, beds_total, icu_total, bed_occ, icu_occ, drug_use, drug_stock, mode, OUTBREAKS)
    if mode == "blended":
        data.live_capacity = _live_capacity(capacity_rows or [])
        data.live_supply = _live_supply(supply_rows or [])
    return data


def _live_capacity(rows: list[dict]) -> dict[int, dict]:
    """Per governorate index: real beds/occupied/ICU from MNIS hospitals (rows with beds only)."""
    out: dict[int, dict] = {}
    for r in rows:
        gi = G_INDEX.get(str(r.get("governorate")))
        beds = int(r.get("beds") or 0)
        if gi is None or beds <= 0:
            continue
        occupied = max(0, min(int(r.get("occupied") or 0), beds))
        icu = max(0, int(r.get("icuBeds") or 0))
        icu_occ = max(0, min(int(r.get("icuOccupied") or 0), icu))
        out[gi] = {"beds": beds, "occupied": occupied, "icuBeds": icu, "icuOccupied": icu_occ}
    return out


def _live_supply(rows: list[dict]) -> dict[int, dict]:
    """Per drug-class index: real units on hand and units dispensed in the last 30 days."""
    keys = {d.key: k for k, d in enumerate(DRUG_CLASSES)}
    out: dict[int, dict] = {}
    for r in rows:
        k = keys.get(str(r.get("drugClass")))
        if k is None:
            continue
        stock = max(0, int(r.get("stockUnits") or 0))
        used = max(0, int(r.get("dispensed30d") or 0))
        out[k] = {"stockUnits": stock, "dispensed30d": used}
    return out


def _hospital_load(dates: list[date], counts: np.ndarray, mean: np.ndarray):
    n_g, _, n_d = counts.shape
    beds_total = np.array([round(g.population_m * 1000 * 1.3 * COVERAGE) for g in GOVERNORATES], dtype=float)
    icu_total = np.round(beds_total * 0.09)
    weights = np.array([0.5 if s.key in ("RESPIRATORY_ILI", "ENTERIC_GI") else 3.0 if s.key == "CRITICAL_ER_SURGE"
                        else 1.0 if s.key == "VECTOR_FEBRILE" else 1.5 if s.key == "CARDIOMETABOLIC" else 0.0
                        for s in SYNDROMES])
    baseline = expected_counts(dates)
    load = np.einsum("gsd,s->gd", counts, weights) / np.maximum(np.einsum("gsd,s->gd", baseline, weights), 1e-6)
    # Patients stay a few days: smooth the load over a week.
    kernel = np.ones(7) / 7
    smooth = np.array([np.convolve(row, kernel, mode="full")[:n_d] for row in load])
    smooth[:, :6] = load[:, :6]
    doy = np.array([d.timetuple().tm_yday for d in dates], dtype=float)
    winter = 0.04 * np.cos(2 * np.pi * (doy - 20) / 365.25)
    rng = np.random.default_rng([SEED, 7])
    base = rng.uniform(0.6, 0.72, size=n_g)
    for code, value in _BED_BASE_OVERRIDE.items():
        base[[g.code for g in GOVERNORATES].index(code)] = value
    noise = rng.normal(0, 0.012, size=(n_g, n_d))
    bed_occ = np.clip(base[:, None] * (0.72 + 0.28 * smooth) + winter[None, :] + noise, 0.3, 0.99)
    icu_occ = np.clip(bed_occ * 1.08 + rng.normal(0, 0.015, size=(n_g, n_d)), 0.3, 1.0)
    return beds_total, icu_total, bed_occ, icu_occ


def _drug_supply(dates: list[date], counts: np.ndarray):
    national = counts.sum(axis=0)  # (S, D)
    s_index = {s.key: i for i, s in enumerate(SYNDROMES)}
    rng = np.random.default_rng([SEED, 11])
    use = np.zeros((len(DRUG_CLASSES), len(dates)))
    for k, drug in enumerate(DRUG_CLASSES):
        driven = sum(w * national[s_index[key]] for key, w in drug.drivers.items())
        use[k] = drug.baseline_units * rng.normal(1.0, 0.03, size=len(dates)) + driven
    recent = use[:, -14:].mean(axis=1)
    stock = np.array([recent[k] * _STOCK_DAYS[d.key] for k, d in enumerate(DRUG_CLASSES)])
    return use, np.round(stock)
