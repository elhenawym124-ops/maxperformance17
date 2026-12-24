import { describe, expect, it } from 'vitest';
import type { UnifiedConversation } from '../types/unifiedInboxTypes';
import { EMPTY_COUNTS } from '../types/unifiedInboxViewTypes';
import { inCompany, mergeCompanies, nextCompany, readPage, sumCounts, upsertRows } from '../utils/companyInbox';

const at = (minute: number) => new Date(Date.UTC(2026, 11, 1, 12, 0) - minute * 60_000).toISOString();
const row = (id: string, minute: number, more = {}) => ({ id, lastMessageTime: at(minute), ...more }) as UnifiedConversation;
const ids = (rows: UnifiedConversation[]) => rows.map(({ id }) => id);

describe('several companies as one list', () => {
  const a = [row('a1', 1), row('a5', 5), row('a9', 9)];
  const b = [row('b2', 2), row('b30', 30)];

  it('sorts by time across companies', () => {
    expect(ids(mergeCompanies([...a, ...b], new Map([['a', readPage(a, 1, false)], ['b', readPage(b, 1, false)]])))).toEqual(['a1', 'b2', 'a5', 'a9', 'b30']);
  });

  it('holds back what a company still being read could come before, and reads that one next', () => {
    const pages = new Map([['a', readPage(a, 1, true)], ['b', readPage(b, 1, true)]]);
    expect(ids(mergeCompanies([...a, ...b], pages))).toEqual(['a1', 'b2', 'a5', 'a9']);
    expect(nextCompany(pages)).toBe('a');

    const more = [row('a20', 20)];
    pages.set('a', readPage(more, 2, false));
    expect(ids(mergeCompanies([...a, ...b, ...more], pages))).toEqual(['a1', 'b2', 'a5', 'a9', 'a20', 'b30']);
    expect(nextCompany(pages)).toBe('b');
  });

  it('stops at an empty page, whatever the total says', () => {
    expect(nextCompany(new Map([['a', readPage([], 3, true)]]))).toBeNull();
  });

  it('refreshes rows in place and adds the new ones', () => {
    expect(upsertRows([row('a1', 1), row('a5', 5)], [row('a5', 0, { unreadCount: 2 }), row('new', 0)])).toEqual([
      row('a1', 1),
      row('a5', 0, { unreadCount: 2 }),
      row('new', 0),
    ]);
  });

  it('adds up the counts', () => {
    expect(sumCounts([{ ...EMPTY_COUNTS, unread: 2, all: 5 }, { ...EMPTY_COUNTS, unread: 3 }])).toEqual({ ...EMPTY_COUNTS, unread: 5, all: 5 });
  });

  it('names a company only when there is one to name', () => {
    expect(inCompany({ companyId: 'b' })).toEqual({ _companyId: 'b' });
    expect(inCompany('b')).toEqual({ _companyId: 'b' });
    expect([inCompany({}), inCompany(''), inCompany(null)]).toEqual([{}, {}, {}]);
  });
});
