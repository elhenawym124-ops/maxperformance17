import React from "react";
import { Archive, ArrowRight, Trash2 } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { ARCHIVE_FILTERS, itemTypeLabel } from "./types";
import { useAgencyArchive } from "./useAgencyArchive";

/** تأكيد على خطوتين للحذف النهائي — بدون window.confirm. */
const ArmButton: React.FC<{
  label: string;
  busy: boolean;
  onConfirm: () => void;
}> = ({ label, busy, onConfirm }) => {
  const [armed, setArmed] = React.useState(false);

  React.useEffect(() => {
    if (!armed) return;
    const timer = window.setTimeout(() => setArmed(false), 4000);
    return () => window.clearTimeout(timer);
  }, [armed]);

  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={busy}
      onClick={() => (armed ? onConfirm() : setArmed(true))}
      aria-label={armed ? `تأكيد ${label}` : label}
      className={`h-8 px-2 text-[12px] font-bold ${
        armed ? "bg-destructive/10 text-destructive hover:bg-destructive/20" : "text-destructive"
      }`}
    >
      <Trash2 className="me-1 size-3.5" />
      {armed ? "تأكيد الحذف النهائي؟" : label}
    </Button>
  );
};

const formatArchivedAt = (iso: string | null) => {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("ar-EG", { day: "2-digit", month: "short", year: "numeric" });
};

const remainingTone = (daysLeft: number) =>
  daysLeft <= 3 ? "text-destructive" : daysLeft <= 7 ? "text-warning" : "text-muted-foreground";

export const AgencyArchiveTab: React.FC = () => {
  const a = useAgencyArchive();

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-[15px] font-bold text-foreground">الأرشيف</h2>
          <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-bold tabular-nums text-muted-foreground">
            {a.items.length}
          </span>
        </div>
        <p className="text-[12px] text-muted-foreground">
          الحذف النهائي تلقائي بعد <span className="font-bold tabular-nums text-foreground">{a.retentionDays}</span> يوم
        </p>
      </div>

      <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
        {ARCHIVE_FILTERS.map(({ key, label }) => {
          const active = a.filter === key;
          const count = a.counts[key] || 0;
          return (
            <button
              key={key}
              type="button"
              onClick={() => a.setFilter(key)}
              aria-pressed={active}
              className={`min-h-[36px] shrink-0 rounded-lg px-3 py-1.5 text-[12px] font-bold transition-colors ${
                active
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {label}
              {count > 0 && (
                <span
                  className={`ms-1.5 rounded-full px-1.5 text-[11px] tabular-nums ${
                    active ? "bg-card/25 text-primary-foreground" : "bg-muted-foreground/15"
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {a.loading ? (
        <div className="flex items-center justify-center rounded-xl border border-border/70 bg-card py-14">
          <div className="size-6 animate-spin rounded-full border-2 border-primary/30 border-t-primary" />
        </div>
      ) : a.error ? (
        <div className="space-y-3 rounded-xl border border-dashed border-border/70 bg-card px-4 py-12 text-center">
          <p className="text-[13px] font-bold text-foreground">{a.error}</p>
          <Button type="button" size="sm" variant="outline" className="h-9 text-[12px] font-bold" onClick={a.fetchArchive}>
            إعادة المحاولة
          </Button>
        </div>
      ) : a.visibleItems.length === 0 ? (
        <div className="space-y-2 rounded-xl border border-dashed border-border/70 bg-card px-4 py-14 text-center">
          <Archive className="mx-auto size-8 text-muted-foreground/50" />
          <h3 className="text-[14px] font-bold text-foreground">الأرشيف فاضي</h3>
          <p className="text-[12px] text-muted-foreground">
            أي عنصر بتحذفه من الوكالة بيتنقل هنا، وتقدر ترجّعه أو تحذفه نهائيًا.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-border/70 rounded-xl border border-border/70 bg-card">
          {a.visibleItems.map((item) => {
            const busy = a.busyId === item.id;
            return (
              <div
                key={item.id}
                className="flex flex-col gap-2 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-[13px] font-bold text-foreground">
                      {item.name || "بدون اسم"}
                    </span>
                    <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                      {itemTypeLabel(item)}
                    </span>
                    {item.parentName && (
                      <span className="truncate text-[11px] text-muted-foreground">· {item.parentName}</span>
                    )}
                  </div>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11px] text-muted-foreground">
                    <span className="tabular-nums">أُرشف {formatArchivedAt(item.archivedAt)}</span>
                    <span className={`font-bold tabular-nums ${remainingTone(item.daysLeft)}`}>
                      {item.daysLeft > 0 ? `باقي ${item.daysLeft} يوم` : "بيتحذف الآن"}
                    </span>
                    {item.archivedBy && <span>· {item.archivedBy}</span>}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => a.restore(item)}
                    aria-label={`استرجاع ${item.name || itemTypeLabel(item)}`}
                    className="h-8 px-2 text-[12px] font-bold"
                  >
                    <ArrowRight className="me-1 size-3.5" />
                    استرجاع
                  </Button>
                  <ArmButton
                    label="حذف نهائي"
                    busy={busy}
                    onConfirm={() => a.purge(item)}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default AgencyArchiveTab;
