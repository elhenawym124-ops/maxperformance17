/**
 * Unit tests for the production unified-inbox data helpers.
 * Runtime: Jest (`jest.config.cjs`); this file intentionally avoids importing
 * Vitest so the Jest promotion guard does not skip it.
 */
import {
  INBOX_PAGE_SIZE,
  buildInboxListParams,
  buildMessagePayloads,
  buildMessagesParams,
  folderToQuery,
  formatPreviewText,
  getListHasMore,
  getTotalPages,
  mergeOlderMessages,
  normalizeInboxCounts,
  normalizeSearchParam,
  resolveUploadMediaType,
} from '../utils/unifiedInboxParams';
import { EMPTY_COUNTS } from '../types/unifiedInboxViewTypes';

const build = (overrides: Partial<Parameters<typeof buildInboxListParams>[0]> = {}) =>
  buildInboxListParams({
    folder: 'all',
    channel: 'all',
    ...overrides,
  });

describe('folderToQuery', () => {
  it('maps unread to unreadOnly', () => {
    expect(folderToQuery('unread')).toEqual({ unreadOnly: 'true' });
  });

  it('maps unreplied/done to the canonical folder param', () => {
    expect(folderToQuery('unreplied')).toEqual({ folder: 'unreplied' });
    expect(folderToQuery('done')).toEqual({ folder: 'done' });
  });

  it('maps pinned to isPinned', () => {
    expect(folderToQuery('pinned')).toEqual({ isPinned: 'true' });
  });

  it('sends no folder params for all', () => {
    expect(folderToQuery('all')).toEqual({});
  });
});

describe('buildInboxListParams', () => {
  it('sets platform=all and never sends the legacy tab param', () => {
    const params = build();
    expect(params.get('platform')).toBe('all');
    expect(params.get('tab')).toBeNull();
    expect(params.get('folder')).toBeNull();
    expect(params.get('unreadOnly')).toBeNull();
    expect(params.get('isPinned')).toBeNull();
  });

  it('maps the channel onto the platform param', () => {
    expect(build({ channel: 'whatsapp' }).get('platform')).toBe('whatsapp');
    expect(build({ channel: 'instagram' }).get('platform')).toBe('instagram');
  });

  it('applies folder filters on top of the channel', () => {
    const unread = build({ folder: 'unread', channel: 'telegram' });
    expect(unread.get('unreadOnly')).toBe('true');
    expect(unread.get('platform')).toBe('telegram');
    const pinned = build({ folder: 'pinned' });
    expect(pinned.get('isPinned')).toBe('true');
  });

  it('includes page/limit with sane defaults', () => {
    const params = build();
    expect(params.get('page')).toBe('1');
    expect(params.get('limit')).toBe(String(INBOX_PAGE_SIZE));
    const paged = build({ page: 3, limit: 20 });
    expect(paged.get('page')).toBe('3');
    expect(paged.get('limit')).toBe('20');
  });

  it('trims the search term and omits a blank one', () => {
    expect(build({ search: '  sara  ' }).get('search')).toBe('sara');
    expect(build({ search: '   ' }).get('search')).toBeNull();
    expect(build({ search: null }).get('search')).toBeNull();
  });

  it('normalizeSearchParam returns null for blank values', () => {
    expect(normalizeSearchParam(undefined)).toBeNull();
    expect(normalizeSearchParam('')).toBeNull();
    expect(normalizeSearchParam('  sara ')).toBe('sara');
  });
});

describe('normalizeInboxCounts', () => {
  it('keeps a full folders/counts payload', () => {
    expect(
      normalizeInboxCounts({
        all: 12,
        unread: 3,
        unreplied: 2,
        done: 5,
        pinned: 1,
        facebook: 4,
        instagram: 2,
        whatsapp: 5,
        telegram: 1,
      }),
    ).toEqual({
      all: 12,
      unread: 3,
      unreplied: 2,
      done: 5,
      pinned: 1,
      facebook: 4,
      instagram: 2,
      whatsapp: 5,
      telegram: 1,
    });
  });

  it('merges the legacy list counts fallback for missing folders', () => {
    const counts = normalizeInboxCounts({
      all: 9,
      facebook: 4,
      instagram: 1,
      whatsapp: 3,
      telegram: 1,
      unreplied: 2,
    });
    expect(counts.all).toBe(9);
    expect(counts.unreplied).toBe(2);
    expect(counts.unread).toBe(0);
    expect(counts.done).toBe(0);
    expect(counts.pinned).toBe(0);
  });

  it('accepts an { success, data } wrapper', () => {
    const counts = normalizeInboxCounts({
      success: true,
      data: { all: 5, unread: 2, facebook: 5 },
    });
    expect(counts.all).toBe(5);
    expect(counts.unread).toBe(2);
    expect(counts.facebook).toBe(5);
  });

  it('falls back to the previous values for missing/invalid fields', () => {
    const previous = { ...EMPTY_COUNTS, done: 7, pinned: 2 };
    const counts = normalizeInboxCounts(
      { all: -1, unread: 'nope', done: undefined, facebook: 3 },
      previous,
    );
    expect(counts.all).toBe(3);
    expect(counts.unread).toBe(0);
    expect(counts.done).toBe(7);
    expect(counts.pinned).toBe(2);
  });

  it('returns the fallback for non-object payloads', () => {
    expect(normalizeInboxCounts(null)).toEqual(EMPTY_COUNTS);
    expect(normalizeInboxCounts(undefined)).toEqual(EMPTY_COUNTS);
  });

  it('coerces numeric strings', () => {
    const counts = normalizeInboxCounts({ all: '8', unread: '2' });
    expect(counts.all).toBe(8);
    expect(counts.unread).toBe(2);
  });
});

