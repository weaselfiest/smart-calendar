"""Конфигурация приложения. Значения читаются из переменных окружения / файла .env."""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # --- общие ---
    app_name: str = "Deadliner API"
    debug: bool = True

    # --- база данных ---
    database_url: str = "sqlite:///./deadliner.db"

    # --- аутентификация ---
    secret_key: str = "change-me-in-production"  # ключ подписи JWT
    access_token_expire_minutes: int = 60 * 24 * 7  # неделя

    # --- LLM (опционально). Пусто => работает только парсер на правилах. ---
    # Любой OpenAI-совместимый API: VseGPT, ProxyAPI, OpenRouter и т.п.
    llm_api_url: str = ""        # например https://api.vsegpt.ru/v1/chat/completions
    llm_api_key: str = ""
    llm_model: str = ""          # например openai/gpt-4o-mini
    llm_timeout_seconds: float = 10.0


settings = Settings()
