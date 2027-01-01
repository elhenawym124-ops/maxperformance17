import type { TodoPlanItem, TodoPlanSnapshot, TodoTaskStatus } from '@shared/contract';
import type { UnifiedChatMessage } from './types';

const STATUS_MAP: Record<string, TodoTaskStatus> = {
  pending: 'PENDING',
  todo: 'PENDING',
  to_do: 'PENDING',
  open: 'PENDING',
  in_progress: 'IN_PROGRESS',
  inprogress: 'IN_PROGRESS',
  active: 'IN_PROGRESS',
  doing: 'IN_PROGRESS',
  done: 'DONE',
  complete: 'DONE',
  completed: 'DONE',
  finished: 'DONE',
  blocked: 'BLOCKED',
  cancelled: 'BLOCKED',
  canceled: 'BLOCKED',
  skipped: 'BLOCKED',
};

export function normalizeStatus(raw: unknown): TodoTaskStatus {
  const key = String(raw ?? 'PENDING')
    .trim()
    .toLowerCase()
    .replace(/[-\s]+/g, '_');
  return STATUS_MAP[key] ?? 'PENDING';
}

export function normalizeTodoPlan(raw: unknown): TodoPlanSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (!Array.isArray(rec.tasks) || rec.tasks.length === 0) return null;
  const tasks: TodoPlanItem[] = [];
  for (let i = 0; i < rec.tasks.length; i += 1) {
    const item = rec.tasks[i];
    if (!item || typeof item !== 'object') continue;
    const t = item as Record<string, unknown>;
    const id = typeof t.id === 'number' && Number.isFinite(t.id) ? t.id : i + 1;
    const title = String(t.title || '').trim();
    if (!title) continue;
    const parent = typeof t.parent === 'number' && Number.isFinite(t.parent) ? t.parent : null;
    tasks.push({
      id,
      title,
      status: normalizeStatus(t.status),
      ...(parent !== null ? { parent } : {}),
    });
  }
  if (tasks.length === 0) return null;
  const completed = tasks.filter((t) => t.status === 'DONE').length;
  const inProgress = tasks.filter((t) => t.status === 'IN_PROGRESS').length;
  const blocked = tasks.filter((t) => t.status === 'BLOCKED').length;
  return {
    title: String(rec.title || 'خطة العمل التنفيذية').trim() || 'خطة العمل التنفيذية',
    tasks,
    total_tasks: tasks.length,
    completed_tasks: completed,
    in_progress_tasks: inProgress,
    blocked_tasks: blocked,
    revision: typeof rec.revision === 'number' ? rec.revision : 0,
    conversation_id: typeof rec.conversation_id === 'string' ? rec.conversation_id : null,
  };
}

export function shouldAcceptTodoUpdate(
  current: TodoPlanSnapshot | null,
  incoming: TodoPlanSnapshot | null,
): boolean {
  if (incoming === null) return true; // explicit clear
  if (!current) return true;
  const curRev = current.revision ?? 0;
  const nextRev = incoming.revision ?? 0;
  return nextRev === 0 || nextRev >= curRev;
}

/**
 * Fallback extractor when re-opening a persisted conversation from DB history:
 * parses the latest formatted `### 📋 ...` manage_todo checklist from agent replies.
 */
export function extractTodoPlanFromMessages(messages: UnifiedChatMessage[]): TodoPlanSnapshot | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const msg = messages[i];
    if (msg.role !== 'agent' || !msg.text) continue;
    const headerMatch = msg.text.match(/###\s*📋\s*([^\n:]+):?/);
    if (!headerMatch) continue;
    const title = headerMatch[1].trim();
    const lines = msg.text.slice(headerMatch.index ?? 0).split('\n');
    const tasks: TodoPlanItem[] = [];
    for (const line of lines) {
      const m = line.match(/^\s*-\s*(?:✅|⏳|⚠️|⚪)?\s*\*\*خطوة\s*(\d+):\*\*\s*(.+?)\s*`?\[(PENDING|IN_PROGRESS|DONE|BLOCKED)\]`?\s*$/i);
      if (m) {
        tasks.push({
          id: Number(m[1]),
          title: m[2].trim(),
          status: normalizeStatus(m[3]),
        });
      }
    }
    if (tasks.length > 0) {
      return normalizeTodoPlan({ title, tasks, revision: 0 });
    }
  }
  return null;
}

const PLAN_SLASH_RE = /^\s*(?:\/خطة|\/plan)(?:\s+([\s\S]*))?$/i;

export function isPlanSlashCommand(text: string): boolean {
  return PLAN_SLASH_RE.test(text);
}

export function stripPlanSlashPrefix(text: string): string {
  const m = text.match(PLAN_SLASH_RE);
  return m ? (m[1] ?? '').trim() : text.trim();
}

/**
 * Hermes-style prompt-cache-safe Plan Mode wrapper: keeps system prompt untouched while
 * strictly constraining this turn to read-only inspection + `manage_todo` checklist creation.
 */
export function buildPlanModePrompt(rawText: string): string {
  const task = stripPlanSlashPrefix(rawText);
  const taskLine = task
    ? `المطلوب التخطيط له:\n${task}`
    : 'استنتج المهمة المطلوب التخطيط لها من سياق المحادثة الحالية، أو اسأل سؤال توضيح مختصر إذا لم تكن واضحة.';
  return [
    '[/خطة — وضع التخطيط فقط (Plan Mode)]',
    'أنت الآن في وضع التخطيط فقط لهذه الجولة:',
    '- يُسمح باستخدام أدوات القراءة والفحص فقط لفهم بيانات المتجر والأرقام الفعلية.',
    '- ممنوع تنفيذ أي تعديل أو حذف أو إرسال رسائل أو إنشاء مسودات تغيير في هذه الجولة.',
    '- أنشئ خطة تنفيذية واضحة ومرتّبة خطوة بخطوة وسجّلها فورًا عبر أداة `manage_todo` (`action: "create"`) مع تحديد الخطوات بوضوح.',
    '- اذكر باختصار الافتراضات وأي مخاطر أو قرارات تحتاج تأكيد التاجر، ثم توقّف وانتظر ضغط التاجر على «اعتماد وبدء التنفيذ».',
    '',
    taskLine,
  ].join('\n');
}

export function buildExecuteApprovedPlanPrompt(plan: TodoPlanSnapshot | null): string {
  const title = plan?.title ? ` «${plan.title}»` : '';
  return `تم اعتماد الخطة${title}. ابدأ التنفيذ الآن خطوة بخطوة بالترتيب، وحدّث حالة كل خطوة مباشرة عبر manage_todo (action="update", merge=true) فور بدئها وإتمامها.`;
}
