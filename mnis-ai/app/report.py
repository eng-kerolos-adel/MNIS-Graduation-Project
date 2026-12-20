"""The weekly strategic report for the ministry.

Structured sections come straight from the engine; the executive summary is
written by the local model from those numbers (and checked the same way as Q&A
answers), with a rules-based summary when the model is unavailable.
"""

from __future__ import annotations

from .text import plain, sp
from datetime import datetime, timezone

from . import llm
from .engine.insights import Insights
from .engine.recommend import build as build_recommendations
from .qa import foreign_words, unverified_numbers

_LEVEL_AR = {"CRITICAL": "حرج", "HIGH": "مرتفع", "WATCH": "مراقبة"}

SUMMARY_SYSTEM = (
    "أنت محرر التقارير الاستراتيجية في وزارة الصحة والسكان المصرية. اكتب «ملخصًا تنفيذيًا» للتقرير الأسبوعي "
    "في فقرتين قصيرتين بالعربية الفصحى الرسمية: الأولى عن الوضع الوبائي وأخطر الإنذارات، والثانية عن جاهزية "
    "المستشفيات والإمداد الدوائي وأهم القرارات المطلوبة. استخدم الأرقام الواردة في الحقائق فقط ولا تضف أرقامًا."
)


def _summary_facts(ins: Insights, recs: list[dict]) -> list[str]:
    k = ins.kpis
    facts = [
        f"الإشارات الصحية هذا الأسبوع {k['signalsLast7d']:,} مقابل {k['signalsPrev7d']:,} ({sp(k['weekOverWeekPct'], 1)}).",
        f"الإنذارات: {k['alerts']['CRITICAL']} حرج و{k['alerts']['HIGH']} مرتفع و{k['alerts']['WATCH']} مراقبة، في {k['governoratesOnAlert']} محافظة.",
        f"إشغال الأسرة القومي {k['nationalBedOccupancyPct']}% والعناية المركزة {k['nationalIcuOccupancyPct']}%.",
    ]
    for a in ins.alerts[:3]:
        facts.append(
            f"{a['syndrome']['ar']} في {a['governorate']['ar']}: {a['observed7d']:,} حالة مقابل {a['expected7d']:,} متوقعة "
            f"({sp(a['pctAboveExpected'])})، مستوى {_LEVEL_AR[a['level']]}."
        )
    for d in [d for d in ins.supply if d["level"] in ("CRITICAL", "HIGH")][:2]:
        facts.append(f"مخزون {d['ar']} يكفي {d['daysOfCover']} يوم فقط.")
    for r in [r for r in ins.capacity if r["level"] in ("CRITICAL", "HIGH")][:2]:
        facts.append(f"إشغال مستشفيات {r['governorate']['ar']} {r['bedOccupancyPct']}%.")
    for r in recs[:3]:
        facts.append(f"قرار مطلوب ({r['timeframeAr']}): {r['titleAr']}.")
    return facts


async def weekly(ins: Insights, data_notice: dict) -> dict:
    recs = build_recommendations(ins)
    facts = _summary_facts(ins, recs)
    text = await llm.chat(SUMMARY_SYSTEM, plain("الحقائق:\n" + "\n".join(f"- {f}" for f in facts)), max_tokens=600)
    mode = "llm"
    bad = unverified_numbers(text, facts) if text else []
    if not text or len(bad) >= 3 or any(b.endswith("%") for b in bad) or foreign_words(text):
        text, mode = "\n".join(facts), "rules"
    period = ins.period()
    return {
        "titleAr": "التقرير الاستراتيجي الأسبوعي لوزارة الصحة والسكان",
        "titleEn": "Ministry of Health weekly strategic report",
        "period": period,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "executiveSummary": {"text": text, "mode": mode, "model": (await llm.status())["model"] if mode == "llm" else None},
        "kpis": ins.kpis,
        "alerts": ins.alerts[:10],
        "syndromeTrends": ins.syndrome_trends(),
        "governorateRanking": ins.governorate_ranking()[:10],
        "capacity": [r for r in ins.capacity if r["level"]][:10] or ins.capacity[:5],
        "supply": ins.supply,
        "recommendations": recs[:10],
        "modelAccuracy": ins.model_accuracy,
        "dataNotice": data_notice,
        "methodology": [
            "التوقع: انحدار توافقي متين على لوغاريتم الإشارات اليومية (اتجاه + موسمية سنوية + أيام الأسبوع) مع تصحيح قصير المدى متخامد.",
            "الإنذار المبكر: مقارنة آخر 7 أيام بخط أساس مدرَّب على البيانات حتى قبل أسبوعين، باستخدام مؤشر الانحراف (Z) وCUSUM ومعدل النمو.",
            "التوصيات: قواعد مكتوبة مسبقًا تربط كل نوع إنذار بإجراءات وجهة مسؤولة ومدة تنفيذ.",
            "الصياغة: نموذج لغوي مفتوح يعمل على خوادم الوزارة، ويتم التحقق من أن كل رقم في النص موجود في البيانات.",
        ],
    }
