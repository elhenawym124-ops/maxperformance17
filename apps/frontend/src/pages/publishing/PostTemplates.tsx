import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  FileText,
  Pencil,
  Pin,
  Plus,
  RefreshCcw,
  Send,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  createTemplate,
  deleteTemplate,
  listTemplates,
  toggleTemplatePin,
  updateTemplate,
  type PostTemplate,
} from "../../services/textTemplatesService";
import {
  createSignature,
  deleteSignature,
  listSignatures,
  updateSignature,
  type SocialSignature,
} from "../../services/socialSignaturesService";
import PublishingTabs from "./PublishingTabs";
import { extractErrorMessage } from "./publishingUtils";

type TabKey = "templates" | "signatures";

const fieldClass =
  "w-full rounded-md border border-border/70 bg-background px-3 py-2 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-petrol focus:ring-1 focus:ring-petrol";
const labelClass = "mb-1 block text-[11px] font-medium text-foreground";

export default function PostTemplates() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<TabKey>("templates");
  const [templates, setTemplates] = useState<PostTemplate[]>([]);
  const [signatures, setSignatures] = useState<SocialSignature[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [signatureText, setSignatureText] = useState("");
  const [signatureDefault, setSignatureDefault] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [templatesData, signaturesData] = await Promise.all([
        listTemplates(),
        listSignatures().catch(() => []),
      ]);
      setTemplates(templatesData);
      setSignatures(signaturesData);
    } catch (error) {
      toast.error(extractErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const resetForm = () => {
    setShowForm(false);
    setEditingId(null);
    setTitle("");
    setContent("");
    setSignatureText("");
    setSignatureDefault(false);
  };

  const startCreateTemplate = () => {
    resetForm();
    setTab("templates");
    setShowForm(true);
  };

  const startEditTemplate = (template: PostTemplate) => {
    setTab("templates");
    setEditingId(template.id);
    setTitle(template.title || "");
    setContent(template.content || "");
    setShowForm(true);
  };

  const saveTemplate = async () => {
    if (!content.trim()) {
      toast.error("اكتب محتوى القالب");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: title.trim() || "قالب بدون عنوان",
        content: content.trim(),
      };
      if (editingId) {
        await updateTemplate(editingId, payload);
        toast.success("تم تحديث القالب");
      } else {
        await createTemplate(payload);
        toast.success("تم إنشاء القالب");
      }
      resetForm();
      await loadAll();
    } catch (error) {
      toast.error(extractErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const removeTemplate = async (template: PostTemplate) => {
    if (!window.confirm(`حذف قالب "${template.title}"؟`)) return;
    try {
      await deleteTemplate(template.id);
      setTemplates((prev) => prev.filter((item) => item.id !== template.id));
      toast.success("تم حذف القالب");
    } catch (error) {
      toast.error(extractErrorMessage(error));
    }
  };

  const pinTemplate = async (template: PostTemplate) => {
    try {
      await toggleTemplatePin(template.id);
      await loadAll();
    } catch (error) {
      toast.error(extractErrorMessage(error));
    }
  };

  const saveSignature = async () => {
    if (!signatureText.trim()) {
      toast.error("اكتب نص التوقيع");
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await updateSignature(editingId, {
          text: signatureText.trim(),
          isDefault: signatureDefault,
        });
        toast.success("تم تحديث التوقيع");
      } else {
        await createSignature({
          text: signatureText.trim(),
          isDefault: signatureDefault,
        });
        toast.success("تم حفظ التوقيع");
      }
      resetForm();
      await loadAll();
    } catch (error) {
      toast.error(extractErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const startEditSignature = (signature: SocialSignature) => {
    setTab("signatures");
    setEditingId(signature.id);
    setSignatureText(signature.text);
    setSignatureDefault(signature.isDefault);
    setShowForm(true);
  };

  const removeSignature = async (signature: SocialSignature) => {
    if (!window.confirm("حذف هذا التوقيع؟")) return;
    try {
      await deleteSignature(signature.id);
      setSignatures((prev) => prev.filter((item) => item.id !== signature.id));
      toast.success("تم حذف التوقيع");
    } catch (error) {
      toast.error(extractErrorMessage(error));
    }
  };

  const setDefaultSignature = async (signature: SocialSignature) => {
    try {
      await updateSignature(signature.id, { isDefault: true });
      await loadAll();
    } catch (error) {
      toast.error(extractErrorMessage(error));
    }
  };

  return (
    <div dir="rtl" className="min-h-screen bg-background font-sans text-foreground">
      <div className="mx-auto w-full max-w-7xl px-3 py-4 sm:px-6 sm:py-6">
        <div className="overflow-hidden rounded-lg border border-border/70 bg-card">
          <header className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-muted-foreground" />
              <h1 className="text-sm font-semibold text-foreground">القوالب والتوقيعات</h1>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={startCreateTemplate}
                className="inline-flex min-h-9 items-center gap-1.5 rounded bg-petrol px-3 text-[11px] font-semibold text-on-petrol hover:bg-petrol-hover active:scale-[0.97]"
              >
                <Plus className="h-3.5 w-3.5" />
                {tab === "templates" ? "قالب جديد" : "توقيع جديد"}
              </button>
              <button
                type="button"
                onClick={() => void loadAll()}
                disabled={loading}
                aria-label="تحديث"
                className="inline-flex min-h-9 items-center gap-1.5 rounded border border-border/70 bg-card px-2.5 text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-50"
              >
                <RefreshCcw className="h-3.5 w-3.5 text-muted-foreground" />
                تحديث
              </button>
            </div>
          </header>

          <PublishingTabs />

          <div className="flex items-center gap-1 border-b border-border/70 px-4 py-2">
            <button
              type="button"
              onClick={() => { setTab("templates"); resetForm(); }}
              className={`min-h-8 rounded px-2.5 text-[11px] font-medium ${
                tab === "templates" ? "bg-petrol/10 text-petrol" : "text-muted-foreground hover:bg-muted"
              }`}
            >
              قوالب المنشورات ({templates.length})
            </button>
            <button
              type="button"
              onClick={() => { setTab("signatures"); resetForm(); }}
              className={`min-h-8 rounded px-2.5 text-[11px] font-medium ${
                tab === "signatures" ? "bg-petrol/10 text-petrol" : "text-muted-foreground hover:bg-muted"
              }`}
            >
              التوقيعات ({signatures.length})
            </button>
          </div>

          {showForm && tab === "templates" && (
            <section className="border-b border-border/70 bg-muted/10 p-4">
              <div className="grid gap-3">
                <div>
                  <label className={labelClass} htmlFor="template-title">العنوان</label>
                  <input
                    id="template-title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    className={fieldClass}
                    placeholder="مثال: عرض الشحن المجاني"
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="template-content">المحتوى</label>
                  <textarea
                    id="template-content"
                    value={content}
                    onChange={(event) => setContent(event.target.value)}
                    rows={4}
                    className={fieldClass}
                    placeholder="نص المنشور الجاهز…"
                  />
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void saveTemplate()}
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

          {showForm && tab === "signatures" && (
            <section className="border-b border-border/70 bg-muted/10 p-4">
              <label className={labelClass} htmlFor="signature-text">نص التوقيع</label>
              <textarea
                id="signature-text"
                value={signatureText}
                onChange={(event) => setSignatureText(event.target.value)}
                rows={2}
                className={fieldClass}
                placeholder="فريق MaxP — اطلب الآن من المتجر"
              />
              <label className="mt-2 flex items-center gap-2 text-[11px] text-foreground">
                <input
                  type="checkbox"
                  checked={signatureDefault}
                  onChange={(event) => setSignatureDefault(event.target.checked)}
                  className="h-4 w-4 accent-petrol"
                />
                التوقيع الافتراضي
              </label>
              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void saveSignature()}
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
          ) : tab === "templates" ? (
            <section className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
              {templates.length === 0 ? (
                <p className="col-span-full py-8 text-center text-[11px] text-muted-foreground">
                  لا توجد قوالب بعد — أنشئ قالباً لإعادة استخدامه في المنشورات.
                </p>
              ) : (
                templates.map((template) => (
                  <article
                    key={template.id}
                    className="flex flex-col rounded border border-border/70 bg-background p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs font-semibold text-foreground">
                        {template.title}
                      </h3>
                      {template.isPinned && <Pin className="h-3.5 w-3.5 text-petrol" />}
                    </div>
                    <p className="mt-1 line-clamp-3 flex-1 text-[11px] text-muted-foreground">
                      {template.content}
                    </p>
                    <div className="mt-2 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          navigate(`/publishing?body=${encodeURIComponent(template.content)}`)
                        }
                        className="inline-flex min-h-8 flex-1 items-center justify-center gap-1 rounded bg-petrol/10 px-2 text-[10px] font-medium text-petrol hover:bg-petrol/20"
                      >
                        <Send className="h-3 w-3" />
                        استخدم
                      </button>
                      <button
                        type="button"
                        onClick={() => void pinTemplate(template)}
                        aria-label="تثبيت"
                        className="inline-flex h-8 w-8 items-center justify-center rounded border border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <Pin className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => startEditTemplate(template)}
                        aria-label="تعديل"
                        className="inline-flex h-8 w-8 items-center justify-center rounded border border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeTemplate(template)}
                        aria-label="حذف"
                        className="inline-flex h-8 w-8 items-center justify-center rounded border border-border/70 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </article>
                ))
              )}
            </section>
          ) : (
            <section className="divide-y divide-border/60">
              {signatures.length === 0 ? (
                <p className="px-4 py-10 text-center text-[11px] text-muted-foreground">
                  لا توجد توقيعات بعد.
                </p>
              ) : (
                signatures.map((signature) => (
                  <article key={signature.id} className="flex items-center justify-between gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] text-foreground">{signature.text}</p>
                      {signature.isDefault && (
                        <span className="mt-0.5 inline-block rounded bg-petrol/10 px-1.5 py-0.5 text-[9px] text-petrol">
                          افتراضي
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      {!signature.isDefault && (
                        <button
                          type="button"
                          onClick={() => void setDefaultSignature(signature)}
                          className="min-h-8 rounded border border-border/70 px-2 text-[10px] text-foreground hover:bg-muted"
                        >
                          اجعله افتراضي
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => startEditSignature(signature)}
                        aria-label="تعديل"
                        className="inline-flex h-8 w-8 items-center justify-center rounded border border-border/70 text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeSignature(signature)}
                        aria-label="حذف"
                        className="inline-flex h-8 w-8 items-center justify-center rounded border border-border/70 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </article>
                ))
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
