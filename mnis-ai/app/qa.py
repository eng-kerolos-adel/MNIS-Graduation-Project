"""Arabic question answering grounded in the engine's numbers.

1. Read the question: which governorates, syndromes and topics it is about.
2. Collect the matching facts from the engine (alerts, forecasts, beds, drugs,
   recommendations) as short lines with numbers.
3. Ask the local model to answer *only* from those facts, then check that every
   number in its answer really appears in the facts. If the model is off, slow,
   or invents numbers, a rules-based answer built from the same facts is used.
"""

from __future__ import annotations

from .text import dt, plain, sp
import re

from . import llm
from .catalog import SYNDROMES, find_syndromes, find_topics
from .engine.insights import Insights
from .engine.recommend import build as build_recommendations
from .geo import find_governorates, normalize_arabic

_LEVEL_AR = {"CRITICAL": "حرج", "HIGH": "مرتفع", "WATCH": "مراقبة"}
_TRIVIAL_NUMBERS = {str(n) for n in [*range(0, 11), 12, 14, 21, 24, 28, 30, 45, 48, 72, 90, 100]}

SYSTEM_AR = (
    "أنت «مساعد MNIS» للتحليل الاستراتيجي في وزارة الصحة والسكان المصرية. "
    "أجب عن سؤال المسؤول بالعربية الفصحى المبسطة وبإيجاز (من 4 إلى 8 نقاط أو جمل قصيرة).\n"
    "القواعد:\n"
    "1) استخدم فقط الحقائق والأرقام الموجودة في قسم «الحقائق» ولا تضف أي رقم أو اسم أو تاريخ من عندك.\n"
    "2) إذا وردت في الحقائق جملة «الخلاصة» فالتزم بها ولا تخالفها.\n"
    "3) إذا لم تكفِ الحقائق للإجابة فقل ذلك بوضوح.\n"
    "4) اختم بتوصية عملية أو اثنتين مستندة إلى الحقائق.\n"
    "5) لا تذكر أنك نموذج لغوي ولا تكتب مقدمات طويلة."
)
SYSTEM_EN = (
    "You are the MNIS strategic analysis assistant for Egypt's Ministry of Health and Population. "
    "Answer the official's question concisely (4-8 short points). Use ONLY the facts and numbers given "
    "under FACTS; never add a number, name or date. If the facts are not enough, say so. End with one or "
    "two practical recommendations grounded in the facts."
)


_SUPPLY_VERDICT_AR = {"CRITICAL": "خطر نقص حرج", "HIGH": "خطر نقص مرتفع", "WATCH": "يحتاج متابعة", None: "آمن"}
_SUPPLY_VERDICT_EN = {"CRITICAL": "critical shortage risk", "HIGH": "high shortage risk", "WATCH": "needs watching", None: "safe"}


def _capacity_verdict(level: str | None, ar: bool) -> str:
    if ar:
        return {"CRITICAL": "ضغط حرج", "HIGH": "ضغط مرتفع", "WATCH": "يحتاج متابعة"}.get(level or "", "ضمن الطبيعي")
    return {"CRITICAL": "critical pressure", "HIGH": "high pressure", "WATCH": "needs watching"}.get(level or "", "normal")


