import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { strFromU8, unzipSync } from "fflate";
import {
  themeMarketplaceService,
  type ThemeGateReport,
  type ThemeReleaseRecord,
} from "../../services/themeMarketplaceService";
import { useAuth } from "../../hooks/useAuthSimple";

export default function SubmitThemePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const developerName =
    [user?.firstName, user?.lastName].filter(Boolean).join(" ").trim() ||
    user?.company?.name ||
    "Developer";
  const developerInitial = developerName.charAt(0).toUpperCase();
  const [version, setVersion] = useState("1.0.0");
  const [changelog, setChangelog] = useState("");
  const [fileName, setFileName] = useState("");
  const [themeJson, setThemeJson] = useState<unknown>(null);
  const [report, setReport] = useState<ThemeGateReport | null>(null);
  const [created, setCreated] = useState<ThemeReleaseRecord | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);

  const readThemeFile = async (file: File) => {
    if (file.name.toLowerCase().endsWith(".zip")) {
      const entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
      const entryNames = Object.keys(entries).filter((name) => !name.endsWith("/"));
      const candidates = Object.entries(entries)
        .filter(([name]) => name.toLowerCase().endsWith(".json"))
        .map(([name, data]) => ({ name, text: strFromU8(data) }));
      const themeEntry =
        candidates.find(({ text }) => text.includes('"pages"') && text.includes('"id"')) ||
        candidates[0];
      if (!themeEntry) {
        throw new Error("ZIP does not contain a theme JSON file");
      }
      return {
        json: JSON.parse(themeEntry.text),
        ignoredAssets: entryNames.filter((name) => !name.toLowerCase().endsWith(".json")).length,
      };
    }
    return { json: JSON.parse(await file.text()), ignoredAssets: 0 };
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    try {
      const { json, ignoredAssets } = await readThemeFile(file);
      setThemeJson(json);
      setReport(null);
      setCreated(null);
      if (ignoredAssets > 0) {
        toast.warning("تم تجاهل ملفات الصور/CSS داخل ZIP — رفع الأصول غير مدعوم بعد.");
      }
    } catch {
      toast.error("ملف القالب غير صالح");
    }
  };

  const upload = async () => {
    if (!themeJson) {
      toast.error("اختر ملف القالب أولاً");
      return;
    }
    if (!accepted) {
      toast.error("لازم توافق على الشروط أولاً");
      return;
    }
    setBusy(true);
    try {
      const release = await themeMarketplaceService.createDeveloperRelease({
        themeJson,
        version,
        changelog,
      });
      setCreated(release);
      setReport(release.gateReport ?? null);
      toast.success("تم رفع القالب بنجاح");
    } catch (error: any) {
      const gateReport = error?.response?.data?.gateReport as ThemeGateReport | undefined;
      if (gateReport) {
        setReport(gateReport);
        toast.error("فشل التحقق من القالب");
      } else {
        toast.error(error?.response?.data?.message ?? "تعذر رفع القالب");
      }
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!created) return;
    setBusy(true);
    try {
      await themeMarketplaceService.submitForReview(created.id);
      toast.success("تم الإرسال للمراجعة");
      navigate("/theme-developer");
    } catch {
      toast.error("تعذر الإرسال للمراجعة");
    } finally {
      setBusy(false);
    }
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
              <button onClick={() => navigate("/theme-developer")} className="text-white/70 hover:text-white">Home</button>
              <button onClick={() => navigate("/theme-developer")} className="text-white">Themes</button>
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

      <div className="mx-auto max-w-3xl">
        <div className="mb-4">
          <h1 className="text-2xl font-semibold">Submit theme</h1>
          <p className="mt-1 text-sm text-muted-foreground">ارفع ملف القالب، وسيتم فحصه آليًا قبل المراجعة.</p>
        </div>

        <div className="space-y-4 rounded-xl border border-border/70 bg-card p-6">
          <div>
            <div className="text-sm font-medium">Theme file (.json or .zip)</div>
            <div className="mt-2 rounded-lg border border-dashed border-border bg-muted/20 p-8 text-center">
              <input
                type="file"
                accept="application/json,.json,.zip,application/zip"
                className="hidden"
                id="theme-file"
                onChange={(e) => onFile(e.target.files?.[0])}
              />
              <label htmlFor="theme-file" className="cursor-pointer text-sm text-muted-foreground">
                {fileName || "Add file"}
              </label>
              <div className="mt-1 text-[11px] text-muted-foreground">or drop file to upload</div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium">Version</label>
              <input
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-2 block text-sm font-medium">Changelog</label>
              <input
                value={changelog}
                onChange={(e) => setChangelog(e.target.value)}
                placeholder="ملخص التغييرات"
                className="w-full rounded-lg border border-border/70 bg-background px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="rounded-lg border border-border/70 bg-background p-4 text-xs leading-6 text-muted-foreground">
            <div className="mb-2 text-sm font-medium text-foreground">By submitting this theme, you confirm:</div>
            <ul className="list-disc space-y-1 ps-5">
              <li>القالب يلتزم بمتطلبات المنصة (RTL، الأقسام، الأمان).</li>
              <li>لديك حقوق استخدام كل الصور والخطوط.</li>
              <li>القالب أصلي وليس نسخة من قالب آخر.</li>
              <li>المراجعة قد تستغرق 3–5 أيام عمل.</li>
            </ul>
            <label className="mt-3 flex items-center gap-2 text-foreground">
              <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
              أوافق على الشروط والأحكام.
            </label>
          </div>

          {report && (
            <div className="rounded-lg border border-border/70 bg-background p-4">
              <div className="flex items-center gap-2">
                <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] ${report.valid ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
                  {report.valid ? "اجتاز الفحص" : "فشل الفحص"}
                </span>
                <span className="text-sm tabular-nums">الدرجة: {report.score}</span>
              </div>
              {report.errors.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-red-700">
                  {report.errors.map((err) => <li key={err}>{err}</li>)}
                </ul>
              )}
              {report.warnings.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-amber-700">
                  {report.warnings.map((w) => <li key={w}>{w}</li>)}
                </ul>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white active:scale-[0.97] disabled:opacity-60"
              disabled={busy || !accepted}
              onClick={upload}
            >
              {busy ? "…" : "Upload file"}
            </button>
            {created && report?.valid && (
              <button
                className="rounded-lg bg-petrol px-4 py-2 text-sm font-medium text-white active:scale-[0.97]"
                disabled={busy}
                onClick={submit}
              >
                Submit for review
              </button>
            )}
            <button
              className="rounded-lg border border-border/70 px-4 py-2 text-sm active:scale-[0.97]"
              onClick={() => navigate("/theme-developer")}
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
