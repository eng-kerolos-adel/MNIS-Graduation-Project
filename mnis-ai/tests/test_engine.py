from datetime import date

import numpy as np
import pytest

from app.catalog import SYNDROMES, find_syndromes, find_topics
from app.data import synthetic
from app.engine import detect, models, recommend
from app.engine.insights import Insights
from app.geo import find_governorates

TODAY = date(2026, 12, 19)


@pytest.fixture(scope="module")
def ins() -> Insights:
    return Insights(synthetic.generate(TODAY, mode="synthetic"))


def test_dataset_is_deterministic_and_shaped():
    a = synthetic.generate(TODAY, mode="synthetic")
    b = synthetic.generate(TODAY, mode="synthetic")
    assert a.counts.shape == (27, len(SYNDROMES), synthetic.HISTORY_DAYS)
    assert np.array_equal(a.counts, b.counts)
    assert a.end == date(2026, 12, 18)
    assert (a.counts >= 0).all()


def test_live_rows_are_added_and_bad_rows_ignored():
    rows = [
        {"date": "2026-12-18", "governorate": "CAIRO", "syndrome": "ENTERIC_GI", "count": 3},
        {"date": "2026-12-18", "governorate": "ATLANTIS", "syndrome": "ENTERIC_GI", "count": 9},
        {"date": "not-a-date", "governorate": "CAIRO", "syndrome": "ENTERIC_GI", "count": 9},
        {"date": "2020-01-01", "governorate": "CAIRO", "syndrome": "ENTERIC_GI", "count": 9},
    ]
    base = synthetic.generate(TODAY, mode="synthetic")
    blended = synthetic.generate(TODAY, rows, mode="blended")
    assert blended.live_total == 3
    assert blended.counts.sum() - base.counts.sum() == pytest.approx(3)
    # synthetic mode ignores live rows completely
    assert synthetic.generate(TODAY, rows, mode="synthetic").live_total == 0


def test_injected_current_outbreaks_are_detected(ins):
    ids = {a["id"]: a for a in ins.alerts}
    assert ids["ASYUT:ENTERIC_GI"]["level"] == "CRITICAL"
    assert ids["ASWAN:VECTOR_FEBRILE"]["level"] in ("CRITICAL", "HIGH")
    assert ids["DAKAHLIA:RESPIRATORY_ILI"]["level"] in ("HIGH", "CRITICAL")
    assert ids["ASYUT:ENTERIC_GI"]["onset"] is not None


def test_few_false_alarms_on_clean_series(ins):
    injected = {f"{o.governorate}:{o.syndrome}" for o in synthetic.OUTBREAKS}
    serious_false = [a for a in ins.alerts if a["id"] not in injected and a["level"] != "WATCH"]
    watch_false = [a for a in ins.alerts if a["id"] not in injected and a["level"] == "WATCH"]
    assert serious_false == []
    assert len(watch_false) <= 2  # out of 162 series


def test_no_alerts_without_outbreaks(monkeypatch):
    monkeypatch.setattr(synthetic, "OUTBREAKS", ())
    clean = Insights(synthetic.generate(TODAY, mode="synthetic"))
    assert [a for a in clean.alerts if a["level"] != "WATCH"] == []


def test_classify_rules():
    assert detect.classify(6, 10, 1.8, 200) == "CRITICAL"
    assert detect.classify(4, 3, 1.2, 50) == "HIGH"
    assert detect.classify(3.1, 1, 1.1, 20) == "WATCH"
    assert detect.classify(2.6, 1, 1.1, 20) is None
    assert detect.classify(1, 1, 1.0, 20) is None
    assert detect.classify(9, 9, 3.0, 4) is None  # tiny absolute excess
    assert detect.classify(9, 9, 3.0, 8, expected7=4) == "WATCH"  # tiny series


def test_forecast_backtest_is_accurate(ins):
    acc = ins.model_accuracy
    assert acc["accuracyPct"] >= 85
    for row in acc["bySyndrome"]:
        assert row["wape"] < 0.2