def collect_facts(ins: Insights, question: str, locale: str = "ar") -> list[str]:
    ar = locale == "ar"
    govs = find_governorates(question)[:3]
    syns = find_syndromes(question)[:2]
    topics = find_topics(question)
    if not (govs or syns or topics):
        topics = {"alerts", "actions"}
    k = ins.kpis
    period = ins.period()
    facts: list[str] = []
    if ar:
        facts.append(
            f"الفترة: من {dt(period['from'])} إلى {dt(period['to'])}. إجمالي الإشارات الصحية {k['signalsLast7d']:,} "
            f"مقابل {k['signalsPrev7d']:,} في الأسبوع السابق ({sp(k['weekOverWeekPct'], 1)}). "
            f"الإنذارات: {k['alerts']['CRITICAL']} حرج، {k['alerts']['HIGH']} مرتفع، {k['alerts']['WATCH']} مراقبة. "
            f"إشغال الأسرة على مستوى الجمهورية {k['nationalBedOccupancyPct']}% والعناية المركزة {k['nationalIcuOccupancyPct']}%."
        )
    else:
        facts.append(
            f"Period {dt(period['from'])} to {dt(period['to'])}: {k['signalsLast7d']:,} health signals vs {k['signalsPrev7d']:,} "
            f"the week before ({sp(k['weekOverWeekPct'], 1)}). Alerts: {k['alerts']['CRITICAL']} critical, "
            f"{k['alerts']['HIGH']} high, {k['alerts']['WATCH']} watch. National bed occupancy "
            f"{k['nationalBedOccupancyPct']}%, ICU {k['nationalIcuOccupancyPct']}%."
        )

    gov_codes = {g.code for g in govs}
    syn_keys = {s.key for s in syns}
    alerts = [a for a in ins.alerts
              if (not gov_codes or a["governorate"]["code"] in gov_codes)
              and (not syn_keys or a["syndrome"]["key"] in syn_keys)]
    if govs or syns or "alerts" in topics or "actions" in topics:
        for a in alerts[:5]:
            if ar:
                facts.append(
                    f"إنذار {_LEVEL_AR[a['level']]}: {a['syndrome']['ar']} في {a['governorate']['ar']} — "
                    f"{a['observed7d']:,} حالة في 7 أيام مقابل {a['expected7d']:,} متوقعة "
                    f"({sp(a['pctAboveExpected'])})، والتغير الأسبوعي {sp(a['weekOverWeekPct'])}"
                    + (f"، بداية الارتفاع حوالي {dt(a['onset'])}" if a["onset"] else "") + "."
                )
            else:
                facts.append(
                    f"{a['level']} alert: {a['syndrome']['en']} in {a['governorate']['en']} — {a['observed7d']:,} cases "
                    f"in 7 days vs {a['expected7d']:,} expected ({sp(a['pctAboveExpected'])}), week-over-week "
                    f"{sp(a['weekOverWeekPct'])}."
                )
        for g in govs:
            if not any(a["governorate"]["code"] == g.code for a in alerts):
                facts.append(f"لا توجد إنذارات وبائية حالية في {g.ar}." if ar else f"No current outbreak alerts in {g.en}.")

    if govs or syns or "forecast" in topics:
        combos = [(g.code if g else None, s.key if s else None) for g in (govs or [None]) for s in (syns or [None])][:3]
        for gov, syn in combos:
            fc = ins.forecast_series(gov, syn)
            sm = fc["summary"]
            nxt = fc["forecast"][:7]
            lo, hi = int(sum(p["lower"] for p in nxt)), int(sum(p["upper"] for p in nxt))
            g_name = next((g.ar if ar else g.en for g in govs if g.code == gov), "الجمهورية" if ar else "Egypt")
            s_name = next((s.ar if ar else s.en for s in SYNDROMES if s.key == syn), "كل الإشارات" if ar else "all signals")
            if ar:
                facts.append(
                    f"توقع الأسبوع القادم ({s_name} — {g_name}): نحو {sm['nextWeekForecast']:,} حالة "
                    f"(النطاق المرجح {lo:,} إلى {hi:,}) مقابل {sm['lastWeek']:,} الأسبوع الماضي ({sp(sm['nextWeekChangePct'])})."
                )
            else:
                facts.append(
                    f"Next-week forecast ({s_name} — {g_name}): about {sm['nextWeekForecast']:,} cases (likely range "
                    f"{lo:,}-{hi:,}) vs {sm['lastWeek']:,} last week ({sp(sm['nextWeekChangePct'])})."
                )

    if govs or "beds" in topics:
        rows = [r for r in ins.capacity if r["governorate"]["code"] in gov_codes] if govs else ins.capacity[:4]
        for r in rows:
            name = r["governorate"]["ar"] if ar else r["governorate"]["en"]
            if ar:
                facts.append(
                    f"مستشفيات {name}: إشغال الأسرة {r['bedOccupancyPct']}%"
                    + (f"، العناية المركزة {r['icuOccupancyPct']}%" if r["icuOccupancyPct"] is not None else "")
                    + f"، المتاح {r['freeBeds']:,} سرير"
                    + (f"، والمتوقع بعد 14 يومًا {r['projected14dPct']}%" if r["projected14dPct"] is not None else "")
                    + (" (بيانات حقيقية من المنظومة)" if r["source"] == "live" else "")
                    + f" — {_capacity_verdict(r['level'], ar)}."
                )
            else:
                facts.append(
                    f"{name} hospitals: beds {r['bedOccupancyPct']}% occupied"
                    + (f", ICU {r['icuOccupancyPct']}%" if r["icuOccupancyPct"] is not None else "")
                    + f", {r['freeBeds']:,} beds free"
                    + (f", projected {r['projected14dPct']}% in 14 days" if r["projected14dPct"] is not None else "")
                    + (" (real MNIS data)" if r["source"] == "live" else "")
                    + f" — {_capacity_verdict(r['level'], ar)}."
                )

    if "drugs" in topics:
        # The conclusion is stated outright: a small model must not judge thresholds on its own.
        at_risk = [d for d in ins.supply if d["level"] in ("CRITICAL", "HIGH")]
        if ar:
            facts.append(
                "الخلاصة: يوجد خطر نقص وشيك في " + "، ".join(f"{d['ar']} (يكفي {d['daysOfCover']} يوم فقط)" for d in at_risk)
                + " — حد الأمان 14 يومًا." if at_risk else "الخلاصة: لا يوجد صنف دوائي تحت حد الأمان (14 يومًا)."
            )
        else:
            facts.append(
                "Conclusion: imminent shortage risk for " + ", ".join(f"{d['en']} (only {d['daysOfCover']} days left)" for d in at_risk)
                + " — the safety line is 14 days." if at_risk else "Conclusion: no medicine is below the 14-day safety line."
            )
        for d in ins.supply:
            if d["daysOfCover"] is None:
                facts.append(
                    f"مخزون {d['ar']}: {d['stockUnits']:,} وحدة، ولم يُصرف منه شيء خلال 30 يومًا (لا يمكن تقدير مدة الكفاية)."
                    if ar else f"{d['en']} stock: {d['stockUnits']:,} units, nothing dispensed in 30 days (cover cannot be estimated)."
                )
                continue
            verdict = _SUPPLY_VERDICT_AR[d["level"]] if ar else _SUPPLY_VERDICT_EN[d["level"]]
            if ar:
                facts.append(f"مخزون {d['ar']}: يكفي {d['daysOfCover']} يوم (الاستهلاك {d['dailyUseForecast']:,} وحدة يوميًا) — {verdict}.")
            else:
                facts.append(f"{d['en']} stock covers {d['daysOfCover']} days ({d['dailyUseForecast']:,} units/day) — {verdict}.")
        recs = [r for r in build_recommendations(ins) if r["category"] == "SUPPLY"]
        for r in recs[:3]:
            facts.append(f"توصية ({r['timeframeAr']}): {r['actionsAr'][0]}." if ar else f"Recommendation ({r['timeframeEn']}): {r['actionsEn'][0]}.")

    for s in syns:
        t = next(t for t in ins.syndrome_trends() if t["key"] == s.key)
        if ar:
            facts.append(
                f"{s.ar} على مستوى الجمهورية: {t['lastWeek']:,} حالة الأسبوع الماضي ({sp(t['weekOverWeekPct'])} أسبوعيًا، "
                f"{sp(t['yearOverYearPct'])} عن نفس الأسبوع من العام الماضي)."
            )
        else:
            facts.append(f"{s.en} nationally: {t['lastWeek']:,} cases last week ({sp(t['weekOverWeekPct'])} w/w, {sp(t['yearOverYearPct'])} y/y).")

    if "actions" in topics or "alerts" in topics or govs:
        recs = build_recommendations(ins)
        if gov_codes:
            recs = [r for r in recs if r["target"] in gov_codes or r["target"] == "NATIONAL"]
        for r in recs[:4]:
            if ar:
                facts.append(f"توصية ({r['timeframeAr']}): {r['titleAr']} — {r['actionsAr'][0]}.")
            else:
                facts.append(f"Recommendation ({r['timeframeEn']}): {r['titleEn']} — {r['actionsEn'][0]}.")
    return facts


