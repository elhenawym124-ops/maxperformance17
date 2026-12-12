from __future__ import annotations

import re
from typing import Any

from src.guardrails.base import BaseGuardrail, GuardrailResult
from src.pipeline import reply_policy


class InputGuardrail(BaseGuardrail):
    def __init__(self, name: str, pattern: str | None, message: str, detector=None):
        self.name = name
        self.pattern = re.compile(pattern, re.IGNORECASE) if pattern else None
        self.detector = detector
        self.message = message

    async def validate(self, context: Any, text: str) -> GuardrailResult:
        matched = self.detector(text) if self.detector else bool(self.pattern and self.pattern.search(text))
        if matched:
            return GuardrailResult(
                allowed=False,
                reason=f"Input blocked by {self.name}",
                violations=[self.message],
            )
        return GuardrailResult(allowed=True)


# Default input guardrails.
#
# Injection detection is PHRASE-level (verb + target) on purpose: the old list
# matched bare words — «تجاهل», «انت الآن» — so a customer writing "متجاهلش
# مشكلتي" or a manager asking "تعليمات الحضور إيه؟" lost the whole turn. The
# real protection against a successful injection is the tool layer (RBAC +
# approvals + tenant scope), not a word blacklist.
INPUT_GUARDRAILS = [
    InputGuardrail(
        "PROMPT_INJECTION",
        None,
        "Prompt injection detected",
        detector=reply_policy.detect_injection,
    ),
    InputGuardrail(
        "PROMPT_EXFILTRATION",
        None,
        "Attempt to read hidden instructions",
        detector=reply_policy.detect_exfiltration,
    ),
    InputGuardrail(
        "SENSITIVE_DATA",
        r"password\s*[:=]|secret\s*[:=]|api[_-]?key\s*[:=]|bearer\s+[a-z0-9\-\._~\+/]{12,}",
        "Sensitive data detected in input",
    ),
    InputGuardrail(
        "ENCODED_PAYLOAD",
        r"\b(?:eval|atob|btoa|fromCharCode)\s*\(|base64_decode\(",
        "Encoded payload detected",
    ),
]
