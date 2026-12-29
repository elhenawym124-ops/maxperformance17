import { useEffect, useState } from "react";
import { Copy, Link2, Loader2, MessageCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { getPartnerAccess, listCoupons } from "./partnersApi";
import { formatDate, partnerBookingUrl, partnerPortalUrl, whatsappShareUrl } from "./format";
import type { Partner, PartnerDemoDay } from "./types";

export interface PartnerLinksSectionProps {
  partner: Partner;
  demoDays: PartnerDemoDay[];
  isEn: boolean;
}

const ICON_BTN =
  "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97]";

const SMALL_BTN =
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border/70 bg-background px-2.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted active:scale-[0.97] disabled:opacity-60";

export function PartnerLinksSection({ partner, demoDays, isEn }: PartnerLinksSectionProps) {
  const [token, setToken] = useState<string | null>(null);
  const [loadingLink, setLoadingLink] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [couponCode, setCouponCode] = useState<string | null>(null);

  useEffect(() => {
    setToken(null);
    setConfirmRotate(false);
  }, [partner.id]);

  useEffect(() => {
    if (!partner.couponId) {
      setCouponCode(null);
      return;
    }
    let alive = true;
    listCoupons()
      .then((rows) => {
        if (!alive) return;
        const match = rows.find((c) => c.id === partner.couponId);
        setCouponCode(match?.code ?? null);
      })
      .catch(() => {
        if (alive) setCouponCode(null);
      });
    return () => {
      alive = false;
    };
  }, [partner.couponId]);

  const handleCopy = async (text: string, successAr: string, successEn: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(isEn ? successEn : successAr);
    } catch {
      toast.error(isEn ? "Failed to copy" : "تعذر النسخ");
    }
  };

  const handleCreateLink = async () => {
    setLoadingLink(true);
    try {
      const res = await getPartnerAccess(partner.id, false);
      setToken(res.token);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
            ? "Failed to create link"
            : "تعذر إنشاء الرابط",
      );
    } finally {
      setLoadingLink(false);
    }
  };

  const handleRotateLink = async () => {
    setRotating(true);
    try {
      const res = await getPartnerAccess(partner.id, true);
      setToken(res.token);
      setConfirmRotate(false);
      toast.success(isEn ? "Link renewed" : "تم تجديد الرابط");
    } catch (err: unknown) {
      toast.error(
        err instanceof Error
          ? err.message
          : isEn
            ? "Failed to renew link"
            : "تعذر تجديد الرابط",
      );
    } finally {
      setRotating(false);
    }
  };

  const portalUrl = token ? partnerPortalUrl(token) : "";
  const shareText = portalUrl
    ? `مرحباً ${partner.name}، رابط صفحتك الخاصة:\n${portalUrl}`
    : "";

  return (
    <div className="space-y-3 border-t border-border/70 px-3.5 py-3 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xs font-semibold text-foreground">
          {isEn ? "Partner links" : "روابط الشريك"}
        </h2>
        {couponCode ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span>{isEn ? "Discount code" : "كود الخصم"}</span>
            <span
              dir="ltr"
              className="rounded border border-border/70 bg-muted/40 px-1.5 py-0.5 font-mono font-semibold tabular-nums text-foreground"
            >
              {couponCode}
            </span>
            <button
              type="button"
              onClick={() => void handleCopy(couponCode, "تم نسخ كود الخصم", "Discount code copied")}
              aria-label={isEn ? "Copy discount code" : "نسخ كود الخصم"}
              title={isEn ? "Copy discount code" : "نسخ كود الخصم"}
              className="inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-[0.97]"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </span>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <p className="text-[11px] font-medium text-muted-foreground">
          {isEn ? "Partner page" : "صفحة الشريك"}
        </p>
        {!token ? (
          <button
            type="button"
            disabled={loadingLink}
            onClick={() => void handleCreateLink()}
            className={SMALL_BTN}
          >
            {loadingLink ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isEn ? "Create link" : "إنشاء الرابط"}</span>
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span
              dir="ltr"
              className="min-w-0 flex-1 truncate font-mono text-xs tabular-nums text-foreground"
            >
              {portalUrl}
            </span>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleCopy(portalUrl, "تم نسخ الرابط", "Link copied")}
                aria-label={isEn ? "Copy partner link" : "نسخ رابط الشريك"}
                title={isEn ? "Copy partner link" : "نسخ رابط الشريك"}
                className={ICON_BTN}
              >
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <a
                href={whatsappShareUrl(shareText, partner.phone)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={isEn ? "Share on WhatsApp" : "إرسال عبر واتساب"}
                title={isEn ? "Share on WhatsApp" : "إرسال عبر واتساب"}
                className={ICON_BTN}
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              {!confirmRotate ? (
                <button
                  type="button"
                  onClick={() => setConfirmRotate(true)}
                  className={SMALL_BTN}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isEn ? "Renew link" : "تجديد الرابط"}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={rotating}
                    onClick={() => void handleRotateLink()}
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 text-xs font-semibold text-destructive transition-colors hover:bg-destructive/20 active:scale-[0.97] disabled:opacity-60"
                  >
                    {rotating ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
                    <span>{isEn ? "Confirm" : "تأكيد"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={rotating}
                    onClick={() => setConfirmRotate(false)}
                    className={SMALL_BTN}
                  >
                    {isEn ? "Cancel" : "إلغاء"}
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="space-y-1.5">
        <p className="text-[11px] font-medium text-muted-foreground">
          {isEn ? "Booking links" : "روابط الحجز"}
        </p>
        {demoDays.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            {isEn ? "No upcoming demo days" : "لا توجد أيام تجريبية قادمة"}
          </p>
        ) : (
          <div className="divide-y divide-border/70 border-t border-border/70">
            {demoDays.map((day) => {
              const url = partnerBookingUrl(day.id, partner.code, partner.name);
              return (
                <div key={day.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="truncate text-xs font-medium text-foreground">{day.title}</span>
                      <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                        {formatDate(day.scheduledAt)}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy(url, "تم نسخ رابط الحجز", "Booking link copied")}
                    aria-label={isEn ? "Copy booking link" : "نسخ رابط الحجز"}
                    title={isEn ? "Copy booking link" : "نسخ رابط الحجز"}
                    className={ICON_BTN}
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
