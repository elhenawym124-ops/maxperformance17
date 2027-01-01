import React, { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { KeyIcon } from "@heroicons/react/24/outline";
import { toast } from "sonner";
import api from "../../../services/api";
import { SectionCard } from "./ProfileWidgets";

type SetupData = {
  secret: string;
  qrDataUrl: string;
};

const inputClass =
  "w-full rounded-lg border border-border/70 bg-card px-3 py-2 text-sm text-foreground outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/15 disabled:opacity-60";

const secondaryButtonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-lg border border-border/70 px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-muted active:scale-[0.97] disabled:opacity-60";

const primaryButtonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground transition hover:bg-primary/90 active:scale-[0.97] disabled:opacity-60";

export const TwoFactorCard: React.FC = () => {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState("");
  const [setupData, setSetupData] = useState<SetupData | null>(null);
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  useEffect(() => {
    let active = true;
    api
      .get("/auth/2fa/status")
      .then((response) => {
        if (active) setEnabled(Boolean(response.data?.data?.enabled));
      })
      .catch(() => {
        if (active) setEnabled(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const errorMessage = (error: any, fallback: string) =>
    error?.response?.data?.message || fallback;

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("profile.twoFactorCopied", "تم النسخ"));
    } catch {
      toast.error(t("profile.twoFactorCopyFailed", "تعذر النسخ"));
    }
  };

  const startSetup = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!password) return;
    setBusy(true);
    try {
      const response = await api.post("/auth/2fa/setup", { currentPassword: password });
      setSetupData(response.data?.data || null);
      setPassword("");
      setCode("");
    } catch (error) {
      toast.error(errorMessage(error, t("profile.twoFactorSetupFailed", "تعذر بدء الإعداد")));
    } finally {
      setBusy(false);
    }
  };

  const confirmSetup = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    try {
      const response = await api.post("/auth/2fa/confirm", { code: code.trim() });
      setRecoveryCodes(response.data?.data?.recoveryCodes || []);
      setSetupData(null);
      setCode("");
      setEnabled(true);
      toast.success(t("profile.twoFactorEnabledToast", "تم تفعيل التحقق بخطوتين"));
    } catch (error) {
      toast.error(errorMessage(error, t("profile.twoFactorConfirmFailed", "كود التحقق غير صحيح")));
    } finally {
      setBusy(false);
    }
  };

  const disableTwoFactor = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!code.trim()) return;
    setBusy(true);
    try {
      await api.post("/auth/2fa/disable", { code: code.trim() });
      setCode("");
      setRecoveryCodes(null);
      setEnabled(false);
      toast.success(t("profile.twoFactorDisabledToast", "تم إيقاف التحقق بخطوتين"));
    } catch (error) {
      toast.error(errorMessage(error, t("profile.twoFactorDisableFailed", "تعذر إيقاف التحقق بخطوتين")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard icon={KeyIcon} title={t("profile.twoFactorTitle", "التحقق بخطوتين")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t("profile.twoFactorStatus", "الحالة")}</span>
          <span className={enabled ? "font-semibold text-foreground" : "font-semibold text-muted-foreground"}>
            {enabled === null
              ? "…"
              : enabled
                ? t("profile.twoFactorEnabled", "مفعّل")
                : t("profile.twoFactorDisabled", "غير مفعّل")}
          </span>
        </div>
      </div>

      {recoveryCodes ? (
        <div className="mt-4 border-t border-border/70 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-foreground">
              {t("profile.twoFactorRecoveryCodes", "رموز الاسترداد (تظهر مرة واحدة)")}
            </p>
            <button
              type="button"
              onClick={() => copyText(recoveryCodes.join("\n"))}
              className={secondaryButtonClass}
            >
              {t("profile.twoFactorCopy", "نسخ")}
            </button>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1 font-mono text-xs tabular-nums text-foreground">
            {recoveryCodes.map((item) => (
              <span key={item} className="rounded bg-muted px-2 py-1 text-center" dir="ltr">
                {item}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {enabled === false && !setupData ? (
        <form onSubmit={startSetup} className="mt-4 border-t border-border/70 pt-4">
          <label htmlFor="twoFactorCurrentPassword" className="mb-1 block text-xs text-muted-foreground">
            {t("profile.twoFactorCurrentPassword", "كلمة المرور الحالية")}
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="twoFactorCurrentPassword"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={inputClass}
              disabled={busy}
              dir="ltr"
            />
            <button
              type="submit"
              disabled={busy || !password}
              className={`${primaryButtonClass} shrink-0`}
            >
              {t("profile.twoFactorStart", "تفعيل التحقق بخطوتين")}
            </button>
          </div>
        </form>
      ) : null}

      {setupData ? (
        <form onSubmit={confirmSetup} className="mt-4 space-y-4 border-t border-border/70 pt-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <img
              src={setupData.qrDataUrl}
              alt={t("profile.twoFactorQrAlt", "رمز QR للتحقق بخطوتين")}
              className="h-44 w-44 shrink-0 rounded-lg border border-border/70 bg-card p-2"
            />
            <div className="min-w-0 flex-1">
              <p className="mb-1 text-xs text-muted-foreground">
                {t("profile.twoFactorSecret", "المفتاح السري")}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <code
                  className="min-w-0 break-all rounded bg-muted px-2 py-1 font-mono text-xs tabular-nums text-foreground"
                  dir="ltr"
                >
                  {setupData.secret}
                </code>
                <button
                  type="button"
                  onClick={() => copyText(setupData.secret)}
                  className={secondaryButtonClass}
                >
                  {t("profile.twoFactorCopy", "نسخ")}
                </button>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="twoFactorSetupCode" className="mb-1 block text-xs text-muted-foreground">
              {t("profile.twoFactorCode", "كود التحقق")}
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                id="twoFactorSetupCode"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                dir="ltr"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                className={inputClass}
                disabled={busy}
              />
              <button
                type="submit"
                disabled={busy || !code.trim()}
                className={`${primaryButtonClass} shrink-0`}
              >
                {t("profile.twoFactorConfirm", "تأكيد")}
              </button>
            </div>
          </div>
        </form>
      ) : null}

      {enabled === true && !setupData ? (
        <form onSubmit={disableTwoFactor} className="mt-4 border-t border-border/70 pt-4">
          <label htmlFor="twoFactorDisableCode" className="mb-1 block text-xs text-muted-foreground">
            {t("profile.twoFactorCode", "كود التحقق")}
          </label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              id="twoFactorDisableCode"
              type="text"
              autoComplete="one-time-code"
              dir="ltr"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className={inputClass}
              disabled={busy}
            />
            <button
              type="submit"
              disabled={busy || !code.trim()}
              className={`${secondaryButtonClass} shrink-0 text-destructive`}
            >
              {t("profile.twoFactorDisable", "إيقاف التحقق بخطوتين")}
            </button>
          </div>
        </form>
      ) : null}
    </SectionCard>
  );
};

export default TwoFactorCard;
