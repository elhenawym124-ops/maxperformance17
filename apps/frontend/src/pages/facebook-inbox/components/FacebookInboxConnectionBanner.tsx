import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Link2, X } from 'lucide-react';
import { apiClient } from '@/services/apiClient';

interface InboxHealth {
  needsReconnect: boolean;
  lastInboundAt: string | null;
  hoursSinceLastInbound: number | null;
  pages?: Array<{ pageId: string; pageName?: string | null; ok: boolean; reason?: string | null }>;
  hasBlindThreads?: boolean;
  blindThreads24h?: number;
}

const HEALTH_POLL_MS = 5 * 60 * 1000;
const BANNER_DISMISSED_STORAGE_KEY = 'maxp_fb_inbox_connection_banner_dismissed';

const formatLastInbound = (health: InboxHealth): string | null => {
  if (!health.lastInboundAt) return null;
  const date = new Date(health.lastInboundAt);
  if (Number.isNaN(date.getTime())) return null;
  const hours = health.hoursSinceLastInbound;
  if (typeof hours === 'number' && hours < 1) return 'أقل من ساعة';
  if (typeof hours === 'number' && hours < 24) return `${Math.floor(hours)} ساعة`;
  return date.toLocaleString('ar-EG', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
};

/**
 * بانر صادق لحالة اتصال فيسبوك داخل صندوق الرسايل.
 * المشكلة اللي بيمنعها: الصندوق يفضل يعرض رسايل امبارح من غير ما حد يعرف
 * إن ميتا بقت مش بتوصّل رسايل جديدة (توكن الصفحة اتلغي / صلاحيات اتشالت).
 */
const FacebookInboxConnectionBanner: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [health, setHealth] = useState<InboxHealth | null>(null);
  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(BANNER_DISMISSED_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });

  const handleDismiss = () => {
    setDismissed(true);
    try {
      window.sessionStorage.setItem(BANNER_DISMISSED_STORAGE_KEY, '1');
    } catch {
      // ignore storage failures
    }
  };

  useEffect(() => {
    let alive = true;

    const load = async () => {
      try {
        const response = await apiClient.get('/facebook/oauth/inbox-health');
        if (alive && response.data?.success) {
          setHealth(response.data.data as InboxHealth);
        }
      } catch {
        // البانر تشخيصي — فشل الفحص ما يزعجش المستخدم
      }
    };

    load();
    const timer = window.setInterval(load, HEALTH_POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  if (dismissed || (!health?.needsReconnect && !health?.hasBlindThreads)) return null;

  const isBlindThreadState = !health?.needsReconnect && Boolean(health?.hasBlindThreads);
  const blindCount = health?.blindThreads24h || 0;
  const lastInbound = formatLastInbound(health);
  const pageNames = (health.pages || [])
    .filter((page) => !page.ok)
    .map((page) => page.pageName)
    .filter(Boolean)
    .slice(0, 2)
    .join('، ');

  const fullBannerText = isBlindThreadState
    ? `${t('facebookInbox.blindThreadsTitle', 'فيسبوك بيرد على عملاء من غير ما الرسايل توصلنا')} — ${t(
        'facebookInbox.blindThreadsBody',
        '{{count}} محادثة اترد عليها من فيسبوك من غير ما تتحفظ رسالة العميل عندنا. راجع أتمتة Meta Business Suite (الردود التلقائية / AI) وخلّي التطبيق هو مستقبل المحادثات.',
        { count: blindCount }
      )}`
    : `${t('facebookInbox.connectionLostTitle', 'الرسايل الجديدة مش بتوصل من فيسبوك')} — ${t('facebookInbox.connectionLostBody', 'اتصال الصفحة محتاج إعادة ربط.')}${
        lastInbound
          ? ` ${t('facebookInbox.lastInbound', 'آخر رسالة مستلمة')}: ${lastInbound}.`
          : ''
      }${pageNames ? ` (${pageNames})` : ''}`;

  return (
    <div
      role="alert"
      className="flex items-center gap-2 border-b border-warning/40 bg-warning/10 px-2.5 py-1.5 text-[11.5px] text-foreground sm:px-3.5"
    >
      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
      <p className="min-w-0 flex-1 truncate text-start leading-5" title={fullBannerText}>
        {isBlindThreadState ? (
          <>
            <span className="font-semibold">
              {t('facebookInbox.blindThreadsTitle', 'فيسبوك بيرد على عملاء من غير ما الرسايل توصلنا')}
            </span>
            <span className="text-muted-foreground">
              {' — '}
              {t(
                'facebookInbox.blindThreadsBody',
                '{{count}} محادثة اترد عليها من فيسبوك من غير ما تتحفظ رسالة العميل عندنا. راجع أتمتة Meta Business Suite (الردود التلقائية / AI) وخلّي التطبيق هو مستقبل المحادثات.',
                { count: blindCount }
              )}
            </span>
          </>
        ) : (
          <>
            <span className="font-semibold">
              {t('facebookInbox.connectionLostTitle', 'الرسايل الجديدة مش بتوصل من فيسبوك')}
            </span>
            <span className="text-muted-foreground">
              {' — '}
              {t('facebookInbox.connectionLostBody', 'اتصال الصفحة محتاج إعادة ربط.')}
              {lastInbound
                ? ` ${t('facebookInbox.lastInbound', 'آخر رسالة مستلمة')}: ${lastInbound}.`
                : ''}
              {pageNames ? ` (${pageNames})` : ''}
            </span>
          </>
        )}
      </p>
      <button
        type="button"
        onClick={() => navigate('/settings/facebook-oauth')}
        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-warning/50 px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:bg-warning/20 active:scale-[0.97] cursor-pointer"
      >
        <Link2 className="h-3 w-3" aria-hidden="true" />
        {isBlindThreadState
          ? t('facebookInbox.blindThreadsCta', 'إعدادات فيسبوك')
          : t('facebookInbox.reconnectCta', 'إعادة ربط فيسبوك')}
      </button>
      <button
        type="button"
        onClick={handleDismiss}
        className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-warning/20 hover:text-foreground cursor-pointer"
        aria-label={t('common.dismiss', 'إغلاق')}
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
};

export default FacebookInboxConnectionBanner;
