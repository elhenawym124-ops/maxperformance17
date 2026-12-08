import React, { useEffect, useMemo, useRef, useState } from 'react';
import { buildWhatsAppUrl } from '../sections/elements/WhatsAppCtaElement';
import { useStorefrontTheme } from '../engine/ThemeProvider';

export type FloatingContactChannelId =
  | 'whatsapp'
  | 'phone'
  | 'messenger'
  | 'instagram'
  | 'telegram'
  | 'tiktok';

export interface FloatingContactChannelInput {
  enabled?: boolean;
  value?: string;
  message?: string;
}

export interface FloatingContactConfig {
  enabled?: boolean;
  position?: 'end' | 'start';
  whatsapp?: { enabled?: boolean; phoneNumber?: string; message?: string };
  phone?: { enabled?: boolean; number?: string };
  messenger?: { enabled?: boolean; url?: string };
  instagram?: { enabled?: boolean; url?: string };
  telegram?: { enabled?: boolean; url?: string };
  tiktok?: { enabled?: boolean; url?: string };
}

export interface ResolvedContactChannel {
  id: FloatingContactChannelId;
  labelAr: string;
  labelEn: string;
  href: string;
  external: boolean;
  badgeClass: string;
}

const normalizeExternalUrl = (raw: string, baseUrl: string): string => {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const handle = trimmed.replace(/^@+/, '').replace(/^\/+/, '');
  return `${baseUrl}${handle}`;
};

const normalizePhoneHref = (raw: string): string => {
  const cleaned = raw.replace(/[^+\d]/g, '');
  return cleaned ? `tel:${cleaned}` : '';
};

export function resolveFloatingContactConfig(
  designTokens?: Record<string, unknown> | null,
): FloatingContactConfig {
  const tokens = designTokens && typeof designTokens === 'object' ? designTokens : {};
  const fc = (tokens['floatingContact'] as FloatingContactConfig | undefined) || {};
  const legacyWa = (tokens['whatsapp'] as { enabled?: boolean; phoneNumber?: string; message?: string } | undefined) || {};

  const waPhone = fc.whatsapp?.phoneNumber ?? legacyWa.phoneNumber ?? '';
  const waMessage = fc.whatsapp?.message ?? legacyWa.message ?? 'مرحباً، أود الاستفسار عن منتج...';
  const waEnabled = fc.whatsapp?.enabled ?? (Boolean(legacyWa.enabled) || Boolean(waPhone.trim()));

  const masterEnabled =
    typeof fc.enabled === 'boolean' ? fc.enabled : Boolean(legacyWa.enabled);

  return {
    enabled: masterEnabled,
    position: fc.position === 'start' ? 'start' : 'end',
    whatsapp: {
      enabled: waEnabled,
      phoneNumber: waPhone,
      message: waMessage,
    },
    phone: {
      enabled: Boolean(fc.phone?.enabled),
      number: fc.phone?.number ?? '',
    },
    messenger: {
      enabled: Boolean(fc.messenger?.enabled),
      url: fc.messenger?.url ?? '',
    },
    instagram: {
      enabled: Boolean(fc.instagram?.enabled),
      url: fc.instagram?.url ?? '',
    },
    telegram: {
      enabled: Boolean(fc.telegram?.enabled),
      url: fc.telegram?.url ?? '',
    },
    tiktok: {
      enabled: Boolean(fc.tiktok?.enabled),
      url: fc.tiktok?.url ?? '',
    },
  };
}

export function buildActiveContactChannels(
  config: FloatingContactConfig,
  whatsappMessageOverride?: string,
): ResolvedContactChannel[] {
  if (!config.enabled) return [];

  const channels: ResolvedContactChannel[] = [];

  if (config.whatsapp?.enabled && config.whatsapp.phoneNumber?.trim()) {
    const href = buildWhatsAppUrl(
      config.whatsapp.phoneNumber,
      whatsappMessageOverride ?? config.whatsapp.message,
    );
    if (href && href !== '#') {
      channels.push({
        id: 'whatsapp',
        labelAr: 'واتساب',
        labelEn: 'WhatsApp',
        href,
        external: true,
        badgeClass: 'bg-emerald-500 text-white hover:bg-emerald-600',
      });
    }
  }

  if (config.phone?.enabled && config.phone.number?.trim()) {
    const href = normalizePhoneHref(config.phone.number);
    if (href) {
      channels.push({
        id: 'phone',
        labelAr: 'اتصال هاتفي',
        labelEn: 'Call Us',
        href,
        external: false,
        badgeClass: 'bg-sky-600 text-white hover:bg-sky-700',
      });
    }
  }

  if (config.messenger?.enabled && config.messenger.url?.trim()) {
    const href = normalizeExternalUrl(config.messenger.url, 'https://m.me/');
    if (href) {
      channels.push({
        id: 'messenger',
        labelAr: 'ماسنجر',
        labelEn: 'Messenger',
        href,
        external: true,
        badgeClass: 'bg-blue-600 text-white hover:bg-blue-700',
      });
    }
  }

  if (config.instagram?.enabled && config.instagram.url?.trim()) {
    const href = normalizeExternalUrl(config.instagram.url, 'https://instagram.com/');
    if (href) {
      channels.push({
        id: 'instagram',
        labelAr: 'إنستجرام',
        labelEn: 'Instagram',
        href,
        external: true,
        badgeClass: 'bg-pink-600 text-white hover:bg-pink-700',
      });
    }
  }

  if (config.telegram?.enabled && config.telegram.url?.trim()) {
    const href = normalizeExternalUrl(config.telegram.url, 'https://t.me/');
    if (href) {
      channels.push({
        id: 'telegram',
        labelAr: 'تيليجرام',
        labelEn: 'Telegram',
        href,
        external: true,
        badgeClass: 'bg-cyan-600 text-white hover:bg-cyan-700',
      });
    }
  }

  if (config.tiktok?.enabled && config.tiktok.url?.trim()) {
    const href = normalizeExternalUrl(config.tiktok.url, 'https://tiktok.com/@');
    if (href) {
      channels.push({
        id: 'tiktok',
        labelAr: 'تيك توك',
        labelEn: 'TikTok',
        href,
        external: true,
        badgeClass: 'bg-slate-900 text-white hover:bg-black',
      });
    }
  }

  return channels;
}

