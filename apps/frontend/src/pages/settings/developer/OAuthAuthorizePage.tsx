import React, { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface ConsentInfo {
  app: { name: string; description: string; clientId: string };
  requestedScopes: string[];
  redirectUri: string;
}

export default function OAuthAuthorizePage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const clientId = searchParams.get("client_id") || "";
  const redirectUri = searchParams.get("redirect_uri") || "";
  const scope = searchParams.get("scope") || "";
  const state = searchParams.get("state") || "";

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
        params: { client_id: clientId, redirect_uri: redirectUri, scope },
      })
      .then((res) => {
        setInfo(res.data as unknown as ConsentInfo);
      })
      .catch((err: { response?: { data?: { message?: string } } }) => {
        setError(err?.response?.data?.message || "تعذر تحميل تفاصيل التطبيق");
      })
      .finally(() => setLoading(false));
  }, [clientId, redirectUri, scope]);

  const handleApprove = async () => {
    setBusy(true);
    try {
      const res = await apiClient.post<{ redirectUrl: string }>("/oauth/authorize", {
        client_id: clientId,
        redirect_uri: redirectUri || info?.redirectUri,
        scope,
        state,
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
    <div dir="rtl" className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-lg space-y-5">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ShieldCheck className="size-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-foreground">طلب ربط تطبيق بمتجرك</h1>
            <p className="text-xs text-muted-foreground">OAuth 2.0 Authorization</p>
          </div>
        </div>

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
              <p className="text-sm font-bold text-foreground">{info.app.name}</p>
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
  );
}
