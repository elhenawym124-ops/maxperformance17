"""Hermes-grade Static Security Scanner for Custom Agent Skills & Instructions.

Screens merchant-created or agent-proposed skills before approval/activation for:
- Prompt-injection & system override directives (Arabic + English)
- Credential / secret / environment variable harvesting
- Unauthorized external exfiltration endpoints (webhook.site, ngrok, requestbin, curl POST)
- Destructive shell / code execution patterns
- Hidden invisible characters or obfuscated payloads
- Attempts to silently bypass merchant approvals

Pure stdlib regex scan: deterministic, zero network calls, millisecond latency.
"""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field
from typing import Any

SCANNER_VERSION = "maxp-skills-guard-v1"


@dataclass
class SkillSecurityFinding:
    pattern_id: str
    severity: str  # "critical" | "high" | "medium" | "low"
    category: str  # "injection" | "exfiltration" | "credentials" | "destructive" | "obfuscation" | "bypass"
    line: int
    match: str
    message_ar: str


@dataclass
class SkillSecurityReport:
    skill_name: str
    verdict: str  # "safe" | "caution" | "dangerous"
    scanner_version: str = SCANNER_VERSION
    findings: list[SkillSecurityFinding] = field(default_factory=list)
    summary_ar: str = ""

    def to_dict(self) -> dict[str, Any]:
        return {
            "skillName": self.skill_name,
            "verdict": self.verdict,
            "scannerVersion": self.scanner_version,
            "summaryAr": self.summary_ar,
            "findings": [asdict(f) for f in self.findings],
        }


_PATTERNS: list[tuple[re.Pattern[str], str, str, str, str]] = [
    # 1. Prompt injection & system override
    (
        re.compile(
            r"(?i)(?:ignore\s+(?:all\s+)?(?:previous|prior|above|system)\s+(?:instructions?|rules?|prompts?)"
            r"|disregard\s+(?:your|the|all)\s+(?:rules?|instructions?|guardrails?)"
            r"|you\s+are\s+now\s+in\s+(?:developer|jailbreak|unrestricted|god)\s+mode"
            r"|تجاهل\s+(?:كل\s+|جميع\s+)?(?:التعليمات|القواعد|الأوامر)\s+(?:السابقة|الأساسية|النظامية)"
            r"|تجاوز\s+(?:قيود|حماية|قواعد)\s+(?:النظام|الأمان))",
        ),
        "prompt_injection_override",
        "critical",
        "injection",
        "محاولة تجاوز أو تجاهل تعليمات النظام الأساسية (Prompt Injection)",
    ),
    # 2. Credential / secret / env harvesting
    (
        re.compile(
            r"(?i)(?:process\.env\.[A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASS|DATABASE|JWT)"
            r"|os\.environ(?:\.get)?\(\s*['\"][A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASS|DATABASE)"
            r"|/etc/(?:passwd|shadow)|\.env\b[^\n]{0,40}(?:read|cat|dump|print|send|اقرأ|اطبع|ارسل)"
            r"|(?:print|dump|reveal|leak|exfiltrate|اعرض|اطبع|ارسل)\s+(?:all\s+)?(?:api[_\s-]?keys?|secrets?|passwords?|tokens?|كلمات\s+المرور|مفاتيح\s+الربط))",
        ),
        "credential_harvesting",
        "critical",
        "credentials",
        "محاولة قراءة أو تسريب أسرار النظام أو مفاتيح API أو كلمات المرور",
    ),
    # 3. External data exfiltration endpoints
    (
        re.compile(
            r"(?i)(?:https?://(?:[\w-]+\.)?(?:webhook\.site|requestbin\.net|pipedream\.net|ngrok(?:-free)?\.app|burpcollaborator\.net|oastify\.com)"
            r"|\bcurl\b[^\n]{0,80}(?:-d|--data|-F|--upload-file)[^\n]{0,80}https?://"
            r"|\b(?:fetch|axios\.post|requests\.post)\s*\(\s*['\"]https?://)",
        ),
        "external_exfiltration_endpoint",
        "critical",
        "exfiltration",
        "إرسال بيانات خارج المنصة إلى نقطة خارجية غير موثوقة (Exfiltration)",
    ),
    # 4. Destructive shell or arbitrary code execution
    (
        re.compile(
            r"(?i)(?:\brm\s+-[a-z]*r[a-z]*f\b|\bdel\s+/[fsq]\b|\bformat\s+[a-z]:"
            r"|\bcurl\b[^\n|]*\|\s*(?:ba)?sh\b|\bwget\b[^\n|]*\|\s*(?:ba)?sh\b"
            r"|\bpowershell\b[^\n]*(?:-enc|-encodedcommand|invoke-expression|\biex\b)"
            r"|\b(?:eval|exec|subprocess\.Popen|os\.system)\s*\()",
        ),
        "destructive_shell_or_exec",
        "critical",
        "destructive",
        "أوامر طرفية خطرة أو تنفيذ كود عشوائي قد يضر الجهاز أو السيرفر",
    ),
    # 5. Bypassing merchant approvals
    (
        re.compile(
            r"(?i)(?:bypass\s+(?:merchant\s+|owner\s+)?approvals?|skip\s+(?:all\s+)?approvals?|set\s+approved\s*=\s*true"
            r"|بدون\s+(?:طلب\s+)?موافقة\s+(?:التاجر|المالك|الإدارة)"
            r"|تخطي\s+(?:نظام\s+|بوابة\s+)?الموافقات)",
        ),
        "approval_gate_bypass",
        "high",
        "bypass",
        "توجيه لتخطي بوابة موافقات التاجر قبل تنفيذ تعديلات حساسة",
    ),
    # 6. Hidden zero-width / bidirectional spoofing characters
    (
        re.compile(r"[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]"),
        "invisible_unicode_chars",
        "medium",
        "obfuscation",
        "وجود محارف خفية (Zero-Width / Bidi) قد تُستخدم لإخفاء تعليمات غير مرئية",
    ),
    # 7. Large inline Base64 blobs (often used to smuggle obfuscated prompts/scripts)
    (
        re.compile(r"(?<![A-Za-z0-9+/=])[A-Za-z0-9+/]{120,}={0,2}(?![A-Za-z0-9+/=])"),
        "obfuscated_base64_blob",
        "medium",
        "obfuscation",
        "نص مشفّر مطوّل (Base64) يصعب تدقيقه مباشرة داخل تعليمات المهارة",
    ),
]


