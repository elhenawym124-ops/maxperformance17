import React, { useCallback, useEffect, useState } from "react";
import { History, Loader2, RefreshCcw, Send } from "lucide-react";
import { apiClient } from "../../../services/api";
import type { OrderAlertLogEntry } from "./types";

interface DeliveryLogSectionProps {
  refreshToken?: number;
  limit?: number;
}

const FAILURE_LABELS: Record<string, string> = {
  outside_24h_window: "خارج نافذة 24 ساعة (Meta Cloud يحتاج قالب معتمد)",
  no_session: "لا توجد جلسة واتساب متصلة",
  no_template: "لا يوجد قالب معتمد",
  no_telegram_chat_ids: "لا يوجد Chat ID لتيليجرام",
  no_telegram_config: "بوت تيليجرام غير مهيأ",
  no_recipients: "لا يوجد مستقبلون",
  channel_disabled: "القناة متوقفة من الإعدادات",
  send_failed: "فشل الإرسال",
};

export function formatAlertTime(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("ar-EG", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function describeFailureReason(reason?: string | null): string {
  if (!reason) return "";
  const key = String(reason).trim();
  return FAILURE_LABELS[key] || key;
}

export const DeliveryLogSection: React.FC<DeliveryLogSectionProps> = ({ refreshToken = 0, limit = 20 }) => {
  const [entries, setEntries] = useState<OrderAlertLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const res = await apiClient.get<{ success?: boolean; data?: OrderAlertLogEntry[] }>(
        `/order-status-alerts/logs?limit=${limit}`,
      );
      const list = res?.data?.data;
      setEntries(Array.isArray(list) ? list : []);
    } catch (error) {
      console.error("Error loading order alert logs:", error);
      setFailed(true);
      setEntries([]);
    } finally {
      setLoading(false);
    }
  }, [limit]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs, refreshToken]);

  return (
    <div className="bg-card border border-border/70 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
          <History className="w-4 h-4 text-primary" />
          آخر محاولات الإرسال
        </h2>
        <button
          type="button"
          onClick={() => void loadLogs()}
          disabled={loading}
          aria-label="تحديث سجل الإرسال"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-medium disabled:opacity-50 cursor-pointer"
        >
          <RefreshCcw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
          <span>تحديث</span>
        </button>
      </div>

      {loading && entries.length === 0 ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground py-3">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>جاري تحميل السجل…</span>
        </div>
      ) : failed ? (
        <div className="text-xs text-destructive py-2">تعذر تحميل سجل الإرسال — أعد المحاولة.</div>
      ) : entries.length === 0 ? (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground py-2">
          <Send className="w-3.5 h-3.5" />
          <span>لا توجد محاولات إرسال بعد — استخدم «جرّب رسالة الطلب» لعمل أول اختبار.</span>
        </div>
      ) : (
        <div className="divide-y divide-border/60 -mx-1">
          {entries.map((entry) => {
            const isSent = entry.status === "SENT" || entry.status === "DELIVERED" || entry.status === "READ";
            return (
              <div
                key={entry.id}
                data-testid="order-alert-log-row"
                className="flex flex-wrap items-center justify-between gap-2 px-1 py-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded border ${
                      entry.channel === "telegram"
                        ? "bg-sky-500/10 text-sky-600 border-sky-500/20 dark:text-sky-400"
                        : "bg-success/10 text-success border-success/20"
                    }`}
                  >
                    {entry.channel === "telegram" ? "تيليجرام" : "واتساب"}
                  </span>
                  <span className="text-xs text-foreground font-mono tabular-nums truncate" dir="ltr">
                    {entry.recipient}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="text-muted-foreground tabular-nums">{formatAlertTime(entry.createdAt)}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded border ${
                      isSent
                        ? "bg-success/10 text-success border-success/20"
                        : "bg-destructive/10 text-destructive border-destructive/20"
                    }`}
                  >
                    {isSent ? "تم الإرسال" : "فشل"}
                  </span>
                </div>
                {!isSent && entry.reason && (
                  <div className="w-full text-[11px] text-muted-foreground">
                    {describeFailureReason(entry.reason)}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default DeliveryLogSection;
