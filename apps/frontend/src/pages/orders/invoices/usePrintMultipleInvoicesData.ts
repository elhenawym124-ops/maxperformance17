import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { companyApi } from "../../../services/companyApi";
import { useOptionalAuth } from "../../../hooks/useAuthSimple";
import { getInvoicePages, type InvoiceData } from "../../../components/orders/InvoiceContent";
import { useInvoiceSettings } from "../../../hooks/useInvoiceSettings";
import { DEFAULT_INVOICE_SETTINGS, type InvoicePrintSettings } from "../../../types/invoiceSettings";
import { printClean } from "../../../utils/printClean";
import { wasPrinted } from "../../../components/orders/ReprintWarningDialog";
import type { OrderDocumentDisplayOptions } from "../../../utils/orderDocumentFormatting";
import { getCompanyMeta } from "../utils/orderCompanyAccess";
import { GuestPrintPayload } from "./guestPrintPayload";
import { ApiInvoice, toInvoiceData, guestOrderToInvoiceData } from "./invoiceDataAdapters";
import { PrintLayout, PageSlot, autoDetectLayout, SLOTS_PER_SHEET } from "./printLayoutConfig";
import { LabelFitMap } from "./useInvoiceLabelFit";

interface InvoiceJob {
  companyId?: string;
  id: string;
}

interface GuestSlotEntry {
  data: InvoiceData;
  companyId?: string;
}

function parseInvoiceJobs(searchParams: URLSearchParams): InvoiceJob[] {
  const seen = new Set<string>();
  const jobs: InvoiceJob[] = [];
  const push = (companyId: string | undefined, id: string) => {
    const cleanId = id.trim();
    if (!cleanId) return;
    const key = `${companyId || ""}|${cleanId}`;
    if (seen.has(key)) return;
    seen.add(key);
    jobs.push({ companyId: companyId || undefined, id: cleanId });
  };

  searchParams.getAll("job").forEach((rawJob) => {
    const sep = rawJob.indexOf(":");
    if (sep < 0) {
      rawJob.split(",").forEach((id) => push(undefined, id));
      return;
    }
    const cid = rawJob.slice(0, sep).trim() || undefined;
    rawJob.slice(sep + 1).split(",").forEach((id) => push(cid, id));
  });

  const ids = searchParams.get("ids");
  const co = searchParams.get("co") || undefined;
  if (ids) ids.split(",").forEach((id) => push(co, id));
  return jobs;
}

