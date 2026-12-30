import { extractQuickActions } from './roleStarters';

const HISTORY_KEY = 'agent-studio:prompt-history';
const MAX_PROMPTS = 60;

/** Refuses saving anything that resembles a secret, credential, token, or email. */
const SENSITIVE_RE =
  /(?:bearer\s+\S+|eyJ[\w-]{8,}\.[\w-]{8,}|(?:password|passwd|pwd|secret|token|api[_-]?key|كلمة\s*السر|باسورد)\s*[:=]|\b\d{13,19}\b|[\w.+-]+@[\w.-]+\.[a-z]{2,})/i;

export function isSafeToRememberPrompt(text: string): boolean {
  const clean = text.trim();
  if (clean.length < 8 || clean.length > 260) return false;
  if (clean.includes('\n')) return false;
  return !SENSITIVE_RE.test(clean);
}

export function loadPromptHistory(): string[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function savePromptToHistory(text: string): void {
  if (!isSafeToRememberPrompt(text)) return;
  const clean = text.trim();
  const prev = loadPromptHistory().filter((item) => item !== clean);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify([clean, ...prev].slice(0, MAX_PROMPTS)));
  } catch {
    /* ignore */
  }
}

/** Returns the full past prompt matching `prefix`, or null. */
export function findPastPromptCompletion(prefix: string): string | null {
  const trimmed = prefix.trimStart();
  if (trimmed.length < 3 || trimmed.includes('\n')) return null;
  const lower = trimmed.toLowerCase();
  const hit = loadPromptHistory().find((item) => item.toLowerCase().startsWith(lower) && item.length > trimmed.length + 2);
  return hit ?? null;
}

/** Derives a subtle next-prompt ghost suggestion from the agent's latest finished reply. */
export function suggestNextPromptFromReply(lastReply: string | null | undefined, hasTable: boolean): string | null {
  const text = (lastReply ?? '').trim();
  if (!text) return null;
  const actions = extractQuickActions(text);
  if (actions.length > 0) return actions[0].prompt;
  if (hasTable) return 'لخّص أهم 3 نقاط من الجدول ده واقترح خطوة عملية';
  if (/مبيعات|أوردر|طلبات|مخزون|حملة|إعلان|مرتجع/i.test(text)) {
    return 'جهّز خطة تنفيذية مختصرة بناءً على الأرقام دي';
  }
  return 'اعرض لي الخطوة التالية المقترحة';
}
