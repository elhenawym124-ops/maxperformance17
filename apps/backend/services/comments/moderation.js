/**
 * Decides whether a customer's comment must be hidden or deleted.
 *
 * Words come from the merchant's own settings (page first, then company) and only
 * while their filter is on. Plain insults and fraud accusations are hidden for
 * everyone. Price, size, quality and delay complaints are never touched here:
 * they are customers who need an answer.
 */
const { findKeyword } = require('../../utils/keywordFilter');

const INSULTS = [
  'نصاب', 'نصابين', 'نصابه', 'نصب', 'حرامي', 'حراميه', 'خرا', 'زباله', 'زفت', 'مقرف', 'يقرف', 'haramia', 'nasb',
];

/** @returns {{ keyword: string, action: 'hide'|'delete' } | null} */
function decideCommentFilter(text, { page, company } = {}) {
  for (const settings of [page, company]) {
    if (!settings?.autoFilterEnabled) continue;
    const keyword = findKeyword(text, settings.negativeKeywords);
    if (keyword) return { keyword, action: settings.negativeCommentAction === 'delete' ? 'delete' : 'hide' };
  }
  const insult = findKeyword(text, INSULTS);
  return insult ? { keyword: insult, action: 'hide' } : null;
}

module.exports = { decideCommentFilter };
