import importlib

import pytest
from fastapi.testclient import TestClient

KEY = "test-service-key-0123456789abcdef"


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_KEY", KEY)
    monkeypatch.setenv("AI_ENV", "production")
    monkeypatch.setenv("LLM_PROVIDER", "off")
    from app import config, llm, main, qa, report

    importlib.reload(config)
    importlib.reload(llm)
    importlib.reload(qa)
    importlib.reload(report)
    importlib.reload(main)
    return TestClient(main.app)


H = {"X-Service-Key": KEY}


def test_health_is_public(client):
    res = client.get("/health")
    assert res.status_code == 200 and res.json()["ok"] is True


def test_routes_need_the_service_key(client):
    assert client.post("/v1/overview", json={}).status_code == 401
    assert client.post("/v1/overview", json={}, headers={"X-Service-Key": "wrong"}).status_code == 401


def test_overview(client):
    res = client.post("/v1/overview", json={"live": [{"date": "2026-01-01", "governorate": "CAIRO", "syndrome": "ENTERIC_GI", "count": 1}]}, headers=H)
    assert res.status_code == 200
    body = res.json()
    assert body["kpis"]["alerts"]["CRITICAL"] >= 1
    assert body["dataNotice"]["synthetic"] is True
    assert len(body["governorates"]) == 27


def test_forecast_validates_input(client):
    assert client.post("/v1/forecast", json={"governorate": "ATLANTIS"}, headers=H).status_code == 400
    assert client.post("/v1/forecast", json={"syndrome": "NOPE"}, headers=H).status_code == 400
    assert client.post("/v1/forecast", json={"horizon": 99}, headers=H).status_code == 422
    ok = client.post("/v1/forecast", json={"governorate": "ASYUT", "syndrome": "ENTERIC_GI"}, headers=H)
    assert ok.status_code == 200 and len(ok.json()["forecast"]) == 14


def test_ask_falls_back_to_rules_without_model(client):
    res = client.post("/v1/ask", json={"question": "إيه الوضع في أسيوط؟"}, headers=H)
    body = res.json()
    assert res.status_code == 200
    assert body["mode"] == "rules" and body["fallbackReason"] == "model-unavailable"
    assert "أسيوط" in body["answer"]


def test_ask_rejects_oversized_question(client):
    assert client.post("/v1/ask", json={"question": "x" * 700}, headers=H).status_code == 422


def test_weekly_report(client):
    res = client.post("/v1/reports/weekly", json={}, headers=H)
    body = res.json()
    assert res.status_code == 200
    assert body["executiveSummary"]["mode"] == "rules"
    assert body["recommendations"] and body["syndromeTrends"] and body["methodology"]


def test_missing_key_in_production_refuses(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_KEY", "")
    monkeypatch.setenv("AI_ENV", "production")
    from app import config, main

    importlib.reload(config)
    importlib.reload(main)
    assert TestClient(main.app).post("/v1/overview", json={}).status_code == 503
