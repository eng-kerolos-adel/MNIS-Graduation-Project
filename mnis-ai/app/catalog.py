"""Syndromes, drug classes and the responsible ministry sectors.

Syndrome keys match the backend's clinical classifier
(mnis-api/src/analytics/epidemiology-engine.service.ts) so live signals from
MNIS map one-to-one onto the AI service's series.
"""

from __future__ import annotations

from dataclasses import dataclass

from .geo import normalize_arabic


@dataclass(frozen=True)
class Syndrome:
    key: str
    ar: str
    en: str
    base_per_100k: float  # mean daily surveillance signals per 100k people
    peak_day_of_year: int  # day of year the seasonal curve peaks
    seasonal_amp: float  # 0 = flat, 0.6 = strongly seasonal
    keywords: tuple[str, ...]
    owner_ar: str
    owner_en: str


SYNDROMES: tuple[Syndrome, ...] = (
    Syndrome(
        "RESPIRATORY_ILI", "التهابات الجهاز التنفسي والإنفلونزا", "Respiratory illness & influenza",
        6.0, 20, 0.55,
        ("تنفس", "انفلونزا", "برد", "كحه", "سعال", "رئوي", "صدر", "flu", "influenza", "respiratory", "ili", "cough"),
        "قطاع الطب الوقائي", "Preventive Medicine Sector",
    ),
    Syndrome(
        "ENTERIC_GI", "النزلات المعوية والتسمم الغذائي", "Gastroenteritis & food-borne illness",
        4.0, 205, 0.5,
        ("معوي", "معويه", "نزله", "نزلات", "اسهال", "تسمم", "قيء", "gastro", "diarr", "enteric", "food poisoning"),
        "قطاع الطب الوقائي", "Preventive Medicine Sector",
    ),
    Syndrome(
        "VECTOR_FEBRILE", "الحميات والأمراض المنقولة بالنواقل", "Fevers & vector-borne disease",
        1.2, 250, 0.7,
        ("حمي", "حميات", "ناموس", "ضنك", "ملاريا", "fever", "dengue", "malaria", "vector"),
        "قطاع الطب الوقائي", "Preventive Medicine Sector",
    ),
    Syndrome(
        "CARDIOMETABOLIC", "الأزمات القلبية ومضاعفات الأمراض المزمنة", "Cardiac & chronic-disease complications",
        3.0, 15, 0.15,
        ("قلب", "قلبيه", "سكر", "ضغط", "جلطه", "مزمن", "cardiac", "heart", "diabet", "stroke", "chronic"),
        "قطاع الرعاية العلاجية", "Curative Care Sector",
    ),
    Syndrome(
        "ANTIMICROBIAL_SURGE", "صرف المضادات الحيوية", "Antibiotic dispensing",
        5.0, 25, 0.35,
        ("مضاد", "مضادات", "حيوي", "antibiot", "antimicrob"),
        "الإدارة المركزية للصيدلة", "Central Administration of Pharmacy",
    ),
    Syndrome(
        "CRITICAL_ER_SURGE", "حالات الطوارئ الحرجة", "Critical emergency cases",
        1.5, 200, 0.1,
        ("طوارئ", "حرجه", "حرج", "عنايه", "حوادث", "emergency", "critical", "er ", "icu", "trauma"),
        "قطاع الطوارئ والإسعاف", "Emergency & Ambulance Sector",
    ),
)

SYNDROME_BY_KEY: dict[str, Syndrome] = {s.key: s for s in SYNDROMES}


@dataclass(frozen=True)
class DrugClass:
    key: str
    ar: str
    en: str
    # Daily national consumption units per daily signal of each syndrome.
    drivers: dict[str, float]
    baseline_units: float  # daily consumption that does not depend on the syndromes


DRUG_CLASSES: tuple[DrugClass, ...] = (
    DrugClass("ANTIBIOTICS", "المضادات الحيوية", "Antibiotics", {"ANTIMICROBIAL_SURGE": 9.0, "RESPIRATORY_ILI": 2.0, "ENTERIC_GI": 1.5}, 4000),
    DrugClass("ANTIPYRETICS", "خافضات الحرارة والمسكنات", "Antipyretics & analgesics", {"RESPIRATORY_ILI": 6.0, "VECTOR_FEBRILE": 8.0}, 9000),
    DrugClass("ORS", "محاليل الإرواء الفموية", "Oral rehydration salts", {"ENTERIC_GI": 10.0}, 1500),
    DrugClass("IV_FLUIDS", "المحاليل الوريدية", "IV fluids", {"ENTERIC_GI": 3.0, "CRITICAL_ER_SURGE": 6.0, "VECTOR_FEBRILE": 2.0}, 2500),
    DrugClass("CARDIO", "أدوية القلب والضغط", "Cardiovascular drugs", {"CARDIOMETABOLIC": 5.0}, 12000),
    DrugClass("INSULIN", "الأنسولين", "Insulin", {"CARDIOMETABOLIC": 1.5}, 6000),
    DrugClass("ANTIMALARIALS", "مضادات الملاريا والطفيليات", "Antimalarials & antiparasitics", {"VECTOR_FEBRILE": 3.0}, 150),
)

DRUG_BY_KEY: dict[str, DrugClass] = {d.key: d for d in DRUG_CLASSES}

_TOPIC_WORDS: dict[str, tuple[str, ...]] = {
    "beds": ("سرير", "اسره", "اسرة", "اشغال", "عنايه", "مستشفي", "مستشفيات", "bed", "icu", "occupancy", "capacity"),
    "drugs": ("دواء", "ادويه", "مخزون", "نقص", "صيدل", "امداد", "drug", "stock", "supply", "medicine", "shortage"),
    "forecast": ("توقع", "توقعات", "الجاي", "القادم", "القادمه", "هيحصل", "مستقبل", "forecast", "predict", "next week", "coming"),
    "alerts": ("انذار", "تفشي", "وباء", "بؤره", "خطر", "تحذير", "alert", "outbreak", "warning", "hotspot", "risk"),
    "actions": ("توصيه", "توصيات", "نعمل ايه", "اعمل ايه", "الاجراء", "اجراءات", "قرار", "خطه", "recommend", "action", "should", "plan"),
    "report": ("تقرير", "ملخص", "الاسبوع", "اسبوعي", "report", "summary", "weekly"),
}


def find_syndromes(text: str) -> list[Syndrome]:
    norm = normalize_arabic(text)
    return [s for s in SYNDROMES if any(normalize_arabic(k) in norm for k in s.keywords)]


def find_topics(text: str) -> set[str]:
    norm = normalize_arabic(text)
    return {topic for topic, words in _TOPIC_WORDS.items() if any(normalize_arabic(w) in norm for w in words)}
