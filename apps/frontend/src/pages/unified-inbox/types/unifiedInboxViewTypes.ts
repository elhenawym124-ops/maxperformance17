/**
 * Unified Inbox — view-layer contracts (icons, folders, channels, modes).
 * API/domain types live in ./unifiedInboxTypes.ts and stay untouched.
 */

export type InboxFolder = 'all' | 'unread' | 'unreplied' | 'done' | 'pinned';

export type InboxChannel =
  | 'all'
  | 'facebook'
  | 'instagram'
  | 'whatsapp'
  | 'telegram';

export type InboxMode = 'messages' | 'fb-comments' | 'ig-comments';

export type CustomerPanelTab = 'info' | 'orders' | 'timeline' | 'agent';

export interface InboxCounts {
  all: number;
  unread: number;
  unreplied: number;
  done: number;
  pinned: number;
  facebook: number;
  instagram: number;
  whatsapp: number;
  telegram: number;
}

export const EMPTY_COUNTS: InboxCounts = {
  all: 0,
  unread: 0,
  unreplied: 0,
  done: 0,
  pinned: 0,
  facebook: 0,
  instagram: 0,
  whatsapp: 0,
  telegram: 0,
};

export const INBOX_FOLDERS: InboxFolder[] = [
  'all',
  'unread',
  'unreplied',
  'done',
  'pinned',
];

export const INBOX_CHANNELS: InboxChannel[] = [
  'all',
  'facebook',
  'instagram',
  'whatsapp',
  'telegram',
];

export const CHANNEL_I18N: Record<Exclude<InboxChannel, 'all'>, string> = {
  facebook: 'unifiedInbox.platforms.facebook',
  instagram: 'unifiedInbox.platforms.instagram',
  whatsapp: 'unifiedInbox.platforms.whatsapp',
  telegram: 'unifiedInbox.platforms.telegram',
};

/** Chat message delivery ticks. */
export type MessageDeliveryState = 'sending' | 'sent' | 'delivered' | 'read' | 'failed';