describe('pagination helpers', () => {
  it('prefers pagination.totalPages', () => {
    expect(getTotalPages({ totalPages: 4, total: 999 })).toBe(4);
    expect(getListHasMore({ totalPages: 4 }, 1)).toBe(true);
    expect(getListHasMore({ totalPages: 4 }, 4)).toBe(false);
  });

  it('derives total pages from total/limit', () => {
    expect(getTotalPages({ total: 120, limit: 50 })).toBe(3);
    expect(getTotalPages({ total: 120, limit: 50 }, 50)).toBe(3);
    expect(getTotalPages({ total: 0 })).toBe(1);
  });

  it('returns a single page when pagination is missing', () => {
    expect(getTotalPages(null)).toBe(1);
    expect(getListHasMore(undefined, 1)).toBe(false);
  });

  it('prepends older pages and drops duplicates', () => {
    expect(mergeOlderMessages([{ id: 'c' }], [{ id: 'a' }, { id: 'b' }])).toEqual(
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
    );
    expect(
      mergeOlderMessages([{ id: 'b' }, { id: 'c' }], [
        { id: 'a' },
        { id: 'b' },
      ]),
    ).toEqual([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
  });
});

describe('formatPreviewText', () => {
  it('collapses whitespace and newlines', () => {
    expect(formatPreviewText('  hello\n\n  world  ')).toBe('hello world');
  });

  it('truncates long previews', () => {
    const preview = formatPreviewText('a'.repeat(200), 10);
    expect(preview.length).toBe(10);
    expect(preview.endsWith('…')).toBe(true);
  });

  it('returns an empty string for empty input', () => {
    expect(formatPreviewText(null)).toBe('');
    expect(formatPreviewText('')).toBe('');
  });
});

describe('buildMessagesParams', () => {
  it('sets platform/page/limit for platform threads', () => {
    const params = buildMessagesParams({ platform: 'facebook' }, 2);
    expect(params.get('platform')).toBe('facebook');
    expect(params.get('page')).toBe('2');
    expect(params.get('limit')).toBe(String(INBOX_PAGE_SIZE));
    expect(params.get('sessionId')).toBeNull();
    expect(params.get('jid')).toBeNull();
  });

  it('forwards WhatsApp session/jid metadata', () => {
    const params = buildMessagesParams(
      { platform: 'whatsapp', metadata: { sessionId: 's1', jid: '2010@c.us' } },
      1,
    );
    expect(params.get('sessionId')).toBe('s1');
    expect(params.get('jid')).toBe('2010@c.us');
  });
});

describe('buildMessagePayloads', () => {
  it('sends text plus the first attachment in one call', () => {
    const payloads = buildMessagePayloads(
      'hi',
      [
        { url: 'a.png', name: 'a.png', type: 'image' },
        { url: 'b.pdf', name: 'b.pdf', type: 'document' },
      ],
      'instagram',
      { id: 'm1', content: 'quoted' },
    );
    expect(payloads).toHaveLength(2);
    expect(payloads[0]).toMatchObject({
      content: 'hi',
      platform: 'instagram',
      mediaUrl: 'a.png',
      mediaFileName: 'a.png',
      quotedMessageId: 'm1',
    });
    expect(payloads[1]).toMatchObject({ content: '', mediaUrl: 'b.pdf' });
    expect(payloads[1]?.['quotedMessageId']).toBeUndefined();
  });

  it('sends attachments only when there is no text', () => {
    const payloads = buildMessagePayloads(
      '',
      [{ url: 'a.png', name: 'a.png', type: 'image' }],
      'telegram',
    );
    expect(payloads).toHaveLength(1);
    expect(payloads[0]).toMatchObject({ content: '', mediaUrl: 'a.png' });
  });
});

describe('resolveUploadMediaType', () => {
  it('maps mime types to message media types', () => {
    expect(resolveUploadMediaType('image/png')).toBe('image');
    expect(resolveUploadMediaType('video/mp4')).toBe('video');
    expect(resolveUploadMediaType('audio/ogg')).toBe('audio');
    expect(resolveUploadMediaType('application/pdf')).toBe('document');
    expect(resolveUploadMediaType(undefined)).toBe('document');
  });
});
