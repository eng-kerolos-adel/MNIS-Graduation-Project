"""Settings read from the environment (see .env.example)."""

from __future__ import annotations

import os
from dataclasses import dataclass


def _load_dotenv() -> None:
    path = os.path.join(os.path.dirname(os.path.dirname(__file__)), ".env")
    if not os.path.exists(path):
        return
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_dotenv()


@dataclass(frozen=True)
class Settings:
    env: str = os.getenv("AI_ENV", "development")
    service_key: str = os.getenv("AI_SERVICE_KEY", "")
    data_mode: str = os.getenv("DATA_MODE", "blended")  # synthetic | blended
    llm_provider: str = os.getenv("LLM_PROVIDER", "ollama")  # ollama | openai | off
    llm_url: str = os.getenv("LLM_URL", "http://127.0.0.1:11434")
    llm_model: str = os.getenv("LLM_MODEL", "qwen2.5:3b")
    llm_timeout: float = float(os.getenv("LLM_TIMEOUT_SECONDS", "90"))
    llm_disable_thinking: bool = os.getenv("LLM_DISABLE_THINKING", "false").lower() == "true"

    @property
    def is_dev(self) -> bool:
        return self.env == "development"


settings = Settings()
