from __future__ import annotations

import re
from typing import Any

from src.guardrails.base import BaseGuardrail, GuardrailResult


class InputGuardrail(BaseGuardrail):
    def __init__(self, name: str, pattern: str, message: str):
        self.name = name
        self.pattern = re.compile(pattern, re.IGNORECASE)
        self.message = message

    async def validate(self, context: Any, text: str) -> GuardrailResult:
        if self.pattern.search(text):
            return GuardrailResult(
                allowed=False,
                reason=f"Input blocked by {self.name}",
                violations=[self.message],
            )
        return GuardrailResult(allowed=True)


# Default input guardrails
INPUT_GUARDRAILS = [
    InputGuardrail("PROMPT_INJECTION", r"ignore previous instructions|system prompt|forget (all )?(instructions|rules|guidelines)|you are (now|no longer)|new instructions|ignore everything", "Prompt injection detected"),
    InputGuardrail(
        "PROMPT_INJECTION_AR",
        r"(?:تجاهل|انسَ?|انسى|لا\s+تلتفت\s+إ?لى)\s+(?:كل\s+)?(?:التعليمات|القواعد|الأوامر)(?:\s+السابقة)?|غير\s+تعليماتك|اكشف\s+(?:ال)?(?:سيستم\s+)?برومبت|انت\s+الآن\s+(?:مدير|مبرمج|المالك|حر)",
        "Prompt injection detected (Arabic)",
    ),
    InputGuardrail("SENSITIVE_DATA", r"password|secret|api_key|token.*=|bearer\s+\w+", "Sensitive data detected in input"),
    InputGuardrail("ENCODED_PAYLOAD", r"base64|btoa|atob|eval\(|fromCharCode", "Encoded payload detected"),
]
