import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Link2, Loader2 } from "lucide-react";
import { Input } from "../../../components/ui/input";
import { Label } from "../../../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import {
  facebookAdsService,
  type FacebookSavedAdAccount,
} from "../../../services/facebookAdsService";
import {
  isValidAdAccountIdInput,
  normalizeAdAccountIdInput,
  toComparableAdAccountId,
  toStoredAdAccountId,
} from "./agencyAdAccountLink";

interface AgencyClientAdAccountLinkerProps {
  value: string;
  onChange: (value: string) => void;
}

/**
 * ربط يدوي لحساب ميتا الإعلاني بالعميل:
 * - اختيار من الحسابات المحفوظة (لو موجودة).
 * - إدخال ID يدويًا حتى لو ميتا مش مربوطة بعد.
 */
export const AgencyClientAdAccountLinker: React.FC<
  AgencyClientAdAccountLinkerProps
> = ({ value, onChange }) => {
  const [accounts, setAccounts] = useState<FacebookSavedAdAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<"saved" | "manual">("manual");
  const initializedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;

    facebookAdsService
      .getSavedAdAccounts()
      .then((rows) => {
        if (!cancelled) setAccounts(Array.isArray(rows) ? rows : []);
      })
      .catch(() => {
        if (!cancelled) setAccounts([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (loading || initializedRef.current) return;
    initializedRef.current = true;

    const comparable = toComparableAdAccountId(value);
    const matched = Boolean(comparable) && accounts.some(
      (account) => toComparableAdAccountId(account.accountId) === comparable,
    );

    setMode(matched || (!value && accounts.length > 0) ? "saved" : "manual");
  }, [accounts, loading, value]);

  const matchedAccount = useMemo(() => {
    const comparable = toComparableAdAccountId(value);
    if (!comparable) return null;
    return (
      accounts.find(
        (account) => toComparableAdAccountId(account.accountId) === comparable,
      ) || null
    );
  }, [accounts, value]);

  const valid = isValidAdAccountIdInput(value);
  const storedValue = normalizeAdAccountIdInput(value);
  const showSavedPicker = accounts.length > 0;

  return (
    <section className="space-y-2 rounded-lg border border-border/70 bg-card p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Label
            htmlFor={mode === "manual" ? "client-ad-account" : "client-ad-account-select"}
            className="text-[12px] font-bold"
          >
            الحساب الإعلاني (ميتا)
          </Label>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
            اربط العميل بحساب من الحسابات المتصلة، أو اكتب الـ ID يدويًا.
          </p>
        </div>
        <Link2 className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      </div>

      {showSavedPicker && (
        <div className="inline-flex w-full rounded-lg border border-border/70 bg-muted/30 p-0.5 sm:w-auto">
          <button
            type="button"
            aria-pressed={mode === "saved"}
            onClick={() => setMode("saved")}
            className={`h-8 flex-1 rounded-md px-3 text-[11px] font-semibold transition sm:flex-none ${
              mode === "saved"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            من الحسابات المتصلة
          </button>
          <button
            type="button"
            aria-pressed={mode === "manual"}
            onClick={() => setMode("manual")}
            className={`h-8 flex-1 rounded-md px-3 text-[11px] font-semibold transition sm:flex-none ${
              mode === "manual"
                ? "bg-card text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            إدخال يدوي
          </button>
        </div>
      )}

      {mode === "saved" && showSavedPicker ? (
        <Select
          value={storedValue}
          onValueChange={(nextValue) => onChange(nextValue ?? "")}
        >
          <SelectTrigger
            id="client-ad-account-select"
            className="h-10 w-full rounded-lg bg-card text-[13px] font-semibold sm:h-9"
          >
            <SelectValue placeholder="اختر حسابًا إعلانيًا" />
          </SelectTrigger>
          <SelectContent>
            {accounts.map((account) => {
              const storedId = toStoredAdAccountId(account.accountId);
              const label = account.name || storedId;
              const currency = account.currency ? ` — ${account.currency}` : "";
              return (
                <SelectItem key={account.id || storedId} value={storedId}>
                  {`${label} — ${storedId}${currency}`}
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      ) : (
        <Input
          id="client-ad-account"
          dir="ltr"
          inputMode="numeric"
          className={`h-10 rounded-lg font-mono text-base tabular-nums sm:h-9 sm:text-[13px] ${
            valid ? "" : "border-destructive"
          }`}
          placeholder="act_123456789"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onBlur={() => onChange(normalizeAdAccountIdInput(value))}
          aria-invalid={!valid}
        />
      )}

      {loading && showSavedPicker ? (
        <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" />
          بتحميل الحسابات المتصلة…
        </p>
      ) : !valid ? (
        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-destructive">
          <AlertCircle className="size-3.5 shrink-0" />
          صيغة غير صحيحة — اكتب أرقام الحساب فقط، مثال: act_123456789
        </p>
      ) : matchedAccount ? (
        <p className="flex items-center gap-1.5 text-[11px] text-success">
          <CheckCircle2 className="size-3.5 shrink-0" />
          الحساب موجود ضمن الحسابات المتصلة.
        </p>
      ) : value ? (
        <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Link2 className="size-3.5 shrink-0" />
          هيُحفظ كربط يدوي — يتأكد تلقائيًا لما حساب ميتا يوصل للحساب ده.
        </p>
      ) : (
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          لو الحساب مش ظاهر في القائمة، اكتب الـ ID — مش لازم ميتا تكون مربوطة
          دلوقتي.
        </p>
      )}
    </section>
  );
};
