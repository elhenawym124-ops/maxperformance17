import { useState, type FormEvent } from "react";
import { Copy, KeyRound, Loader2, MessageCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { savePartnerLogin } from "./partnersApi";
import { formatDate, whatsappShareUrl } from "./format";
import type { Partner, PartnerLogin, PartnerLoginPayload } from "./types";

export interface PartnerLoginSectionProps {
  partner: Partner;
  login: PartnerLogin | null;
  isEn: boolean;
  onChanged: () => void;
}

type Form = "create" | "password" | "username" | null;

const SMALL_BTN =
  "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-border/70 bg-background px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97] disabled:opacity-60 sm:h-8";
const ICON_BTN = `${SMALL_BTN} w-10 justify-center px-0 sm:w-8`;
const INPUT =
  "mt-1 h-10 w-full rounded-lg border border-input bg-background px-2.5 font-mono text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary sm:h-9";

// No characters that look alike: this password is often read out or typed from a phone.
const ALPHABET = "abcdefghjkmnpqrstuvwxyzACDEFGHJKLMNPQRTUVWXYZ2346789";
export const randomPassword = (length = 10): string => {
  const limit = 256 - (256 % ALPHABET.length);
  let out = "";
  while (out.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length))) {
      if (byte < limit && out.length < length) out += ALPHABET[byte % ALPHABET.length];
    }
  }
  return out;
};

const defaultUsername = (partner: Partner) =>
  (partner.phone ?? "").replace(/\D/g, "").replace(/^(?:00)?20(?=1\d{9}$)/, "0") || partner.code.toLowerCase();

