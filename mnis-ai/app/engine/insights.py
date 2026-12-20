"""Turns the dataset into the ministry's picture: alerts, capacity, supply, forecasts.

`Insights` is built once per (day, live-data) pair and cached by the API layer;
every property is computed lazily and memoised.
"""

from __future__ import annotations

from datetime import date
from functools import cached_property

import numpy as np

from ..catalog import DRUG_CLASSES, SYNDROMES
from ..data.synthetic import Dataset
from ..geo import GOVERNORATES
from . import detect, models

N_G, N_S = len(GOVERNORATES), len(SYNDROMES)


def _r(x: float, nd: int = 1) -> float:
    return float(round(float(x), nd))


class Insights:
    def __init__(self, data: Dataset):
        self.data = data

    # ---------- series helpers ----------
    @cached_property
    def matrix(self) -> np.ndarray:
        """(D, G*S) with column = g*N_S + s."""
        return self.data.counts.reshape(N_G * N_S, -1).T

    def series(self, governorate: str | None, syndrome: str | None) -> np.ndarray:
        c = self.data.counts
        if governorate:
            c = c[[g.code for g in GOVERNORATES].index(governorate)][None]
        if syndrome:
            c = c[:, [s.key for s in SYNDROMES].index(syndrome)][:, None]
        return c.sum(axis=(0, 1))

    # ---------- early warning ----------
    @cached_property
    def signals(self) -> list[detect.SeriesSignal]:
        return detect.scan(self.data.dates, self.matrix)

    @cached_property
    def alerts(self) -> list[dict]:
        out = []
        for sig in self.signals:
            if not sig.level:
                continue
            g, s = GOVERNORATES[sig.index // N_S], SYNDROMES[sig.index % N_S]
            out.append({
                "id": f"{g.code}:{s.key}",
                "kind": "OUTBREAK",
                "level": sig.level,
                "governorate": {"code": g.code, "ar": g.ar, "en": g.en, "lat": g.lat, "lng": g.lng},
                "syndrome": {"key": s.key, "ar": s.ar, "en": s.en},
                "observed7d": int(round(sig.observed7)),
                "expected7d": int(round(sig.expected7)),
                "excess7d": int(round(sig.excess7)),
                "pctAboveExpected": _r((sig.ratio - 1) * 100, 0),
                "zScore": _r(sig.z7, 1),
                "cusum": _r(sig.cusum, 1),
                "weekOverWeekPct": _r(sig.growth_pct, 0),
                "onset": sig.onset.isoformat() if sig.onset else None,
                "score": _r(sig.score, 1),
                "ownerAr": s.owner_ar,
                "ownerEn": s.owner_en,
            })
        out.sort(key=lambda a: (detect.LEVEL_ORDER[a["level"]], a["score"]), reverse=True)
        return out

    @cached_property
    def past_episodes(self) -> np.ndarray:
        """(G*S,) past outbreak-like episodes, excluding the last 30 days."""
        return detect.historical_episodes(self.data.dates[:-30], self.matrix[:-30])

    # ---------- capacity ----------
    @cached_property
    def capacity(self) -> list[dict]:
        d = self.data
        rows = []
        for gi, g in enumerate(GOVERNORATES):
            live = d.live_capacity.get(gi)
            if live:
                # Real MNIS hospitals: today's snapshot only, so no trend or projection is claimed.
                beds, icu_beds = live["beds"], live["icuBeds"]
                occ_now = live["occupied"] / beds
                icu_now = live["icuOccupied"] / icu_beds if icu_beds else None
                trend, projected, source = None, None, "live"
            else:
                beds, icu_beds = int(d.beds_total[gi]), int(d.icu_total[gi])
                occ = d.bed_occupancy[gi]
                slope = np.polyfit(np.arange(14), occ[-14:], 1)[0]
                occ_now = float(occ[-1])
                icu_now = float(d.icu_occupancy[gi, -1])
                trend = (occ[-1] - occ[-15]) * 100
                projected = float(np.clip(occ[-1] + slope * 14 * 0.6, 0, 1))
                source = "synthetic"
            level = None
            proj = projected if projected is not None else occ_now
            icu_v = icu_now if icu_now is not None else 0.0
            if occ_now >= 0.92 or icu_v >= 0.97 or proj >= 0.97:
                level = "CRITICAL"
            elif occ_now >= 0.85 or icu_v >= 0.92 or proj >= 0.9:
                level = "HIGH"
            elif occ_now >= 0.8:
                level = "WATCH"
            rows.append({
                "governorate": {"code": g.code, "ar": g.ar, "en": g.en},
                "beds": beds,
                "icuBeds": icu_beds,
                "bedOccupancyPct": _r(occ_now * 100),
                "icuOccupancyPct": _r(icu_now * 100) if icu_now is not None else None,
                "trend14dPctPoints": _r(trend) if trend is not None else None,
                "projected14dPct": _r(projected * 100) if projected is not None else None,
                "freeBeds": int(round(beds * (1 - occ_now))),
                "level": level,
                "source": source,
            })
        rows.sort(key=lambda r: r["bedOccupancyPct"], reverse=True)
        return rows

    @cached_property
    def national_capacity(self) -> dict:
        rows = self.capacity
        beds = sum(r["beds"] for r in rows)
        occupied = sum(r["beds"] - r["freeBeds"] for r in rows)
        icu_rows = [r for r in rows if r["icuOccupancyPct"] is not None and r["icuBeds"]]
        icu_beds = sum(r["icuBeds"] for r in icu_rows)
        icu_occ = sum(r["icuBeds"] * r["icuOccupancyPct"] / 100 for r in icu_rows)
        return {
            "beds": int(beds),
            "bedOccupancyPct": _r(occupied / beds * 100 if beds else 0),
            "icuOccupancyPct": _r(icu_occ / icu_beds * 100 if icu_beds else 0),
            "liveGovernorates": sum(1 for r in rows if r["source"] == "live"),
        }

    # ---------- supply ----------
    @cached_property
    def national_forecast(self) -> models.Forecast:
        """14-day forecast of national signals per syndrome (columns = syndromes)."""
        y = self.data.counts.sum(axis=0).T  # (D, S)
        model = models.fit(self.data.dates, y)
        return models.forecast(model, self.data.dates, y, 14)

    @cached_property
    def supply(self) -> list[dict]:
        d = self.data
        fc = self.national_forecast.mean  # (14, S)
        s_index = {s.key: i for i, s in enumerate(SYNDROMES)}
        rows = []
        for k, drug in enumerate(DRUG_CLASSES):
            live = d.live_supply.get(k)
            if live:
                # Real MNIS stock; consumption is what pharmacies actually dispensed in 30 days.
                stock = live["stockUnits"]
                recent = live["dispensed30d"] / 30
                daily = recent
                cover = stock / daily if daily > 0 else None
                change, source = None, "live"
            else:
                future_use = drug.baseline_units + sum(w * fc[:, s_index[key]] for key, w in drug.drivers.items())
                daily = float(np.mean(future_use))
                recent = float(d.drug_use[k, -7:].mean())
                stock = float(d.drug_stock[k])
                cover = stock / daily if daily > 0 else None
                change = (daily - recent) / recent * 100 if recent else 0
                source = "synthetic"
            level = None
            if cover is not None:
                level = "CRITICAL" if cover < 7 else "HIGH" if cover < 14 else "WATCH" if cover < 21 else None
            rows.append({
                "key": drug.key, "ar": drug.ar, "en": drug.en,
                "stockUnits": int(stock),
                "dailyUseRecent": int(round(recent)),
                "dailyUseForecast": int(round(daily)),
                "demandChangePct": _r(change, 0) if change is not None else None,
                "daysOfCover": _r(cover, 1) if cover is not None else None,
                "level": level,
                "source": source,
            })
        rows.sort(key=lambda r: (r["daysOfCover"] is None, r["daysOfCover"] or 0))
        return rows

    # ---------- forecasts for the UI ----------
    def forecast_series(self, governorate: str | None, syndrome: str | None, horizon: int = 14, history: int = 56) -> dict:
        y = self.series(governorate, syndrome)[:, None]
        dates = self.data.dates
        model = models.fit(dates, y)
        fc = models.forecast(model, dates, y, horizon)
        fitted = models.to_counts(model.mu(dates[-history:]), model.sigma)[:, 0]
        accuracy = models.backtest(dates, y, holdout=28)
        hist_vals = y[-history:, 0]
        prev_week = float(y[-14:-7, 0].sum())
        next_week = float(fc.mean[:7, 0].sum())
        last_week = float(y[-7:, 0].sum())
        return {
            "governorate": governorate,
            "syndrome": syndrome,
            "history": [
                {"date": d.isoformat(), "actual": int(v), "expected": _r(e)}
                for d, v, e in zip(dates[-history:], hist_vals, fitted)
            ],
            "forecast": [
                {"date": d.isoformat(), "mean": _r(m), "lower": _r(lo), "upper": _r(hi)}
                for d, m, lo, hi in zip(fc.dates, fc.mean[:, 0], fc.lower[:, 0], fc.upper[:, 0])
            ],
            "summary": {
                "lastWeek": int(last_week),
                "previousWeek": int(prev_week),
                "nextWeekForecast": int(round(next_week)),
                "nextWeekChangePct": _r((next_week - last_week) / last_week * 100 if last_week else 0, 0),
            },
            "accuracy": {k: (_r(v, 3) if isinstance(v, float) else v) for k, v in accuracy.items()},
        }

    @cached_property
    def model_accuracy(self) -> dict:
        """Back-test of the national series per syndrome (last 28 days held out)."""
        y = self.data.counts.sum(axis=0).T
        per = []
        for si, s in enumerate(SYNDROMES):
            r = models.backtest(self.data.dates, y[:, si : si + 1])
            per.append({"syndrome": s.key, "ar": s.ar, "en": s.en, "wape": _r(r["wape"], 3), "intervalCoverage": _r(r["intervalCoverage"], 2)})
        mean_wape = float(np.mean([p["wape"] for p in per]))
        return {"holdoutDays": 28, "meanWape": _r(mean_wape, 3), "accuracyPct": _r((1 - mean_wape) * 100, 1), "bySyndrome": per}

    # ---------- headline numbers ----------
    @cached_property
    def kpis(self) -> dict:
        c = self.data.counts
        last7 = float(c[:, :, -7:].sum())
        prev7 = float(c[:, :, -14:-7].sum())
        by_level = {lvl: sum(1 for a in self.alerts if a["level"] == lvl) for lvl in ("CRITICAL", "HIGH", "WATCH")}
        return {
            "signalsLast7d": int(last7),
            "signalsPrev7d": int(prev7),
            "weekOverWeekPct": _r((last7 - prev7) / prev7 * 100 if prev7 else 0, 1),
            "alerts": by_level,
            "governoratesOnAlert": len({a["governorate"]["code"] for a in self.alerts if a["level"] in ("CRITICAL", "HIGH")}),
            "capacityHotspots": sum(1 for r in self.capacity if r["level"] in ("CRITICAL", "HIGH")),
            "drugsAtRisk": sum(1 for r in self.supply if r["level"] in ("CRITICAL", "HIGH")),
            **{f"national{k[0].upper()}{k[1:]}": v for k, v in self.national_capacity.items()},
        }

    def syndrome_trends(self) -> list[dict]:
        c = self.data.counts.sum(axis=0)  # (S, D)
        out = []
        for si, s in enumerate(SYNDROMES):
            last, prev = float(c[si, -7:].sum()), float(c[si, -14:-7].sum())
            year_ago = float(c[si, -371:-364].sum()) if c.shape[1] >= 371 else 0.0
            nxt = float(self.national_forecast.mean[:7, si].sum())
            out.append({
                "key": s.key, "ar": s.ar, "en": s.en,
                "lastWeek": int(last), "previousWeek": int(prev), "sameWeekLastYear": int(year_ago),
                "weekOverWeekPct": _r((last - prev) / prev * 100 if prev else 0, 0),
                "yearOverYearPct": _r((last - year_ago) / year_ago * 100 if year_ago else 0, 0),
                "nextWeekForecast": int(round(nxt)),
            })
        return out

    def governorate_ranking(self) -> list[dict]:
        rows = []
        by_gov: dict[str, list[dict]] = {}
        for a in self.alerts:
            by_gov.setdefault(a["governorate"]["code"], []).append(a)
        cap = {r["governorate"]["code"]: r for r in self.capacity}
        for gi, g in enumerate(GOVERNORATES):
            alerts = by_gov.get(g.code, [])
            risk = min(100.0, sum(a["score"] for a in alerts) * 0.6 + max(0.0, cap[g.code]["bedOccupancyPct"] - 70) * 1.2)
            per100k = float(self.data.counts[gi, :, -7:].sum()) / (g.population_m * 10 * 0.25)
            rows.append({
                "code": g.code, "ar": g.ar, "en": g.en, "lat": g.lat, "lng": g.lng,
                "riskIndex": _r(risk, 0),
                "alerts": len(alerts),
                "topAlert": alerts[0]["syndrome"]["ar"] if alerts else None,
                "signalsPer100kWeek": _r(per100k, 1),
                "bedOccupancyPct": cap[g.code]["bedOccupancyPct"],
            })
        rows.sort(key=lambda r: r["riskIndex"], reverse=True)
        return rows

    def period(self) -> dict:
        d = self.data.dates
        return {"from": d[-7].isoformat(), "to": d[-1].isoformat()}

    def end(self) -> date:
        return self.data.end