const ChannelIcon: React.FC<{ id: FloatingContactChannelId; className?: string }> = ({
  id,
  className = 'h-5 w-5',
}) => {
  switch (id) {
    case 'whatsapp':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L0 24l6.335-1.662c1.746.953 3.71 1.456 5.711 1.457h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
        </svg>
      );
    case 'phone':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.77 19.77 0 0 1-8.63-3.07 19.3 19.3 0 0 1-6-6A19.77 19.77 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.9.33 1.79.62 2.65a2 2 0 0 1-.45 2.11L8 9.77a16 16 0 0 0 6.23 6.23l1.29-1.28a2 2 0 0 1 2.11-.45c.86.29 1.75.5 2.65.62A2 2 0 0 1 22 16.92Z" />
        </svg>
      );
    case 'messenger':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M12 2C6.36 2 2 6.13 2 11.7c0 2.91 1.19 5.44 3.14 7.17.16.14.26.35.27.57l.05 1.78c.02.57.61.94 1.13.71l1.98-.87c.17-.08.36-.1.54-.05.91.25 1.88.39 2.89.39 5.64 0 10-4.13 10-9.7C22 6.13 17.64 2 12 2Zm5.95 7.46-2.93 4.65a1.5 1.5 0 0 1-2.17.4l-2.34-1.75a.6.6 0 0 0-.72 0l-3.16 2.4c-.42.32-.97-.18-.69-.63l2.93-4.65a1.5 1.5 0 0 1 2.17-.4l2.34 1.75a.6.6 0 0 0 .72 0l3.16-2.4c.42-.32.97.18.69.63Z" />
        </svg>
      );
    case 'instagram':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
          <circle cx="12" cy="12" r="3.8" />
          <circle cx="17.2" cy="6.8" r="0.9" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'telegram':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M21.4 4.6 2.9 11.7c-1.2.5-1.2 1.2-.2 1.5l4.7 1.5 1.8 5.5c.2.6.1.9.8.9.6 0 .8-.3 1.1-.6l2.3-2.2 4.7 3.5c.9.5 1.5.2 1.7-.8l3.1-14.6c.3-1.3-.5-1.9-1.5-1.8ZM8.4 14.3l9.9-6.2c.5-.3.9-.1.5.2l-8 7.2-.3 3.4-2.1-4.6Z" />
        </svg>
      );
    case 'tiktok':
      return (
        <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
          <path d="M14.7 3h2.9c.2 1.7 1.3 3.2 3 3.8v2.9a7.06 7.06 0 0 1-3-.8v5.6a5.5 5.5 0 1 1-5.5-5.5c.3 0 .6 0 .9.1v3a2.5 2.5 0 1 0 1.7 2.4V3Z" />
        </svg>
      );
  }
};

