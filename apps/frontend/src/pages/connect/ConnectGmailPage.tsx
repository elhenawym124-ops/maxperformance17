import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { CheckCircle2, Loader2, Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { isCapacitorNative } from "../../config/environment";
import tokenManager from "../../utils/tokenManager";
import { buildApiUrl } from "../../utils/urlHelper";

interface Mailbox {
  id: string;
  provider: string;
  config?: { user?: string };
}

const PROBLEMS: Record<string, string> = {
  cancelled: "الربط ما كملش. جرّب تاني.",
  permission: "لازم تعلّم على «إرسال الإيميل» في شاشة جوجل.",
  failed: "حصلت مشكلة في الربط. جرّب تاني.",
};

const request = async (path: string, method = "GET") => {
  const response = await fetch(buildApiUrl(path), {
    method,
    headers: tokenManager.createAuthHeaders(),
    credentials: "include",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) throw new Error(data.error || "تعذر الاتصال، جرّب تاني.");
  return data;
};

/** The whole setup is one button: Google asks for the account and the permission. */
const ConnectGmailPage: React.FC = () => {
  const [params] = useSearchParams();
  const status = params.get("status") || "";
  const [mailbox, setMailbox] = useState<Mailbox | null>(null);
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(PROBLEMS[status] || "");

  useEffect(() => {
    request("agent/connections")
      .then((data) => {
        setMailbox((data.connections || []).find((c: Mailbox) => c.provider === "email_smtp") || null);
        setAvailable(data.gmailAvailable !== false);
      })
      .catch((error: Error) => setProblem(error.message))
      .finally(() => setLoading(false));
  }, []);

  const run = useCallback(async (action: () => Promise<void>) => {
    setBusy(true);
    setProblem("");
    try {
      await action();
    } catch (error) {
      setProblem((error as Error).message);
      setBusy(false);
    }
  }, []);

  const connect = () =>
    run(async () => {
      const { url } = await request("agent/connections/gmail/start", "POST");
      window.location.assign(url);
    });

  const disconnect = () =>
    run(async () => {
      if (mailbox) await request(`agent/connections/${mailbox.id}`, "DELETE");
      setMailbox(null);
      setBusy(false);
    });

  // Google refuses its sign-in inside the app, and the app keeps our own links to itself.
  const copyLink = () => {
    void navigator.clipboard.writeText(`${window.location.origin}/connect/gmail`).then(
      () => toast.success("الرابط اتنسخ"),
      () => toast.error("تعذر نسخ الرابط"),
    );
  };

  const email = mailbox?.config?.user;

  return (
    <div dir="rtl" className="mx-auto flex w-full max-w-md flex-col items-center gap-5 px-4 py-12 text-center">
      {loading ? (
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      ) : (
        <>
          {email ? <CheckCircle2 className="size-10 text-success" /> : <Mail className="size-10 text-primary" />}
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-foreground">{email ? "إيميلك مربوط" : "ابعت إيميلات من Gmail بتاعك"}</h1>
            {email ? (
              <p dir="ltr" className="text-sm text-muted-foreground">{email}</p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {available ? "المساعد بيبعت بعد موافقتك على كل رسالة، ومش بيقرا بريدك." : "ربط Gmail لسه مش متاح."}
              </p>
            )}
          </div>
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          {!available && !email ? null : isCapacitorNative() && !email ? (
            <Button className="h-11 w-full" onClick={copyLink}>
              انسخ الرابط وافتحه من المتصفح
            </Button>
          ) : email ? (
            <Button variant="outline" className="h-11" disabled={busy} onClick={() => void disconnect()}>
              فصل الإيميل
            </Button>
          ) : (
            <Button className="h-11 w-full" disabled={busy} onClick={() => void connect()}>
              {busy && <Loader2 className="size-4 animate-spin" />}
              ربط Gmail
            </Button>
          )}
        </>
      )}
    </div>
  );
};

export default ConnectGmailPage;
