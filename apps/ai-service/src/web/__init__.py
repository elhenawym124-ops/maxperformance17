"""Platform-wide web access primitives.

One place for the whole platform: URL safety, domain policy, extraction and
fetching. Tools (`web_fetch`) and pipeline stages (link evidence) both call
`src.web.core.fetch_page` — no per-agent logic anywhere.
"""

from src.web.core import fetch_page
from src.web.obscura import is_obscura_enabled
from src.web.policy import WebPolicy, load_web_policy
from src.web.safety import FetchBlockedError

__all__ = ["FetchBlockedError", "WebPolicy", "fetch_page", "is_obscura_enabled", "load_web_policy"]