const ContactHubIcon: React.FC<{ className?: string }> = ({ className = 'h-6 w-6' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5Z" />
    <circle cx="9.5" cy="11.5" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="12.5" cy="11.5" r="0.8" fill="currentColor" stroke="none" />
    <circle cx="15.5" cy="11.5" r="0.8" fill="currentColor" stroke="none" />
  </svg>
);

export interface FloatingContactWidgetProps {
  designTokens?: Record<string, unknown> | null;
  locale?: 'ar' | 'en';
  hasMobileBottomNav?: boolean;
  routePageKey?: string;
  pathname?: string;
}

export const FloatingContactWidget: React.FC<FloatingContactWidgetProps> = ({
  designTokens,
  locale = 'ar',
  hasMobileBottomNav = false,
  routePageKey,
  pathname = '',
}) => {
  const [open, setOpen] = useState(false);
  const [pdpProductTitle, setPdpProductTitle] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const { theme } = useStorefrontTheme();

  const isCheckoutPage =
    routePageKey === 'checkout' || /\/checkout(?:\/|$)/i.test(pathname);
  const isProductPage = routePageKey === 'pdp';
  const isArabic = locale !== 'en';

  useEffect(() => {
    setOpen(false);
    if (!isProductPage || typeof document === 'undefined') {
      setPdpProductTitle('');
      return;
    }
    const readTitle = () => {
      const h1Text = document.querySelector('h1')?.textContent?.trim() || '';
      setPdpProductTitle(h1Text);
    };
    readTitle();
    const timer = window.setTimeout(readTitle, 350);
    return () => window.clearTimeout(timer);
  }, [isProductPage, pathname]);

  const config = useMemo(
    () => resolveFloatingContactConfig(designTokens),
    [designTokens],
  );

  const whatsappMessageOverride = useMemo(() => {
    if (!isProductPage || typeof window === 'undefined') return undefined;
    const pageUrl = window.location.href;
    const title = pdpProductTitle || document.querySelector('h1')?.textContent?.trim() || '';
    if (title) {
      return isArabic
        ? `مرحباً، أود الاستفسار عن: ${title}\n${pageUrl}`
        : `Hello, I'd like to ask about: ${title}\n${pageUrl}`;
    }
    const base = config.whatsapp?.message?.trim();
    return base ? `${base}\n${pageUrl}` : pageUrl;
  }, [isProductPage, pdpProductTitle, isArabic, config.whatsapp?.message, open, pathname]);

  const channels = useMemo(
    () => buildActiveContactChannels(config, whatsappMessageOverride),
    [config, whatsappMessageOverride],
  );

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  if (
    theme?.id === 'craft-demo' ||
    theme?.id === 'marketplace-avenue-ar' ||
    isCheckoutPage ||
    channels.length === 0
  ) {
    return null;
  }

  const sideClass = config.position === 'start' ? 'start-4 sm:start-6' : 'end-4 sm:end-6';
  const bottomClass = hasMobileBottomNav ? 'bottom-20 md:bottom-6' : 'bottom-5 sm:bottom-6';

  if (channels.length === 1 && channels[0]) {
    const single = channels[0];
    const label = isArabic ? single.labelAr : single.labelEn;
    return (
      <div
        ref={containerRef}
        data-testid="floating-contact-widget"
        className={`fixed z-40 ${bottomClass} ${sideClass}`}
      >
        <a
          href={single.href}
          target={single.external ? '_blank' : undefined}
          rel={single.external ? 'noopener noreferrer' : undefined}
          aria-label={label}
          title={label}
          className={`flex h-12 w-12 items-center justify-center rounded-full shadow-lg transition-transform duration-150 hover:scale-105 active:scale-95 ${single.badgeClass}`}
        >
          <ChannelIcon id={single.id} className="h-6 w-6" />
        </a>
      </div>
    );
  }

  const primaryChannel = channels[0]!;
  const toggleLabel = isArabic ? 'تواصل معنا' : 'Contact Us';

  return (
    <div
      ref={containerRef}
      data-testid="floating-contact-widget"
      className={`fixed z-40 flex flex-col items-center gap-2.5 ${bottomClass} ${sideClass}`}
    >
      <style>{`@keyframes fcPopIn{from{opacity:0;transform:translateY(10px) scale(.85)}to{opacity:1;transform:translateY(0) scale(1)}}`}</style>
      {open && (
        <div
          role="menu"
          className="flex flex-col items-center gap-2.5"
        >
          {channels.map((ch, idx) => {
            const label = isArabic ? ch.labelAr : ch.labelEn;
            const delayMs = (channels.length - 1 - idx) * 40;
            return (
              <a
                key={ch.id}
                role="menuitem"
                href={ch.href}
                target={ch.external ? '_blank' : undefined}
                rel={ch.external ? 'noopener noreferrer' : undefined}
                onClick={() => setOpen(false)}
                aria-label={label}
                title={label}
                style={{ animation: `fcPopIn 180ms cubic-bezier(.22,1,.36,1) ${delayMs}ms both` }}
                className={`flex h-11 w-11 items-center justify-center rounded-full shadow-lg transition-transform duration-150 hover:scale-105 active:scale-95 ${ch.badgeClass}`}
              >
                <ChannelIcon id={ch.id} className="h-5 w-5" />
              </a>
            );
          })}
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={toggleLabel}
        title={toggleLabel}
        className={`flex h-12 w-12 items-center justify-center rounded-full shadow-lg transition-all duration-200 hover:scale-105 active:scale-95 ${
          open
            ? 'bg-slate-900 text-white rotate-90'
            : primaryChannel.badgeClass
        }`}
      >
        {open ? (
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        ) : (
          <ContactHubIcon className="h-6 w-6" />
        )}
      </button>
    </div>
  );
};

export default FloatingContactWidget;
