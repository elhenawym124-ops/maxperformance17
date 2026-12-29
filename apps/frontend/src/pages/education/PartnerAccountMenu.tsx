import { useState, type FormEvent } from "react";
import { KeyRound, Loader2, LogOut, X } from "lucide-react";
import { buildApiUrl } from "../../utils/urlHelper";
import { getActivePortalToken, savePortalSession } from "../../utils/portalSessionManager";

const BTN =
  "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border border-border/70 bg-card px-3 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97]";
const INPUT =
  "mt-1 h-11 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-1 focus:ring-primary";

export function PartnerAccountMenu({ username, onSignOut }: { username: string; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const show = () => {
    setCurrent("");
    setNext("");
    setError("");
    setDone(false);
    setOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (next.length < 8) {
      setError("كلمة المرور 8 حروف على الأقل");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch(buildApiUrl("education/partner-portal/me/password"), {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getActivePortalToken("partner") ?? ""}` },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      if (res.status === 401) {
        onSignOut();
        return;
      }
      const json = (await res.json().catch(() => null)) as { data?: { token?: string }; message?: string } | null;
      if (!res.ok || !json?.data?.token) throw new Error(json?.message || "تعذر تغيير كلمة المرور");
      savePortalSession({ role: "partner", token: json.data.token, profile: { username } });
      setDone(true);
    } catch (err: unknown) {
      setError(err instanceof TypeError ? "تعذر الاتصال، حاول مرة أخرى" : err instanceof Error ? err.message : "تعذر تغيير كلمة المرور");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span dir="ltr" className="me-auto min-w-0 truncate font-mono text-xs text-muted-foreground sm:me-0">
        {username}
      </span>
      <button type="button" onClick={show} className={BTN}>
        <KeyRound className="h-4 w-4" aria-hidden="true" />
        <span>تغيير كلمة المرور</span>
      </button>
      <button type="button" onClick={onSignOut} className={BTN}>
        <LogOut className="h-4 w-4" aria-hidden="true" />
        <span>خروج</span>
      </button>

      {open ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-3" dir="rtl">
          <form
            onSubmit={submit}
            role="dialog"
            aria-modal="true"
            aria-labelledby="partner-password-title"
            className="w-full max-w-sm space-y-3 rounded-xl border border-border/70 bg-card p-4"
          >
            <div className="flex items-center justify-between border-b border-border/70 pb-2.5">
              <h2 id="partner-password-title" className="text-sm font-semibold text-foreground">
                تغيير كلمة المرور
              </h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="إغلاق"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            {done ? (
              <p role="status" className="py-4 text-center text-sm font-medium text-success">
                تم تغيير كلمة المرور
              </p>
            ) : (
              <>
                <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
                <label className="block text-xs font-medium text-muted-foreground">
                  كلمة المرور الحالية
                  <input
                    type="password"
                    dir="ltr"
                    autoComplete="current-password"
                    required
                    value={current}
                    onChange={(e) => setCurrent(e.target.value)}
                    className={INPUT}
                  />
                </label>
                <label className="block text-xs font-medium text-muted-foreground">
                  كلمة المرور الجديدة
                  <input
                    type="password"
                    dir="ltr"
                    autoComplete="new-password"
                    required
                    maxLength={72}
                    value={next}
                    onChange={(e) => setNext(e.target.value)}
                    className={INPUT}
                  />
                </label>
                {error ? <p role="alert" className="text-xs text-destructive">{error}</p> : null}
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-lg bg-primary text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 active:scale-[0.97] disabled:opacity-60"
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                  حفظ
                </button>
              </>
            )}
          </form>
        </div>
      ) : null}
    </div>
  );
}
