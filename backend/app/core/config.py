from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_name: str = "MILKpost"
    # "production" on the main server. In production the demo accounts can never be created.
    app_env: str = "development"
    database_url: str = "postgresql+psycopg://postgres:postgres@localhost:5432/milkman"

    # Signs login tokens. No default on purpose: the app refuses to issue tokens until it is set.
    jwt_secret: str = ""
    jwt_algorithm: str = "HS256"
    access_token_hours: int = 720  # 30 days; the app renews it every time it opens (POST /auth/refresh)

    # Uploaded packet pictures live here and are served under /media.
    storage_dir: str = "storage"

    # Places each active daily supply's order when that day's ordering closes. Switch off to run it by hand.
    daily_supply_enabled: bool = True

    # Frontend origins allowed to call the API directly.
    cors_origins: list[str] = ["http://localhost:3000"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
