import React, { useEffect, useState } from "react";
import { TruckIcon, PaperAirplaneIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { useCompanyApi } from "../../../../services/companyApi";
import { useCurrency } from "../../../../hooks/useCurrency";

interface MegaShipmentPreview {
  sectorId: string | number | null;
  sectorName: string | null;
  governorate: string | null;
  keyword: string | null;
  source: "order" | "address" | "default" | null;
  deliveryCost: { delivery: number | null; replace: number | null } | null;
  isExchange?: boolean;
  codAmount: number;
  error: string | null;
}

export interface MegaDirectShipmentCardProps {
  /** orderNumber or id, as the Mega routes accept either. */
  orderId?: string;
  /** Kept for callers; the collectable amount comes from the preview. */
  orderTotal?: number;
  loading: boolean;
  onMegaDirectShipment: () => void;
}

export const MegaDirectShipmentCard: React.FC<MegaDirectShipmentCardProps> = React.memo(
  ({ orderId, loading, onMegaDirectShipment }) => {
  const apiClient = useCompanyApi();
    const { formatPrice } = useCurrency();
    const [preview, setPreview] = useState<MegaShipmentPreview | null>(null);
    const [requestError, setRequestError] = useState<string | null>(null);
    const [previewLoading, setPreviewLoading] = useState(false);

    useEffect(() => {
      if (!orderId) return undefined;
      let cancelled = false;
      setPreviewLoading(true);
      apiClient
        .get(`/mega/orders/${encodeURIComponent(orderId)}/preview`, { _skipErrorToast: true } as any)
        .then((res: any) => {
          if (cancelled) return;
          setPreview(res.data?.data || null);
          setRequestError(null);
        })
        .catch((err: any) => {
          if (cancelled) return;
          // 404 = preview route not deployed on this server yet; its body is a generic English page error.
          const serverMessage = err?.response?.status === 404 ? null : err?.response?.data?.error;
          setRequestError(serverMessage || "تعذر جلب معاينة ميجا");
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }, [orderId, apiClient]);

    const problem = requestError || preview?.error || null;
    const sectorLabel = preview?.sectorName
      ? [preview.sectorName, preview.governorate].filter(Boolean).join(" — ")
      : preview?.keyword
        ? `كلمة مفتاحية: ${preview.keyword}`
        : null;
    const deliveryCost = preview?.deliveryCost?.[preview.isExchange ? "replace" : "delivery"] ?? null;
    const pending = previewLoading && !preview && !requestError;

    return (
      <div
        data-testid="mega-direct-shipment"
        className="space-y-3 rounded-xl border border-border/70 bg-muted/20 p-3.5 sm:p-4"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
          <span
            className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
            aria-hidden="true"
          >
            <TruckIcon className="size-4" />
          </span>
          إرسال إلى ميجا (Mega)
          {preview?.isExchange && (
            <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-bold text-warning">
              استبدال
            </span>
          )}
        </div>

        <dl className="divide-y divide-border/60 text-xs" data-testid="mega-preview">
          <div className="flex items-center justify-between gap-3 py-1.5">
            <dt className="text-muted-foreground">قطاع التوصيل</dt>
            <dd className="flex items-center gap-1.5 font-semibold text-foreground text-end">
              {pending ? "…" : sectorLabel || "—"}
              {preview?.source === "default" && (
                <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-bold text-warning">
                  قطاع افتراضي
                </span>
              )}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-1.5">
            <dt className="text-muted-foreground">مبلغ التحصيل</dt>
            <dd className="font-mono tabular-nums font-semibold text-foreground">
              {/* Never fall back to the order total: it ignores deposits and online payments. */}
              {preview ? formatPrice(preview.codAmount) : pending ? "…" : "—"}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-3 py-1.5">
            <dt className="text-muted-foreground">تكلفة الشحن على ميجا</dt>
            <dd className="font-mono tabular-nums font-semibold text-foreground">
              {pending ? "…" : deliveryCost !== null ? formatPrice(deliveryCost) : "—"}
            </dd>
          </div>
        </dl>

        {problem && (
          <p className="flex items-start gap-1.5 text-xs text-destructive" role="alert">
            <ExclamationTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{problem}</span>
          </p>
        )}

        <button
          type="button"
          onClick={onMegaDirectShipment}
          disabled={loading}
          className="inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40 active:scale-[0.98] disabled:opacity-50 sm:h-10 sm:w-auto"
        >
          <PaperAirplaneIcon className="h-4 w-4 rotate-180" />
          <span>{loading ? "جاري الإرسال لميجا..." : "إرسال وتوليد البوليصة"}</span>
        </button>
      </div>
    );
  }
);

MegaDirectShipmentCard.displayName = "MegaDirectShipmentCard";
