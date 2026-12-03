import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  themeMarketplaceService,
  type ThemeReleaseRecord,
} from "../../services/themeMarketplaceService";

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  DRAFT: { label: "مسودة", cls: "bg-muted text-muted-foreground" },
  IN_REVIEW: { label: "تحت المراجعة", cls: "bg-amber-50 text-amber-700" },
  CHANGES_REQUESTED: { label: "مطلوب تعديلات", cls: "bg-amber-50 text-amber-700" },
  APPROVED: { label: "مقبول", cls: "bg-emerald-50 text-emerald-700" },
  PUBLISHED: { label: "منشور", cls: "bg-emerald-50 text-emerald-700" },
  REJECTED: { label: "مرفوض", cls: "bg-red-50 text-red-700" },
  YANKED: { label: "مسحوب", cls: "bg-muted text-muted-foreground" },
};

export default function ThemeDeveloperDashboard() {
  const navigate = useNavigate();
  const [releases, setReleases] = useState<ThemeReleaseRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    themeMarketplaceService
      .listDeveloperReleases()
      .then(setReleases)
      .catch(() => toast.error("تعذر تحميل القوالب"))
      .finally(() => setLoading(false));
  }, []);

  const submit = async (releaseId: string) => {
    setBusyId(releaseId);
    try {
      await themeMarketplaceService.submitForReview(releaseId);
      toast.success("تم الإرسال للمراجعة");
      setReleases(await themeMarketplaceService.listDeveloperReleases());
    } catch {
      toast.error("تعذر الإرسال للمراجعة");
    } finally {
      setBusyId(null);
    }
  };

  const published = releases.filter((r) => r.status === "PUBLISHED").length;
  const inReview = releases.filter((r) => ["IN_REVIEW", "CHANGES_REQUESTED"].includes(r.status)).length;

  return (
    <div dir="rtl" className="p-6 md:p-8">
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">قوالبي</h1>
          <p className="text-sm text-muted-foreground mt-1">إدارة إصدارات القوالب ومتابعة المراجعة.</p>
        </div>
        <button
          className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white active:scale-[0.97]"
          onClick={() => navigate("/theme-developer/submit")}
        >
          تقديم قالب جديد
        </button>
      </div>

      <div className="grid grid-cols-2 gap-4 mb-6">
        <div className="rounded-lg border border-border/70 bg-card p-4">
          <div className="text-xs text-muted-foreground">منشور</div>
          <div className="text-2xl font-semibold tabular-nums">{published}</div>
        </div>
        <div className="rounded-lg border border-border/70 bg-card p-4">
          <div className="text-xs text-muted-foreground">تحت المراجعة</div>
          <div className="text-2xl font-semibold tabular-nums">{inReview}</div>
        </div>
      </div>

      <div className="rounded-lg border border-border/70 bg-card overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border/70 text-right text-xs text-muted-foreground">
              <th className="px-4 py-3 font-medium">القالب</th>
              <th className="px-4 py-3 font-medium">الإصدار</th>
              <th className="px-4 py-3 font-medium">الحالة</th>
              <th className="px-4 py-3 font-medium">الدرجة</th>
              <th className="px-4 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">جارٍ التحميل…</td></tr>
            ) : releases.length === 0 ? (
              <tr><td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">لا توجد قوالب بعد.</td></tr>
            ) : (
              releases.map((release) => {
                const meta = STATUS_LABELS[release.status] ?? STATUS_LABELS.DRAFT;
                return (
                  <tr key={release.id} className="border-b border-border/70 last:border-0">
                    <td className="px-4 py-3 font-medium">{release.slug}</td>
                    <td className="px-4 py-3 tabular-nums">{release.version}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-xs ${meta.cls}`}>{meta.label}</span>
                    </td>
                    <td className="px-4 py-3 tabular-nums">{release.gateReport?.score ?? "—"}</td>
                    <td className="px-4 py-3 text-left">
                      {["DRAFT", "CHANGES_REQUESTED"].includes(release.status) && (
                        <button
                          className="rounded-md border border-border/70 px-3 py-1 text-xs active:scale-[0.97]"
                          disabled={busyId === release.id}
                          onClick={() => submit(release.id)}
                        >
                          {busyId === release.id ? "جارٍ…" : "إرسال للمراجعة"}
                        </button>
                      )}
                      {release.status === "REJECTED" && release.reviewNotes && (
                        <span className="text-xs text-red-600">{release.reviewNotes}</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
