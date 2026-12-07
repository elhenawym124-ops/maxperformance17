import React from "react";
import { KeyIcon, LinkIcon, ClipboardDocumentIcon } from "@heroicons/react/24/outline";
import { toast } from "sonner";

interface TurboWebhookCardProps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  t: any;
  webhookUrl: string;
  webhookToken: string;
  onChangeWebhookUrl: (url: string) => void;
  onChangeWebhookToken: (token: string) => void;
  fallbackSecret?: string;
}

export const TurboWebhookCard: React.FC<TurboWebhookCardProps> = ({
  t,
  webhookUrl,
  webhookToken,
  onChangeWebhookUrl,
  onChangeWebhookToken,
  fallbackSecret,
}) => {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const endpoint = `${origin}/api/v1/turbo-webhook/webhook`;
  const effectiveSecret = (webhookToken || fallbackSecret || "").trim();
  const verifiedEndpoint = effectiveSecret
    ? `${endpoint}?token=${encodeURIComponent(effectiveSecret)}`
    : endpoint;
  // لا نعرض السر كاملاً على الشاشة — يُنسخ كاملاً بالزر
  const displayEndpoint = effectiveSecret
    ? `${endpoint}?token=${effectiveSecret.slice(0, 4)}••••${effectiveSecret.slice(-4)}`
    : endpoint;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(verifiedEndpoint);
      toast.success("تم نسخ رابط الويب هوك المُوثَّق");
    } catch {
      toast.error("تعذر النسخ — انسخ الرابط يدوياً");
    }
  };

  return (
    <>
      <div className="border-t dark:border-border pt-6">
        <div className="flex items-center mb-4">
          <LinkIcon className="h-5 w-5 text-primary ms-2" />
          <h3 className="text-lg font-medium text-foreground">
            {t("turbo.k_35")}
          </h3>
        </div>

        <div className="space-y-2">
          <input
            type="url"
            value={webhookUrl}
            onChange={(e) => onChangeWebhookUrl(e.target.value)}
            placeholder="https://maxp.online/api/v1/turbo-webhook/webhook"
            className="w-full px-4 py-2 border border-border dark:bg-muted dark:text-white rounded-lg focus:ring-2 focus:ring-primary dark:focus:ring-primary focus:border-primary dark:focus:border-primary"
          />
          <p className="text-xs text-muted-foreground">
            {t("turbo.k_36")}
          </p>
          <p className="text-xs text-muted-foreground/80">
            {t("turbo.k_37")}{" "}
            {endpoint}
          </p>

          <div className="flex items-center gap-2">
            <code
              dir="ltr"
              className="flex-1 min-w-0 truncate rounded-lg border border-border/70 bg-muted/40 px-3 py-2 font-mono text-[11px] tabular-nums text-foreground"
              title={displayEndpoint}
            >
              {displayEndpoint}
            </code>
            <button
              type="button"
              onClick={handleCopy}
              aria-label="نسخ رابط الويب هوك"
              className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-border/70 px-3 py-2 text-xs font-semibold text-foreground transition hover:bg-muted active:scale-[0.97]"
            >
              <ClipboardDocumentIcon className="h-4 w-4" />
              <span>نسخ</span>
            </button>
          </div>
          <p className="text-xs text-muted-foreground/80">
            الصق هذا الرابط في لوحة تربو (Webhook URL). الويب هوك بدون توكن صالح يُرفض ولا يعدّل أي طلب.
          </p>
        </div>
      </div>

      <div className="border-t dark:border-border pt-6">
        <div className="flex items-center mb-4">
          <KeyIcon className="h-5 w-5 text-primary ms-2" />
          <h3 className="text-lg font-medium text-foreground">
            {t("turbo.k_38")}
          </h3>
        </div>

        <div className="space-y-2">
          <input
            type="password"
            value={webhookToken}
            onChange={(e) => onChangeWebhookToken(e.target.value)}
            placeholder="Bearer Token"
            className="w-full px-4 py-2 border border-border dark:bg-muted dark:text-white rounded-lg focus:ring-2 focus:ring-primary dark:focus:ring-primary focus:border-primary dark:focus:border-primary"
          />
          <p className="text-xs text-muted-foreground">
            {t("turbo.k_39")}
          </p>
          <p className="text-xs text-muted-foreground/80">
            {t("turbo.k_40")}
          </p>
        </div>
      </div>
    </>
  );
};
