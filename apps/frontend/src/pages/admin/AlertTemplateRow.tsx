import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { apiClient } from "../../services/apiClient";

const STATUS: Record<string, { label: string; tone: string }> = {
  NOT_SUBMITTED: { label: "غير مفعّل", tone: "border-warning/40 bg-warning/5" },
  PENDING: { label: "قيد مراجعة ميتا", tone: "border-warning/40 bg-warning/5" },
  APPROVED: { label: "معتمد", tone: "border-primary/40 bg-primary/5" },
  REJECTED: { label: "مرفوض", tone: "border-destructive/40 bg-destructive/5" },
};

/** Review status of the template that carries agent alerts outside the 24h window. */
export default function AlertTemplateRow({
  status,
  onChange,
}: {
  status: string;
  onChange: (status: string) => void;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const view = STATUS[status] || { label: status, tone: "border-border" };
  const needsSubmit = status === "NOT_SUBMITTED" || status === "REJECTED";

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      const res: any = await apiClient.post("/ai-handover/alert-template", {});
      onChange(res?.data?.data?.status || status);
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || t("handover.templateError", "تعذر الإرسال لميتا"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="alert-template-row">
      <span className="text-muted-foreground">{t("handover.template", "قالب تنبيهات واتساب بعد 24 ساعة")}</span>
      <span className={`px-2 py-0.5 rounded-md border text-[11px] text-foreground ${view.tone}`}>{view.label}</span>
      {status !== "APPROVED" && (
        <button
          type="button"
          onClick={run}
          disabled={busy}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border bg-background hover:bg-muted/50 disabled:opacity-50 active:scale-97"
        >
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>
            {needsSubmit ? t("handover.templateSubmit", "إرسال للاعتماد") : t("handover.templateRefresh", "تحديث الحالة")}
          </span>
        </button>
      )}
      {error && (
        <span role="alert" className="text-destructive">
          {error}
        </span>
      )}
    </div>
  );
}
