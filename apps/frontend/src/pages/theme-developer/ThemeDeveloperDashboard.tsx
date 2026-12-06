import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  themeMarketplaceService,
  type ThemeDeveloperThemeMetric,
  type ThemeReleaseRecord,
} from "../../services/themeMarketplaceService";
import { buildThemeDemoUrl } from "../marketplace/themeDemoUrl";
import DeveloperPortalLayout from "./DeveloperPortalLayout";

const FALLBACK_STATUS = { label: "مسودة", cls: "bg-muted text-muted-foreground" };

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  DRAFT: FALLBACK_STATUS,
  IN_REVIEW: { label: "تحت المراجعة", cls: "bg-amber-50 text-amber-700" },
  CHANGES_REQUESTED: { label: "مطلوب تعديلات", cls: "bg-amber-50 text-amber-700" },
  APPROVED: { label: "مقبول", cls: "bg-emerald-50 text-emerald-700" },
  PUBLISHED: { label: "منشور", cls: "bg-emerald-50 text-emerald-700" },
  REJECTED: { label: "مرفوض", cls: "bg-red-50 text-red-700" },
  YANKED: { label: "مسحوب", cls: "bg-muted text-muted-foreground" },
};

const FILTER_TABS = [
  { id: "ALL", label: "الكل" },
  { id: "PUBLISHED", label: "منشور" },
  { id: "IN_REVIEW", label: "تحت المراجعة" },
  { id: "DRAFT", label: "مسودة" },
  { id: "REJECTED", label: "مرفوض / تعديلات" },
] as const;

