"""Strategic recommendations: rules that turn findings into actions.

Every recommendation carries its evidence (the numbers that triggered it), the
responsible sector and a time frame, so a decision-maker can see *why* it was
made. Three horizons: immediate (outbreaks, stock-outs), operational (bed
capacity) and structural (recurring outbreaks, chronic pressure).
"""

from __future__ import annotations

from ..text import dt, sp
from ..catalog import SYNDROMES
from ..geo import GOVERNORATES
from .insights import N_S, Insights

PRIORITY_ORDER = {"CRITICAL": 3, "HIGH": 2, "MEDIUM": 1}

_OUTBREAK_ACTIONS: dict[str, tuple[list[str], list[str]]] = {
    "ENTERIC_GI": (
        ["سحب عينات من مياه الشرب وشبكات الصرف وفحصها فورًا",
         "حملات تفتيش على سلامة الغذاء في المطاعم والأسواق ومحلات الألبان",
         "توفير محاليل الإرواء الفموية في كل الوحدات الصحية بالمحافظة",
         "توعية مجتمعية بغسل اليدين وغلي المياه عبر الإعلام المحلي"],
        ["Sample and test drinking water and sewage networks immediately",
         "Food-safety inspections of restaurants, markets and dairy shops",
         "Stock oral rehydration salts in every health unit of the governorate",
         "Community messaging on hand-washing and boiling water"],
    ),
    "RESPIRATORY_ILI": (
        ["تفعيل الترصد الحارس وسحب مسحات لتحديد نوع الفيروس",
         "تجهيز أسرة عزل وعناية إضافية في مستشفيات الصدر والحميات",
         "حملة تطعيم ضد الإنفلونزا لكبار السن وأصحاب الأمراض المزمنة",
         "متابعة صرف المضادات الحيوية لمنع الاستخدام غير المبرر"],
        ["Activate sentinel surveillance and swab to type the virus",
         "Prepare extra isolation and ICU beds in chest and fever hospitals",
         "Influenza vaccination drive for the elderly and chronically ill",
         "Monitor antibiotic dispensing to prevent unjustified use"],
    ),
    "VECTOR_FEBRILE": (
        ["حملات مكافحة نواقل: رش المبيدات وردم البرك والمياه الراكدة",
         "فحص معملي للحالات المشتبهة (حمى الضنك والملاريا) خلال 24 ساعة",
         "توفير خافضات الحرارة ومضادات الملاريا في مستشفيات الحميات",
         "تتبع حالات السفر والقادمين من المناطق الموبوءة"],
        ["Vector-control campaign: spraying and draining standing water",
         "Lab-test suspected cases (dengue, malaria) within 24 hours",
         "Stock antipyretics and antimalarials in fever hospitals",
         "Trace travel history of cases from endemic areas"],
    ),
    "CARDIOMETABOLIC": (
        ["مراجعة توافر أدوية الضغط والسكر والقلب في الوحدات والصيدليات",
         "رفع جاهزية وحدات القسطرة والعناية القلبية",
         "متابعة مرضى الأمراض المزمنة المسجلين وتذكيرهم بمواعيد الأدوية"],
        ["Review availability of blood-pressure, diabetes and cardiac drugs",
         "Raise readiness of cath labs and coronary care units",
         "Follow up registered chronic patients and remind them of refills"],
    ),
    "ANTIMICROBIAL_SURGE": (
        ["مراجعة أنماط وصف المضادات الحيوية لدى الأطباء الأعلى صرفًا",
         "تفعيل برنامج ترشيد استخدام المضادات الحيوية في المستشفيات",
         "التأكد من عدم صرف المضادات الحيوية بدون روشتة في الصيدليات"],
        ["Review prescribing patterns of the highest-prescribing doctors",
         "Enforce the antimicrobial stewardship programme in hospitals",
         "Check pharmacies do not dispense antibiotics without prescription"],
    ),
    "CRITICAL_ER_SURGE": (
        ["رفع جاهزية أقسام الطوارئ وتفعيل خطة الطوارئ بالمستشفيات",
         "تنسيق توزيع سيارات الإسعاف على المستشفيات الأقل ضغطًا",
         "تأجيل العمليات غير العاجلة لإتاحة أسرة العناية"],
        ["Raise emergency-department readiness and activate hospital surge plans",
         "Coordinate ambulance routing to less-loaded hospitals",
         "Postpone elective surgery to free critical-care beds"],
    ),
}


