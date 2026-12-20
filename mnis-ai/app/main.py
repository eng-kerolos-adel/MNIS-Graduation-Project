"""MNIS ministry AI service (FastAPI).

Only the MNIS backend calls this service: every /v1 route needs the shared
X-Service-Key. It holds no patient data: it receives anonymous daily counts per
governorate and syndrome, and works on synthetic national history.
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import logging
from collections import OrderedDict
from datetime import date
from typing import Literal

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from . import llm, qa, report
from .catalog import DRUG_CLASSES, SYNDROMES
from .config import settings
from .data import synthetic
from .engine import recommend
from .engine.insights import Insights
from .geo import BY_CODE, GOVERNORATES

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("mnis-ai")

app = FastAPI(title="MNIS Ministry AI", version="1.0.0", docs_url="/docs" if settings.is_dev else None, redoc_url=None)


# ---------- auth ----------
def require_key(x_service_key: str = Header(default="")) -> None:
    if not settings.service_key:
        if settings.is_dev:
            return
        raise HTTPException(503, "AI_SERVICE_KEY_NOT_CONFIGURED")
    if not hmac.compare_digest(x_service_key.encode(), settings.service_key.encode()):
        raise HTTPException(401, "INVALID_SERVICE_KEY")


# ---------- request bodies ----------
class LiveRow(BaseModel):
    date: str = Field(max_length=10)
    governorate: str = Field(max_length=32)
    syndrome: str = Field(max_length=32)
    count: float = Field(ge=0, le=10_000)


class CapacityRow(BaseModel):
    governorate: str = Field(max_length=32)
    beds: int = Field(ge=0, le=100_000)
    occupied: int = Field(ge=0, le=100_000)
    icuBeds: int = Field(default=0, ge=0, le=100_000)
    icuOccupied: int = Field(default=0, ge=0, le=100_000)


class SupplyRow(BaseModel):
    drugClass: str = Field(max_length=32)
    stockUnits: int = Field(ge=0, le=1_000_000_000)
    dispensed30d: int = Field(ge=0, le=1_000_000_000)


class Body(BaseModel):
    live: list[LiveRow] = Field(default_factory=list, max_length=20_000)
    capacity: list[CapacityRow] = Field(default_factory=list, max_length=100)
    supply: list[SupplyRow] = Field(default_factory=list, max_length=50)


class ForecastBody(Body):
    governorate: str | None = None
    syndrome: str | None = None
    horizon: int = Field(default=14, ge=7, le=28)


class AskBody(Body):
    question: str = Field(min_length=2, max_length=600)
    locale: Literal["ar", "en"] = "ar"


# ---------- cached engine ----------
_cache: OrderedDict[str, Insights] = OrderedDict()
_lock = asyncio.Lock()


def _key(today: date, body: Body) -> str:
    raw = ""
    if settings.data_mode == "blended":
        raw = json.dumps(
            {"l": [r.model_dump() for r in body.live], "c": [r.model_dump() for r in body.capacity], "s": [r.model_dump() for r in body.supply]},
            sort_keys=True,
        )
    return f"{today.isoformat()}:{settings.data_mode}:{hashlib.sha256(raw.encode()).hexdigest()[:16]}"


async def insights(body: Body) -> Insights:
    today = date.today()
    key = _key(today, body)
    async with _lock:
        if key in _cache:
            _cache.move_to_end(key)
            return _cache[key]

        def build() -> Insights:
            data = synthetic.generate(
                today,
                [r.model_dump() for r in body.live],
                settings.data_mode,
                [r.model_dump() for r in body.capacity],
                [r.model_dump() for r in body.supply],
            )
            ins = Insights(data)
            _ = ins.alerts, ins.supply, ins.capacity  # warm the expensive parts off the event loop
            return ins

        ins = await asyncio.to_thread(build)
        _cache[key] = ins
        while len(_cache) > 4:
            _cache.popitem(last=False)
        return ins


def data_notice(ins: Insights) -> dict:
    live = ins.data.live_total
    gov = len(ins.data.live_capacity)
    drugs = len(ins.data.live_supply)
    extras_ar = []
    extras_en = []
    if live:
        extras_ar.append(f"{live:,} إشارة صحية حقيقية")
        extras_en.append(f"{live:,} real health signals")
    if gov:
        extras_ar.append(f"إشغال أسرّة حقيقي في {gov} محافظة")
        extras_en.append(f"real bed occupancy in {gov} governorate(s)")
    if drugs:
        extras_ar.append(f"مخزون وصرف حقيقي لـ {drugs} فئة دوائية")
        extras_en.append(f"real stock and dispensing for {drugs} drug class(es)")
    return {
        "mode": settings.data_mode,
        "synthetic": True,
        "liveSignalsIncluded": live,
        "liveCapacityGovernorates": gov,
        "liveSupplyClasses": drugs,
        "noticeAr": "التحليل مبني على بيانات قومية تجريبية (اصطناعية) لمدة سنتين"
        + (f"، مع بيانات حقيقية من منظومة MNIS: {'، '.join(extras_ar)}." if extras_ar else "."),
        "noticeEn": "Analysis runs on two years of synthetic national data"
        + (f", with real MNIS data: {', '.join(extras_en)}." if extras_en else "."),
        "dataUntil": ins.end().isoformat(),
    }


# ---------- routes ----------
@app.get("/health")
async def health() -> dict:
    return {"ok": True, "service": "mnis-ai", "dataMode": settings.data_mode, "llm": await llm.status()}


@app.get("/v1/meta", dependencies=[Depends(require_key)])
async def meta() -> dict:
    return {
        "governorates": [{"code": g.code, "ar": g.ar, "en": g.en} for g in GOVERNORATES],
        "syndromes": [{"key": s.key, "ar": s.ar, "en": s.en} for s in SYNDROMES],
        "drugClasses": [{"key": d.key, "ar": d.ar, "en": d.en} for d in DRUG_CLASSES],
    }


@app.post("/v1/overview", dependencies=[Depends(require_key)])
async def overview(body: Body) -> dict:
    ins = await insights(body)
    recs = recommend.build(ins)
    return {
        "period": ins.period(),
        "kpis": ins.kpis,
        "alerts": ins.alerts[:8],
        "recommendations": recs[:5],
        "governorates": ins.governorate_ranking(),
        "syndromeTrends": ins.syndrome_trends(),
        "modelAccuracy": await asyncio.to_thread(lambda: ins.model_accuracy),
        "llm": await llm.status(),
        "dataNotice": data_notice(ins),
    }


@app.post("/v1/alerts", dependencies=[Depends(require_key)])
async def alerts(body: Body) -> dict:
    ins = await insights(body)
    return {"period": ins.period(), "alerts": ins.alerts, "capacity": ins.capacity, "supply": ins.supply, "dataNotice": data_notice(ins)}


@app.post("/v1/forecast", dependencies=[Depends(require_key)])
async def forecast(body: ForecastBody) -> dict:
    if body.governorate and body.governorate not in BY_CODE:
        raise HTTPException(400, "UNKNOWN_GOVERNORATE")
    if body.syndrome and body.syndrome not in {s.key for s in SYNDROMES}:
        raise HTTPException(400, "UNKNOWN_SYNDROME")
    ins = await insights(body)
    result = await asyncio.to_thread(ins.forecast_series, body.governorate, body.syndrome, body.horizon)
    return {**result, "dataNotice": data_notice(ins)}


@app.post("/v1/recommendations", dependencies=[Depends(require_key)])
async def recommendations(body: Body) -> dict:
    ins = await insights(body)
    return {"period": ins.period(), "recommendations": await asyncio.to_thread(recommend.build, ins), "dataNotice": data_notice(ins)}


@app.post("/v1/ask", dependencies=[Depends(require_key)])
async def ask(body: AskBody) -> dict:
    ins = await insights(body)
    result = await qa.answer(ins, body.question.strip(), body.locale)
    return {"question": body.question.strip(), **result, "dataNotice": data_notice(ins)}


@app.post("/v1/reports/weekly", dependencies=[Depends(require_key)])
async def weekly_report(body: Body) -> dict:
    ins = await insights(body)
    return await report.weekly(ins, data_notice(ins))
