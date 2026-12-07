import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface ConsentInfo {
  app: {
    name: string;
    description: string;
    clientId: string;
    pricingModel?: string;
    price?: number;
    trialDays?: number;
    currency?: string;
  };
  billing?: {
    pricingModel: string;
    price: number;
    trialDays: number;
    currency: string;
    isSandboxTest?: boolean;
    alreadyCharged?: boolean;
    requiresChargeNow?: boolean;
  };
  requestedScopes: string[];
  pkceEnabled?: boolean;
  redirectUri: string;
}

export default function OAuthAuthorizePage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const clientId = searchParams.get("client_id") || "";
  const redirectUri = searchParams.get("redirect_uri") || "";
  const scope = searchParams.get("scope") || "";
  const state = searchParams.get("state") || "";
  const codeChallenge = searchParams.get("code_challenge") || "";
  const codeChallengeMethod = searchParams.get("code_challenge_method") || "";

  const [info, setInfo] = useState<ConsentInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!clientId) {
      setError("معرّف التطبيق client_id مطلوب");
      setLoading(false);
      return;
    }
    apiClient
      .get<ConsentInfo>("/oauth/authorize-info", {
        params: {
          client_id: clientId,
          redirect_uri: redirectUri,
          scope,
          ...(codeChallenge ? { code_challenge: codeChallenge, code_challenge_method: codeChallengeMethod || "S256" } : {}),
        },
      })
      .then((res) => {
        setInfo(res.data as unknown as ConsentInfo);
      })
      .catch((err: { response?: { data?: { message?: string } } }) => {
        setError(err?.response?.data?.message || "تعذر تحميل تفاصيل التطبيق");
      })
      .finally(() => setLoading(false));
  }, [clientId, redirectUri, scope, codeChallenge, codeChallengeMethod]);

  const handleApprove = async () => {
    setBusy(true);
    try {
      const res = await apiClient.post<{ redirectUrl: string }>("/oauth/authorize", {
        client_id: clientId,
        redirect_uri: redirectUri || info?.redirectUri,
        scope,
        state,
        ...(codeChallenge ? { code_challenge: codeChallenge, code_challenge_method: codeChallengeMethod || "S256" } : {}),
      });
      const target = (res.data as { redirectUrl?: string })?.redirectUrl;
      if (target) {
        window.location.href = target;
      }
    } catch (err: unknown) {
      const msg =
        err && typeof err === "object" && "response" in err
          ? (err as { response?: { data?: { message?: string } } }).response?.data?.message
          : null;
      toast.error(msg || "فشل تفويض التطبيق");
      setBusy(false);
    }
  };

  return (
    <div dir="rtl" className="min-h-screen flex items-center justify-center bg-muted/25 p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card shadow-lg overflow-hidden">
        <div className="bg-petrol text-white px-5 py-4 flex items-center justify-between gap-3 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-xl bg-white/10 text-emerald-300">
              <ShieldCheck className="size-5" />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-bold">طلب ربط تطبيق بمتجرك</h1>
              <p className="text-[11px] text-white/70">تفويض الوصول الآمن OAuth 2.0</p>
            </div>
          </div>
          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-medium text-white/90">
            MaxP
          </span>
        </div>

        <div className="p-6 space-y-5">

        {loading ? (
          <p className="py-6 text-center text-sm text-muted-foreground">جاري فحص التطبيق…</p>
        ) : error || !info ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-xs text-destructive space-y-3">
            <p>{error || "بيانات التفويض غير صالحة"}</p>
            <Button variant="outline" size="sm" onClick={() => navigate("/settings/developer")}>
              العودة لبوابة المطورين
            </Button>
          </div>
        ) : (
          <>
            <div className="rounded-xl border border-border/70 bg-muted/30 p-4 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-foreground">{info.app.name}</p>
                {(info.pkceEnabled || Boolean(codeChallenge)) && (
                  <Badge variant="outline" className="text-[10px] font-mono">
                    PKCE
                  </Badge>
                )}
              </div>
              {info.app.description && (
                <p className="text-xs text-muted-foreground">{info.app.description}</p>
              )}
              <p className="text-[11px] font-mono text-muted-foreground pt-1" dir="ltr">
                {info.app.clientId}
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-foreground">الصلاحيات التي سيحصل عليها التطبيق:</p>
              <div className="flex flex-wrap gap-1.5">
                {info.requestedScopes.map((sc) => (
                  <Badge key={sc} variant="secondary" className="font-mono text-[11px]">
                    {sc}
                  </Badge>
                ))}
              </div>
            </div>

            {info.billing && info.billing.pricingModel !== "FREE" && info.billing.price > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950 space-y-1">
                <div className="flex items-center justify-between font-semibold">
                  <span>خطة التسعير والفوترة</span>
                  <span>
                    {info.billing.price} {info.billing.currency}{" "}
                    {info.billing.pricingModel === "MONTHLY" ? "/ شهرياً" : "(دفعة واحدة)"}
                  </span>
                </div>
                {info.billing.isSandboxTest ? (
                  <p className="text-[11px] text-emerald-700">
                    متجر التطوير / المالك معفى تلقائياً من الرسوم أثناء التجربة (0 ج.م).
                  </p>
                ) : info.billing.alreadyCharged ? (
                  <p className="text-[11px] text-emerald-700">تم سداد اشتراك هذا التطبيق مسبقاً.</p>
                ) : info.billing.trialDays > 0 ? (
                  <p className="text-[11px]">
                    يتضمن فترة تجربة مجانية لمدة {info.billing.trialDays} يوم قبل بدء الفوترة من محفظة المتجر.
                  </p>
                ) : (
                  <p className="text-[11px]">
                    سيتم خصم {info.billing.price} {info.billing.currency} مباشرة من محفظة المتجر عند إتمام الربط.
                  </p>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={() => navigate("/settings/developer")} disabled={busy}>
                رفض وإلغاء
              </Button>
              <Button onClick={handleApprove} disabled={busy}>
                {busy ? "جاري الربط…" : "موافقة وتثبيت التطبيق"}
              </Button>
            </div>
          </>
        )}
        </div>
      </div>
    </div>
  );
}
