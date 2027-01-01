import React, { useEffect, useState } from "react";
import { Copy, Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { apiClient } from "../../../services/apiClient";

const SHOWN_FOR_MS = 30_000;

/** A saved password, shown after the person types their own account password, and hidden again by itself. */
export const VaultPasswordReveal: React.FC<{ id: string; label: string }> = ({ id, label }) => {
  const [password, setPassword] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [accountPassword, setAccountPassword] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (password === null) return;
    const timer = setTimeout(() => setPassword(null), SHOWN_FOR_MS);
    return () => clearTimeout(timer);
  }, [password]);

  const stopAsking = () => {
    setAsking(false);
    setAccountPassword("");
  };

  const show = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      setBusy(true);
      const res = await apiClient.post(
        `/agency/vault/${encodeURIComponent(id)}/reveal`,
        { accountPassword },
        { _skipErrorToast: true } as any,
      );
      setPassword(res.data.data.password);
      stopAsking();
    } catch (err: any) {
      toast.error(err?.response?.data?.message || "تعذر إظهار كلمة السر");
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password || "");
      toast.success("اتنسخت كلمة السر");
    } catch {
      toast.error("تعذر النسخ");
    }
  };

  if (password === null && asking) {
    return (
      <form onSubmit={show} className="flex w-full min-w-0 flex-wrap items-center gap-1.5 sm:w-auto">
        <Input
          type="password"
          autoFocus
          required
          autoComplete="current-password"
          value={accountPassword}
          onChange={(e) => setAccountPassword(e.target.value)}
          placeholder="باسورد حسابك"
          aria-label="باسورد حسابك"
          className="h-8 w-44 bg-card text-[12px]"
        />
        <Button type="submit" size="sm" disabled={busy} className="h-8 px-3 text-[11px] font-bold">
          {busy ? "لحظة…" : "إظهار"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={stopAsking} className="h-8 px-2 text-[11px]">
          إلغاء
        </Button>
      </form>
    );
  }

  if (password === null) {
    return (
      <span className="inline-flex items-center gap-1">
        <span className="font-mono text-foreground" dir="ltr">••••</span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setAsking(true)}
          aria-label={`إظهار كلمة السر ${label}`}
          className="h-7 gap-1 px-2 text-[11px] font-bold"
        >
          <Eye className="size-3.5" aria-hidden="true" />
          إظهار
        </Button>
      </span>
    );
  }

  return (
    <span className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-1">
      <span className="break-all whitespace-pre-wrap rounded bg-muted px-1.5 py-0.5 font-mono text-[12px] text-foreground" dir="ltr">
        {password}
      </span>
      <Button type="button" size="sm" variant="ghost" onClick={() => void copy()} className="h-7 gap-1 px-2 text-[11px] font-bold">
        <Copy className="size-3.5" aria-hidden="true" />
        نسخ
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setPassword(null)} className="h-7 gap-1 px-2 text-[11px] font-bold">
        <EyeOff className="size-3.5" aria-hidden="true" />
        إخفاء
      </Button>
    </span>
  );
};
