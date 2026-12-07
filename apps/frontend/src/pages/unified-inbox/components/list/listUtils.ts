/**
 * Internal helpers for the unified-inbox conversation list (Builder B scope).
 * Icons are lucide outline glyphs so platform marks inherit `currentColor`
 * (no brand hex anywhere — platform semantic tokens only).
 */
import {
  Instagram,
  Layers,
  MessageCircle,
  Phone,
  Send,
  type LucideIcon,
} from 'lucide-react';
import type { InboxChannel } from '../../types/unifiedInboxViewTypes';
import type { UnifiedConversation } from '../../types/unifiedInboxTypes';

export const CHANNEL_ICONS: Record<InboxChannel, LucideIcon> = {
  all: Layers,
  facebook: MessageCircle,
  instagram: Instagram,
  whatsapp: Phone,
  telegram: Send,
};

const DAY_MS = 86_400_000;

const startOfDay = (value: Date): number =>
  new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();

/** Row timestamp: HH:mm today, i18n "yesterday", dd/MM otherwise. */
export const formatRowTime = (
  iso: string | null | undefined,
  language: string,
  yesterdayLabel: string,
): string => {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const dayDelta = Math.round(
    (startOfDay(new Date()) - startOfDay(date)) / DAY_MS,
  );
  const locale = language === 'ar' ? 'ar-EG' : 'en-GB';
  if (dayDelta <= 0) {
    return date.toLocaleTimeString(locale, {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }
  if (dayDelta === 1) return yesterdayLabel;
  return date.toLocaleDateString(locale, {
    day: '2-digit',
    month: '2-digit',
  });
};

/** Single letter avatar fallback (works for Arabic and Latin names). */
export const getInitial = (name?: string | null): string => {
  const trimmed = (name || '').trim();
  return trimmed ? trimmed.charAt(0) : '?';
};

/** Value used by ConversationRow's memo comparator. */
export const lastMessageKey = (conversation: UnifiedConversation): string =>
  [
    conversation.lastMessage,
    conversation.lastMessageTime,
    conversation.lastMessageIsFromCustomer ? '1' : '0',
  ].join('|');

/** Caps unread counters at 99+ like Meta Business Suite. */
export const formatUnreadCount = (count: number): string =>
  count > 99 ? '99+' : String(count);
