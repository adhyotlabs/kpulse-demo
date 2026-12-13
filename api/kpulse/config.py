from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Everything comes from the environment (kpulse.env on the server)."""
    model_config = SettingsConfigDict(env_prefix="KPULSE_", env_file=".env", extra="ignore")

    env: str = "prod"  # "dev" allows KPULSE_DEV_USER (laptop only)
    dev_user: str = ""
    database_url: str = "sqlite:///kpulse.db"
    oidc_issuer: str = "https://sso.kpal.adhyotlabs.in/realms/kpal"
    oidc_internal_url: str = ""
    oidc_client_id: str = "kpulse"
    plane_url: str = "https://plane.kpal.adhyotlabs.in"  # the API address; prod sets the internal one
    plane_public_url: str = "https://plane.kpal.adhyotlabs.in"  # for links a browser opens
    # pages that load comment-mode.js call this API from their own origin: any *.kpal.adhyotlabs.in, never another site
    cors_origin_regex: str = r"https://([a-z0-9-]+\.)?kpal\.adhyotlabs\.in"
    plane_api_key: str = ""
    plane_workspace: str = "kpal"
    gitea_url: str = "https://gitea.kpal.adhyotlabs.in"  # the API address; prod sets the internal one
    gitea_public_url: str = "https://gitea.kpal.adhyotlabs.in"  # for links a browser opens
    gitea_token: str = ""
    outline_url: str = "https://wiki.kpal.adhyotlabs.in"  # the wiki (Outline): release docs hold each initiative's Spec, Design and Penpot links
    outline_token: str = ""
    mattermost_url: str = "https://chat.kpal.adhyotlabs.in"
    mattermost_public_url: str = "https://chat.kpal.adhyotlabs.in"  # for links; mattermost_url may be the internal address
    mattermost_bot_token: str = ""
    kbot_token: str = ""  # the kbot chat user's token; both written by ./provision.sh kbot
    kbot_webhook_token: str = ""  # Mattermost's outgoing webhook for @kbot; unset = /api/kbot refuses everything
    content_dir: Path = Path("../../../workshop/content")
    staff_json: Path = Path("../../../tools/stack/staff.json")
    cast_json: Path = Path("../../../season/characters.json")
    demo_today: str = ""  # the public demo pins "today" (YYYY-MM-DD) so its 30-day windows never empty out
    day0: str = ""  # the lab's day 0 (KPAL_DAY0); content dates are written against 2026-12-07
    anthropic_api_key: str | None = None
    agent_usage_path: str = ""  # the run-initiative job usage file (JSON lines); unset = no widget data
    ai_monthly_usd: float = 50
    ai_daily_per_person: int = 40
    personas_json: Path = Path("../../../tools/stack/agents/personas.json")  # who the characters are
    character_tokens: dict[str, str] = {}  # chat token per non-admin character; ./provision.sh characters
    character_webhook_tokens: list[str] = []  # the outgoing webhooks that carry their names
    ui_dir: Path | None = None  # the built UI (in the image); unset in dev, where vite serves it
    run_worker: bool = False  # run the data-source worker as a thread in the API process


settings = Settings()
