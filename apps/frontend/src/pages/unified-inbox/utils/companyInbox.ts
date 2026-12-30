/** Pure helpers for showing the conversations of several companies as one list. */
import type { ApiRequestConfig } from '@/services/apiClient';
import { mergeCompanyRows, nextCompany, readCompanyPage, type CompanyPage } from '@/utils/companyPages';
import type { UnifiedConversation } from '../types/unifiedInboxTypes';
import { EMPTY_COUNTS, type InboxCounts } from '../types/unifiedInboxViewTypes';

/** Sends a request to a conversation's company, whichever one is open. The server applies the user's role there. */
export const inCompany = (
  of: { companyId?: string } | string | null | undefined,
): ApiRequestConfig => {
  const companyId = typeof of === 'string' ? of : of?.companyId;
  return companyId ? { _companyId: companyId } : {};
};

export { nextCompany, type CompanyPage };

const timeOf = (row: Pick<UnifiedConversation, 'lastMessageTime'>): number =>
  Date.parse(row.lastMessageTime ?? '') || 0;

export const readPage = (rows: UnifiedConversation[], page: number, hasMore: boolean): CompanyPage =>
  readCompanyPage(rows, page, hasMore, timeOf);

export const mergeCompanies = (rows: UnifiedConversation[], pages: Map<string, CompanyPage>): UnifiedConversation[] =>
  mergeCompanyRows(rows, pages, timeOf);

/** Puts fresh rows in place of the ones already loaded, and keeps the rest. */
export const upsertRows = (
  rows: UnifiedConversation[],
  fresh: UnifiedConversation[],
): UnifiedConversation[] => {
  const byId = new Map(fresh.map((row) => [row.id, row]));
  const kept = rows.map((row) => byId.get(row.id) ?? row);
  const known = new Set(rows.map((row) => row.id));
  return [...kept, ...fresh.filter((row) => !known.has(row.id))];
};

export const sumCounts = (all: InboxCounts[]): InboxCounts =>
  all.reduce<InboxCounts>((sum, counts) => {
    const next = { ...sum };
    (Object.keys(EMPTY_COUNTS) as Array<keyof InboxCounts>).forEach((key) => {
      next[key] += counts[key];
    });
    return next;
  }, EMPTY_COUNTS);
