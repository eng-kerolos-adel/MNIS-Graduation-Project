# mnis-ai — Ministry AI service

A separate Python (FastAPI) service that gives the Ministry of Health its own AI, with **no external AI API**:

| Feature | How it works |
|---|---|
| Early warning | For every governorate × disease group, the last 7 days are compared with a baseline trained on history up to two weeks ago (7-day z-score, CUSUM, growth). Rules turn this into WATCH / HIGH / CRITICAL. |
| Forecasts | Robust harmonic regression on log daily signals (trend + yearly seasonality + weekday), with outbreak days down-weighted, plus a damped short-term correction. Accuracy is back-tested on the last 28 days. |
| Recommendations | Written rules map each finding (outbreak, medicine stock-out, bed pressure, recurring outbreaks) to actions, the responsible sector and a deadline, with the numbers that triggered it. |
| Arabic Q&A | The question is parsed (governorates, disease groups, topics), matching facts are collected, and a local open model (Qwen2.5 3B) answers from those facts only. Every number in its answer is checked against the facts; otherwise a rules-based answer is returned. |
| Weekly report | Structured sections from the engine and an executive summary written by the local model (same checks). |

**Data.** Two years of synthetic national data (27 governorates, 6 disease groups, beds, 7 medicine classes) with
seasonality and injected outbreaks. The backend adds anonymous daily counts from MNIS (date × governorate × disease
group, never patient data). The UI always says the data is synthetic.

**Security.** Only the MNIS backend calls it, with the shared `X-Service-Key`; in production the key is required.

## Run locally

```powershell
cd mnis-ai
py -3.12 -m venv .venv
.venv\Scripts\pip install -r requirements-dev.txt
.venv\Scripts\python -m uvicorn app.main:app --port 8090
```

Local model (optional, uses the GPU if there is one): install Ollama, then `ollama pull qwen2.5:3b`.
Without it, answers are rules-based. Backend: set `AI_SERVICE_URL=http://127.0.0.1:8090` in `mnis-api`.

## Tests

```powershell
.venv\Scripts\python -m pytest
```

## Deploy

`Dockerfile` builds one container with the API and a llama.cpp model server (model baked in at build time).
