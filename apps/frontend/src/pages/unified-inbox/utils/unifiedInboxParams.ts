/**
 * Pure helpers for the unified inbox data layer (list params, counts, paging).
 * Side-effect free so they can be unit tested without React or the network.
 */
import { EMPTY_COUNTS } from '../types/unifiedInboxViewTypes';
import type {
  InboxChannel,
  InboxCounts,
  InboxFolder,
} from '../types/unifiedInboxViewTypes';

export const INBOX_PAGE_SIZE = 50;

export interface InboxListParamsInput {
  folder: InboxFolder;
  channel: InboxChannel;
  search?: string | null;
  page?: number;
  limit?: number;
}

export interface PaginationLike {
  total?: number;
  page?: number;
  limit?: number;
  totalPages?: number;
}

/** Folder tabs are mapped onto the canonical backend query params. */
export const folderToQuery = (
  folder: InboxFolder,
): { folder?: string; unreadOnly?: string; isPinned?: string } => {
  switch (folder) {
    case 'unread':
      return { unreadOnly: 'true' };
    case 'unreplied':
      return { folder: 'unreplied' };
    case 'done':
      return { folder: 'done' };
    case 'pinned':
      return { isPinned: 'true' };
    default:
      return {};
  }
};

export const normalizeSearchParam = (
  value: string | null | undefined,
): string | null => {
  const trimmed = (value ?? '').trim();
  return trimmed.length > 0 ? trimmed : null;
};

export const buildInboxListParams = (
  input: InboxListParamsInput,
): URLSearchParams => {
  const params = new URLSearchParams();
  params.set('platform', input.channel);
  const search = normalizeSearchParam(input.search);
  if (search) params.set('search', search);
  const folderParams = folderToQuery(input.folder);
  Object.entries(folderParams).forEach(([key, value]) => {
    if (value) params.set(key, value);
  });
  params.set('page', String(Math.max(1, Math.trunc(input.page ?? 1))));
  params.set('limit', String(Math.max(1, Math.trunc(input.limit ?? INBOX_PAGE_SIZE))));
  return params;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const toCount = (value: unknown): number | null => {
  const numeric = typeof value === 'string' ? Number(value) : value;
  if (typeof numeric !== 'number' || !Number.isFinite(numeric)) return null;
  return numeric >= 0 ? Math.trunc(numeric) : null;
};

const toPositiveInt = (value: unknown): number | null => {
  const numeric = toCount(value);
  return numeric === null || numeric <= 0 ? null : numeric;
};

/**
 * Accepts the full `folders/counts` payload, the legacy list `counts` payload,
 * or an `{ success, data }` wrapper. Missing/invalid fields fall back to
 * `fallback` (previous counts) so partial payloads never zero the badges.
 */
export const normalizeInboxCounts = (
  raw: unknown,
  fallback: InboxCounts = EMPTY_COUNTS,
): InboxCounts => {
  const source =
    isRecord(raw) && isRecord(raw['data']) ? raw['data'] : raw;
  if (!isRecord(source)) return { ...fallback };

  const read = (key: keyof InboxCounts): number =>
    toCount(source[key as string]) ?? fallback[key];

  const facebook = read('facebook');
  const instagram = read('instagram');
  const whatsapp = read('whatsapp');
  const telegram = read('telegram');
  const channelSum = facebook + instagram + whatsapp + telegram;
  const all = toCount(source['all']) ?? (channelSum > 0 ? channelSum : fallback.all);

  return {
    all,
    unread: read('unread'),
    unreplied: read('unreplied'),
    done: read('done'),
    pinned: read('pinned'),
    facebook,
    instagram,
    whatsapp,
    telegram,
  };
};

export const getTotalPages = (
  pagination: PaginationLike | null | undefined,
  fallbackLimit: number = INBOX_PAGE_SIZE,
): number => {
  const explicit = toPositiveInt(pagination?.totalPages);
  if (explicit !== null) return explicit;
  const total = toCount(pagination?.total);
  if (total === null) return 1;
  const limit = toPositiveInt(pagination?.limit) ?? fallbackLimit;
  return Math.max(1, Math.ceil(total / limit));
};

export const getListHasMore = (
  pagination: PaginationLike | null | undefined,
  currentPage: number,
): boolean => getTotalPages(pagination) > currentPage;

/** Collapses whitespace and truncates long previews for list rows. */
export const formatPreviewText = (
  text: string | null | undefined,
  maxLength: number = 120,
): string => {
  if (!text) return '';
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxLength) return normalized;
  const limit = Math.max(1, Math.trunc(maxLength));
  return `${normalized.slice(0, limit - 1).trimEnd()}…`;
};

/** Prepends an older page of messages, dropping ids already rendered. */
export const mergeOlderMessages = <T extends { id: string }>(
  existing: T[],
  older: T[],
): T[] => {
  const seen = new Set(existing.map((message) => message.id));
  const fresh = older.filter((message) => {
    if (seen.has(message.id)) return false;
    seen.add(message.id);
    return true;
  });
  return [...fresh, ...existing];
};

export interface MessageAttachmentMeta {
  url: string;
  name: string;
  type: string;
}

export interface ReplyTarget {
  id: string;
  content: string;
}

/** Query params for the conversation messages endpoint (platform + WA ids). */
export const buildMessagesParams = (
  conversation: {
    platform: string;
    metadata?: Record<string, any> | null;
  },
  page: number,
): URLSearchParams => {
  const params = new URLSearchParams();
  params.set('platform', conversation.platform);
  const sessionId = conversation.metadata?.['sessionId'];
  const jid = conversation.metadata?.['jid'];
  if (sessionId) params.set('sessionId', String(sessionId));
  if (jid) params.set('jid', String(jid));
  params.set('page', String(Math.max(1, Math.trunc(page))));
  params.set('limit', String(INBOX_PAGE_SIZE));
  return params;
};

export const resolveUploadMediaType = (
  mimeType: string | null | undefined,
): 'image' | 'video' | 'audio' | 'document' => {
  const mime = mimeType ?? '';
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('audio/')) return 'audio';
  return 'document';
};

/**
 * Builds the sequential send payloads: text + first attachment in one call,
 * remaining attachments one call each; the reply quote rides on the first call.
 */
export const buildMessagePayloads = (
  text: string,
  attachments: MessageAttachmentMeta[],
  platform: string,
  replyTo?: ReplyTarget | null,
): Array<Record<string, unknown>> => {
  const mediaPayloads = attachments.map((attachment) => ({
    content: '',
    platform,
    type: attachment.type,
    mediaUrl: attachment.url,
    mediaFileName: attachment.name,
  }));
  const firstMedia = mediaPayloads[0];
  const payloads: Array<Record<string, unknown>> = text
    ? [
        {
          content: text,
          platform,
          ...(firstMedia
            ? {
                type: firstMedia['type'],
                mediaUrl: firstMedia['mediaUrl'],
                mediaFileName: firstMedia['mediaFileName'],
              }
            : {}),
        },
        ...mediaPayloads.slice(1),
      ]
    : mediaPayloads;
  const first = payloads[0];
  if (replyTo && first) {
    first['quotedMessageId'] = replyTo.id;
    first['quotedContent'] = replyTo.content;
  }
  return payloads;
};