def test_forecast_series_shape(ins):
    fc = ins.forecast_series("ASYUT", "ENTERIC_GI", horizon=14)
    assert len(fc["forecast"]) == 14 and len(fc["history"]) == 56
    for p in fc["forecast"]:
        assert p["lower"] <= p["mean"] <= p["upper"]
    # a growing outbreak should not be forecast to collapse immediately
    assert fc["summary"]["nextWeekForecast"] > fc["summary"]["previousWeek"]


def test_capacity_and_supply_flags(ins):
    cap = {r["governorate"]["code"]: r for r in ins.capacity}
    assert cap["ASYUT"]["level"] in ("HIGH", "CRITICAL")
    risky = {r["key"] for r in ins.supply if r["level"] in ("HIGH", "CRITICAL")}
    assert {"ORS", "ANTIMALARIALS"} <= risky


def test_recommendations_cover_each_horizon(ins):
    recs = recommend.build(ins)
    cats = {r["category"] for r in recs}
    assert {"OUTBREAK", "SUPPLY", "CAPACITY", "STRUCTURAL"} <= cats
    assert recs[0]["priority"] == "CRITICAL"
    assert any(r["id"] == "structural:ASYUT:ENTERIC_GI" for r in recs)
    for r in recs:
        assert r["actionsAr"] and r["rationaleAr"] and r["ownerAr"] and r["timeframeAr"]


def test_model_fit_recovers_weekly_pattern():
    dates = synthetic.generate(TODAY, mode="synthetic").dates
    friday = np.array([d.weekday() == 4 for d in dates])
    y = np.where(friday, 50.0, 100.0)[:, None]
    fit = models.fit(dates, y)
    mean = models.to_counts(fit.mu(dates[-7:]), fit.sigma)[:, 0]
    fri = [m for m, d in zip(mean, dates[-7:]) if d.weekday() == 4][0]
    assert fri == pytest.approx(50, rel=0.1)


def test_arabic_parsing():
    assert [g.code for g in find_governorates("إيه الوضع في أسيوط والقاهرة؟")] == ["ASYUT", "CAIRO"]
    assert [g.code for g in find_governorates("بالاسكندرية")] == ["ALEXANDRIA"]
    assert find_governorates("قناة السويس")[0].code == "SUEZ"  # "قنا" must not match "قناة"
    assert [g.code for g in find_governorates("قناة السويس")] == ["SUEZ"]
    assert find_syndromes("في نزلات معوية كتير؟")[0].key == "ENTERIC_GI"
    assert "beds" in find_topics("نسبة إشغال الأسرة كام")
    assert "drugs" in find_topics("في نقص في الأدوية؟")


def test_real_capacity_and_stock_replace_synthetic_values():
    data = synthetic.generate(
        TODAY,
        mode="blended",
        capacity_rows=[{"governorate": "ASWAN", "beds": 40, "occupied": 39, "icuBeds": 4, "icuOccupied": 4}],
        supply_rows=[
            {"drugClass": "ORS", "stockUnits": 300, "dispensed30d": 900},
            {"drugClass": "INSULIN", "stockUnits": 50, "dispensed30d": 0},
        ],
    )
    ins = Insights(data)
    aswan = next(r for r in ins.capacity if r["governorate"]["code"] == "ASWAN")
    assert aswan["source"] == "live" and aswan["bedOccupancyPct"] == 97.5 and aswan["level"] == "CRITICAL"
    assert aswan["projected14dPct"] is None  # no trend is claimed from a single real snapshot
    ors = next(r for r in ins.supply if r["key"] == "ORS")
    assert ors["source"] == "live" and ors["daysOfCover"] == 10.0 and ors["level"] == "HIGH"
    insulin = next(r for r in ins.supply if r["key"] == "INSULIN")
    assert insulin["daysOfCover"] is None and insulin["level"] is None
    # synthetic mode ignores real rows entirely
    assert synthetic.generate(TODAY, mode="synthetic", capacity_rows=[{"governorate": "ASWAN", "beds": 40, "occupied": 1}]).live_capacity == {}
    # facts and recommendations still render with unknown values
    from app import qa
    from app.engine import recommend
    assert "None" not in "\n".join(qa.collect_facts(ins, "إيه وضع المستشفيات والأدوية في أسوان؟"))
    assert all("None" not in r["rationaleAr"] for r in recommend.build(ins))
