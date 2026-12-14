import { CheckCircle2, Search, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { LogStatusFilter } from "./api";
import { eventTone, formatDateTime, getEventLabels, TONE_DOT } from "./labels";
import { BandHeader, EmptyState } from "./primitives";

const L = (isEn: boolean, ar: string, en: string) => (isEn ? en : ar);

const CONTROL =
  "h-8 shrink-0 rounded-lg border border-input bg-background px-2 text-[11px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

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

  return (
    <>
      <BandHeader
        title={L(isEn, "سجل الإرسال", "Delivery log")}
        trailing={
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
            {logs.length} {L(isEn, "سجل", "entries")}
          </span>
        }
      />

      <div className="flex items-center gap-2 overflow-x-auto border-b border-border/70 px-3 py-2 no-scrollbar sm:px-4">
        <div className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-input bg-background ps-2">
          <Search className="size-3.5 shrink-0 text-muted-foreground" />
          <input
            value={filters.search}
            onChange={(e) => set({ search: e.target.value })}
            placeholder={L(isEn, "بحث برقم الهاتف", "Search phone")}
            inputMode="tel"
            dir="ltr"
            className="w-24 bg-transparent pe-2 sm:w-36 font-mono text-[11px] tabular-nums text-foreground placeholder:font-sans placeholder:text-muted-foreground focus:outline-none sm:w-36"
          />
        </div>

        <select
          value={filters.event}
          onChange={(e) => set({ event: e.target.value })}
          title={filters.event ? label(filters.event) : undefined}
          className={cn(CONTROL, "max-w-[5.5rem] sm:max-w-[10rem]")}
        >
          <option value="">{L(isEn, "الأحداث", "Events")}</option>
          {Object.entries(labels).map(([key, text]) => (
            <option key={key} value={key}>
              {text}
            </option>
          ))}
        </select>

        <select
          value={filters.status}
          onChange={(e) => set({ status: e.target.value as LogsFilters["status"] })}
          className={cn(CONTROL, "max-w-[7rem]")}
        >
          <option value="all">{L(isEn, "الحالة", "Status")}</option>
          <option value="success">{L(isEn, "الناجحة", "All sent")}</option>
          <option value="READ">{L(isEn, "تمت القراءة", "Read")}</option>
          <option value="DELIVERED">{L(isEn, "تم التسليم", "Delivered")}</option>
          <option value="SENT">{L(isEn, "تم الإرسال", "Sent only")}</option>
          <option value="failed">{L(isEn, "فشل", "Failed")}</option>
        </select>

        <select
          value={filters.limit}
          onChange={(e) => set({ limit: Number(e.target.value) })}
          className={cn(CONTROL, "w-14 font-mono tabular-nums")}
        >
          {[20, 50, 100].map((limit) => (
            <option key={limit} value={limit}>
              {limit}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <EmptyState
          className="text-destructive"
          title={L(isEn, "تعذر تحميل السجل", "Could not load the log")}
          hint={error}
        />
      ) : logs.length === 0 ? (
        <EmptyState
          title={L(isEn, "لا توجد إشعارات مطابقة", "No notifications match")}
          hint={L(
            isEn,
            "جرّب توسيع الفلاتر أو إرسال إشعار تجريبي من تبويب القوالب.",
            "Widen the filters or send a test notification from the templates tab.",
          )}
        />
      ) : (
        <>
          <ul className="divide-y divide-border/60 sm:hidden">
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
                    {badge.ok ? <CheckCircle2 className="size-3" /> : <XCircle className="size-3" />}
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
              <tbody className="divide-y divide-border/60">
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
                            {badge.ok ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />}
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
