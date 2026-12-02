import { useCallback, useEffect, useMemo, useState } from "react";
import {
  MessageSquare,
  Pencil,
  Plus,
  RefreshCcw,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  createRule,
  deleteRule,
  listOptOuts,
  listRuns,
  listRules,
  updateRule,
  type SocialAutomationOptOut,
  type SocialAutomationRule,
  type SocialAutomationRun,
} from "../../services/socialInteractionsService";
import { getTargets, type PublishTarget } from "../../services/socialPublishingService";
import PublishingTabs from "./PublishingTabs";
import { extractErrorMessage } from "./publishingUtils";
import {
  MATCH_TYPES,
  emptyRuleDraft,
  matchTypeLabel,
  runStatusLabel,
  runStatusTone,
  validateRuleDraft,
  type RuleDraft,
} from "./interactionUtils";

type TabKey = "rules" | "runs" | "optouts";

const fieldClass =
  "w-full rounded-md border border-border/70 bg-background px-3 py-2 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-petrol focus:ring-1 focus:ring-petrol";
const labelClass = "mb-1 block text-[11px] font-medium text-foreground";

export default function SocialInteractions() {
  const [tab, setTab] = useState<TabKey>("rules");
  const [rules, setRules] = useState<SocialAutomationRule[]>([]);
  const [runs, setRuns] = useState<SocialAutomationRun[]>([]);
  const [optOuts, setOptOuts] = useState<SocialAutomationOptOut[]>([]);
  const [pages, setPages] = useState<PublishTarget[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState<RuleDraft>(emptyRuleDraft);
  const [error, setError] = useState("");

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [rulesData, runsData, optOutsData, targets] = await Promise.all([
        listRules(),
        listRuns(50),
        listOptOuts(100),
        getTargets().catch(() => []),
      ]);
      setRules(rulesData);
      setRuns(runsData);
      setOptOuts(optOutsData);
      const facebook = targets.find((block) => block.platform === "FACEBOOK");
      setPages(facebook?.targets || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const counts = useMemo(
    () => ({
      rules: rules.length,
      active: rules.filter((rule) => rule.isActive).length,
      sent: runs.filter((run) => run.status === "SENT").length,
    }),
    [rules, runs],
  );

  const resetForm = () => {
    setDraft(emptyRuleDraft());
    setEditingId(null);
    setError("");
    setShowForm(false);
  };

  const startCreate = () => {
    setDraft(emptyRuleDraft());
    setEditingId(null);
    setError("");
    setShowForm(true);
    setTab("rules");
  };

  const startEdit = (rule: SocialAutomationRule) => {
    setDraft({
      name: rule.name,
      pageId: rule.pageId || "",
      matchType: rule.matchType,
      keywords: rule.keywords.join("\n"),
      excludeKeywords: rule.excludeKeywords.join("\n"),
      replyTemplate: rule.replyTemplate || "",
      dmTemplate: rule.dmTemplate || "",
      isActive: rule.isActive,
    });
    setEditingId(rule.id);
    setError("");
    setShowForm(true);
    setTab("rules");
  };

  const save = async () => {
    const validation = validateRuleDraft(draft);
    if (validation) {
      setError(validation);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const payload = {
        name: draft.name.trim(),
        pageId: draft.pageId || null,
        matchType: draft.matchType,
        keywords: draft.keywords,
        excludeKeywords: draft.excludeKeywords,
        replyTemplate: draft.replyTemplate.trim() || null,
        dmTemplate: draft.dmTemplate.trim() || null,
        isActive: draft.isActive,
      };
      if (editingId) {
        await updateRule(editingId, payload);
        toast.success("تم تحديث الأتمتة");
      } else {
        await createRule(payload);
        toast.success("تم إنشاء الأتمتة");
      }
      resetForm();
      await loadAll();
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (rule: SocialAutomationRule) => {
    try {
      const updated = await updateRule(rule.id, { isActive: !rule.isActive });
      setRules((prev) => prev.map((item) => (item.id === rule.id ? updated : item)));
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const remove = async (rule: SocialAutomationRule) => {
    if (!window.confirm(`حذف أتمتة "${rule.name}"؟`)) return;
    try {
      await deleteRule(rule.id);
      setRules((prev) => prev.filter((item) => item.id !== rule.id));
      toast.success("تم حذف الأتمتة");
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  return (
    <div dir="rtl" className="min-h-screen bg-background font-sans text-foreground">
      <div className="mx-auto w-full max-w-7xl px-3 py-4 sm:px-6 sm:py-6">
        <div className="overflow-hidden rounded-lg border border-border/70 bg-card">
          <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-muted-foreground" />
              <h1 className="text-sm font-semibold text-foreground">أتمتة التفاعل</h1>
              <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
                {counts.active}/{counts.rules} نشطة
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={startCreate}
                className="inline-flex min-h-9 items-center gap-1.5 rounded bg-petrol px-3 text-[11px] font-semibold text-on-petrol transition-colors hover:bg-petrol-hover active:scale-[0.97]"
              >
                <Plus className="h-3.5 w-3.5" />
                أتمتة جديدة
              </button>
              <button
                type="button"
                onClick={() => void loadAll()}
                disabled={loading}
                aria-label="تحديث"
                className="inline-flex min-h-9 items-center gap-1.5 rounded border border-border/70 bg-card px-2.5 text-[11px] font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
              >
                <RefreshCcw className="h-3.5 w-3.5 text-muted-foreground" />
                تحديث
              </button>
            </div>
          </header>

          <PublishingTabs />

          <div className="flex flex-wrap items-center gap-1 border-b border-border/70 px-4 py-2">
            {[
              { key: "rules" as const, label: `القواعد (${rules.length})` },
              { key: "runs" as const, label: `التشغيلات (${runs.length})` },
              { key: "optouts" as const, label: `الإيقاف (${optOuts.length})` },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`min-h-8 rounded px-2.5 text-[11px] font-medium transition-colors ${
                  tab === item.key
                    ? "bg-petrol/10 text-petrol"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                {item.label}
              </button>
            ))}
            <span className="ms-auto inline-flex items-center gap-1 text-[10px] text-muted-foreground">
              <ShieldCheck className="h-3 w-3" />
              حد: مرة/شخص/24 ساعة و5/شخص/30 يوم
            </span>
          </div>

          {showForm && (
            <section className="border-b border-border/70 bg-muted/10 p-4">
              <div className="grid gap-3 lg:grid-cols-2">
                <div>
                  <label className={labelClass} htmlFor="rule-name">اسم الأتمتة</label>
                  <input
                    id="rule-name"
                    value={draft.name}
                    onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                    placeholder="مثال: رد على استفسار السعر"
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="rule-page">الصفحة</label>
                  <select
                    id="rule-page"
                    value={draft.pageId}
                    onChange={(event) => setDraft({ ...draft, pageId: event.target.value })}
                    className={fieldClass}
                  >
                    <option value="">كل صفحات فيسبوك</option>
                    {pages.map((page) => (
                      <option key={page.ref} value={page.ref}>{page.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass} htmlFor="rule-match">طريقة المطابقة</label>
                  <select
                    id="rule-match"
                    value={draft.matchType}
                    onChange={(event) =>
                      setDraft({ ...draft, matchType: event.target.value as RuleDraft["matchType"] })
                    }
                    className={fieldClass}
                  >
                    {MATCH_TYPES.map((type) => (
                      <option key={type.value} value={type.value}>{type.label}</option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10px] text-muted-foreground">
                    {MATCH_TYPES.find((type) => type.value === draft.matchType)?.hint}
                  </p>
                </div>
                <div>
                  <label className={labelClass} htmlFor="rule-keywords">الكلمات المفتاحية</label>
                  <textarea
                    id="rule-keywords"
                    value={draft.keywords}
                    onChange={(event) => setDraft({ ...draft, keywords: event.target.value })}
                    rows={2}
                    disabled={draft.matchType === "any"}
                    placeholder="سعر\nالشحن\nمتاح"
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="rule-exclude">كلمات مستبعدة</label>
                  <textarea
                    id="rule-exclude"
                    value={draft.excludeKeywords}
                    onChange={(event) => setDraft({ ...draft, excludeKeywords: event.target.value })}
                    rows={2}
                    placeholder="غالي\nنصب"
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="rule-reply">الرد العام على التعليق</label>
                  <textarea
                    id="rule-reply"
                    value={draft.replyTemplate}
                    onChange={(event) => setDraft({ ...draft, replyTemplate: event.target.value })}
                    rows={2}
                    placeholder="أهلاً {{name}}، بعتنالك التفاصيل في رسالة."
                    className={fieldClass}
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="rule-dm">الرسالة الخاصة (DM)</label>
                  <textarea
                    id="rule-dm"
                    value={draft.dmTemplate}
                    onChange={(event) => setDraft({ ...draft, dmTemplate: event.target.value })}
                    rows={2}
                    placeholder="أهلاً {{name}}، السعر كذا…"
                    className={fieldClass}
                  />
                </div>
                <label className="flex items-center gap-2 self-end text-[11px] text-foreground">
                  <input
                    type="checkbox"
                    checked={draft.isActive}
                    onChange={(event) => setDraft({ ...draft, isActive: event.target.checked })}
                    className="h-4 w-4 accent-petrol"
                  />
                  نشطة
                </label>
              </div>
              <p className="mt-2 text-[10px] text-muted-foreground">
                استخدم <code className="font-mono">{"{{name}}"}</code> و
                <code className="font-mono">{"{{comment}}"}</code> و
                <code className="font-mono">{"{{keyword}}"}</code>. افصل بين صيغتين بـ
                <code className="font-mono">|||</code>.
              </p>
              {error && <p className="mt-2 text-[11px] text-destructive">{error}</p>}
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void save()}
                  disabled={saving}
                  className="inline-flex min-h-9 items-center rounded bg-petrol px-3 text-[11px] font-semibold text-on-petrol hover:bg-petrol-hover disabled:opacity-50"
                >
                  {saving ? "جاري الحفظ…" : editingId ? "حفظ التعديل" : "إنشاء"}
                </button>
                <button
                  type="button"
                  onClick={resetForm}
                  className="inline-flex min-h-9 items-center rounded border border-border/70 px-3 text-[11px] font-medium text-foreground hover:bg-muted"
                >
                  إلغاء
                </button>
              </div>
            </section>
          )}

          {loading ? (
            <div className="px-4 py-10 text-center text-[11px] text-muted-foreground">
              جاري التحميل…
            </div>
          ) : tab === "rules" ? (
            <section className="divide-y divide-border/60">
              {rules.length === 0 ? (
                <div className="px-4 py-10 text-center text-[11px] text-muted-foreground">
                  لا توجد قواعد بعد — أنشئ أتمتة للرد على تعليقات العملاء تلقائياً.
                </div>
              ) : (
                rules.map((rule) => (
                  <article key={rule.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-xs font-semibold text-foreground">{rule.name}</h3>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[9px] font-medium ${
                            rule.isActive
                              ? "bg-success/10 text-success"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {rule.isActive ? "نشطة" : "متوقفة"}
                        </span>
                        <span className="text-[10px] text-muted-foreground">
                          {matchTypeLabel(rule.matchType)}
                          {rule.pageId ? ` • ${rule.pageId}` : " • كل الصفحات"}
                        </span>
                      </div>
                      <p className="mt-1 line-clamp-1 text-[10px] text-muted-foreground">
                        {rule.keywords.length ? rule.keywords.join("، ") : "أي تعليق"}
                        {rule.excludeKeywords.length
                          ? ` — مستبعد: ${rule.excludeKeywords.join("، ")}`
                          : ""}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-[10px] text-muted-foreground">
                        {rule.replyTemplate ? "رد عام" : "بدون رد عام"}
                        {" • "}
                        {rule.dmTemplate ? "رسالة خاصة" : "بدون رسالة خاصة"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void toggleActive(rule)}
                        className="min-h-8 rounded border border-border/70 px-2 text-[10px] font-medium text-foreground hover:bg-muted"
                      >
                        {rule.isActive ? "إيقاف" : "تنشيط"}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(rule)}
                        aria-label="تعديل"
                        className="inline-flex h-8 w-8 items-center justify-center rounded border border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void remove(rule)}
                        aria-label="حذف"
                        className="inline-flex h-8 w-8 items-center justify-center rounded border border-border/70 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </article>
                ))
              )}
            </section>
          ) : tab === "runs" ? (
            <section className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead className="bg-muted/40 text-[10px] text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-start font-medium">الأتمتة</th>
                    <th className="px-3 py-2 text-start font-medium">التعليق</th>
                    <th className="px-3 py-2 text-start font-medium">الكلمة</th>
                    <th className="px-3 py-2 text-start font-medium">الحالة</th>
                    <th className="px-3 py-2 text-start font-medium">التاريخ</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">
                        لا توجد تشغيلات بعد.
                      </td>
                    </tr>
                  ) : (
                    runs.map((run) => (
                      <tr key={run.id} className="border-t border-border/60">
                        <td className="px-3 py-2 text-foreground">{run.automation?.name || "—"}</td>
                        <td className="px-3 py-2 font-mono text-[9px] text-muted-foreground">{run.commentId}</td>
                        <td className="px-3 py-2 text-muted-foreground">{run.matchedKeyword || "—"}</td>
                        <td className={`px-3 py-2 font-medium ${runStatusTone(run.status)}`}>
                          {runStatusLabel(run.status)}
                          {run.reason ? ` — ${run.reason}` : ""}
                        </td>
                        <td className="px-3 py-2 font-mono text-[9px] tabular-nums text-muted-foreground">
                          {new Date(run.createdAt).toLocaleString("ar-EG")}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          ) : (
            <section className="overflow-x-auto">
              <table className="w-full text-[11px]">
                <thead className="bg-muted/40 text-[10px] text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2 text-start font-medium">معرّف الشخص</th>
                    <th className="px-3 py-2 text-start font-medium">السبب</th>
                    <th className="px-3 py-2 text-start font-medium">التاريخ</th>
                  </tr>
                </thead>
                <tbody>
                  {optOuts.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="px-3 py-8 text-center text-muted-foreground">
                        لا يوجد أشخاص أوقفوا الرسائل.
                      </td>
                    </tr>
                  ) : (
                    optOuts.map((item) => (
                      <tr key={item.id} className="border-t border-border/60">
                        <td className="px-3 py-2 font-mono text-[9px] text-muted-foreground">{item.senderId}</td>
                        <td className="px-3 py-2 text-foreground">{item.reason || "STOP"}</td>
                        <td className="px-3 py-2 font-mono text-[9px] tabular-nums text-muted-foreground">
                          {new Date(item.createdAt).toLocaleString("ar-EG")}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
