import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  themeMarketplaceService,
  type ThemeReleaseRecord,
} from "../../services/themeMarketplaceService";
import { useAuth } from "../../hooks/useAuthSimple";
import { buildThemeDemoUrl } from "../marketplace/themeDemoUrl";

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
  const { user } = useAuth();
  const developerName =
    [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() ||
    user?.company?.name ||
    "Developer";
  const developerInitial = developerName.charAt(0).toUpperCase();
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
  const inReview = releases.filter((r) => ["IN_REVIEW", "CHANGES_REQUESTED", "APPROVED"].includes(r.status)).length;
  const rejected = releases.filter((r) => r.status === "REJECTED").length;

  return (
    <div dir="rtl" className="space-y-5">
      <div className="rounded-xl bg-petrol px-6 py-5 text-white">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-8">
            <div className="text-sm font-semibold tracking-tight">
              MaxP <span className="font-normal text-white/60">partners</span>
            </div>
            <nav className="flex items-center gap-4 text-xs">
              <button onClick={() => navigate("/theme-developer")} className="text-white">Home</button>
              <button onClick={() => navigate("/theme-developer")} className="text-white/70 hover:text-white">Themes</button>
              <button onClick={() => navigate("/theme-developer/payouts")} className="text-white/70 hover:text-white">Payouts</button>
              <button onClick={() => navigate("/theme-developer/settings")} className="text-white/70 hover:text-white">Settings</button>
            </nav>
          </div>
          <div className="flex items-center gap-2 text-xs text-white/80">
            <span>{developerName}</span>
            <span className="grid size-7 place-items-center rounded-full bg-white/15 text-[11px]">{developerInitial}</span>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-border/70 bg-card p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-foreground">Build themes for the MaxP Theme Store</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              قدّم قوالبك، تابع المراجعة، واعرف أداء كل إصدار.
            </p>
          </div>
          <button
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white active:scale-[0.97]"
            onClick={() => navigate("/theme-developer/submit")}
          >
            Submit a theme
          </button>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {[
            ["Published", published],
            ["In review", inReview],
            ["Rejected", rejected],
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
          <h2 className="text-sm font-semibold">Themes</h2>
          <button
            className="text-xs text-muted-foreground hover:text-foreground"
            onClick={() => navigate("/theme-developer/submit")}
          >
            + New theme
          </button>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border/70 text-right text-[11px] text-muted-foreground">
              <th className="px-5 py-3 font-medium">Theme</th>
              <th className="px-5 py-3 font-medium">Version</th>
              <th className="px-5 py-3 font-medium">Status</th>
              <th className="px-5 py-3 font-medium">Score</th>
              <th className="px-5 py-3 font-medium"></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={5} className="px-5 py-10 text-center text-muted-foreground">Loading…</td></tr>
            ) : releases.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-5 py-12 text-center">
                  <div className="text-sm font-medium">Create your first theme</div>
                  <p className="mt-1 text-xs text-muted-foreground">ارفع ملف القالب JSON وابدأ المراجعة.</p>
                  <button
                    className="mt-4 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white"
                    onClick={() => navigate("/theme-developer/submit")}
                  >
                    Submit a theme
                  </button>
                </td>
              </tr>
            ) : (
              releases.map((release) => {
                const meta = STATUS_LABELS[release.status] ?? STATUS_LABELS.DRAFT;
                return (
                  <tr key={release.id} className="border-b border-border/70 last:border-0">
                    <td className="px-5 py-3 font-medium">{release.slug}</td>
                    <td className="px-5 py-3 tabular-nums">{release.version}</td>
                    <td className="px-5 py-3">
                      <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] ${meta.cls}`}>{meta.label}</span>
                    </td>
                    <td className="px-5 py-3 tabular-nums">{release.gateReport?.score ?? "—"}</td>
                    <td className="px-5 py-3 text-left">
                      <button
                        className="me-2 rounded-md border border-border/70 px-3 py-1 text-[11px] active:scale-[0.97]"
                        disabled={busyId === release.id}
                        onClick={() => preview(release)}
                      >
                        Preview
                      </button>
                      {["DRAFT", "CHANGES_REQUESTED"].includes(release.status) && (
                        <button
                          className="rounded-md border border-border/70 px-3 py-1 text-[11px] active:scale-[0.97]"
                          disabled={busyId === release.id}
                          onClick={() => submit(release.id)}
                        >
                          {busyId === release.id ? "…" : "Submit for review"}
                        </button>
                      )}
                      {release.status === "REJECTED" && release.reviewNotes && (
                        <span className="text-[11px] text-red-600">{release.reviewNotes}</span>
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
