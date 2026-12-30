import { useEffect, useState, type FormEvent } from "react";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { getPartnerSettings, updatePartnerSettings } from "./partnersApi";
import type { PartnerSettings } from "./types";

export interface PartnerSettingsModalProps {
  open: boolean;
  isEn: boolean;
  onClose: () => void;
}

type Field = {
  key: Exclude<keyof PartnerSettings, "notifyPartners" | "messageProblem">;
  ar: string;
  en: string;
  unitAr: string;
  unitEn: string;
  max: number;
  step: number;
};

const FIELDS: Field[] = [
  {
    key: "holdDays",
    ar: "مدة تعليق العمولة",
    en: "Commission hold",
    unitAr: "يوم",
    unitEn: "days",
    max: 90,
    step: 1,
  },
  {
    key: "defaultMarketerRate",
    ar: "نسبة المسوق الافتراضية",
    en: "Default marketer rate",
    unitAr: "%",
    unitEn: "%",
    max: 100,
    step: 0.5,
  },
  {
    key: "defaultSchoolRate",
    ar: "نسبة المدرسة الافتراضية",
    en: "Default school rate",
    unitAr: "%",
    unitEn: "%",
    max: 100,
    step: 0.5,
  },
  {
    key: "contractAlertDays",
    ar: "التنبيه قبل انتهاء العقد",
    en: "Alert before contract ends",
    unitAr: "يوم",
    unitEn: "days",
    max: 90,
    step: 1,
  },
];

const INPUT_CLASS =
  "w-full rounded-lg border border-input bg-background px-2.5 py-2 font-mono text-xs tabular-nums text-foreground focus:outline-none focus:ring-1 focus:ring-primary";

export function PartnerSettingsModal({ open, isEn, onClose }: PartnerSettingsModalProps) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [notifyPartners, setNotifyPartners] = useState(false);
  const [messageProblem, setMessageProblem] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    setError("");
    getPartnerSettings()
      .then((s) => {
        if (!alive) return;
        setValues(Object.fromEntries(FIELDS.map((f) => [f.key, String(s[f.key] ?? "")])));
        setNotifyPartners(Boolean(s.notifyPartners));
        setMessageProblem(s.messageProblem ?? null);
      })
      .catch((err: unknown) => {
        if (alive)
          setError(err instanceof Error ? err.message : isEn ? "Failed to load settings" : "تعذر جلب الإعدادات");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, isEn]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = {
        ...Object.fromEntries(FIELDS.map((f) => [f.key, Number(values[f.key])])),
        notifyPartners,
      } as Partial<PartnerSettings>;
      await updatePartnerSettings(payload);
      toast.success(isEn ? "Settings saved" : "تم حفظ الإعدادات");
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      setError(msg || (isEn ? "Failed to save settings" : "تعذر حفظ الإعدادات"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-3 backdrop-blur-xs sm:p-4"
      dir={isEn ? "ltr" : "rtl"}
    >
      <form
        onSubmit={handleSubmit}
        role="dialog"
        aria-modal="true"
        aria-labelledby="partner-settings-title"
        className="w-full max-w-md space-y-3 rounded-xl border border-border/70 bg-card p-4"
      >
        <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
          <h2 id="partner-settings-title" className="text-sm font-semibold text-foreground">
            {isEn ? "Partner settings" : "إعدادات الشركاء"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isEn ? "Close" : "إغلاق"}
            title={isEn ? "Close" : "إغلاق"}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {loading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-hidden="true" />
          </div>
        ) : (
          <div className="divide-y divide-border/70">
            {FIELDS.map((f) => (
              <label key={f.key} className="flex items-center justify-between gap-3 py-2.5 text-xs text-foreground">
                <span className="min-w-0">{isEn ? f.en : f.ar}</span>
                <span className="flex w-32 shrink-0 items-center gap-1.5">
                  <input
                    type="number"
                    inputMode="decimal"
                    aria-label={isEn ? f.en : f.ar}
                    dir="ltr"
                    min={0}
                    max={f.max}
                    step={f.step}
                    required
                    value={values[f.key] ?? ""}
                    onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                    className={INPUT_CLASS}
                  />
                  <span className="w-6 shrink-0 text-muted-foreground">{isEn ? f.unitEn : f.unitAr}</span>
                </span>
              </label>
            ))}
            <div className="flex items-center justify-between gap-3 py-2.5 text-xs text-foreground">
              <span id="partner-notify-whatsapp-label" className="min-w-0">
                {isEn ? "WhatsApp messages to partners" : "رسائل واتساب للشركاء"}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={notifyPartners}
                aria-labelledby="partner-notify-whatsapp-label"
                onClick={() => setNotifyPartners((v) => !v)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-all active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 ${
                  notifyPartners ? "border-primary bg-primary" : "border-border bg-muted"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-4 w-4 rounded-full bg-background shadow-xs transition-transform ${
                    notifyPartners
                      ? isEn
                        ? "translate-x-5"
                        : "-translate-x-5"
                      : isEn
                        ? "translate-x-1"
                        : "-translate-x-1"
                  }`}
                />
              </button>
            </div>
          </div>
        )}

        {notifyPartners && messageProblem ? <p className="text-xs text-warning">{messageProblem}</p> : null}
        {error ? <p className="text-xs text-destructive">{error}</p> : null}

        <div className="flex justify-end gap-2 border-t border-border/70 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center rounded-lg border border-border/70 px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted active:scale-[0.97]"
          >
            {isEn ? "Cancel" : "إلغاء"}
          </button>
          <button
            type="submit"
            disabled={saving || loading}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
            {isEn ? "Save" : "حفظ"}
          </button>
        </div>
      </form>
    </div>
  );
}
