import React from "react";
import { Calendar, MessageCircle, Phone, AlertCircle, RefreshCw } from "lucide-react";
import type {
  ReturnWhatsappLogItem,
  ReturnWhatsappSummary,
} from "../../../services/returnService";
import {
  ReturnWhatsappStatusBadge,
  formatWhatsappTimestamp,
  getWhatsappEventLabel,
  getWhatsappLogTimestamp,
} from "./returnWhatsappUtils";

interface ReturnWhatsappLogsTabProps {
  logs: ReturnWhatsappLogItem[];
  summary?: ReturnWhatsappSummary;
  loading: boolean;
}

export const ReturnWhatsappLogsTab: React.FC<ReturnWhatsappLogsTabProps> = ({
  logs,
  summary,
  loading,
}) => {
  if (loading && logs.length === 0) {
    return (
      <div className="py-12 text-center text-muted-foreground space-y-2">
        <RefreshCw className="size-5 animate-spin mx-auto text-primary" />
        <p className="text-sm">جاري تحميل سجل إشعارات الواتساب...</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {summary && summary.totalCount > 0 && (
        <div className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-muted/30 p-3 text-center">
          <div>
            <div className="text-[11px] text-muted-foreground">إجمالي الإشعارات</div>
            <div className="text-base font-bold font-mono tabular-nums text-foreground">
              {summary.totalCount}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-muted-foreground">تم الإرسال</div>
            <div className="text-base font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
              {summary.sentCount}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-muted-foreground">فشل الإرسال</div>
            <div className="text-base font-bold font-mono tabular-nums text-destructive">
              {summary.failedCount}
            </div>
          </div>
        </div>
      )}

      {logs.length === 0 ? (
        <div className="text-center py-10 bg-muted/40 rounded-lg border border-border/60 space-y-2">
          <MessageCircle className="size-7 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-medium text-foreground">
            لم يتم إرسال أي إشعار واتساب تلقائي لهذا الطلب حتى الآن
          </p>
          <p className="text-xs text-muted-foreground">
            تظهر هنا إشعارات الواتساب التلقائية المسجلة في سجل الإشعارات للطلب أو المرتجع.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {logs.map((log) => {
            const ts = getWhatsappLogTimestamp(log);
            return (
              <div
                key={log.id}
                className="rounded-lg border border-border bg-card p-3.5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ReturnWhatsappStatusBadge status={log.status} />
                    <span className="text-xs font-semibold text-foreground">
                      {getWhatsappEventLabel(log)}
                    </span>
                  </div>
                  {ts && (
                    <span className="text-xs text-muted-foreground flex items-center gap-1 tabular-nums">
                      <Calendar className="size-3" />
                      {formatWhatsappTimestamp(ts)}
                    </span>
                  )}
                </div>

                {log.recipientPhone && (
                  <div className="text-[11px] text-muted-foreground flex items-center gap-1 font-mono" dir="ltr">
                    <Phone className="size-3" />
                    <span>{log.recipientPhone}</span>
                  </div>
                )}

                {log.content && (
                  <p className="text-xs text-foreground/90 bg-muted/40 border border-border/50 rounded-md p-2.5 whitespace-pre-wrap leading-relaxed">
                    {log.content}
                  </p>
                )}

                {log.status === "FAILED" && log.failureReason && (
                  <div className="flex items-start gap-1.5 text-xs text-destructive bg-rose-500/10 border border-destructive/20 rounded-md p-2">
                    <AlertCircle className="size-3.5 shrink-0 mt-0.5" />
                    <span>{log.failureReason}</span>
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