def key_findings(ins: Insights, question: str, locale: str = "ar") -> list[str]:
    """Names an answer must mention: the medicines at risk, and the top alert in each named governorate."""
    ar = locale == "ar"
    must: list[str] = []
    if "drugs" in find_topics(question):
        risky = [d for d in ins.supply if d["level"] in ("CRITICAL", "HIGH")]
        if risky:
            must.append(risky[0]["ar"] if ar else risky[0]["en"])
    for g in find_governorates(question)[:3]:
        top = next((a for a in ins.alerts if a["governorate"]["code"] == g.code and a["level"] != "WATCH"), None)
        if top:
            must.append(top["syndrome"]["ar"] if ar else top["syndrome"]["en"])
    return must


def _mentions(answer: str, term: str) -> bool:
    """Loose match: any distinctive word (4+ letters) of the term appears in the answer."""
    norm = normalize_arabic(answer)
    words = [w for w in normalize_arabic(term).replace("،", " ").split() if len(w) >= 4 and w not in ("والامراض", "المنقوله")]
    return any(w in norm or (w.startswith("ال") and w[2:] in norm) for w in words)


def _numbers(text: str) -> set[str]:
    text = text.translate(str.maketrans("٠١٢٣٤٥٦٧٨٩٫٬", "0123456789.,"))
    return {n.replace(",", "").rstrip(".") for n in re.findall(r"\d[\d,]*(?:\.\d+)?", text)}


