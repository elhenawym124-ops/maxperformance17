import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Send, X } from 'lucide-react';
import { apiClient } from '../../../../../services/api';
import { useModalA11y } from '../../../../../hooks/useModalA11y';
import { WorkspaceOrder } from '../../types';

interface WorkspaceForwardOrderModalProps {
  order: WorkspaceOrder | null;
  onClose: () => void;
}

type ChannelKey = 'whatsapp' | 'telegram';

interface ChannelResult {
  success: boolean;
  reason?: string | null;
  sent?: number;
  attempted?: number;
}

const REASON_LABELS: Record<string, string> = {
  outside_24h_window: 'خارج نافذة 24 ساعة (Meta Cloud يحتاج قالب معتمد)',
  no_session: 'لا توجد جلسة واتساب متصلة',
  no_telegram_chat_ids: 'لا يوجد Chat ID لتيليجرام',
  no_telegram_config: 'بوت تيليجرام غير مهيأ',
  no_recipients: 'لا يوجد مستقبلون مضافون في إعدادات الطلبات',
  channel_disabled: 'القناة متوقفة من الإعدادات',
};

export const WorkspaceForwardOrderModal: React.FC<WorkspaceForwardOrderModalProps> = ({ order, onClose }) => {
  const { i18n } = useTranslation();
  const isArabic = i18n.language.toLowerCase().startsWith('ar');
  const panelRef = useModalA11y(Boolean(order), onClose);
  const [channels, setChannels] = useState<Record<ChannelKey, boolean>>({ whatsapp: true, telegram: false });
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<{ whatsapp?: ChannelResult; telegram?: ChannelResult } | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!order) return null;

  const toggleChannel = (key: ChannelKey) => {
    setChannels((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const canSend = (channels.whatsapp || channels.telegram) && !sending;

  const handleSend = async () => {
    try {
      setSending(true);
      setError(null);
      setResult(null);
      const res = await apiClient.post<{
        success?: boolean;
        message?: string;
        data?: { whatsapp?: ChannelResult; telegram?: ChannelResult };
      }>(`/order-status-alerts/send/${encodeURIComponent(order.orderNumber)}`, { channels });
      if (res.data?.success) {
        setResult(res.data.data || {});
      } else {
        setError(res.data?.message || (isArabic ? 'تعذر إرسال الطلب' : 'Failed to send order'));
      }
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          (isArabic ? 'تعذر إرسال الطلب — راجع إعدادات القنوات' : 'Failed to send order'),
      );
    } finally {
      setSending(false);
    }
  };

  const renderResult = (label: string, channelResult?: ChannelResult) => {
    if (!channelResult) return null;
    const reason = channelResult.reason ? REASON_LABELS[channelResult.reason] || channelResult.reason : null;
    return (
      <div
        key={label}
        className={`rounded-lg border px-3 py-2 text-[11px] ${
          channelResult.success
            ? 'border-success/30 bg-success/5 text-success'
            : 'border-destructive/30 bg-destructive/5 text-destructive'
        }`}
      >
        <span className="font-semibold">{label}: </span>
        {channelResult.success
          ? `تم الإرسال (${channelResult.sent ?? 0}/${channelResult.attempted ?? channelResult.sent ?? 0})`
          : reason || 'فشل'}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={isArabic ? 'إرسال الطلب لواتساب أو تيليجرام' : 'Send order to WhatsApp or Telegram'}
      onClick={onClose}
    >
      <div
        ref={panelRef}
        className="w-full max-w-sm rounded-xl border border-border/70 bg-card p-5 shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="mb-3.5 flex items-start justify-between">
          <div>
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Send size={14} />
              </span>
              <h2 className="text-base font-bold text-foreground">
                {isArabic ? 'إرسال الطلب' : 'Send Order'}
              </h2>
            </div>
            <p className="mt-1 font-mono text-xs tabular-nums text-muted-foreground" dir="ltr">
              #{order.orderNumber} • {order.customerName || ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex gap-2">
          {(['whatsapp', 'telegram'] as ChannelKey[]).map((key) => {
            const checked = channels[key];
            return (
              <button
                key={key}
                type="button"
                role="checkbox"
                aria-checked={checked}
                onClick={() => toggleChannel(key)}
                disabled={sending}
                className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors disabled:opacity-50 ${
                  checked
                    ? 'border-primary/50 bg-primary/5 text-primary'
                    : 'border-border/70 bg-background text-muted-foreground hover:bg-muted/40'
                }`}
              >
                {key === 'whatsapp' ? (isArabic ? 'واتساب' : 'WhatsApp') : isArabic ? 'تيليجرام' : 'Telegram'}
              </button>
            );
          })}
        </div>

        {result && (
          <div className="mt-3 space-y-1.5">
            {renderResult(isArabic ? 'واتساب' : 'WhatsApp', result.whatsapp)}
            {renderResult(isArabic ? 'تيليجرام' : 'Telegram', result.telegram)}
          </div>
        )}

        {error && (
          <p className="mt-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-[11px] text-destructive">
            {error}
          </p>
        )}

        <div className="mt-5 flex items-center justify-end gap-2 border-t border-border/40 pt-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-border/70 bg-background px-3.5 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {isArabic ? 'إغلاق' : 'Close'}
          </button>
          <button
            type="button"
            onClick={handleSend}
            disabled={!canSend}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-primary-foreground shadow-xs transition-all active:scale-[0.98] hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {isArabic ? 'إرسال' : 'Send'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default WorkspaceForwardOrderModal;