export function usePrintMultipleInvoicesData(labelFit: LabelFitMap = {}) {
  const [searchParams] = useSearchParams();
  const auth = useOptionalAuth();
  const userRef = useRef(auth?.user);
  userRef.current = auth?.user;
  const [invoices, setInvoices] = useState<ApiInvoice[]>([]);
  const [guestEntries, setGuestEntries] = useState<GuestSlotEntry[]>([]);
  const [settingsByCompany, setSettingsByCompany] = useState<Record<string, InvoicePrintSettings>>({});
  const [companySettingsLoading, setCompanySettingsLoading] = useState(false);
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

  const guestSlots = useMemo(() => guestEntries.map((e) => e.data), [guestEntries]);
  const effectiveSettings = useMemo(() => ({ ...settings, ...displayOverrides }), [settings, displayOverrides]);

  const handleDisplayOptionsChange = useCallback((patch: Partial<OrderDocumentDisplayOptions>) => {
    setDisplayOverrides((prev) => ({ ...prev, ...patch }));
  }, []);

  const fetchInvoices = useCallback(async () => {
    try {
      const jobs = parseInvoiceJobs(searchParams);
      const co = searchParams.get("co") || undefined;
      const guestKey = searchParams.get("guestKey");

      const guests: GuestSlotEntry[] = [];
      if (guestKey) {
        try {
          const raw = sessionStorage.getItem(guestKey);
          if (raw) {
            const payload = JSON.parse(raw) as GuestPrintPayload;
            if (Array.isArray(payload.groups) && payload.groups.length > 0) {
              payload.groups.forEach((group) => {
                const cid = group.companyId || co;
                const fallbackMeta = getCompanyMeta(userRef.current, cid);
                const info = {
                  companyName: group.company?.companyName || fallbackMeta.companyName,
                  companyPhone: group.company?.companyPhone ?? fallbackMeta.companyPhone,
                  companyLogo: group.company?.companyLogo ?? fallbackMeta.companyLogo,
                };
                (group.orders || []).forEach((g) => {
                  guests.push({ data: guestOrderToInvoiceData(g, info), companyId: cid });
                });
              });
            } else {
              const fallbackMeta = getCompanyMeta(userRef.current, co);
              const info = {
                companyName: payload.company?.companyName || fallbackMeta.companyName,
                companyPhone: payload.company?.companyPhone ?? fallbackMeta.companyPhone,
                companyLogo: payload.company?.companyLogo ?? fallbackMeta.companyLogo,
              };
              (payload.orders || []).forEach((g) => {
                guests.push({ data: guestOrderToInvoiceData(g, info), companyId: co });
              });
            }
          }
        } catch (e) {
          console.error("Failed reading guest print payload:", e);
        }
        setGuestEntries(guests);
      }

      const companyIds = Array.from(
        new Set([...jobs.map((j) => j.companyId), ...guests.map((g) => g.companyId)].filter((id): id is string => Boolean(id))),
      );
      if (companyIds.length > 0) {
        setCompanySettingsLoading(true);
        const loaded: Record<string, InvoicePrintSettings> = {};
        await Promise.all(
          companyIds.map(async (cid) => {
            try {
              const res = await companyApi(cid).get("/order-invoice-settings", { _skipErrorToast: true });
              loaded[cid] = { ...DEFAULT_INVOICE_SETTINGS, ...(res.data?.success && res.data.data ? res.data.data : {}) };
            } catch {
              loaded[cid] = { ...DEFAULT_INVOICE_SETTINGS };
            }
          }),
        );
        setSettingsByCompany(loaded);
        setCompanySettingsLoading(false);
      }

      const fetched: ApiInvoice[] = [];
      if (jobs.length > 0) {
        const chunkSize = 8;
        for (let i = 0; i < jobs.length; i += chunkSize) {
          const chunk = jobs.slice(i, i + chunkSize);
          const chunkResponses = await Promise.all(
            chunk.map((job) =>
              companyApi(job.companyId)
                .get(`/order-invoices/${job.id}`)
                .then((res) => ({ job, res }))
                .catch((err) => {
                  console.error(`Error fetching invoice ${job.id}:`, err);
                  return null;
                }),
            ),
          );
          for (const entry of chunkResponses) {
            if (entry?.res?.data?.success && entry.res.data.data) {
              const inv = entry.res.data.data as ApiInvoice;
              const cid = entry.job.companyId;
              const meta = cid ? getCompanyMeta(userRef.current, cid) : null;
              fetched.push({
                ...inv,
                ...(cid ? { _companyId: cid } : {}),
                companyName: inv.companyName || meta?.companyName || "",
                companyPhone: inv.companyPhone ?? meta?.companyPhone ?? null,
                companyLogo: inv.companyLogo ?? meta?.companyLogo ?? null,
              });
            }
          }
        }
      }
      setInvoices(fetched);

      if (fetched.length === 0 && guests.length === 0) {
        setError("لم يتم تحديد فواتير");
      }
      setLoading(false);
    } catch (err: unknown) {
      console.error("Error fetching invoices:", err);
      setError("خطأ في جلب الفواتير");
      setCompanySettingsLoading(false);
      setLoading(false);
    }
  }, [searchParams]);

  useEffect(() => {
    void fetchInvoices();
  }, [fetchInvoices]);

  const invoiceKeyOf = (inv: ApiInvoice) => (inv._companyId ? `${inv._companyId}|${inv.id}` : inv.id);

  const invoiceKeys = useMemo(() => {
    const keys = invoices.map(invoiceKeyOf);
    guestEntries.forEach((_, idx) => keys.push(`guest-${idx}`));
    return keys;
  }, [invoices, guestEntries]);

  const invoiceCount = invoiceKeys.length;
  const fitReady = invoiceCount > 0 && invoiceKeys.every((key) => labelFit[key]?.capacity != null);

  const allSlots: PageSlot[] = useMemo(() => {
    const slots: PageSlot[] = [];
    const resolveSettings = (cid?: string) => ({
      ...(cid && settingsByCompany[cid] ? settingsByCompany[cid] : settings),
      ...displayOverrides,
    });
    const pushInvoice = (data: InvoiceData, invoiceKey: string, cid?: string) => {
      const slotSettings = resolveSettings(cid);
      const perSlot = labelFit[invoiceKey]?.capacity ?? Number.POSITIVE_INFINITY;
      getInvoicePages(data, perSlot, { splitItemQuantityRows: Boolean(slotSettings.splitItemQuantityRows) }).forEach((page) => {
        slots.push({ invoiceData: data, page, key: `${invoiceKey}-p${page.pageIndex}`, invoiceKey, settings: slotSettings });
      });
    };
    invoices.forEach((inv) => pushInvoice(toInvoiceData(inv), invoiceKeyOf(inv), inv._companyId));
    guestEntries.forEach((entry, idx) => pushInvoice(entry.data, `guest-${idx}`, entry.companyId));
    return slots;
  }, [invoices, guestEntries, labelFit, settingsByCompany, settings, displayOverrides]);

  useEffect(() => {
    if (invoiceCount > 0 && !loading && !settingsLoading && !companySettingsLoading && autoLayout) {
      setPrintLayout(autoDetectLayout(invoiceCount));
    }
  }, [invoiceCount, loading, settingsLoading, companySettingsLoading, autoLayout]);

  const printedRef = useRef(false);
  useEffect(() => {
    if (!loading && !settingsLoading && !companySettingsLoading && !reprintBlocked && invoices.length > 0 && !printedRef.current) {
      printedRef.current = true;
      invoices.forEach((inv) => {
        companyApi(inv._companyId).post(`/order-invoices/${inv.id}/print`).catch(() => {});
      });
    }
  }, [invoices, loading, settingsLoading, companySettingsLoading, reprintBlocked]);

  const autoPrintedRef = useRef(false);
  useEffect(() => {
    if (!fitReady || allSlots.length === 0 || loading || settingsLoading || companySettingsLoading || reprintBlocked || autoPrintedRef.current) {
      return undefined;
    }
    const timer = setTimeout(() => {
      autoPrintedRef.current = true;
      printClean();
    }, 1200);
    return () => clearTimeout(timer);
  }, [fitReady, allSlots, loading, settingsLoading, companySettingsLoading, reprintBlocked]);

  const sheets = useMemo(() => {
    const perSheet = SLOTS_PER_SHEET[printLayout];
    const grouped: PageSlot[][] = [];
    for (let i = 0; i < allSlots.length; i += perSheet) grouped.push(allSlots.slice(i, i + perSheet));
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
    settingsLoading: settingsLoading || companySettingsLoading,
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
