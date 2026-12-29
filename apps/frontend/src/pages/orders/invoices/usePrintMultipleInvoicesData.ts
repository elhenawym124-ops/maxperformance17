import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { apiClient } from "../../../services/apiClient";
import { getInvoicePages, type InvoiceData } from "../../../components/orders/InvoiceContent";
import { useInvoiceSettings } from "../../../hooks/useInvoiceSettings";
import { printClean } from "../../../utils/printClean";
import { wasPrinted } from "../../../components/orders/ReprintWarningDialog";
import type { OrderDocumentDisplayOptions } from "../../../utils/orderDocumentFormatting";
import {
  GuestPrintPayload,
} from "./guestPrintPayload";
import {
  ApiInvoice,
  toInvoiceData,
  guestOrderToInvoiceData,
} from "./invoiceDataAdapters";
import {
  PrintLayout,
  PageSlot,
  autoDetectLayout,
  SLOTS_PER_SHEET,
} from "./printLayoutConfig";
import { LabelFitMap } from "./useInvoiceLabelFit";

export function usePrintMultipleInvoicesData(labelFit: LabelFitMap = {}) {
  const [searchParams] = useSearchParams();
  const [invoices, setInvoices] = useState<ApiInvoice[]>([]);
  const [guestSlots, setGuestSlots] = useState<InvoiceData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { settings, loading: settingsLoading } = useInvoiceSettings();
  const [printLayout, setPrintLayout] = useState<PrintLayout>("grid");
  const [autoLayout, setAutoLayout] = useState(true);
  const [displayOverrides, setDisplayOverrides] = useState<OrderDocumentDisplayOptions>({});
  const batchPrintedAt = useMemo(() => new Date(), []);
  const [reprintAnswer, setReprintAnswer] = useState<"ask" | "cancelled" | "confirmed">("ask");
  const printedBefore = useMemo(() => invoices.filter(wasPrinted), [invoices]);
  const reprintBlocked = printedBefore.length > 0 && reprintAnswer !== "confirmed";

  const effectiveSettings = useMemo(
    () => ({
      ...settings,
      ...displayOverrides,
    }),
    [settings, displayOverrides],
  );

  const handleDisplayOptionsChange = useCallback(
    (patch: Partial<OrderDocumentDisplayOptions>) => {
      setDisplayOverrides((prev) => ({ ...prev, ...patch }));
    },
    [],
  );

  const fetchInvoices = useCallback(async () => {
    try {
      const ids = searchParams.get("ids");
      const guestKey = searchParams.get("guestKey");

      // حمّل طلبات الضيف من sessionStorage لو موجودة
      let guests: InvoiceData[] = [];
      if (guestKey) {
        try {
          const raw = sessionStorage.getItem(guestKey);
          if (raw) {
            const payload = JSON.parse(raw) as GuestPrintPayload;
            guests = (payload.orders || []).map((g) =>
              guestOrderToInvoiceData(g, payload.company || { companyName: "" })
            );
          }
        } catch (e) {
          console.error("Failed reading guest print payload:", e);
        }
        setGuestSlots(guests);
      }

      // الفواتير العادية من DB (تحميل موازي عبر دفعات لتجنب البطء والشلال المتسلسل)
      const fetched: ApiInvoice[] = [];
      if (ids) {
        const invoiceIds = ids.split(",").map((s) => s.trim()).filter(Boolean);
        const chunkSize = 8;
        for (let i = 0; i < invoiceIds.length; i += chunkSize) {
          const chunk = invoiceIds.slice(i, i + chunkSize);
          const chunkResponses = await Promise.all(
            chunk.map((id) =>
              apiClient.get(`/order-invoices/${id}`).catch((err) => {
                console.error(`Error fetching invoice ${id}:`, err);
                return null;
              })
            )
          );
          for (const res of chunkResponses) {
            if (res?.data?.success && res.data.data) {
              fetched.push(res.data.data);
            }
          }
        }
      }
      setInvoices(fetched);

      // لو مفيش فواتير ولا طلبات ضيف → خطأ
      if (fetched.length === 0 && guests.length === 0) {
        setError("لم يتم تحديد فواتير");
      }
      setLoading(false);
    } catch (err: unknown) {
      console.error("Error fetching invoices:", err);
      setError("خطأ في جلب الفواتير");
      setLoading(false);
    }
  }, [searchParams]);

  useEffect(() => {
    void fetchInvoices();
  }, [fetchInvoices]);

  // Expand every invoice into its label chunks, collect all slots.
  // Until the fit pass reports a row capacity, render one slot per invoice
  // (full list at default size) — that render is what gets measured.
  const invoiceKeys = useMemo(() => {
    const keys = invoices.map((inv) => inv.id);
    guestSlots.forEach((_, idx) => keys.push(`guest-${idx}`));
    return keys;
  }, [invoices, guestSlots]);
  const invoiceCount = invoiceKeys.length;
  const fitReady = invoiceCount > 0 && invoiceKeys.every((key) => labelFit[key]?.capacity != null);
  const allSlots: PageSlot[] = useMemo(() => {
    const slots: PageSlot[] = [];
    const splitItemQuantityRows = Boolean(effectiveSettings.splitItemQuantityRows);
    const pushInvoice = (data: InvoiceData, invoiceKey: string) => {
      const perSlot = labelFit[invoiceKey]?.capacity ?? Number.POSITIVE_INFINITY;
      getInvoicePages(data, perSlot, { splitItemQuantityRows }).forEach((page) => {
        slots.push({
          invoiceData: data,
          page,
          key: `${invoiceKey}-p${page.pageIndex}`,
          invoiceKey,
        });
      });
    };
    invoices.forEach((inv) => pushInvoice(toInvoiceData(inv), inv.id));
    guestSlots.forEach((data, idx) => pushInvoice(data, `guest-${idx}`));
    return slots;
  }, [invoices, guestSlots, labelFit, effectiveSettings.splitItemQuantityRows]);

  // Auto-set layout once data is known (based on invoice count, not slot count,
  // so pouring long invoices into continuation slots cannot flip the layout)
  useEffect(() => {
    if (invoiceCount > 0 && !loading && !settingsLoading && autoLayout) {
      setPrintLayout(autoDetectLayout(invoiceCount));
    }
  }, [invoiceCount, loading, settingsLoading, autoLayout]);

  // Increment print count for DB invoices only
  const printedRef = useRef(false);
  useEffect(() => {
    if (!loading && !settingsLoading && !reprintBlocked && invoices.length > 0 && !printedRef.current) {
      printedRef.current = true;
      invoices.forEach((inv) => {
        apiClient.post(`/order-invoices/${inv.id}/print`).catch(() => {});
      });
    }
  }, [invoices, loading, settingsLoading, reprintBlocked]);

  // Trigger print once after data + layout are ready (never again on layout change).
  // Waits for the measuring pass, otherwise the first printout would be the
  // clipped pre-pagination render.
  const autoPrintedRef = useRef(false);
  useEffect(() => {
    if (
      !fitReady || allSlots.length === 0 || loading || settingsLoading || reprintBlocked || autoPrintedRef.current
    ) {
      return undefined;
    }
    const timer = setTimeout(() => {
      // Marked here, not before the wait: dropping printed invoices can change the layout meanwhile.
      autoPrintedRef.current = true;
      printClean();
    }, 1200);
    return () => clearTimeout(timer);
  }, [fitReady, allSlots, loading, settingsLoading, reprintBlocked]);

  // Group slots into sheets
  const sheets = useMemo(() => {
    const perSheet = SLOTS_PER_SHEET[printLayout];
    const grouped: PageSlot[][] = [];
    for (let i = 0; i < allSlots.length; i += perSheet) {
      grouped.push(allSlots.slice(i, i + perSheet));
    }
    return grouped;
  }, [allSlots, printLayout]);

  const confirmReprint = (scope: "all" | "new") => {
    if (scope === "new") setInvoices((prev) => prev.filter((inv) => !wasPrinted(inv)));
    setReprintAnswer("confirmed");
  };

  const handleLayoutChange = (layout: PrintLayout) => {
    setPrintLayout(layout);
    setAutoLayout(false);
  };

  return {
    invoices,
    guestSlots,
    loading,
    error,
    settings: effectiveSettings,
    settingsLoading,
    printLayout,
    autoLayout,
    allSlots,
    sheets,
    invoiceCount,
    fitReady,
    invoiceKeys,
    batchPrintedAt,
    handleLayoutChange,
    handleDisplayOptionsChange,
    printedBefore,
    reprintDialogOpen: reprintBlocked && reprintAnswer === "ask",
    confirmReprint,
    cancelReprint: () => setReprintAnswer("cancelled"),
    triggerPrint: () => (reprintBlocked ? setReprintAnswer("ask") : printClean()),
  };
}
