import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Loader2, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import tokenManager from "../../utils/tokenManager";
import { buildApiUrl } from "../../utils/urlHelper";

const request = async (method = "GET") => {
  const response = await fetch(buildApiUrl("agent/whatsapp-link"), { method, headers: tokenManager.createAuthHeaders() });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) throw new Error(data.error || "تعذر الاتصال، جرّب تاني.");
  return data;
};

/** One button: WhatsApp opens with the message written, and sending it proves the number. */
const ConnectWhatsAppPage: React.FC = () => {
  const [phone, setPhone] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const refresh = useCallback(
    () =>
      request()
        .then((data) => {
          setPhone(data.linked ? data.phone : null);
          setProblem("");
        })
        .catch((error: Error) => setProblem(error.message))
        .finally(() => setLoading(false)),
    [],
  );

  // Coming back from WhatsApp shows the result.
  useEffect(() => {
    void refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [refresh]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setProblem("");
    try {
      await action();
    } catch (error) {
      setProblem((error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const connect = () =>
    run(async () => {
      const { url } = await request("POST");
      window.location.assign(url);
    });

  const disconnect = () =>
    run(async () => {
      await request("DELETE");
      setPhone(null);
    });

  return (
    <div dir="rtl" className="mx-auto flex w-full max-w-md flex-col items-center gap-5 px-4 py-12 text-center">
      {loading ? (
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      ) : (
        <>
          {phone ? <CheckCircle2 className="size-10 text-success" /> : <MessageCircle className="size-10 text-primary" />}
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-foreground">{phone ? "رقمك مربوط" : "اسأل عن كل شركاتك من واتساب"}</h1>
            {phone ? (
              <p dir="ltr" className="font-mono text-sm tabular-nums text-muted-foreground">+{phone}</p>
            ) : (
              <p className="text-sm text-muted-foreground">ابعت الرسالة الجاهزة من رقمك. الردود ليك لوحدك.</p>
            )}
          </div>
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          {phone ? (
            <Button variant="outline" className="h-11" disabled={busy} onClick={() => void disconnect()}>
              فصل الرقم
            </Button>
          ) : (
            <Button className="h-11 w-full" disabled={busy} onClick={() => void connect()}>
              {busy && <Loader2 className="size-4 animate-spin" />}
              ربط واتساب
            </Button>
          )}
        </>
      )}
    </div>
  );
};

export default ConnectWhatsAppPage;
