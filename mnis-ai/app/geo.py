"""Egyptian governorates used by the ministry AI service.

Codes, names and coordinates match mnis-api/src/common/egypt-geo.util.ts so the
backend and this service always speak about the same places. Populations are
rounded CAPMAS-style estimates (millions) and only drive the synthetic data
scale and per-capita rates.
"""

from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class Governorate:
    code: str
    en: str
    ar: str
    lat: float
    lng: float
    population_m: float
    region: str  # "metro" | "delta" | "canal" | "upper" | "frontier"


GOVERNORATES: tuple[Governorate, ...] = (
    Governorate("CAIRO", "Cairo", "القاهرة", 30.0444, 31.2357, 10.1, "metro"),
    Governorate("GIZA", "Giza", "الجيزة", 30.0131, 31.2089, 9.4, "metro"),
    Governorate("ALEXANDRIA", "Alexandria", "الإسكندرية", 31.2001, 29.9187, 5.5, "metro"),
    Governorate("QALYUBIA", "Qalyubia", "القليوبية", 30.4591, 31.1786, 6.0, "delta"),
    Governorate("SHARKIA", "Sharqia", "الشرقية", 30.5877, 31.502, 7.8, "delta"),
    Governorate("DAKAHLIA", "Dakahlia", "الدقهلية", 31.0409, 31.3785, 7.0, "delta"),
    Governorate("GHARBIA", "Gharbia", "الغربية", 30.7865, 31.0004, 5.3, "delta"),
    Governorate("MONUFIA", "Monufia", "المنوفية", 30.5503, 31.0106, 4.6, "delta"),
    Governorate("BEHEIRA", "Beheira", "البحيرة", 31.042, 30.469, 6.9, "delta"),
    Governorate("KAFR_EL_SHEIKH", "Kafr El Sheikh", "كفر الشيخ", 31.1107, 30.9388, 3.6, "delta"),
    Governorate("DAMIETTA", "Damietta", "دمياط", 31.4175, 31.8144, 1.6, "delta"),
    Governorate("PORT_SAID", "Port Said", "بورسعيد", 31.2653, 32.3019, 0.78, "canal"),
    Governorate("ISMAILIA", "Ismailia", "الإسماعيلية", 30.5965, 32.2715, 1.4, "canal"),
    Governorate("SUEZ", "Suez", "السويس", 29.9668, 32.5498, 0.77, "canal"),
    Governorate("FAYOUM", "Faiyum", "الفيوم", 29.3084, 30.8428, 4.0, "upper"),
    Governorate("BENI_SUEF", "Beni Suef", "بني سويف", 29.0661, 31.0994, 3.6, "upper"),
    Governorate("MINYA", "Minya", "المنيا", 28.0871, 30.7618, 6.1, "upper"),
    Governorate("ASYUT", "Asyut", "أسيوط", 27.1783, 31.1859, 4.9, "upper"),
    Governorate("SOHAG", "Sohag", "سوهاج", 26.5591, 31.6957, 5.6, "upper"),
    Governorate("QENA", "Qena", "قنا", 26.1551, 32.716, 3.6, "upper"),
    Governorate("LUXOR", "Luxor", "الأقصر", 25.6872, 32.6396, 1.4, "upper"),
    Governorate("ASWAN", "Aswan", "أسوان", 24.0889, 32.8998, 1.6, "upper"),
    Governorate("RED_SEA", "Red Sea", "البحر الأحمر", 27.2579, 33.8116, 0.4, "frontier"),
    Governorate("NEW_VALLEY", "New Valley", "الوادي الجديد", 25.439, 30.5586, 0.26, "frontier"),
    Governorate("MATROUH", "Matrouh", "مطروح", 31.3543, 27.2373, 0.5, "frontier"),
    Governorate("NORTH_SINAI", "North Sinai", "شمال سيناء", 31.1321, 33.8033, 0.48, "frontier"),
    Governorate("SOUTH_SINAI", "South Sinai", "جنوب سيناء", 27.9158, 34.3299, 0.11, "frontier"),
)

BY_CODE: dict[str, Governorate] = {g.code: g for g in GOVERNORATES}


def _strip_al(word: str) -> str:
    return word[2:] if word.startswith("ال") and len(word) > 3 else word


def normalize_arabic(text: str) -> str:
    """Folds the Arabic spelling variants people type (hamza forms, ta marbuta, alef maqsura)."""
    table = str.maketrans({"أ": "ا", "إ": "ا", "آ": "ا", "ة": "ه", "ى": "ي", "ـ": ""})
    return text.translate(table).lower()


# Extra spellings people use in questions ("اسيوط", "اسكندرية", "بورسعيد" ...).
_EXTRA_ALIASES: dict[str, tuple[str, ...]] = {
    "ALEXANDRIA": ("اسكندريه", "الاسكندريه", "alex"),
    "SHARKIA": ("شرقيه", "sharkia", "sharqiya"),
    "KAFR_EL_SHEIKH": ("كفر الشيخ", "kafr elsheikh"),
    "PORT_SAID": ("بور سعيد", "port said"),
    "FAYOUM": ("فيوم", "fayoum", "fayum"),
    "BENI_SUEF": ("بنى سويف", "beni suef"),
    "ASYUT": ("اسيوط", "assiut", "asyut"),
    "LUXOR": ("اقصر", "الاقصر"),
    "RED_SEA": ("البحر الاحمر", "الغردقه", "hurghada"),
    "NEW_VALLEY": ("الوادي الجديد", "الخارجه"),
    "MATROUH": ("مرسي مطروح",),
    "NORTH_SINAI": ("شمال سينا", "العريش"),
    "SOUTH_SINAI": ("جنوب سينا", "شرم الشيخ"),
}


def _name_pattern(name: str) -> re.Pattern[str]:
    # Whole word only ("قنا" must not match "قناه"), allowing the attached Arabic
    # prefixes people write: و / ب / ل / ف / ك and ال / بال / وال / لل.
    return re.compile(r"(?<!\w)(?:وال|بال|فال|كال|لل|ال|[وبلفك])?" + re.escape(name) + r"(?!\w)")


_PATTERNS: list[tuple[Governorate, list[re.Pattern[str]]]] = []
for _g in GOVERNORATES:
    _names = {normalize_arabic(_strip_al(_g.ar)), normalize_arabic(_g.ar), _g.en.lower(), _g.code.lower().replace("_", " ")}
    _names.update(normalize_arabic(_strip_al(a)) for a in _EXTRA_ALIASES.get(_g.code, ()))
    _PATTERNS.append((_g, [_name_pattern(n) for n in sorted(_names) if len(n) >= 3]))


def find_governorates(text: str) -> list[Governorate]:
    """Governorates named in free text (Arabic or English), in order of appearance."""
    norm = normalize_arabic(text)
    found: list[tuple[int, Governorate]] = []
    for g, patterns in _PATTERNS:
        positions = [m.start() for p in patterns if (m := p.search(norm))]
        if positions:
            found.append((min(positions), g))
    found.sort(key=lambda x: x[0])
    return [g for _, g in found]
