const REVIEW_SLASH_RE = /^\s*(?:\/مراجعة|\/review)(?:\s+([\s\S]*))?$/i;

export function isReviewSlashCommand(text: string): boolean {
  return REVIEW_SLASH_RE.test(text);
}

export function stripReviewSlashPrefix(text: string): string {
  const m = text.match(REVIEW_SLASH_RE);
  return m ? (m[1] ?? '').trim() : text.trim();
}

/**
 * Hermes `/review` independent-reviewer directive adapted for MaxP e-commerce decisions:
 * strictly read-only audit producing 4 structured Arabic sections before the merchant approves.
 */
export function buildIndependentReviewPrompt(excerpt: string, focusNote?: string): string {
  const cleanExcerpt = excerpt.replace(/\s+/g, ' ').trim().slice(0, 2200);
  const focusLine = focusNote?.trim() ? `\nتركيز إضافي من التاجر: ${focusNote.trim()}` : '';
  return [
    '[/مراجعة — مراجعة مستقلة محايدة (Independent Review)]',
    'تصرّف كمراجع محايد ومستقل يدقّق القرار أو الخطة التالية قبل اعتماد التاجر:',
    '- استخدم أدوات القراءة فقط للتحقق من الأرقام إن لزم الأمر، وممنوع تنفيذ أي تعديلات في هذه الجولة.',
    '- اعرض تقرير المراجعة بوضوح في 4 أقسام محددة:',
    '  1. **ما هو سليم ومكتمل**',
    '  2. **أرقام أو افتراضات تحتاج تدقيقًا**',
    '  3. **المخاطر أو النقاط الغائبة**',
    '  4. **الحكم النهائي** (جاهز للاعتماد / يحتاج تعديلًا قبل الاعتماد) مع توصية مختصرة.',
    focusLine,
    '',
    'المحتوى المطلوب مراجعته:',
    `"""\n${cleanExcerpt || 'راجع آخر خطة أو تقرير تم إعداده في هذه المحادثة.'}\n"""`,
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}
