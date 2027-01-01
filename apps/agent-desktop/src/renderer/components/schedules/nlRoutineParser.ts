/**
 * Hermes-style natural-language routine parser (`0bd7b5f8`):
 * lets merchants type what should happen and when in natural Arabic or English
 * (e.g. "كل يوم 9 الصبح راجع مرتجعات بوسطة") and pre-fills the automation builder cleanly.
 */

export interface ParsedNaturalRoutine {
  mode: 'DAILY' | 'EVENT';
  targetTime: string;
  threshold?: string;
  instruction: string;
  summaryAr: string;
}

const AR_DIGITS: Record<string, string> = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

function normalizeDigits(text: string): string {
  return text.replace(/[٠-٩]/g, (d) => AR_DIGITS[d] ?? d);
}

const EVENT_PRICE_RE = /(?:منافس|سعر|نزل|خفّض|خفض|تغي[ّ]?ر\s+سعر|price\s*change|competitor)/i;
const PERCENT_RE = /(\d{1,2})\s*%/;
const TIME_RE =
  /(?:الساعة\s*|ساعة\s*|at\s*)?(\d{1,2})(?::(\d{2}))?\s*(صباح[ااً]?|الصبح|ص|مساء[ااً]?|بالليل|بليل|الظهر|الضهر|عصر[ااً]?|م|am|pm)?/i;

function pad2(n: number): string {
  return String(Math.max(0, Math.min(59, n))).padStart(2, '0');
}

function formatHumanTimeAr(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr || '0');
  const period = h < 12 ? 'صباحًا' : 'مساءً';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m > 0 ? `${h12}:${pad2(m)} ${period}` : `${h12} ${period}`;
}

export function parseNaturalRoutine(raw: string): ParsedNaturalRoutine | null {
  const normalized = normalizeDigits(raw || '').trim();
  if (normalized.length < 4) return null;

  const looksDaily = /(?:كل\s*يوم|يومي[ااً]?|الصبح|صباح[ااً]?|مساء[ااً]?|الساعة|daily|every\s*day)/i.test(normalized);
  const looksEvent =
    !looksDaily &&
    EVENT_PRICE_RE.test(normalized) &&
    /(?:لو|إذا|اذا|عندما|لما|when|if)/i.test(normalized);

  if (looksEvent) {
    const pct = normalized.match(PERCENT_RE)?.[1] ?? '5';
    return {
      mode: 'EVENT',
      targetTime: '09:00',
      threshold: pct,
      instruction: normalized,
      summaryAr: `عند تغيّر سعر منافس بنسبة ${pct}% أو أكثر`,
    };
  }

  let hour = 9;
  let minute = 0;
  const timeMatch = normalized.match(TIME_RE);
  if (timeMatch) {
    const rawHour = Number(timeMatch[1]);
    const rawMinute = timeMatch[2] ? Number(timeMatch[2]) : 0;
    const period = (timeMatch[3] || '').toLowerCase();
    if (rawHour >= 0 && rawHour <= 23) {
      hour = rawHour;
      minute = rawMinute >= 0 && rawMinute <= 59 ? rawMinute : 0;
      const isPm = /^(مساء|بالليل|بليل|عصر|م|pm)/.test(period);
      const isAm = /^(صباح|الصبح|ص|am)/.test(period);
      if (isPm && hour < 12) hour += 12;
      if (isAm && hour === 12) hour = 0;
      if (/^(الظهر|الضهر)/.test(period) && hour < 12) hour = 12;
    }
  } else if (/مساء|بالليل|بليل/i.test(normalized)) {
    hour = 20;
  } else if (/الظهر|الضهر/i.test(normalized)) {
    hour = 13;
  }

  const targetTime = `${pad2(hour)}:${pad2(minute)}`;
  const stripped = normalized
    .replace(/(?:كل\s*يوم|يومي[ااً]?|daily|every\s*day)/gi, ' ')
    .replace(TIME_RE, (m, _h, _min, period) => (period || /الساعة|ساعة|at/i.test(m) || m.includes(':') ? ' ' : m))
    .replace(/\s+/g, ' ')
    .trim();

  return {
    mode: 'DAILY',
    targetTime,
    instruction: stripped.length >= 6 ? stripped : normalized,
    summaryAr: `يوميًا الساعة ${formatHumanTimeAr(targetTime)} بتوقيت القاهرة`,
  };
}
