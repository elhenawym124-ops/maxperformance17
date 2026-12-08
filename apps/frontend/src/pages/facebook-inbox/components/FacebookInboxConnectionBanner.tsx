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
  const [dismissed, setDismissed] = useState(false);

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

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground sm:px-4"
    >
      <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-start leading-5">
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
        className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-warning/50 px-2 py-1 font-medium text-foreground transition-colors hover:bg-warning/20 active:scale-[0.97]"
      >
        <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
        {isBlindThreadState
          ? t('facebookInbox.blindThreadsCta', 'إعدادات فيسبوك')
          : t('facebookInbox.reconnectCta', 'إعادة ربط فيسبوك')}
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="shrink-0 rounded p-1 text-muted-foreground hover:bg-warning/20 hover:text-foreground"
        aria-label={t('common.dismiss', 'إغلاق')}
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
};

export default FacebookInboxConnectionBanner;
