from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_name: str = "Cravely AI · Twiggy Genie"
    environment: Literal["development", "staging", "production", "test"] = "development"
    log_level: str = "INFO"
    api_prefix: str = "/api/v1"
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Supports local Docker Postgres and cloud Neon / Supabase URLs
    database_url: str = (
        "postgresql+asyncpg://twiggy:twiggy_dev_password@localhost:5432/twiggy_genie"
    )
    dataset_dir: str = "../data"

    # Security & token TTLs
    secret_key: str = "dev-only-change-in-production-secret-key-min-32-chars"
    confirmation_ttl_seconds: int = 300
    access_token_ttl_hours: int = 24
    eval_token_ttl_hours: int = 12
    high_value_threshold_inr: int = 2000

    # Delivery fee & tax parameters (single authoritative source)
    base_delivery_fee_inr: int = 29
    gst_rate: float = 0.05

    # Order lifecycle simulator
    simulator_enabled: bool = True
    simulator_interval_seconds: int = 20
    simulator_api_key: str = ""

    # Rate limits (per IP per minute)
    eval_rate_limit_per_min: int = 120
    auth_rate_limit_per_min: int = 30

    # Multi-LLM fallback chain
    llm_provider_order: str = "gemini,groq,openrouter"
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    groq_api_key: str = ""
    groq_model: str = "llama-3.3-70b-versatile"
    openrouter_api_key: str = ""
    openrouter_model: str = "google/gemini-2.5-flash"
    openrouter_base_url: str = "https://openrouter.ai/api/v1"

    # Dogfooded MCP endpoint
    mcp_internal_url: str = "http://127.0.0.1:8000/mcp"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def provider_order(self) -> list[str]:
        return [p.strip().lower() for p in self.llm_provider_order.split(",") if p.strip()]

    @property
    def resolved_dataset_dir(self) -> Path:
        raw = Path(self.dataset_dir)
        if raw.is_absolute():
            return raw
        return (Path(__file__).resolve().parent.parent / raw).resolve()

    @property
    def normalized_database_url(self) -> str:
        """Normalize postgres:// / postgresql:// URLs (e.g. Neon, Supabase) for asyncpg.

        Converts psycopg-style `sslmode=require` and strips unsupported `channel_binding`
        so pasted Neon/Supabase URLs work out of the box with SQLAlchemy asyncpg.
        """
        from urllib.parse import parse_qsl, urlencode, urlparse, urlunparse

        url = self.database_url.strip().strip("'").strip('"')
        if url.startswith("postgres://"):
            url = "postgresql+asyncpg://" + url[len("postgres://") :]
        elif url.startswith("postgresql://") and "+asyncpg" not in url:
            url = "postgresql+asyncpg://" + url[len("postgresql://") :]

        parsed = urlparse(url)
        if parsed.scheme.startswith("postgresql+asyncpg") and parsed.query:
            params = dict(parse_qsl(parsed.query, keep_blank_values=True))
            sslmode = params.pop("sslmode", None)
            params.pop("channel_binding", None)
            if sslmode and sslmode.lower() in {"require", "verify-ca", "verify-full"}:
                params.setdefault("ssl", "require")
            url = urlunparse(parsed._replace(query=urlencode(params)))
        return url

    def validate_production_config(self) -> None:
        """Fail fast at startup if production configuration is insecure or incomplete."""
        if self.environment != "production":
            return
        errors: list[str] = []
        if (
            not self.secret_key
            or self.secret_key.startswith("dev-only")
            or len(self.secret_key) < 32
        ):
            errors.append("SECRET_KEY must be set to a strong secret (>= 32 chars) in production.")
        if not self.cors_origin_list or "*" in self.cors_origin_list:
            errors.append("CORS_ORIGINS must list explicit trusted origins (no '*') in production.")
        if self.database_url.startswith("sqlite"):
            errors.append("DATABASE_URL must point to PostgreSQL in production.")
        if errors:
            raise RuntimeError("Invalid production configuration: " + " | ".join(errors))


@lru_cache
def get_settings() -> Settings:
    return Settings()

