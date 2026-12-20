# MNIS ministry AI service: FastAPI + a local open model served by llama.cpp, in one container.
# Runs on Cloud Run (or any container host). No external AI API is called at runtime: the model
# file is baked into the image at build time.
#
#   docker build -t mnis-ai mnis-ai
#   docker run -p 8080:8080 -e AI_SERVICE_KEY=... mnis-ai

# Base: the official llama.cpp server image (its binaries need this image's system libraries).
FROM ghcr.io/ggml-org/llama.cpp:server

# uv installs a standalone Python 3.12, so the service runs on the exact versions it is tested with.
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
# llama.cpp keeps its shared libraries next to the binary in /app.
ENV LD_LIBRARY_PATH=/app

# Qwen2.5 3B Instruct (Apache-2.0), 4-bit: good Arabic for its size, runs on CPU.
ARG MODEL_URL=https://huggingface.co/Qwen/Qwen2.5-3B-Instruct-GGUF/resolve/main/qwen2.5-3b-instruct-q4_k_m.gguf
ARG MODEL_NAME=qwen2.5-3b-instruct

RUN apt-get update \
 && apt-get install -y --no-install-recommends curl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

RUN mkdir -p /models && curl -fL --retry 3 -o /models/model.gguf "$MODEL_URL"

WORKDIR /srv
COPY requirements.txt .
ENV UV_PYTHON_INSTALL_DIR=/opt/python
RUN uv venv --python 3.12 /venv && uv pip install --no-cache --python /venv/bin/python -r requirements.txt
COPY app ./app

ENV AI_ENV=production \
    DATA_MODE=blended \
    LLM_PROVIDER=openai \
    LLM_URL=http://127.0.0.1:8081 \
    LLM_MODEL=${MODEL_NAME} \
    LLM_TIMEOUT_SECONDS=40 \
    PORT=8080

COPY start.sh /start.sh
RUN chmod +x /start.sh && /app/llama-server --version
EXPOSE 8080
ENTRYPOINT ["/start.sh"]
