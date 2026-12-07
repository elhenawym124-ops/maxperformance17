import { useCallback, useEffect, useState } from 'react';
import type { RefObject } from 'react';
import {
  Check,
  Copy,
  Facebook,
  Instagram,
  MessageCircle,
  Send,
  type LucideIcon,
} from 'lucide-react';
import type { UnifiedConversation } from '../../types/unifiedInboxTypes';

export type PanelPlatform = UnifiedConversation['platform'];

const PLATFORM_ICONS: Record<PanelPlatform, LucideIcon> = {
  facebook: Facebook,
  instagram: Instagram,
  whatsapp: MessageCircle,
  telegram: Send,
};

export const PLATFORM_LABEL_KEYS = {
  facebook: 'unifiedInbox.platforms.facebook',
  instagram: 'unifiedInbox.platforms.instagram',
  whatsapp: 'unifiedInbox.platforms.whatsapp',
  telegram: 'unifiedInbox.platforms.telegram',
} as const;

export type PlatformLabelKey = (typeof PLATFORM_LABEL_KEYS)[PanelPlatform];

export const platformLabelKey = (platform: string): PlatformLabelKey =>
  PLATFORM_LABEL_KEYS[platform as PanelPlatform] ?? PLATFORM_LABEL_KEYS.facebook;

export const PlatformIcon = ({
  platform,
  size = 12,
}: {
  platform: PanelPlatform;
  size?: number;
}) => {
  const Icon = PLATFORM_ICONS[platform] ?? MessageCircle;
  return <Icon size={size} aria-hidden="true" />;
};

export const initialsOf = (name?: string | null): string => {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.charAt(0) ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1]?.charAt(0) ?? '' : '';
  return `${first}${last}`.toUpperCase() || '?';
};

export const Avatar = ({
  name,
  src,
  className = '',
}: {
  name?: string | null;
  src?: string | null;
  className?: string;
}) => {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [src]);
  return (
    <span className={`mp-avatar ${className}`.trim()} aria-hidden="true">
      {src && !broken ? (
        <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} />
      ) : (
        initialsOf(name)
      )}
    </span>
  );
};

export const usePopoverDismiss = (
  open: boolean,
  close: () => void,
  ref: RefObject<HTMLElement>,
) => {
  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: MouseEvent) => {
      if (
        ref.current &&
        event.target instanceof Node &&
        !ref.current.contains(event.target)
      ) {
        close();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, close, ref]);
};

const COPY_FEEDBACK_MS = 1500;

export const ContactRow = ({
  icon: Icon,
  value,
  copyLabel,
}: {
  icon: LucideIcon;
  value: string;
  copyLabel: string;
}) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = window.setTimeout(() => setCopied(false), COPY_FEEDBACK_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const handleCopy = useCallback(() => {
    const clipboard = navigator.clipboard;
    if (!clipboard) return;
    void clipboard
      .writeText(value)
      .then(() => setCopied(true))
      .catch(() => undefined);
  }, [value]);

  const label = `${copyLabel}: ${value}`;

  return (
    <div className="mp-panel-contact">
      <Icon size={14} className="mp-panel-contact-icon" aria-hidden="true" />
      <span className="mp-panel-contact-value" dir="ltr">
        {value}
      </span>
      <button
        type="button"
        className="mp-panel-contact-copy"
        onClick={handleCopy}
        aria-label={label}
        title={label}
      >
        {copied ? (
          <Check size={13} aria-hidden="true" />
        ) : (
          <Copy size={13} aria-hidden="true" />
        )}
      </button>
    </div>
  );
};

export const PANEL_STATUSES = [
  { value: 'active', labelKey: 'unifiedInbox.status.active' },
  { value: 'pending', labelKey: 'unifiedInbox.status.pending' },
  { value: 'resolved', labelKey: 'unifiedInbox.status.resolved' },
  { value: 'closed', labelKey: 'unifiedInbox.status.closed' },
] as const;

export type PanelStatusValue = (typeof PANEL_STATUSES)[number]['value'];
export type PanelStatusLabelKey = (typeof PANEL_STATUSES)[number]['labelKey'];

const LEGACY_STATUS: Record<string, PanelStatusValue> = {
  active: 'active',
  open: 'active',
  pending: 'pending',
  resolved: 'resolved',
  done: 'resolved',
  closed: 'closed',
};

