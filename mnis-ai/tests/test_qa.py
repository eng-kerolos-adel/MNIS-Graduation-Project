import asyncio
from datetime import date

import pytest

from app import qa
from app.data import synthetic
from app.engine.insights import Insights


@pytest.fixture(scope="module")
def ins() -> Insights:
    return Insights(synthetic.generate(date(2026, 12, 19), mode="synthetic"))


def test_facts_follow_the_question(ins):
    facts = qa.collect_facts(ins, "إيه الوضع في أسيوط؟")
    joined = "\n".join(facts)
    assert "أسيوط" in joined and "النزلات المعوية" in joined
    assert "مستشفيات أسيوط" in joined  # beds for the named governorate
    drugs = "\n".join(qa.collect_facts(ins, "في نقص في الأدوية؟"))
    assert "محاليل الإرواء" in drugs


def test_unverified_numbers():
    facts = ["سجلت 488 حالة مقابل 273 متوقعة (+79%)، الإشغال 85.4%"]
    assert qa.unverified_numbers("سجلت 488 حالة والإشغال 85%", facts) == []
    assert qa.unverified_numbers("سجلت ٤٨٨ حالة", facts) == []  # Arabic-Indic digits
    assert qa.unverified_numbers("سجلت 9123 حالة و777 وفاة", facts) == ["777", "9123"]


def test_model_answer_used_when_grounded(ins, monkeypatch):
    async def fake_chat(system, user, **_):
        return "ارتفاع النزلات المعوية في أسيوط يحتاج تدخلًا عاجلًا."

    async def fake_status():
        return {"model": "fake", "available": True}

    monkeypatch.setattr(qa.llm, "chat", fake_chat)
    monkeypatch.setattr(qa.llm, "status", fake_status)
    res = asyncio.run(qa.answer(ins, "إيه الوضع في أسيوط؟"))
    assert res["mode"] == "llm" and res["model"] == "fake"


def test_model_answer_rejected_when_it_invents_numbers(ins, monkeypatch):
    async def fake_chat(system, user, **_):
        return "سجلت 98765 حالة و43210 وفاة و55555 إصابة."

    async def fake_status():
        return {"model": "fake", "available": True}

    monkeypatch.setattr(qa.llm, "chat", fake_chat)
    monkeypatch.setattr(qa.llm, "status", fake_status)
    res = asyncio.run(qa.answer(ins, "إيه الوضع في أسيوط؟"))
    assert res["mode"] == "rules" and res["fallbackReason"] == "model-invented-numbers"


def test_drug_facts_state_the_conclusion(ins):
    facts = qa.collect_facts(ins, "في نقص في الأدوية؟")
    assert any(f.startswith("الخلاصة: يوجد خطر نقص وشيك") for f in facts)
    assert qa.key_findings(ins, "في نقص في الأدوية؟")  # at least one medicine must be named


def test_answer_that_misses_the_key_finding_is_rejected(ins, monkeypatch):
    async def fake_chat(system, user, **_):
        return "لا يوجد نقص في الأدوية حاليًا والمخزون يكفي."

    async def fake_status():
        return {"model": "fake", "available": True}

    monkeypatch.setattr(qa.llm, "chat", fake_chat)
    monkeypatch.setattr(qa.llm, "status", fake_status)
    res = asyncio.run(qa.answer(ins, "في نقص في الأدوية؟"))
    assert res["mode"] == "rules" and res["fallbackReason"] == "model-missed-key-finding"


def test_mentions_is_loose_but_real():
    assert qa._mentions("هناك خطر في مضادات الملاريا", "مضادات الملاريا والطفيليات")
    assert not qa._mentions("كل شيء طبيعي", "مضادات الملاريا والطفيليات")


def test_percentages_must_come_from_the_facts():
    facts = ["الإشغال 85.4% والتغير +79%"]
    assert qa.unverified_numbers("الإشغال 85% والتغير 79%", facts) == []
    assert qa.unverified_numbers("أقل بمقدار 9%", facts) == ["9%"]
    assert qa.unverified_numbers("خلال 7 أيام", facts) == []


def test_foreign_words_in_arabic_answers():
    assert qa.foreign_words("الزيادة مقارنة بال semaine الماضية") == ["semaine"]
    assert qa.foreign_words("منظومة MNIS وأسرة ICU") == []