export function PartnerLoginSection({ partner, login, isEn, onChanged }: PartnerLoginSectionProps) {
  const [form, setForm] = useState<Form>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmStop, setConfirmStop] = useState(false);
  // The password is shown once, right after it is set: the server keeps only its hash.
  const [fresh, setFresh] = useState<{ username: string; password: string } | null>(null);

  const open = (next: Exclude<Form, null>) => {
    setUsername(login?.username ?? defaultUsername(partner));
    setPassword(randomPassword());
    setError("");
    setFresh(null);
    setConfirmStop(false);
    setForm(next);
  };

  const save = async (payload: PartnerLoginPayload, done: string) => {
    setSaving(true);
    setError("");
    try {
      const saved = await savePartnerLogin(partner.id, payload);
      if (payload.password) setFresh({ username: saved.username, password: payload.password });
      setForm(null);
      setConfirmStop(false);
      toast.success(done);
      onChanged();
    } catch (err: unknown) {
      const message = err instanceof Error && err.message ? err.message : isEn ? "Could not save" : "تعذر الحفظ";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const payload: PartnerLoginPayload = {};
    if (form !== "password") payload.username = username.trim();
    if (form !== "username") payload.password = password;
    void save(payload, isEn ? "Sign-in saved" : "تم حفظ حساب الدخول");
  };

  const message = fresh
    ? [
        `${isEn ? "Sign-in page" : "رابط الدخول"}: ${window.location.origin}/education/partner/login`,
        `${isEn ? "Username" : "اسم المستخدم"}: ${fresh.username}`,
        `${isEn ? "Password" : "كلمة المرور"}: ${fresh.password}`,
      ].join("\n")
    : "";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message);
      toast.success(isEn ? "Copied" : "تم نسخ بيانات الدخول");
    } catch {
      toast.error(isEn ? "Failed to copy" : "تعذر النسخ");
    }
  };

  return (
    <div className="space-y-3 border-t border-border/70 px-3.5 py-3 sm:px-4">
      <h2 className="text-xs font-semibold text-foreground">{isEn ? "Sign-in account" : "حساب الدخول"}</h2>

      {login ? (
        <div className="flex flex-wrap items-center gap-2">
          <div className="me-auto flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
            <span dir="ltr" className="truncate font-mono text-xs font-semibold text-foreground">
              {login.username}
            </span>
            <span className={login.isActive ? "text-success" : "text-warning"}>
              {login.isActive ? (isEn ? "On" : "شغال") : isEn ? "Off" : "متوقف"}
            </span>
            {login.lastLoginAt ? (
              <span>
                {isEn ? "Last sign-in" : "آخر دخول"}{" "}
                <span className="font-mono tabular-nums">{formatDate(login.lastLoginAt)}</span>
              </span>
            ) : (
              <span>{isEn ? "Never signed in" : "لسه ما دخلش"}</span>
            )}
          </div>
          <button type="button" disabled={saving} onClick={() => open("password")} className={SMALL_BTN}>
            <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isEn ? "New password" : "كلمة مرور جديدة"}</span>
          </button>
          <button type="button" disabled={saving} onClick={() => open("username")} className={SMALL_BTN}>
            {isEn ? "Change name" : "تعديل الاسم"}
          </button>
          {!login.isActive ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void save({ isActive: true }, isEn ? "Sign-in is on" : "تم تشغيل الدخول")}
              className={SMALL_BTN}
            >
              {isEn ? "Turn on" : "تشغيل الدخول"}
            </button>
          ) : !confirmStop ? (
            <button type="button" disabled={saving} onClick={() => setConfirmStop(true)} className={SMALL_BTN}>
              {isEn ? "Turn off" : "إيقاف الدخول"}
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => void save({ isActive: false }, isEn ? "Sign-in is off" : "تم إيقاف الدخول")}
                className="inline-flex h-10 items-center rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/20 active:scale-[0.97] disabled:opacity-60 sm:h-8"
              >
                {isEn ? "Confirm" : "تأكيد الإيقاف"}
              </button>
              <button type="button" disabled={saving} onClick={() => setConfirmStop(false)} className={SMALL_BTN}>
                {isEn ? "Cancel" : "إلغاء"}
              </button>
            </>
          )}
        </div>
      ) : form !== "create" ? (
        <button type="button" onClick={() => open("create")} className={SMALL_BTN}>
          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isEn ? "Create sign-in" : "إنشاء حساب دخول"}</span>
        </button>
      ) : null}

      {form ? (
        <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
          {form !== "password" ? (
            <label className="min-w-[180px] flex-1 text-[11px] font-medium text-muted-foreground">
              {isEn ? "Username" : "اسم المستخدم"}
              <input
                type="text"
                dir="ltr"
                autoComplete="off"
                required
                minLength={3}
                maxLength={60}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className={INPUT}
              />
            </label>
          ) : null}
          {form !== "username" ? (
            <div className="flex min-w-[220px] flex-1 items-end gap-2">
              <label className="min-w-0 flex-1 text-[11px] font-medium text-muted-foreground">
                {isEn ? "Password" : "كلمة المرور"}
                <input
                  type="text"
                  dir="ltr"
                  autoComplete="off"
                  required
                  minLength={8}
                  maxLength={72}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={INPUT}
                />
              </label>
              <button
                type="button"
                onClick={() => setPassword(randomPassword())}
                aria-label={isEn ? "Another password" : "كلمة مرور تانية"}
                title={isEn ? "Another password" : "كلمة مرور تانية"}
                className={`${ICON_BTN} sm:h-9 sm:w-9`}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : null}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] disabled:opacity-60 sm:h-9"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
            {isEn ? "Save" : "حفظ"}
          </button>
          <button type="button" disabled={saving} onClick={() => setForm(null)} className={`${SMALL_BTN} sm:h-9`}>
            {isEn ? "Cancel" : "إلغاء"}
          </button>
        </form>
      ) : null}
      {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}

      {fresh ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-3">
          <p className="me-auto flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
            <span>
              {isEn ? "Username" : "اسم المستخدم"}{" "}
              <span dir="ltr" className="font-mono text-xs font-semibold text-foreground">{fresh.username}</span>
            </span>
            <span>
              {isEn ? "Password" : "كلمة المرور"}{" "}
              <span dir="ltr" className="font-mono text-xs font-semibold text-foreground">{fresh.password}</span>
            </span>
          </p>
          <button type="button" onClick={() => void copy()} className={SMALL_BTN}>
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isEn ? "Copy" : "نسخ"}</span>
          </button>
          <a href={whatsappShareUrl(message, partner.phone)} target="_blank" rel="noopener noreferrer" className={SMALL_BTN}>
            <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{isEn ? "WhatsApp" : "واتساب"}</span>
          </a>
        </div>
      ) : null}
    </div>
  );
}
