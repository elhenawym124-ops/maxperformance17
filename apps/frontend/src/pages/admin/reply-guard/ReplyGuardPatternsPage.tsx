import { useCallback, useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { apiClient } from "../../../services/apiClient";
import { PatternListSection, type PatternRow } from "./PatternListSection";

const API_URL = "/admin/reply-guard-patterns";
const LIST_KEYS = ["proactiveFollowup", "scheduling", "toolCreation", "dataAudit", "hallucinationPhrases"] as const;
type ListKey = (typeof LIST_KEYS)[number];
type Lists = Record<ListKey, PatternRow[]>;
type Patterns = Record<ListKey, string[]> & { fallbacks: { proactiveFollowup: string } };
interface Payload { patterns: Patterns | null; updatedAt: string | null; isDefault: boolean }
interface Detail { errorCode?: string; key?: string; pattern?: string; error?: string }
const TITLES: Record<ListKey, string> = {
  proactiveFollowup: "المتابعة الاستباقية", scheduling: "الجدولة",
  toolCreation: "إنشاء الأدوات", dataAudit: "تدقيق البيانات",
  hallucinationPhrases: "عبارات الهلوسة",
};

const toRows = (list?: string[]): PatternRow[] => (list ?? []).map((value) => ({ value, error: null }));
const toValues = (rows: PatternRow[]): string[] =>
  rows.map((row) => row.value).filter((value) => value.trim().length > 0);
const regexError = (value: string): string | null => {
  if (!value.trim()) return null;
  try { new RegExp(value); return null; } catch { return "تعبير نمطي غير صالح"; }
};
const toLists = (patterns: Patterns | null): Lists => ({
  proactiveFollowup: toRows(patterns?.proactiveFollowup), scheduling: toRows(patterns?.scheduling),
  toolCreation: toRows(patterns?.toolCreation), dataAudit: toRows(patterns?.dataAudit),
  hallucinationPhrases: toRows(patterns?.hallucinationPhrases),
});
const snapshot = (lists: Lists, fallback: string): string =>
  JSON.stringify({ ...Object.fromEntries(LIST_KEYS.map((key) => [key, toValues(lists[key])] as const)), fallback });
const unwrap = (body: unknown): Payload =>
  ((body as { data?: unknown } | null)?.data as Payload) ?? (body as Payload);
const readError = (error: unknown): { status?: number; detail?: Detail } => {
  if (!axios.isAxiosError(error)) return {};
  return { status: error.response?.status, detail: (error.response?.data as { detail?: Detail } | undefined)?.detail };
};
const notifyError = (error: unknown, action: string): void => {
  const { status, detail } = readError(error);
  toast.error(
    detail?.errorCode === "INVALID_SHAPE"
      ? "بنية البيانات المرسلة غير صالحة"
      : status === 401 || status === 403
        ? "ليست لديك صلاحية لتعديل إعدادات حارس الردود"
        : `تعذّرت ${action}`,
  );
};

export default function ReplyGuardPatternsPage() {
  const [lists, setLists] = useState<Lists>(() => toLists(null));
  const [fallback, setFallback] = useState("");
  const [saved, setSaved] = useState("");
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const apply = useCallback((payload: Payload) => {
    const patterns = payload.patterns ?? null;
    const nextFallback = patterns?.fallbacks?.proactiveFollowup ?? "";
    const nextLists = toLists(patterns);
    setLists(nextLists);
    setFallback(nextFallback);
    setSaved(snapshot(nextLists, nextFallback));
    setUpdatedAt(payload.updatedAt ?? null);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const { data } = await apiClient.get<unknown>(API_URL, { _skipErrorToast: true });
      apply(unwrap(data));
    } catch (error) {
      setFailed(true);
      notifyError(error, "تحميل إعدادات حارس الردود");
    } finally {
      setLoading(false);
    }
  }, [apply]);

  useEffect(() => { void load(); }, [load]);

  const updateList = (key: ListKey, update: (rows: PatternRow[]) => PatternRow[]) =>
    setLists((prev) => {
      const next = { ...prev };
      next[key] = update(prev[key]);
      return next;
    });

  const save = async (patterns: Patterns | null, message: string, action: string) => {
    setSaving(true);
    try {
      const { data } = await apiClient.put<unknown>(API_URL, { patterns }, { _skipErrorToast: true });
      apply(unwrap(data));
      toast.success(message);
    } catch (error) {
      const { detail } = readError(error);
      if (patterns && detail?.errorCode === "INVALID_REGEX" && (LIST_KEYS as readonly string[]).includes(detail.key ?? "")) {
        const key = detail.key as ListKey;
        const pattern = detail.pattern ?? "";
        updateList(key, (rows) => rows.map((row) =>
          row.value === pattern
            ? { value: row.value, error: `تعبير نمطي غير صالح: ${detail.error ?? "خطأ"}` }
            : row,
        ));
        toast.error("تعبير نمطي غير صالح في أحد الصفوف");
      } else {
        notifyError(error, action);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (LIST_KEYS.some((key) => lists[key].some((row) => regexError(row.value)))) {
      setLists((prev) => {
        const next = { ...prev };
        LIST_KEYS.forEach((key) => { next[key] = prev[key].map((row) => ({ ...row, error: regexError(row.value) })); });
        return next;
      });
      toast.error("صحّح التعبيرات النمطية غير الصالحة أولاً");
      return;
    }
    await save({
      proactiveFollowup: toValues(lists.proactiveFollowup), scheduling: toValues(lists.scheduling),
      toolCreation: toValues(lists.toolCreation), dataAudit: toValues(lists.dataAudit),
      hallucinationPhrases: toValues(lists.hallucinationPhrases),
      fallbacks: { proactiveFollowup: fallback },
    }, "تم حفظ قوائم حارس الردود", "حفظ إعدادات حارس الردود");
  };

  const handleReset = async () => {
    if (!window.confirm("استعادة القيم الافتراضية المدمجة وحذف التخصيص الحالي؟")) return;
    await save(null, "تمت استعادة القيم الافتراضية", "استعادة القيم الافتراضية");
  };

  if (loading || failed) {
    return (
      <div className="flex min-h-[360px] flex-col items-center justify-center gap-3" dir="rtl">
        {loading ? (
          <>
            <Loader2 className="size-4 animate-spin text-primary" />
            <span className="text-xs text-muted-foreground">جارٍ تحميل إعدادات حارس الردود...</span>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">تعذّر تحميل إعدادات حارس الردود</p>
            <Button size="sm" variant="outline" onClick={() => void load()}>إعادة المحاولة</Button>
          </>
        )}
      </div>
    );
  }

  const dirty = snapshot(lists, fallback) !== saved;

  return (
    <div className="h-full min-h-0 w-full flex-1 overflow-x-hidden overflow-y-auto p-4 pb-24 sm:pb-12 md:p-6" dir="rtl">
      <div className="mx-auto w-full max-w-5xl divide-y divide-border/70 overflow-hidden rounded-xl border border-border/80 bg-card shadow-xs">
        <header className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base font-bold tracking-tight text-foreground sm:text-lg">حارس الردود</h1>
              {dirty && <span className="text-[11px] text-amber-600">تغييرات غير محفوظة</span>}
            </div>
            <p className="mt-1 flex items-center gap-2 text-[11px] text-muted-foreground">
              <span>آخر تحديث</span>
              <span className="tabular-nums">
                {updatedAt ? new Date(updatedAt).toLocaleString("ar-EG", {
                  year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
                }) : "—"}
              </span>
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => void handleReset()} disabled={saving}>
              استعادة الافتراضي
            </Button>
            <Button type="button" size="sm" onClick={() => void handleSave()} disabled={saving || !dirty}>
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
              حفظ
            </Button>
          </div>
        </header>

        {LIST_KEYS.map((key) => (
          <PatternListSection
            key={key}
            title={TITLES[key]}
            placeholder="تعبير نمطي"
            rows={lists[key]}
            onEdit={(index, value) => updateList(key, (rows) =>
              rows.map((row, rowIndex) => rowIndex === index ? { value, error: regexError(value) } : row))}
            onAdd={() => updateList(key, (rows) => [...rows, { value: "", error: null }])}
            onRemove={(index) => updateList(key, (rows) => rows.filter((_, rowIndex) => rowIndex !== index))}
          />
        ))}

        <section className="space-y-2 p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-foreground">نص بديل المتابعة الاستباقية</h2>
          <Input value={fallback} onChange={(event) => setFallback(event.target.value)}
            placeholder="فارغ = القيم الافتراضية المدمجة"
            className="h-8 rounded-lg border-border/70 bg-background text-xs" />
        </section>
      </div>
    </div>
  );
}
