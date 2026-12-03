import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  themeMarketplaceService,
  type ThemeReleaseRecord,
} from "../../services/themeMarketplaceService";

const PENDING_STATUSES = ["IN_REVIEW", "CHANGES_REQUESTED", "APPROVED"];

export default function ThemeReviewQueue() {
  const [releases, setReleases] = useState<ThemeReleaseRecord[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    themeMarketplaceService
      .listReleases()
      .then((all) => setReleases(all.filter((r) => PENDING_STATUSES.includes(r.status))))
      .catch(() => toast.error("تعذر تحميل طلبات المراجعة"));
  }, []);

  const selected = useMemo(
    () => releases.find((r) => r.id === selectedId) ?? null,
    [releases, selectedId],
  );

  const refresh = async () => {
    const all = await themeMarketplaceService.listReleases();
    setReleases(all.filter((r) => PENDING_STATUSES.includes(r.status)));
  };

  const act = async (fn: () => Promise<unknown>, success: string) => {
    if (!selected) return;
    setBusy(true);
    try {
      await fn();
      toast.success(success);
      setNotes("");
      await refresh();
      setSelectedId(null);
    } catch {
      toast.error("تعذر تنفيذ الإجراء");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div dir="rtl" className="p-6 md:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-foreground">مراجعة القوالب</h1>
        <p className="text-sm text-muted-foreground mt-1">{releases.length} طلب بانتظار الإجراء.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4">
        <div className="rounded-lg border border-border/70 bg-card overflow-hidden">
          {releases.length === 0 ? (
            <div className="p-6 text-sm text-muted-foreground">لا توجد طلبات.</div>
          ) : (
            releases.map((r) => (
              <button
                key={r.id}
                onClick={() => setSelectedId(r.id)}
                className={`block w-full text-right px-4 py-3 border-b border-border/70 last:border-0 text-sm ${
                  r.id === selectedId ? "bg-muted/40" : ""
                }`}
              >
                <div className="font-medium">{r.slug}</div>
                <div className="text-xs text-muted-foreground">
                  v{r.version} — {r.status}
                </div>
              </button>
            ))
          )}
        </div>

        <div className="rounded-lg border border-border/70 bg-card p-4">
          {!selected ? (
            <div className="p-6 text-sm text-muted-foreground">اختر طلبًا من القائمة.</div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-lg font-semibold">{selected.slug}</div>
                  <div className="text-sm text-muted-foreground">الإصدار {selected.version}</div>
                </div>
                <span className="text-sm tabular-nums">الدرجة: {selected.gateReport?.score ?? "—"}</span>
              </div>

              {selected.gateReport?.errors?.length ? (
                <ul className="space-y-1 text-sm text-red-700">
                  {selected.gateReport.errors.map((e) => <li key={e}>{e}</li>)}
                </ul>
              ) : null}

              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ملاحظات المراجعة"
                className="w-full rounded-md border border-border/70 bg-card px-3 py-2 text-sm min-h-[80px]"
              />

              <div className="flex gap-3">
                {selected.status === "APPROVED" ? (
                  <button
                    className="rounded-lg bg-petrol px-4 py-2 text-sm font-medium text-white active:scale-[0.97]"
                    disabled={busy}
                    onClick={() => act(() => themeMarketplaceService.publishRelease(selected.id), "تم النشر")}
                  >
                    نشر
                  </button>
                ) : (
                  <button
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white active:scale-[0.97]"
                    disabled={busy}
                    onClick={() => act(() => themeMarketplaceService.approveRelease(selected.id), "تم القبول")}
                  >
                    قبول
                  </button>
                )}
                <button
                  className="rounded-lg border border-border/70 px-4 py-2 text-sm active:scale-[0.97]"
                  disabled={busy}
                  onClick={() => act(() => themeMarketplaceService.requestChanges(selected.id, notes), "تم طلب تعديلات")}
                >
                  طلب تعديلات
                </button>
                <button
                  className="rounded-lg bg-red-50 px-4 py-2 text-sm font-medium text-red-700 active:scale-[0.97]"
                  disabled={busy}
                  onClick={() => act(() => themeMarketplaceService.rejectRelease(selected.id, notes), "تم الرفض")}
                >
                  رفض
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