export const normalizeConversationStatus = (
  status?: string | null,
): PanelStatusValue =>
  LEGACY_STATUS[String(status ?? '').toLowerCase()] ?? 'active';

const STATUS_LABEL_KEYS: Record<PanelStatusValue, PanelStatusLabelKey> = {
  active: 'unifiedInbox.status.active',
  pending: 'unifiedInbox.status.pending',
  resolved: 'unifiedInbox.status.resolved',
  closed: 'unifiedInbox.status.closed',
};

export const conversationStatusLabelKey = (
  status?: string | null,
): PanelStatusLabelKey => STATUS_LABEL_KEYS[normalizeConversationStatus(status)];

export type OrderStatusLabelKey =
  | 'unifiedInbox.customer.orderStatus.completed'
  | 'unifiedInbox.customer.orderStatus.pending'
  | 'unifiedInbox.customer.orderStatus.cancelled'
  | 'unifiedInbox.customer.orderStatus.paymentPending'
  | 'unifiedInbox.customer.orderStatus.paymentCompleted'
  | 'unifiedInbox.customer.orderStatus.paymentPartiallyPaid'
  | 'unifiedInbox.customer.orderStatus.paymentFailed'
  | 'unifiedInbox.customer.orderStatus.paymentOnHold'
  | 'unifiedInbox.customer.orderStatus.paymentRefunded'
  | 'unifiedInbox.customer.orderStatus.paymentPartiallyRefunded'
  | 'unifiedInbox.customer.orderStatus.paymentNotSpecified';

const ORDER_STATUS_LABEL_KEYS: Record<string, OrderStatusLabelKey> = {
  COMPLETED: 'unifiedInbox.customer.orderStatus.completed',
  DELIVERED: 'unifiedInbox.customer.orderStatus.completed',
  PENDING: 'unifiedInbox.customer.orderStatus.pending',
  CANCELLED: 'unifiedInbox.customer.orderStatus.cancelled',
  PAYMENTPENDING: 'unifiedInbox.customer.orderStatus.paymentPending',
  PAYMENTCOMPLETED: 'unifiedInbox.customer.orderStatus.paymentCompleted',
  PAYMENTPARTIALLYPAID:
    'unifiedInbox.customer.orderStatus.paymentPartiallyPaid',
  PAYMENTFAILED: 'unifiedInbox.customer.orderStatus.paymentFailed',
  PAYMENTONHOLD: 'unifiedInbox.customer.orderStatus.paymentOnHold',
  PAYMENTREFUNDED: 'unifiedInbox.customer.orderStatus.paymentRefunded',
  PAYMENTPARTIALLYREFUNDED:
    'unifiedInbox.customer.orderStatus.paymentPartiallyRefunded',
  PAYMENTNOTSPECIFIED:
    'unifiedInbox.customer.orderStatus.paymentNotSpecified',
};

export type OrderStatusTone = 'success' | 'warning' | 'danger' | 'muted';

export const orderStatusLabelKey = (
  status?: string | null,
): OrderStatusLabelKey | null => {
  const normalized = String(status ?? '')
    .replace(/[\s_-]+/g, '')
    .toUpperCase();
  return ORDER_STATUS_LABEL_KEYS[normalized] ?? null;
};

export const orderStatusTone = (status?: string | null): OrderStatusTone => {
  const normalized = String(status ?? '')
    .replace(/[\s_-]+/g, '')
    .toUpperCase();
  if (/CANCEL|REFUND|FAIL|RETURN/.test(normalized)) return 'danger';
  if (/PENDING|HOLD|PARTIAL|AWAIT|PROCESS/.test(normalized)) return 'warning';
  if (/COMPLET|DELIVER|PAID|SHIPP|CONFIRM/.test(normalized)) return 'success';
  return 'muted';
};

export const formatEgp = (value: unknown, language: string): string => {
  const amount = Number(value ?? 0);
  try {
    return new Intl.NumberFormat(language, {
      style: 'currency',
      currency: 'EGP',
      maximumFractionDigits: 0,
    }).format(Number.isFinite(amount) ? amount : 0);
  } catch {
    return String(Number.isFinite(amount) ? amount : 0);
  }
};

export const formatPanelDate = (value: unknown, language: string): string => {
  const date = new Date(String(value ?? ''));
  if (Number.isNaN(date.getTime())) return '';
  try {
    return date.toLocaleDateString(language, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return date.toLocaleDateString();
  }
};
