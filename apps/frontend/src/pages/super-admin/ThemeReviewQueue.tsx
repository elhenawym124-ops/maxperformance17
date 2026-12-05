import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  themeMarketplaceService,
  type ThemeReleaseRecord,
} from "../../services/themeMarketplaceService";

const PENDING_STATUSES = ["IN_REVIEW", "CHANGES_REQUESTED", "APPROVED"];

const STAGES = [
  ["Features", "الأقسام والصفحات الأساسية"],
  ["Performance", "الحجم والأداء"],
  ["Technical", "السلامة والروابط"],
  ["Design & UX", "التصميم وتجربة الاستخدام"],
  ["Pre-launch", "الجاهزية للنشر"],
] as const;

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

  const gate = selected?.gateReport;
  const stageStatus = (index: number) => {
    if (!gate) return "pending";
    if (index === 0) return gate.valid ? "pass" : "fail";
    if (index === 1) return gate.warnings.length === 0 ? "pass" : "warn";
    if (index === 2) return gate.valid ? "pass" : "fail";
    return "pending";
  };

  return (
    <div dir="rtl" className="space-y-5">
      <div className="rounded-xl bg-petrol px-6 py-5 text-white">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-8">
            <div className="text-sm font-semibold tracking-tight">
              MaxP <span className="font-normal text-white/60">partners</span>
            </div>
            <nav className="flex items-center gap-4 text-xs">
              <span className="text-white">Review queue</span>
              <span className="text-white/60">Approved</span>
              <span className="text-white/60">Published</span>
              <span className="text-white/60">Rejected</span>
            </nav>
          </div>
          <span className="text-xs text-white/80">{releases.length} pending</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_1fr]">
        <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
          <div className="border-b border-border/70 px-4 py-3 text-sm font-semibold">Themes</div>
          {releases.length === 0 ? (
            <div className="p-6 text-sm text-muted-foreground">لا توجد طلبات.</div>
          ) : (
            releases.map((r) => (
              <button
                key={r.id}
                onClick={() => setSelectedId(r.id)}
                className={`block w-full border-b border-border/70 px-4 py-3 text-right text-sm last:border-0 ${
                  r.id === selectedId ? "bg-muted/40" : ""
                }`}
              >
                <div className="font-medium">{r.slug}</div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">v{r.version} — {r.status}</div>
              </button>
            ))
          )}
        </div>

        <div className="rounded-xl border border-border/70 bg-card p-5">
          {!selected ? (
            <div className="py-16 text-center text-sm text-muted-foreground">اختر طلبًا من القائمة.</div>
          ) : (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h1 className="text-xl font-semibold">{selected.slug}</h1>
                  <p className="mt-1 text-sm text-muted-foreground">Version {selected.version}</p>
                </div>
                <div className="text-end">
                  <div className="text-2xl font-semibold tabular-nums">{gate?.score ?? "—"}</div>
                  <div className="text-[11px] text-muted-foreground">Validation score</div>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                {STAGES.map(([name, desc], index) => {
                  const status = stageStatus(index);
                  const cls =
                    status === "pass"
                      ? "bg-emerald-50 text-emerald-700"
                      : status === "warn"
                        ? "bg-amber-50 text-amber-700"
                        : status === "fail"
                          ? "bg-red-50 text-red-700"
                          : "bg-muted text-muted-foreground";
                  const label =
                    status === "pass" ? "Pass" : status === "warn" ? "Warning" : status === "fail" ? "Fail" : "Pending";
                  return (
                    <div key={name} className="rounded-lg border border-border/70 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium">{name}</span>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] ${cls}`}>{label}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-muted-foreground">{desc}</p>
                    </div>
                  );
                })}
              </div>

              {gate?.errors?.length ? (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                  {gate.errors.slice(0, 6).map((error) => <div key={error}>{error}</div>)}
                </div>
              ) : null}

              <div>
                <label className="mb-2 block text-sm font-medium">Review notes</label>
                <textarea
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="ملاحظات للمطور"
                  className="min-h-[90px] w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {selected.status === "APPROVED" ? (
                  <button
                    className="rounded-lg bg-black px-4 py-2 text-sm font-medium text-white active:scale-[0.97]"
                    disabled={busy}
                    onClick={() => act(() => themeMarketplaceService.publishRelease(selected.id), "تم النشر")}
                  >
                    Publish
                  </button>
                ) : (
                  <button
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white active:scale-[0.97]"
                    disabled={busy}
                    onClick={() => act(() => themeMarketplaceService.approveRelease(selected.id), "تم القبول")}
                  >
                    Approve
                  </button>
                )}
                <button
                  className="rounded-lg border border-border/70 px-4 py-2 text-sm active:scale-[0.97]"
                  disabled={busy}
                  onClick={() => act(() => themeMarketplaceService.requestChanges(selected.id, notes), "تم طلب تعديلات")}
                >
                  Request changes
                </button>
                <button
                  className="rounded-lg bg-red-50 px-4 py-2 text-sm font-medium text-red-700 active:scale-[0.97]"
                  disabled={busy}
                  onClick={() => act(() => themeMarketplaceService.rejectRelease(selected.id, notes), "تم الرفض")}
                >
                  Reject
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
