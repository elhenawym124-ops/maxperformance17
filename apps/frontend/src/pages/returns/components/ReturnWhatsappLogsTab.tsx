import React from "react";
import { Calendar, MessageCircle, Phone, AlertCircle, RefreshCw } from "lucide-react";
import type {
  ReturnWhatsappLogItem,
  ReturnWhatsappSummary,
} from "../../../services/returnService";
import {
  ReturnWhatsappStatusBadge,
  getWhatsappEventLabel,
  getWhatsappLogTimestamp,
} from "./returnWhatsappUtils";
import { formatReturnDateTime } from "./returnDateFormat";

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
        <div className="grid grid-cols-3 gap-2 rounded-md bg-muted/40 p-3 text-center">
          <div>
            <div className="text-[11px] text-muted-foreground">إجمالي الإشعارات</div>
            <div className="text-base font-semibold font-mono tabular-nums text-foreground">
              {summary.totalCount}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-muted-foreground">تم الإرسال</div>
            <div className="text-base font-semibold font-mono tabular-nums text-success">
              {summary.sentCount}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-muted-foreground">فشل الإرسال</div>
            <div className="text-base font-semibold font-mono tabular-nums text-destructive">
              {summary.failedCount}
            </div>
          </div>
        </div>
      )}

      {logs.length === 0 ? (
        <div className="space-y-2 rounded-md bg-muted/40 py-10 text-center">
          <MessageCircle className="size-7 mx-auto text-muted-foreground/60" />
          <p className="text-sm font-medium text-foreground">
            لم يتم إرسال أي إشعار واتساب تلقائي لهذا الطلب حتى الآن
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border/70">
          {logs.map((log) => {
            const ts = getWhatsappLogTimestamp(log);
            return (
              <li key={log.id} className="space-y-2 py-3 first:pt-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ReturnWhatsappStatusBadge status={log.status} />
                    <span className="text-xs font-semibold text-foreground">
                      {getWhatsappEventLabel(log)}
                    </span>
                  </div>
                  {ts && (
                    <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                      <Calendar className="size-3" />
                      {formatReturnDateTime(ts)}
                    </span>
                  )}
                </div>

                {log.recipientPhone && (
                  <div
                    className="flex items-center justify-end gap-1 font-mono text-[11px] tabular-nums text-muted-foreground"
                    dir="ltr"
                  >
                    <Phone className="size-3" />
                    <span>{log.recipientPhone}</span>
                  </div>
                )}

                {log.content && (
                  <p className="whitespace-pre-wrap rounded-md bg-muted/40 p-2.5 text-xs leading-relaxed text-foreground/90">
                    {log.content}
                  </p>
                )}

                {log.status === "FAILED" && log.failureReason && (
                  <div className="flex items-start gap-1.5 rounded-md bg-destructive/10 p-2 text-xs text-destructive">
                    <AlertCircle className="size-3.5 shrink-0 mt-0.5" />
                    <span>{log.failureReason}</span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
