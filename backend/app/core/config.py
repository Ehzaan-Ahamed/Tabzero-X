from functools import lru_cache
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    app_env: str = "development"
    app_name: str = "TABZERO X"
    api_v1_prefix: str = "/api/v1"
    secret_key: str = "dev-only-insecure-change-me-in-production-tabzero-x-0000"
    access_token_expire_minutes: int = 1440
    credentials_encryption_key: str = ""
    database_url: str = "sqlite:///./tabzero_x.db"
    redis_url: str = ""
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"
    rate_limit_requests_per_minute: int = 240
    enable_dev_seed: bool = False

    @property
    def cors_origin_list(self) -> List[str]:
        origins = [o.strip() for o in self.cors_origins.split(",") if o.strip()]
        return origins

    @property
    def is_sqlite(self) -> bool:
        return self.database_url.startswith("sqlite")


@lru_cache
def get_settings() -> Settings:
    return Settings()
