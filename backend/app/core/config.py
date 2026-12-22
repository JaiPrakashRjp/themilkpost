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

    # Outgoing email, for the codes sent at sign-up and for "forgot password". Any SMTP service works (Gmail with an
    # app password, Brevo, Resend, Amazon SES...). Without a host, development just writes the code in the log and
    # production refuses to send, so a missing setting is never silent.
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from: str = ""  # e.g. MILKpost <no-reply@jpworks.in>; defaults to smtp_user
    smtp_security: str = "starttls"  # starttls (port 587), ssl (port 465) or none

    # Frontend origins allowed to call the API directly.
    cors_origins: list[str] = ["http://localhost:3000"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
