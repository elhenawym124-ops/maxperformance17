"""Antibot, Cloudflare challenge, and login-wall detection for web & competitor scraping.

Inspired by Agent-Reach (`web.py:_is_antibot_page` and `public_web.py:_readable`).
Prevents agents from mistaking a Cloudflare challenge, CAPTCHA screen, or login-only
shell for an empty competitor store or valid product page, and surfaces a clean
Read-Only Desktop Browser handoff hint instead of hallucinating missing prices.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

_SCAN_CHARS = 5_000

_CF_CHALLENGE_MARKERS = (
    "title: just a moment...",
    "<title>just a moment...</title>",
    "## performing security verification",
    "checking if the site connection is secure",
    "verify you are human by completing the action below",
    "enable javascript and cookies to continue",
    "attention required! | cloudflare",
    "/cdn-cgi/challenge-platform/",
    "cf-browser-verification",
    "ddos-guard",
    "pardon our interruption",
)

_CAPTCHA_MARKERS = (
    "requiring captcha",
    "g-recaptcha",
    "hcaptcha",
    "cf-turnstile",
    "prove your humanity",
    "are you a robot",
    "not a robot",
    "تحقق أمني",
    "أثبت أنك إنسان",
)

_LOGIN_TITLE_RE = re.compile(
    r"^(?:log\s*in|sign\s*in|join\s+(?:now|linkedin|facebook|instagram)|"
    r"تسجيل\s+الدخول|دخول|just\s+a\s+moment|attention\s+required|"
    r"access\s+denied|security\s+verification)(?:\s*[-|·:].*)?$",
    re.IGNORECASE,
)

_LOGIN_BODY_ONLY_RE = re.compile(
    r"^(?:(?:please\s+)?(?:log\s*in|sign\s*in)(?:\s+to\s+continue)?[.!?\s]*|"
    r"(?:يرجى\s+)?تسجيل\s+الدخول(?:\s+للمتابعة)?[.!؟\s]*)+$",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class AntibotDetection:
    blocked: bool
    kind: str = ""  # "cloudflare" | "captcha" | "login_wall" | ""
    reason: str = ""
    fallback_action: str = ""
    arabic_hint: str = ""


def detect_antibot_or_login_wall(
    title: str = "",
    content: str = "",
    raw_html: str = "",
) -> AntibotDetection:
    """Detect high-confidence Cloudflare, CAPTCHA, or login-only wall pages.

    Conservative by design: normal articles or stores that merely contain a "Log in"
    nav button are NEVER flagged.
    """
    clean_title = " ".join(str(title or "").split()).strip()
    clean_content = " ".join(str(content or "").split()).strip()
    sample = f"{clean_title}\n{clean_content[:_SCAN_CHARS]}\n{str(raw_html or '')[:_SCAN_CHARS]}".casefold()

    # 1. Cloudflare / JS security challenge (only when extracted readable content is short or explicitly a challenge)
    short_readable = len(clean_content) < 900
    cf_hits = sum(1 for marker in _CF_CHALLENGE_MARKERS if marker in sample)
    if (cf_hits >= 1 and short_readable) or (
        "attention required! | cloudflare" in sample
        and ("ray id" in sample or "/cdn-cgi/challenge-platform/" in sample)
    ):
        return AntibotDetection(
            blocked=True,
            kind="cloudflare",
            reason="Cloudflare or JS anti-bot challenge blocked server fetch.",
            fallback_action="local_desktop_browser_readonly",
            arabic_hint=(
                "الموقع محمي بحاجز Cloudflare أو تحقق أمني منع السيرفر من قراءته. "
                "لا تخمّن الأسعار أو المنتجات؛ افتح الرابط في المتصفح المدمج بتطبيق MaxP Agent Studio بوضع القراءة فقط."
            ),
        )

    # 2. Captcha gate
    jina_captcha = "warning:" in sample and "requiring captcha" in sample
    captcha_hit = any(marker in sample for marker in _CAPTCHA_MARKERS)
    if jina_captcha or (captcha_hit and short_readable):
        return AntibotDetection(
            blocked=True,
            kind="captcha",
            reason="CAPTCHA verification wall prevented automated reading.",
            fallback_action="local_desktop_browser_readonly",
            arabic_hint=(
                "الصفحة تطلب تحقق CAPTCHA ولا يمكن للسيرفر تجاوزها. "
                "افتح الصفحة في المتصفح المدمج على جهازك لقراءتها بوضع القراءة فقط."
            ),
        )

    # 3. Login-only shell (empty or title-only login screen)
    if clean_title and _LOGIN_TITLE_RE.fullmatch(clean_title) and len(clean_content) < 350:
        return AntibotDetection(
            blocked=True,
            kind="login_wall",
            reason="Page returned a login-only wall instead of public content.",
            fallback_action="local_desktop_browser_readonly",
            arabic_hint=(
                "الصفحة تتطلب تسجيل دخول للعرض العام. استخدم المتصفح المدمج على جهاز التاجر بوضع القراءة فقط "
                "أو الأداة الرسمية للمنصة بدل افتراض أن الصفحة فارغة."
            ),
        )

    if clean_content and len(clean_content) < 220 and _LOGIN_BODY_ONLY_RE.fullmatch(clean_content):
        return AntibotDetection(
            blocked=True,
            kind="login_wall",
            reason="Page body contains only a login prompt.",
            fallback_action="local_desktop_browser_readonly",
            arabic_hint=(
                "المحتوى المسترجع هو شاشة تسجيل دخول فقط. افتح الصفحة في المتصفح المدمج بوضع القراءة فقط."
            ),
        )

    return AntibotDetection(blocked=False)