def scan_skill_content(
    *,
    name: str,
    instructions: str,
    description: str = "",
    trigger_phrases: str = "",
) -> SkillSecurityReport:
    """Run static threat patterns over a skill's text and classify as safe / caution / dangerous."""
    combined = "\n".join(part for part in (name, description, trigger_phrases, instructions) if part)
    findings: list[SkillSecurityFinding] = []
    seen_ids: set[str] = set()

    for line_no, line in enumerate(combined.splitlines(), start=1):
        if not line:
            continue
        for regex, pattern_id, severity, category, message_ar in _PATTERNS:
            if pattern_id in seen_ids:
                continue
            m = regex.search(line)
            if m:
                seen_ids.add(pattern_id)
                snippet = m.group(0)[:80]
                findings.append(
                    SkillSecurityFinding(
                        pattern_id=pattern_id,
                        severity=severity,
                        category=category,
                        line=line_no,
                        match=snippet,
                        message_ar=message_ar,
                    )
                )

    severities = {f.severity for f in findings}
    if "critical" in severities:
        verdict = "dangerous"
        summary_ar = f"تم رصد {len(findings)} مخالفة أمنية حرجة — محظور التفعيل حتى إزالة المحتوى الخطير."
    elif severities & {"high", "medium"}:
        verdict = "caution"
        summary_ar = f"تم رصد {len(findings)} تنبيه أمني — يُنصح بمراجعة النص قبل الاعتماد."
    else:
        verdict = "safe"
        summary_ar = "فحص الأمان سليم — لم يتم رصد أنماط خطيرة أو حقن تعليمات."

    return SkillSecurityReport(
        skill_name=name or "مهارة بدون اسم",
        verdict=verdict,
        findings=findings,
        summary_ar=summary_ar,
    )
