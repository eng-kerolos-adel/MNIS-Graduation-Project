#!/bin/sh
# Starts the model server in the background, then the API in the foreground.
# The API answers with rules-based text until the model has finished loading.
set -e
/app/llama-server -m /models/model.gguf --host 127.0.0.1 --port 8081 \
  --ctx-size 4096 --threads "${LLM_THREADS:-4}" --alias "${LLM_MODEL}" >/tmp/llama.log 2>&1 &
exec /venv/bin/uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8080}" --workers 1
