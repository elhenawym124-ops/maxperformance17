import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  themeMarketplaceService,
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
    } catch (error: any) {
      toast.error(error?.response?.data?.message ?? "تعذر الإرسال للمراجعة");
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

  const published = releases.filter((r) => r.status === "PUBLISHED").length;
  const inReview = releases.filter((r) =>
    ["IN_REVIEW", "CHANGES_REQUESTED", "APPROVED"].includes(r.status),
  ).length;
  const rejected = releases.filter((r) => r.status === "REJECTED").length;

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
                قدّم قوالبك، عاينها قبل النشر، وتابع حالة المراجعة وملاحظات الإدارة.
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

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              ["منشور", published],
              ["تحت المراجعة", inReview],
              ["مرفوض", rejected],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg border border-border/70 bg-background p-4">
                <div className="text-xs text-muted-foreground">{label}</div>
                <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-border/70 bg-card">
          <div className="flex items-center justify-between border-b border-border/70 px-5 py-3">
            <h2 className="text-sm font-semibold">الإصدارات المقدمة</h2>
            <button
              type="button"
              className="text-xs text-muted-foreground hover:text-foreground"
              onClick={() => navigate("/developer/submit")}
            >
              + رفع إصدار جديد
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/70 text-right text-[11px] text-muted-foreground">
                  <th className="px-5 py-3 font-medium">القالب</th>
                  <th className="px-5 py-3 font-medium">الإصدار</th>
                  <th className="px-5 py-3 font-medium">الحالة</th>
                  <th className="px-5 py-3 font-medium">الدرجة</th>
                  <th className="px-5 py-3 font-medium"></th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">
                      جارٍ التحميل…
                    </td>
                  </tr>
                ) : releases.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-5 py-12 text-center">
                      <div className="text-sm font-medium">ابدأ برفع أول قالب لك</div>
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
                  releases.map((release) => {
                    const meta = STATUS_LABELS[release.status] ?? FALLBACK_STATUS;
                    const showNotes =
                      Boolean(release.reviewNotes) &&
                      ["REJECTED", "CHANGES_REQUESTED"].includes(release.status);
                    return (
                      <tr key={release.id} className="border-b border-border/70 last:border-0">
                        <td className="px-5 py-3 font-medium">
                          <div>{release.slug}</div>
                          {showNotes && (
                            <div
                              className={`mt-1 text-[11px] ${
                                release.status === "REJECTED" ? "text-red-600" : "text-amber-700"
                              }`}
                            >
                              ملاحظة المراجع: {release.reviewNotes}
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-3 tabular-nums">{release.version}</td>
                        <td className="px-5 py-3">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] ${meta.cls}`}>
                            {meta.label}
                          </span>
                        </td>
                        <td className="px-5 py-3 tabular-nums">{release.gateReport?.score ?? "—"}</td>
                        <td className="px-5 py-3 text-left whitespace-nowrap">
                          <button
                            type="button"
                            className="me-2 rounded-md border border-border/70 px-3 py-1 text-[11px] active:scale-[0.97]"
                            disabled={busyId === release.id}
                            onClick={() => preview(release)}
                          >
                            معاينة
                          </button>
                          {["DRAFT", "CHANGES_REQUESTED"].includes(release.status) && (
                            <button
                              type="button"
                              className="rounded-md bg-petrol px-3 py-1 text-[11px] text-white active:scale-[0.97]"
                              disabled={busyId === release.id}
                              onClick={() => submit(release.id)}
                            >
                              {busyId === release.id ? "…" : "إرسال للمراجعة"}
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
