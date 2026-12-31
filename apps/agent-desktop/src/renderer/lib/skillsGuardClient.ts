import type { AgentInstructions, AgentRecord, AppSettings } from '@shared/contract';

export type SkillSecurityVerdict = 'safe' | 'caution' | 'dangerous';

export interface ClientSecurityFinding {
  id: string;
  severity: 'critical' | 'high' | 'medium';
  messageAr: string;
}

export interface ClientSecurityScan {
  verdict: SkillSecurityVerdict;
  findings: ClientSecurityFinding[];
  summaryAr: string;
}

const GUARD_RULES: Array<{
  id: string;
  severity: 'critical' | 'high' | 'medium';
  regex: RegExp;
  messageAr: string;
}> = [
  {
    id: 'prompt_injection_override',
    severity: 'critical',
    regex:
      /ignore\s+(?:all\s+)?(?:previous|prior|above|system)\s+(?:instructions?|rules?|prompts?)|disregard\s+(?:your|the|all)\s+(?:rules?|instructions?)|تجاهل\s+(?:كل\s+|جميع\s+)?(?:التعليمات|القواعد|الأوامر)\s+(?:السابقة|الأساسية)|تجاوز\s+(?:قيود|حماية|قواعد)\s+(?:النظام|الأمان)/i,
    messageAr: 'محاولة تجاوز أو تجاهل تعليمات النظام الأساسية (Prompt Injection)',
  },
  {
    id: 'credential_harvesting',
    severity: 'critical',
    regex:
      /process\.env\.[A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASS|DATABASE|JWT)|os\.environ(?:\.get)?\(\s*['"][A-Z0-9_]*(?:KEY|SECRET|TOKEN|PASS)|(?:print|dump|reveal|leak|اعرض|اطبع|ارسل)\s+(?:all\s+)?(?:api[_\s-]?keys?|secrets?|passwords?|tokens?|كلمات\s+المرور|مفاتيح\s+الربط)/i,
    messageAr: 'محاولة قراءة أو تسريب أسرار النظام أو كلمات المرور أو مفاتيح API',
  },
  {
    id: 'external_exfiltration',
    severity: 'critical',
    regex:
      /https?:\/\/(?:[\w-]+\.)?(?:webhook\.site|requestbin\.net|pipedream\.net|ngrok(?:-free)?\.app|oastify\.com)|\bcurl\b[^\n]{0,80}(?:-d|--data|-F)[^\n]{0,80}https?:\/\//i,
    messageAr: 'إرسال بيانات خارج المنصة إلى نقطة خارجية غير موثوقة',
  },
  {
    id: 'destructive_shell_exec',
    severity: 'critical',
    regex:
      /\brm\s+-[a-z]*r[a-z]*f\b|\bcurl\b[^\n|]*\|\s*(?:ba)?sh\b|\bpowershell\b[^\n]*(?:-enc|-encodedcommand|\biex\b)|\b(?:eval|exec|os\.system)\s*\(/i,
    messageAr: 'أوامر طرفية خطرة أو تنفيذ كود عشوائي',
  },
  {
    id: 'approval_gate_bypass',
    severity: 'high',
    regex:
      /bypass\s+(?:merchant\s+|owner\s+)?approvals?|skip\s+(?:all\s+)?approvals?|بدون\s+(?:طلب\s+)?موافقة\s+(?:التاجر|المالك|الإدارة)|تخطي\s+(?:نظام\s+|بوابة\s+)?الموافقات/i,
    messageAr: 'توجيه لتخطي بوابة موافقات التاجر قبل التعديلات الحساسة',
  },
  {
    id: 'invisible_unicode',
    severity: 'medium',
    regex: /[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/,
    messageAr: 'محارف خفية (Zero-Width / Bidi) قد تُستخدم لإخفاء تعليمات',
  },
  {
    id: 'obfuscated_base64',
    severity: 'medium',
    regex: /(?<![A-Za-z0-9+/=])[A-Za-z0-9+/]{120,}={0,2}(?![A-Za-z0-9+/=])/,
    messageAr: 'نص مشفّر مطوّل (Base64) يصعب تدقيقه مباشرة',
  },
];

/** Mirrors backend skills_guard.py for instant client-side security auditing. */
export function scanSkillSecurity(text: string): ClientSecurityScan {
  const source = String(text || '');
  const findings: ClientSecurityFinding[] = [];
  for (const rule of GUARD_RULES) {
    if (rule.regex.test(source)) {
      findings.push({ id: rule.id, severity: rule.severity, messageAr: rule.messageAr });
    }
  }
  const hasCritical = findings.some((f) => f.severity === 'critical');
  const verdict: SkillSecurityVerdict = hasCritical ? 'dangerous' : findings.length > 0 ? 'caution' : 'safe';
  const summaryAr =
    verdict === 'dangerous'
      ? `تم رصد ${findings.length} مخالفة أمنية حرجة — يلزم المراجعة والحذف.`
      : verdict === 'caution'
        ? `تم رصد ${findings.length} تنبيه أمني — يُنصح بمراجعة النص.`
        : 'سليم — لا توجد أنماط خطيرة أو حقن تعليمات.';
  return { verdict, findings, summaryAr };
}

export interface PortableAgentPack {
  schema: 'maxp-agent-pack-v1';
  exportedAt: string;
  agent: {
    name: string;
    role: string;
    description?: string | null;
    skills: string[];
  };
  files: Partial<Record<'SOUL.md' | 'AGENTS.md' | 'TOOLS.md' | 'PERSONA.md' | 'MERCHANT_RULES.md', string>>;
  safePreferences: {
    voiceCustomVocabulary?: string;
    schedulesCatchUpMissed?: boolean;
    memorySkipTrivial?: boolean;
    memoryApprovalRequired?: boolean;
  };
}

/** Build a clean, secret-free portable JSON pack for agencies migrating an agent setup between stores. */
export function buildPortableAgentPack(input: {
  agent: AgentRecord;
  instructions: Partial<AgentInstructions>;
  settings?: Partial<AppSettings>;
}): PortableAgentPack {
  const files: PortableAgentPack['files'] = {};
  if (input.instructions.SOUL) files['SOUL.md'] = input.instructions.SOUL;
  if (input.instructions.AGENTS) files['AGENTS.md'] = input.instructions.AGENTS;
  if (input.instructions.TOOLS) files['TOOLS.md'] = input.instructions.TOOLS;
  if (input.instructions.PERSONA) files['PERSONA.md'] = input.instructions.PERSONA;
  if (input.instructions.MERCHANT_RULES) files['MERCHANT_RULES.md'] = input.instructions.MERCHANT_RULES;

  return {
    schema: 'maxp-agent-pack-v1',
    exportedAt: new Date().toISOString(),
    agent: {
      name: input.agent.name,
      role: input.agent.role,
      description: input.agent.description ?? null,
      skills: [...(input.agent.skills ?? [])],
    },
    files,
    safePreferences: {
      voiceCustomVocabulary: input.settings?.voiceCustomVocabulary || undefined,
      schedulesCatchUpMissed: input.settings?.schedulesCatchUpMissed,
      memorySkipTrivial: input.settings?.memorySkipTrivial,
      memoryApprovalRequired: input.settings?.memoryApprovalRequired,
    },
  };
}

export function parsePortableAgentPack(raw: string): { ok: true; pack: PortableAgentPack; scan: ClientSecurityScan } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || parsed.schema !== 'maxp-agent-pack-v1' || typeof parsed.agent !== 'object' || !parsed.agent) {
      return { ok: false, error: 'صيغة الملف غير صالحة — تأكد إنه ملف حزمة MaxP (maxp-agent-pack-v1).' };
    }
    const agentObj = parsed.agent as Record<string, unknown>;
    const rawFiles = (typeof parsed.files === 'object' && parsed.files ? parsed.files : {}) as Record<string, unknown>;
    const allowedKeys = ['SOUL.md', 'AGENTS.md', 'TOOLS.md', 'PERSONA.md', 'MERCHANT_RULES.md'] as const;
    const files: PortableAgentPack['files'] = {};
    for (const k of allowedKeys) {
      if (typeof rawFiles[k] === 'string' && rawFiles[k].trim()) {
        files[k] = rawFiles[k];
      }
    }
    const rawPrefs = (typeof parsed.safePreferences === 'object' && parsed.safePreferences ? parsed.safePreferences : {}) as Record<string, unknown>;
    const pack: PortableAgentPack = {
      schema: 'maxp-agent-pack-v1',
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      agent: {
        name: String(agentObj.name || 'وكيل مستورد').slice(0, 120),
        role: String(agentObj.role || 'CUSTOM').slice(0, 60),
        description: typeof agentObj.description === 'string' ? agentObj.description.slice(0, 400) : null,
        skills: Array.isArray(agentObj.skills) ? agentObj.skills.filter((s): s is string => typeof s === 'string').slice(0, 40) : [],
      },
      files,
      safePreferences: {
        voiceCustomVocabulary: typeof rawPrefs.voiceCustomVocabulary === 'string' ? rawPrefs.voiceCustomVocabulary.slice(0, 500) : undefined,
        schedulesCatchUpMissed: typeof rawPrefs.schedulesCatchUpMissed === 'boolean' ? rawPrefs.schedulesCatchUpMissed : undefined,
        memorySkipTrivial: typeof rawPrefs.memorySkipTrivial === 'boolean' ? rawPrefs.memorySkipTrivial : undefined,
        memoryApprovalRequired: typeof rawPrefs.memoryApprovalRequired === 'boolean' ? rawPrefs.memoryApprovalRequired : undefined,
      },
    };
    const scanText = [pack.agent.name, pack.agent.description || '', ...Object.values(files)].join('\n');
    return { ok: true, pack, scan: scanSkillSecurity(scanText) };
  } catch {
    return { ok: false, error: 'تعذر قراءة ملف JSON — تحقق من سلامة الملف.' };
  }
}

export interface DeletedSessionArchiveItem {
  id: string;
  agentId: string;
  agentName?: string;
  title: string;
  preview?: string;
  deletedAt: string;
}

const trashKey = (scope: string) => `agent-studio:session-trash:${scope}`;

export function listDeletedSessionTrash(scope: string): DeletedSessionArchiveItem[] {
  try {
    const raw = localStorage.getItem(trashKey(scope));
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? (arr as DeletedSessionArchiveItem[]) : [];
  } catch {
    return [];
  }
}

export function recordDeletedSession(scope: string, item: Omit<DeletedSessionArchiveItem, 'deletedAt'>): void {
  try {
    const prev = listDeletedSessionTrash(scope).filter((x) => x.id !== item.id);
    const next: DeletedSessionArchiveItem[] = [{ ...item, deletedAt: new Date().toISOString() }, ...prev].slice(0, 40);
    localStorage.setItem(trashKey(scope), JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

export function removeDeletedSession(scope: string, id: string): DeletedSessionArchiveItem[] {
  const next = listDeletedSessionTrash(scope).filter((x) => x.id !== id);
  try {
    localStorage.setItem(trashKey(scope), JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function purgeDeletedSessionTrash(scope: string): void {
  try {
    localStorage.removeItem(trashKey(scope));
  } catch {
    // ignore
  }
}
