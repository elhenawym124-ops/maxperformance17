import { CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { LogStatusFilter } from "./api";
import { eventTone, formatDateTime, getEventLabels, TONE_DOT } from "./labels";
import { BandHeader, EmptyState } from "./primitives";
import { EducationFilterBar, EDUCATION_FILTER_FIELD } from "../education-management/EducationFilterBar";

const L = (isEn: boolean, ar: string, en: string) => (isEn ? en : ar);

const deliveryBadge = (log: any, isEn: boolean) => {
  const raw = String(log?.status || "").toUpperCase();
  if (raw === "READ") return { text: L(isEn, "تمت القراءة", "Read"), tone: "text-success", ok: true };
  if (raw === "DELIVERED") return { text: L(isEn, "تم التسليم", "Delivered"), tone: "text-success", ok: true };
  if (raw === "SENT") return { text: L(isEn, "تم الإرسال", "Sent"), tone: "text-primary", ok: true };
  if (raw === "PENDING") return { text: L(isEn, "قيد الانتظار", "Pending"), tone: "text-warning", ok: true };
  if (log?.success) return { text: L(isEn, "تم", "Sent"), tone: "text-success", ok: true };
  return { text: L(isEn, "فشل", "Failed"), tone: "text-destructive", ok: false };
};

export type LogsFilters = {
  status: LogStatusFilter;
  event: string;
  search: string;
  limit: number;
};

type Props = {
  logs: any[];
  isEn: boolean;
  filters: LogsFilters;
  onFilters: (next: LogsFilters) => void;
  error?: string | null;
};

export default function LogsView({ logs, isEn, filters, onFilters, error }: Props) {
  const labels = getEventLabels(isEn);
  const set = (patch: Partial<LogsFilters>) => onFilters({ ...filters, ...patch });
  const label = (type: string) => labels[type] || type;
  const activeCount =
    (filters.event ? 1 : 0) + (filters.status !== "all" ? 1 : 0) + (filters.limit !== 20 ? 1 : 0);

  return (
    <>
      <BandHeader
        title={L(isEn, "سجل الإرسال", "Delivery log")}
        trailing={
          <span className="text-[11px] text-muted-foreground">
            <span className="font-mono tabular-nums">{logs.length}</span> {L(isEn, "سجل", "entries")}
          </span>
        }
      />

      <div className="border-b border-border/70">
        <EducationFilterBar
          search={{
            value: filters.search,
            onChange: (search) => set({ search }),
            placeholder: L(isEn, "بحث برقم الهاتف", "Search phone"),
          }}
          activeCount={activeCount}
          onReset={() => set({ event: "", status: "all", limit: 20 })}
        >
          <select
            aria-label={L(isEn, "الأحداث", "Events")}
            value={filters.event}
            onChange={(e) => set({ event: e.target.value })}
            title={filters.event ? label(filters.event) : undefined}
            className={EDUCATION_FILTER_FIELD}
          >
            <option value="">{L(isEn, "كل الأحداث", "All events")}</option>
            {Object.entries(labels).map(([key, text]) => (
              <option key={key} value={key}>
                {text}
              </option>
            ))}
          </select>

          <select
            aria-label={L(isEn, "الحالة", "Status")}
            value={filters.status}
            onChange={(e) => set({ status: e.target.value as LogsFilters["status"] })}
            className={EDUCATION_FILTER_FIELD}
          >
            <option value="all">{L(isEn, "كل الحالات", "All statuses")}</option>
            <option value="success">{L(isEn, "الناجحة", "All sent")}</option>
            <option value="READ">{L(isEn, "تمت القراءة", "Read")}</option>
            <option value="DELIVERED">{L(isEn, "تم التسليم", "Delivered")}</option>
            <option value="SENT">{L(isEn, "تم الإرسال", "Sent only")}</option>
            <option value="failed">{L(isEn, "فشل", "Failed")}</option>
          </select>

          <select
            aria-label={L(isEn, "العدد", "Limit")}
            value={filters.limit}
            onChange={(e) => set({ limit: Number(e.target.value) })}
            className={cn(EDUCATION_FILTER_FIELD, "font-mono tabular-nums")}
          >
            {[20, 50, 100].map((limit) => (
              <option key={limit} value={limit}>
                {limit}
              </option>
            ))}
          </select>
        </EducationFilterBar>
      </div>

      {error ? (
        <EmptyState className="text-destructive" title={error} />
      ) : logs.length === 0 ? (
        <EmptyState title={L(isEn, "لا توجد إشعارات مطابقة", "No notifications match")} />
      ) : (
        <>
          <ul className="divide-y divide-border/70 sm:hidden">
            {logs.map((log, index) => {
              const badge = deliveryBadge(log, isEn);
              return (
                <li key={log.id || index} className="flex items-start justify-between gap-2 px-3 py-2.5">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className={cn("size-1.5 shrink-0 rounded-full", TONE_DOT[eventTone(log.eventType)])} />
                      <span className="truncate text-[11px] font-medium text-foreground">{label(log.eventType)}</span>
                    </div>
                    <div className="mt-0.5 flex gap-2 font-mono text-[10px] tabular-nums text-muted-foreground">
                      <span dir="ltr">{log.recipientPhone || "…"}</span>
                      <span>{formatDateTime(log.createdAt, isEn)}</span>
                    </div>
                  </div>
                  <span
                    className={cn("mt-0.5 inline-flex shrink-0 items-center gap-1 text-[10px] font-medium", badge.tone)}
                    title={!badge.ok ? log.reason || log.failureReason || "" : undefined}
                  >
                    {badge.ok ? <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> : <XCircle className="h-3 w-3" aria-hidden="true" />}
                    {badge.text}
                  </span>
                </li>
              );
            })}
          </ul>

          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-start text-xs">
              <thead>
                <tr className="border-b border-border/70 text-[11px] font-medium text-muted-foreground">
                  <th className="px-4 py-2 text-start font-medium">{L(isEn, "الحدث", "Event")}</th>
                  <th className="px-4 py-2 text-start font-medium">{L(isEn, "المستلم", "Recipient")}</th>
                  <th className="px-4 py-2 text-start font-medium">{L(isEn, "الحالة", "Status")}</th>
                  <th className="px-4 py-2 text-end font-medium">{L(isEn, "التوقيت", "Time")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {logs.map((log, index) => (
                  <tr key={log.id || index} className="transition-colors hover:bg-muted/40">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className={cn("size-1.5 shrink-0 rounded-full", TONE_DOT[eventTone(log.eventType)])} />
                        <span className="font-medium text-foreground">{label(log.eventType)}</span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-muted-foreground" dir="ltr">
                      {log.recipientPhone || "…"}
                    </td>
                    <td className="px-4 py-2.5">
                      {(() => {
                        const badge = deliveryBadge(log, isEn);
                        return (
                          <span
                            className={cn("inline-flex items-center gap-1 text-[11px] font-medium", badge.tone)}
                            title={!badge.ok ? log.reason || log.failureReason || "" : undefined}
                          >
                            {badge.ok ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <XCircle className="h-3.5 w-3.5" aria-hidden="true" />}
                            {badge.text}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="px-4 py-2.5 text-end font-mono tabular-nums text-muted-foreground">
                      {formatDateTime(log.createdAt, isEn)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