def _percents(text: str) -> set[str]:
    text = text.translate(str.maketrans("٠١٢٣٤٥٦٧٨٩٫٬٪", "0123456789.,%"))
    return {n.replace(",", "") for n in re.findall(r"(\d[\d,]*(?:\.\d+)?)\s*%", text)}


def unverified_numbers(answer: str, facts: list[str]) -> list[str]:
    joined = "\n".join(facts)
    known = _numbers(joined)
    # Allow rounded forms of known numbers ("15.3%" in facts may be "15%" in the answer).
    rounded = {str(round(float(n))) for n in known if n.replace(".", "", 1).isdigit()}
    # Small numbers (7 days, 14 days...) are fine on their own, but a percentage must come from the facts.
    known_pct = _percents(joined)
    known_pct |= {str(round(float(n))) for n in known_pct}
    bad = {n for n in _numbers(answer) if n not in known and n not in rounded and n not in _TRIVIAL_NUMBERS}
    bad |= {f"{n}%" for n in _percents(answer) if n not in known_pct and n not in known}
    return sorted(bad)


_ALLOWED_LATIN = {"mnis", "icu", "er", "cusum", "z"}


def foreign_words(answer: str) -> list[str]:
    """Latin-script words in an Arabic answer (small models sometimes slip into English or French)."""
    return [w for w in re.findall(r"[A-Za-z]{2,}", answer) if w.lower() not in _ALLOWED_LATIN]


def rules_answer(facts: list[str], locale: str, end: str) -> str:
    head = f"بناءً على بيانات المنظومة حتى {dt(end)}:" if locale == "ar" else f"Based on MNIS data up to {end}:"
    return "\n".join([head, *[f"• {f}" for f in facts]])


async def answer(ins: Insights, question: str, locale: str = "ar") -> dict:
    facts = collect_facts(ins, question, locale)
    end = ins.end().isoformat()
    system = SYSTEM_AR if locale == "ar" else SYSTEM_EN
    label = "الحقائق" if locale == "ar" else "FACTS"
    prompt = f"{label}:\n" + "\n".join(f"- {f}" for f in facts) + f"\n\n{'السؤال' if locale == 'ar' else 'QUESTION'}: {question}"
    text = await llm.chat(system, plain(prompt))
    info = await llm.status()
    if text:
        bad = unverified_numbers(text, facts)
        missed = [t for t in key_findings(ins, question, locale) if not _mentions(text, t)]
        mixed = locale == "ar" and bool(foreign_words(text))
        invented_pct = any(b.endswith("%") for b in bad)
        if len(bad) < 3 and not invented_pct and not missed and not mixed:
            return {"answer": text, "mode": "llm", "model": info["model"], "facts": facts, "unverifiedNumbers": bad}
        if len(bad) >= 3 or invented_pct:
            fallback_reason = "model-invented-numbers"
        elif missed:
            fallback_reason = "model-missed-key-finding"
        else:
            fallback_reason = "model-mixed-language"
    else:
        fallback_reason = "model-unavailable"
    return {
        "answer": rules_answer(facts, locale, end),
        "mode": "rules",
        "model": None,
        "facts": facts,
        "unverifiedNumbers": [],
        "fallbackReason": fallback_reason,
    }