def build(ins: Insights) -> list[dict]:
    recs: list[dict] = []

    # 1) Outbreak alerts (immediate).
    for a in ins.alerts:
        if a["level"] == "WATCH":
            continue
        key = a["syndrome"]["key"]
        actions_ar, actions_en = _OUTBREAK_ACTIONS[key]
        g = a["governorate"]
        recs.append({
            "id": f"outbreak:{a['id']}",
            "priority": "CRITICAL" if a["level"] == "CRITICAL" else "HIGH",
            "category": "OUTBREAK",
            "horizon": "IMMEDIATE",
            "target": g["code"],
            "titleAr": f"احتواء ارتفاع {a['syndrome']['ar']} في {g['ar']}",
            "titleEn": f"Contain the rise in {a['syndrome']['en']} in {g['en']}",
            "rationaleAr": (
                f"سُجلت {a['observed7d']} حالة خلال 7 أيام مقابل {a['expected7d']} متوقعة "
                f"({sp(a['pctAboveExpected'])}، مؤشر الانحراف {a['zScore']})"
                + (f"، وبدأ الارتفاع تقريبًا في {dt(a['onset'])}" if a["onset"] else "")
                + (f"، والزيادة الأسبوعية {a['weekOverWeekPct']:.0f}%" if a["weekOverWeekPct"] > 0 else "")
                + "."
            ),
            "rationaleEn": (
                f"{a['observed7d']} cases in 7 days vs {a['expected7d']} expected "
                f"({sp(a['pctAboveExpected'])}, z = {a['zScore']})"
                + (f", rise began around {dt(a['onset'])}" if a["onset"] else "")
                + "."
            ),
            "actionsAr": actions_ar,
            "actionsEn": actions_en,
            "ownerAr": a["ownerAr"],
            "ownerEn": a["ownerEn"],
            "timeframeAr": "خلال 24 ساعة" if a["level"] == "CRITICAL" else "خلال 72 ساعة",
            "timeframeEn": "Within 24 hours" if a["level"] == "CRITICAL" else "Within 72 hours",
            "evidence": {"alertId": a["id"], "zScore": a["zScore"], "excess7d": a["excess7d"]},
        })

    # 2) Medicines running out (immediate).
    for d in ins.supply:
        if d["level"] not in ("CRITICAL", "HIGH"):
            continue
        need = max(0, int(d["dailyUseForecast"] * 45 - d["stockUnits"]))
        recs.append({
            "id": f"supply:{d['key']}",
            "priority": d["level"],
            "category": "SUPPLY",
            "horizon": "IMMEDIATE",
            "target": "NATIONAL",
            "titleAr": f"توريد عاجل من {d['ar']}",
            "titleEn": f"Urgent procurement of {d['en']}",
            "rationaleAr": (
                f"المخزون الحالي يكفي {d['daysOfCover']} يوم فقط بمعدل الاستهلاك المتوقع "
                f"({d['dailyUseForecast']:,} وحدة يوميًا"
                + (f"، بزيادة {d['demandChangePct']:.0f}% عن الأسبوع الماضي" if (d["demandChangePct"] or 0) > 0 else "")
                + ")."
            ),
            "rationaleEn": f"Stock covers only {d['daysOfCover']} days at the forecast use of {d['dailyUseForecast']:,} units/day.",
            "actionsAr": [f"طلب توريد عاجل لنحو {need:,} وحدة لتغطية 45 يومًا",
                          "إعادة توزيع الأرصدة من المحافظات الأقل استهلاكًا",
                          "تفعيل الإنذار عند وصول المخزون لأقل من 14 يومًا"],
            "actionsEn": [f"Emergency order of about {need:,} units for 45 days of cover",
                          "Redistribute stock from lower-use governorates",
                          "Alert when cover drops below 14 days"],
            "ownerAr": "هيئة الشراء الموحد",
            "ownerEn": "Unified Procurement Authority",
            "timeframeAr": "خلال 48 ساعة" if d["level"] == "CRITICAL" else "خلال أسبوع",
            "timeframeEn": "Within 48 hours" if d["level"] == "CRITICAL" else "Within a week",
            "evidence": {"daysOfCover": d["daysOfCover"], "stockUnits": d["stockUnits"]},
        })

    # 3) Hospital capacity (operational).
    for r in ins.capacity:
        if r["level"] not in ("CRITICAL", "HIGH"):
            continue
        g = r["governorate"]
        recs.append({
            "id": f"capacity:{g['code']}",
            "priority": r["level"],
            "category": "CAPACITY",
            "horizon": "OPERATIONAL",
            "target": g["code"],
            "titleAr": f"تخفيف الضغط على مستشفيات {g['ar']}",
            "titleEn": f"Relieve hospital pressure in {g['en']}",
            "rationaleAr": (
                f"إشغال الأسرة {r['bedOccupancyPct']}%"
                + (f" والعناية المركزة {r['icuOccupancyPct']}%" if r["icuOccupancyPct"] is not None else "")
                + (f"، والمتوقع خلال 14 يومًا {r['projected14dPct']}%" if r["projected14dPct"] is not None else "")
                + f". المتاح الآن {r['freeBeds']} سرير."
            ),
            "rationaleEn": (
                f"Bed occupancy {r['bedOccupancyPct']}%"
                + (f", ICU {r['icuOccupancyPct']}%" if r["icuOccupancyPct"] is not None else "")
                + (f", projected {r['projected14dPct']}% in 14 days" if r["projected14dPct"] is not None else "")
                + f"; {r['freeBeds']} beds free."
            ),
            "actionsAr": ["تحويل الحالات المستقرة لمستشفيات المحافظات المجاورة عبر نظام التحويلات",
                          "تأجيل العمليات غير العاجلة مؤقتًا",
                          "فتح أسرة احتياطية وتدعيم الأطقم بنظام النوبتجيات"],
            "actionsEn": ["Refer stable patients to neighbouring governorates through MNIS referrals",
                          "Temporarily postpone elective procedures",
                          "Open reserve beds and reinforce staff rotas"],
            "ownerAr": "قطاع الرعاية العلاجية",
            "ownerEn": "Curative Care Sector",
            "timeframeAr": "خلال أسبوع",
            "timeframeEn": "Within a week",
            "evidence": {"bedOccupancyPct": r["bedOccupancyPct"], "projected14dPct": r["projected14dPct"]},
        })

    # 4) Structural: series with repeated outbreaks over the past two years.
    episodes = ins.past_episodes
    for j in sorted(range(len(episodes)), key=lambda j: -episodes[j]):
        if episodes[j] < 2:
            break
        g, s = GOVERNORATES[j // N_S], SYNDROMES[j % N_S]
        recs.append({
            "id": f"structural:{g.code}:{s.key}",
            "priority": "MEDIUM",
            "category": "STRUCTURAL",
            "horizon": "STRATEGIC",
            "target": g.code,
            "titleAr": f"معالجة جذرية لتكرار {s.ar} في {g.ar}",
            "titleEn": f"Root-cause programme for recurring {s.en} in {g.en}",
            "rationaleAr": f"رُصدت {int(episodes[j])} موجات ارتفاع غير طبيعية في آخر سنتين، ما يشير لسبب بيئي أو خدمي متكرر.",
            "rationaleEn": f"{int(episodes[j])} abnormal waves in the last two years suggest a recurring environmental or service cause.",
            "actionsAr": ["دراسة ميدانية للأسباب (المياه، الصرف، الغذاء، النواقل)",
                          "إدراج المحافظة في خطة الاستثمار الوقائي للعام القادم",
                          "رفع المخزون الاحتياطي من الأدوية المرتبطة قبل الموسم"],
            "actionsEn": ["Field study of causes (water, sanitation, food, vectors)",
                          "Include the governorate in next year's preventive investment plan",
                          "Raise related medicine buffers before the season"],
            "ownerAr": s.owner_ar,
            "ownerEn": s.owner_en,
            "timeframeAr": "خلال 3 شهور",
            "timeframeEn": "Within 3 months",
            "evidence": {"pastEpisodes": int(episodes[j])},
        })
        if sum(1 for r in recs if r["category"] == "STRUCTURAL") >= 4:
            break

    recs.sort(key=lambda r: PRIORITY_ORDER[r["priority"]], reverse=True)
    return recs
