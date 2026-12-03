import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  themeMarketplaceService,
  type ThemeGateReport,
  type ThemeReleaseRecord,
} from "../../services/themeMarketplaceService";

export default function SubmitThemePage() {
  const navigate = useNavigate();
  const [version, setVersion] = useState("1.0.0");
  const [changelog, setChangelog] = useState("");
  const [fileName, setFileName] = useState("");
  const [themeJson, setThemeJson] = useState<unknown>(null);
  const [report, setReport] = useState<ThemeGateReport | null>(null);
  const [created, setCreated] = useState<ThemeReleaseRecord | null>(null);
  const [busy, setBusy] = useState(false);

  const onFile = (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? ""));
        setThemeJson(parsed);
        setReport(null);
        setCreated(null);
      } catch {
        toast.error("ملف JSON غير صالح");
      }
    };
    reader.readAsText(file);
  };

  const upload = async () => {
    if (!themeJson) {
      toast.error("اختر ملف القالب أولاً");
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
    <div dir="rtl" className="p-6 md:p-8 max-w-3xl">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-foreground">تقديم قالب جديد</h1>
        <p className="text-sm text-muted-foreground mt-1">ارفع ملف القالب JSON، وسيتم الفحص الآلي فورًا.</p>
      </div>

      <div className="space-y-4">
        <div className="rounded-lg border border-border/70 bg-card p-4">
          <label className="block text-sm font-medium mb-2">ملف القالب</label>
          <div className="rounded-lg border border-dashed border-border bg-muted/40 p-6 text-center">
            <input
              type="file"
              accept="application/json"
              className="hidden"
              id="theme-file"
              onChange={(e) => onFile(e.target.files?.[0])}
            />
            <label htmlFor="theme-file" className="cursor-pointer text-sm text-muted-foreground">
              {fileName || "اختر ملف theme.json"}
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-lg border border-border/70 bg-card p-4">
            <label className="block text-sm font-medium mb-2">الإصدار</label>
            <input
              value={version}
              onChange={(e) => setVersion(e.target.value)}
              className="w-full rounded-md border border-border/70 bg-card px-3 py-2 text-sm"
            />
          </div>
          <div className="rounded-lg border border-border/70 bg-card p-4">
            <label className="block text-sm font-medium mb-2">Changelog</label>
            <input
              value={changelog}
              onChange={(e) => setChangelog(e.target.value)}
              placeholder="ملخص التغييرات"
              className="w-full rounded-md border border-border/70 bg-card px-3 py-2 text-sm"
            />
          </div>
        </div>

        {report && (
          <div className="rounded-lg border border-border/70 bg-card p-4">
            <div className="flex items-center gap-2 mb-2">
              <span className={`inline-flex rounded-full px-2 py-0.5 text-xs ${report.valid ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>
                {report.valid ? "اجتاز الفحص" : "فشل الفحص"}
              </span>
              <span className="text-sm tabular-nums">الدرجة: {report.score}</span>
            </div>
            {report.errors.length > 0 && (
              <ul className="space-y-1 text-sm text-red-700">
                {report.errors.map((err) => <li key={err}>{err}</li>)}
              </ul>
            )}
            {report.warnings.length > 0 && (
              <ul className="space-y-1 text-sm text-amber-700 mt-2">
                {report.warnings.map((w) => <li key={w}>{w}</li>)}
              </ul>
            )}
          </div>
        )}

        <div className="flex gap-3">
          <button
            className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white active:scale-[0.97]"
            disabled={busy}
            onClick={upload}
          >
            {busy ? "جارٍ…" : "رفع وتشغيل الفحص"}
          </button>
          {created && report?.valid && (
            <button
              className="rounded-lg bg-petrol px-4 py-2 text-sm font-medium text-white active:scale-[0.97]"
              disabled={busy}
              onClick={submit}
            >
              إرسال للمراجعة
            </button>
          )}
          <button
            className="rounded-lg border border-border/70 px-4 py-2 text-sm active:scale-[0.97]"
            onClick={() => navigate("/theme-developer")}
          >
            رجوع
          </button>
        </div>
      </div>
    </div>
  );
}