export default function ThemeDeveloperDashboard() {
  const navigate = useNavigate();
  const [releases, setReleases] = useState<ThemeReleaseRecord[]>([]);
  const [themeMetrics, setThemeMetrics] = useState<Map<string, ThemeDeveloperThemeMetric>>(new Map());
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = async () => {
    const [releaseList, analytics] = await Promise.all([
      themeMarketplaceService.listDeveloperReleases(),
      themeMarketplaceService.getDeveloperAnalytics().catch(() => null),
    ]);
    setReleases(releaseList);
    if (analytics?.themes) {
      setThemeMetrics(new Map(analytics.themes.map((item) => [item.slug, item])));
    }
  };

  useEffect(() => {
    loadData()
      .catch(() => toast.error("تعذر تحميل القوالب"))
      .finally(() => setLoading(false));
  }, []);

  const submit = async (releaseId: string) => {
    setBusyId(releaseId);
    try {
      await themeMarketplaceService.submitForReview(releaseId);
      toast.success("تم الإرسال للمراجعة");
      await loadData();
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر الإرسال للمراجعة");
    } finally {
      setBusyId(null);
    }
  };

  const withdraw = async (releaseId: string) => {
    setBusyId(releaseId);
    try {
      await themeMarketplaceService.withdrawDeveloperRelease(releaseId);
      toast.success("تم سحب الإصدار إلى المسودات");
      await loadData();
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر سحب الإصدار");
    } finally {
      setBusyId(null);
    }
  };

  const removeDraft = async (release: ThemeReleaseRecord) => {
    if (!window.confirm(`هل تريد حذف المسودة ${release.slug} v${release.version} نهائياً؟`)) {
      return;
    }
    setBusyId(release.id);
    try {
      await themeMarketplaceService.deleteDeveloperDraft(release.id);
      toast.success("تم حذف المسودة");
      await loadData();
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر حذف المسودة");
    } finally {
      setBusyId(null);
    }
  };

  const preview = async (release: ThemeReleaseRecord) => {
    const previewWindow = window.open("", "_blank");
    setBusyId(release.id);
    try {
      const { token } = await themeMarketplaceService.createDeveloperPreviewToken(release.id);
      const url = buildThemeDemoUrl({
        themeId: release.slug,
        releaseId: release.id,
        previewToken: token,
      });
      if (previewWindow) {
        previewWindow.opener = null;
        previewWindow.location.href = url;
      } else {
        window.location.assign(url);
      }
    } catch {
      previewWindow?.close();
      toast.error("تعذر فتح معاينة القالب");
    } finally {
      setBusyId(null);
    }
  };

  const filteredReleases = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return releases.filter((release) => {
      if (statusFilter === "PUBLISHED" && release.status !== "PUBLISHED") return false;
      if (
        statusFilter === "IN_REVIEW" &&
        !["IN_REVIEW", "APPROVED"].includes(release.status)
      ) {
        return false;
      }
      if (statusFilter === "DRAFT" && release.status !== "DRAFT") return false;
      if (
        statusFilter === "REJECTED" &&
        !["REJECTED", "CHANGES_REQUESTED"].includes(release.status)
      ) {
        return false;
      }
      if (!q) return true;
      return `${release.slug} ${release.version}`.toLowerCase().includes(q);
    });
  }, [releases, statusFilter, searchQuery]);

  const published = releases.filter((r) => r.status === "PUBLISHED").length;
  const inReview = releases.filter((r) =>
    ["IN_REVIEW", "CHANGES_REQUESTED", "APPROVED"].includes(r.status),
  ).length;
  const rejected = releases.filter((r) => r.status === "REJECTED").length;
  const totalInstalls = Array.from(themeMetrics.values()).reduce(
    (sum, item) => sum + item.installations,
    0,
  );

  return (
    <DeveloperPortalLayout>
      <div className="space-y-5">
        <div className="rounded-xl border border-border/70 bg-card p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <h1 className="text-2xl font-semibold text-foreground">
                قوالبي في MaxP Theme Store
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                قدّم قوالبك، عاينها قبل النشر، أدر الإصدارات، وتابع التثبيتات وملاحظات الإدارة.
              </p>
            </div>
            <button
              type="button"
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white active:scale-[0.97]"
              onClick={() => navigate("/developer/submit")}
            >
              تقديم قالب جديد
            </button>
          </div>

          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["منشور", published],
              ["تحت المراجعة", inReview],
              ["مرفوض", rejected],
              ["إجمالي التثبيتات", totalInstalls],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg border border-border/70 bg-background p-4">
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
          <div className="flex flex-col gap-3 border-b border-border/70 px-5 py-3 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {FILTER_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`rounded-lg px-2.5 py-1 text-xs transition-colors ${
                    statusFilter === tab.id
                      ? "bg-petrol font-medium text-white"
                      : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="بحث بالمعرّف أو الإصدار..."
                  className="h-8 rounded-lg border border-border/70 bg-background ps-8 pe-3 text-xs outline-none"
                />
              </div>
              <button
                type="button"
                className="shrink-0 text-xs font-medium text-emerald-700 hover:underline"
                onClick={() => navigate("/developer/submit")}
              >
                + رفع إصدار
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/70 text-right text-[11px] text-muted-foreground">
                  <th className="px-5 py-3 font-medium">القالب</th>
                  <th className="px-5 py-3 font-medium">الإصدار</th>
                  <th className="px-5 py-3 font-medium">الحالة</th>
                  <th className="px-5 py-3 font-medium">الدرجة</th>
                  <th className="px-5 py-3 font-medium">التثبيتات</th>
                  <th className="px-5 py-3 font-medium"></th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-10 text-center text-muted-foreground">
                      جارٍ التحميل…
                    </td>
                  </tr>
                ) : filteredReleases.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-12 text-center">
                      <div className="text-sm font-medium">
                        {releases.length === 0 ? "ابدأ برفع أول قالب لك" : "لا توجد نتائج مطابقة"}
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        ارفع ملف القالب JSON أو ZIP وابدأ المراجعة — أو حمّل نموذج البداية من التوثيق.
                      </p>
                      <div className="mt-4 flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white"
                          onClick={() => navigate("/developer/submit")}
                        >
                          تقديم قالب
                        </button>
                        <button
                          type="button"
                          className="rounded-lg border border-border/70 px-4 py-2 text-xs font-medium"
                          onClick={() => navigate("/developer/docs")}
                        >
                          دليل المواصفات
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredReleases.map((release) => {
                    const meta = STATUS_LABELS[release.status] ?? FALLBACK_STATUS;
                    const metric = themeMetrics.get(release.slug);
                    const presetsCount = Array.isArray(release.manifest?.presets)
                      ? release.manifest?.presets.length ?? 0
                      : 0;
                    const showNotes =
                      Boolean(release.reviewNotes) &&
                      ["REJECTED", "CHANGES_REQUESTED"].includes(release.status);
                    const canDelete = ["DRAFT", "REJECTED", "CHANGES_REQUESTED"].includes(
                      release.status,
                    );
                    const isPublished = release.status === "PUBLISHED";
                    return (
                      <tr key={release.id} className="border-b border-border/70 last:border-0">
                        <td className="px-5 py-3 font-medium">
                          <div className="flex items-center gap-3">
                            {release.previewImage && (
                              <img
                                src={release.previewImage}
                                alt={release.slug}
                                className="h-10 w-14 shrink-0 rounded border border-border/70 object-cover object-top"
                              />
                            )}
                            <div>
                              <div dir="ltr" className="text-right">{release.slug}</div>
                              {presetsCount > 0 && (
                                <div className="text-[11px] font-normal text-muted-foreground">
                                  {presetsCount} أنماط مرفقة
                                </div>
                              )}
                              {showNotes && (
                                <div
                                  className={`mt-1 text-[11px] font-normal ${
                                    release.status === "REJECTED" ? "text-red-600" : "text-amber-700"
                                  }`}
                                >
                                  ملاحظة المراجع: {release.reviewNotes}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-3 tabular-nums" dir="ltr">v{release.version}</td>
                        <td className="px-5 py-3">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] ${meta.cls}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-5 py-3 tabular-nums">{release.gateReport?.score ?? "—"}</td>
                        <td className="px-5 py-3 text-xs tabular-nums">
                          {isPublished && metric
                            ? `${metric.installations} (${metric.activeInstallations} نشط)`
                            : "—"}
                        </td>
                        <td className="px-5 py-3 text-left whitespace-nowrap">
                          <button
                            type="button"
                            className="me-1.5 rounded-md border border-border/70 px-2.5 py-1 text-[11px] active:scale-[0.97]"
                            disabled={busyId === release.id}
                            onClick={() => preview(release)}
                          >
                            معاينة
                          </button>
                          {isPublished && (
                            <button
                              type="button"
                              className="me-1.5 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] text-emerald-700 hover:bg-emerald-100"
                              onClick={() =>
                                navigate(
                                  `/developer/submit?slug=${encodeURIComponent(release.slug)}&baseVersion=${encodeURIComponent(release.version)}`,
                                )
                              }
                            >
                              إصدار جديد
                            </button>
                          )}
                          {release.status === "IN_REVIEW" && (
                            <button
                              type="button"
                              className="me-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] text-amber-800 hover:bg-amber-100"
                              disabled={busyId === release.id}
                              onClick={() => withdraw(release.id)}
                            >
                              سحب للمسودة
                            </button>
                          )}
                          {["DRAFT", "CHANGES_REQUESTED"].includes(release.status) && (
                            <button
                              type="button"
                              className="me-1.5 rounded-md bg-petrol px-2.5 py-1 text-[11px] text-white active:scale-[0.97]"
                              disabled={busyId === release.id}
                              onClick={() => submit(release.id)}
                            >
                              {busyId === release.id ? "…" : "إرسال للمراجعة"}
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              title="حذف المسودة"
                              className="inline-flex items-center rounded-md p-1.5 text-muted-foreground hover:bg-red-50 hover:text-red-600"
                              disabled={busyId === release.id}
                              onClick={() => removeDraft(release)}
                            >
                              <Trash2 className="size-3.5" />
                            </button>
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
      </div>
    </DeveloperPortalLayout>
  );
}
