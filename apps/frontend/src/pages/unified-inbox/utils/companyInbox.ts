/** Pure helpers for showing the conversations of several companies as one list. */
import type { ApiRequestConfig } from '@/services/apiClient';
import type { UnifiedConversation } from '../types/unifiedInboxTypes';
import { EMPTY_COUNTS, type InboxCounts } from '../types/unifiedInboxViewTypes';

/** Sends a request to a conversation's company, whichever one is open. The server applies the user's role there. */
export const inCompany = (
  of: { companyId?: string } | string | null | undefined,
): ApiRequestConfig => {
  const companyId = typeof of === 'string' ? of : of?.companyId;
  return companyId ? { _companyId: companyId } : {};
};

/** How far one company's conversations are loaded. `tail` is the time of the last one. */
export interface CompanyPage {
  page: number;
  hasMore: boolean;
  tail: number;
}

const timeOf = (row: Pick<UnifiedConversation, 'lastMessageTime'>): number =>
  Date.parse(row.lastMessageTime ?? '') || 0;

export const readPage = (
  rows: UnifiedConversation[],
  page: number,
  hasMore: boolean,
): CompanyPage => {
  const last = rows[rows.length - 1];
  return { page, hasMore: hasMore && Boolean(last), tail: last ? timeOf(last) : 0 };
};

/**
 * Newest first across companies. A row older than another company's loaded part waits until that
 * part goes on: conversations still to come would land above it.
 */
export const mergeCompanies = (
  rows: UnifiedConversation[],
  pages: Map<string, CompanyPage>,
): UnifiedConversation[] => {
  const limit = Math.max(
    0,
    ...[...pages.values()].filter((page) => page.hasMore).map((page) => page.tail),
  );
  return rows
    .filter((row) => timeOf(row) >= limit)
    .sort((first, second) => timeOf(second) - timeOf(first));
};

/** The company to read on when the list is scrolled to its end: the one holding the others back. */
export const nextCompany = (pages: Map<string, CompanyPage>): string | null => {
  const waiting = [...pages].filter(([, page]) => page.hasMore);
  waiting.sort(([, first], [, second]) => second.tail - first.tail);
  return waiting[0]?.[0] ?? null;
};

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
