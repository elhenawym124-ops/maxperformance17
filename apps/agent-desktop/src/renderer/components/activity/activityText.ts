import type { ActivityEntry } from '@shared/contract';

/** The page address is shown apart, in Latin type. A local server's name may be Arabic, so it sits in the sentence. */
export function activitySentence(entry: Pick<ActivityEntry, 'action' | 'target' | 'where' | 'count'>): string {
  switch (entry.action) {
    case 'open':
      return 'فتح صفحة';
    case 'snapshot':
      return 'قرأ الصفحة';
    case 'click':
      return entry.target ? `ضغط على «${entry.target}»` : 'ضغط على عنصر';
    case 'type':
      return entry.count ? `كتب نصًا بطول ${entry.count} في حقل` : 'كتب في حقل';
    case 'screenshot':
      return 'صوّر الصفحة';
    case 'close_profile':
      return 'أغلق المتصفح';
    case 'call_tool':
      return `${entry.target ? `شغّل الأداة «${entry.target}»` : 'شغّل أداة'}${entry.where ? ` من «${entry.where}»` : ''}`;
    case 'list_files':
      return 'استعرض ملفات مجلد العمل المحلي';
    case 'read_file':
      return entry.target ? `قرأ الملف «${entry.target}» من مجلد العمل` : 'قرأ ملفًا من مجلد العمل المحلي';
    case 'write_file':
      return entry.target ? `حفظ الملف «${entry.target}» في مجلد العمل` : 'حفظ ملفًا في مجلد العمل المحلي';
    default:
      return entry.action;
  }
}

export function activityTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function activityDayKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

const DAY = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });

export function activityDayHeading(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const todayKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayKey = `${yesterday.getFullYear()}-${yesterday.getMonth()}-${yesterday.getDate()}`;
  const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  if (key === todayKey) return 'اليوم';
  if (key === yesterdayKey) return 'أمس';
  return DAY.format(date);
}
