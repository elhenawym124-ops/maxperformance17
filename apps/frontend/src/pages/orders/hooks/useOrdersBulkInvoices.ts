import React, { useState, useCallback, useRef } from "react";
import type { NavigateFunction } from "react-router-dom";
import type { TFunction } from "i18next";
import { companyApi } from "../../../services/companyApi";
import type { OrderDetailsType } from "../types";
import { inOrderCompany, orderKey, orderNumbersByCompany } from "../utils/orderCompany";
import { getCompanyMeta } from "../utils/orderCompanyAccess";
import type { GuestPrintCompanyInfo, GuestOrderPrint } from "../invoices/guestPrintPayload";

export type GeneratedInvoice = {
  id: string;
  companyId?: string;
  [key: string]: unknown;
};

export interface UseOrdersBulkInvoicesParams {
  selectedOrders: string[];
  setSelectedOrders: React.Dispatch<React.SetStateAction<string[]>>;
  companyNames?: Map<string, string>;
  user: any;
  navigate: NavigateFunction;
  t: TFunction;
}

export interface UseOrdersBulkInvoicesReturn {
  printingInvoices: boolean;
  selectedInvoice: GeneratedInvoice | null;
  setSelectedInvoice: React.Dispatch<React.SetStateAction<GeneratedInvoice | null>>;
  handleBulkPrintInvoices: () => Promise<void>;
}

export const useOrdersBulkInvoices = ({
  selectedOrders,
  setSelectedOrders,
  companyNames,
  user,
  navigate,
  t,
}: UseOrdersBulkInvoicesParams): UseOrdersBulkInvoicesReturn => {
  const [printingInvoices, setPrintingInvoices] = useState(false);
  const [selectedInvoice, setSelectedInvoice] = useState<GeneratedInvoice | null>(null);
  const inFlightRef = useRef(false);

  const handleBulkPrintInvoices = useCallback(async () => {
    if (inFlightRef.current) return;
    const uniqueSelected = Array.from(new Set(selectedOrders));
    if (uniqueSelected.length === 0) {
      alert(t("orders.pleaseSelectOrders", { defaultValue: "يرجى اختيار الطلبات أولاً" }));
      return;
    }

    const groups = orderNumbersByCompany(uniqueSelected);
    const isSingleOpen = groups.size === 1 && groups.has("");

    if (uniqueSelected.length > 1) {
      if (
        !window.confirm(
          String(
            t("orders.confirmPrintInvoices", {
              count: uniqueSelected.length,
              defaultValue: `هل تريد طباعة فواتير ${uniqueSelected.length} طلب؟`,
            }),
          ),
        )
      ) {
        return;
      }

      inFlightRef.current = true;
      setPrintingInvoices(true);
      try {
        let totalSuccess = 0;
        let totalExisting = 0;
        let totalFailed = 0;
        const failedKeys: string[] = [];
        const failedCompanies: string[] = [];
        const dbJobs: Array<{ companyId: string; ids: string[] }> = [];
        const guestGroups: Array<{ companyId?: string; company: GuestPrintCompanyInfo; orders: GuestOrderPrint[] }> = [];

        for (const [cid, orderIds] of groups) {
          const api = companyApi(cid || undefined);
          const meta = getCompanyMeta(user, cid || undefined);
          const companyLabel = cid ? companyNames?.get(cid) || meta.companyName : "";
          try {
            const response = await api.post("/order-invoices/bulk-generate", { orderIds });
            if (response.data.success) {
              const { success = [], existing = [], failed = [], invoices = [], guestOrders = [] } = response.data.data || {};
              totalSuccess += success.length;
              totalExisting += existing.length;
              totalFailed += failed.length;
              (failed as Array<string | { orderId?: string; id?: string }>).forEach((f) => {
                const num = typeof f === "string" ? f : String(f.orderId || f.id || "");
                if (num) failedKeys.push(orderKey({ companyId: cid || undefined, orderNumber: num }));
              });
              const invIds = (invoices as GeneratedInvoice[]).map((inv) => inv.id).filter(Boolean);
              if (invIds.length > 0) dbJobs.push({ companyId: cid, ids: invIds });
              const guestList = (guestOrders as Array<{ orderId: string; order: OrderDetailsType }>) || [];
              if (guestList.length > 0) {
                guestGroups.push({
                  companyId: cid || undefined,
                  company: { companyName: meta.companyName, companyPhone: meta.companyPhone, companyLogo: meta.companyLogo },
                  orders: guestList.map((entry) => entry.order as unknown as GuestOrderPrint),
                });
              }
            } else {
              totalFailed += orderIds.length;
              if (companyLabel) failedCompanies.push(companyLabel);
              orderIds.forEach((num) => failedKeys.push(orderKey({ companyId: cid || undefined, orderNumber: num })));
            }
          } catch (error: unknown) {
            console.error("Error bulk printing invoices:", error);
            if (isSingleOpen) {
              alert(t("orders.invoicePrintError", { defaultValue: "تعذر طباعة الفواتير" }));
              return;
            }
            totalFailed += orderIds.length;
            if (companyLabel) failedCompanies.push(companyLabel);
            orderIds.forEach((num) => failedKeys.push(orderKey({ companyId: cid || undefined, orderNumber: num })));
          }
        }

        if (dbJobs.length === 0 && guestGroups.length === 0) {
          const suffix = failedCompanies.length ? `\n${failedCompanies.join("، ")}` : "";
          alert(`${t("orders.invoicePrintError", { defaultValue: "تعذر توليد الفواتير" })}${suffix}`);
        } else {
          const params = new URLSearchParams();
          const hasMultiCompanyJobs = dbJobs.some((job) => Boolean(job.companyId));
          if (hasMultiCompanyJobs) {
            dbJobs.forEach((job) => params.append("job", `${job.companyId}:${job.ids.join(",")}`));
          } else if (dbJobs.length > 0) {
            params.set("ids", dbJobs.flatMap((job) => job.ids).join(","));
          }

          if (guestGroups.length > 0) {
            const { storeGuestPrintPayload } = await import("../PrintMultipleInvoices");
            const first = guestGroups[0]!;
            const guestKey = storeGuestPrintPayload(
              hasMultiCompanyJobs || guestGroups.length > 1 || first.companyId
                ? { company: first.company, orders: [], groups: guestGroups }
                : { company: first.company, orders: first.orders },
            );
            params.set("guestKey", guestKey);
          }
          window.open(`/orders/invoices/print-multiple${params.toString() ? `?${params.toString()}` : ""}`, "_blank");
        }

        const baseMsg = t("orders.invoicesGenerated", {
          success: totalSuccess,
          existing: totalExisting,
          failed: totalFailed,
          defaultValue: `تم توليد ${totalSuccess} فاتورة جديدة`,
        });
        const failSuffix = failedCompanies.length ? `\nتعذر التحميل من: ${failedCompanies.join("، ")}` : "";
        alert(`${baseMsg}${failSuffix}`);
        setSelectedOrders(isSingleOpen ? [] : failedKeys);
      } finally {
        inFlightRef.current = false;
        setPrintingInvoices(false);
      }
      return;
    }

    const firstGroup = [...groups.entries()][0];
    if (!firstGroup) return;
    const [cid, orderIds] = firstGroup;
    const api = companyApi(cid || undefined);
    const meta = getCompanyMeta(user, cid || undefined);
    inFlightRef.current = true;
    setPrintingInvoices(true);
    try {
      const printWindow = window.open("", "_blank");
      if (!printWindow) {
        alert(t("orders.invoiceGenerationError", { defaultValue: "تعذر فتح نافذة الطباعة" }));
        return;
      }
      const response = await api.post("/order-invoices/bulk-generate", { orderIds });
      if (response.data.success) {
        const data = response.data.data as {
          invoices?: GeneratedInvoice[];
          guestOrders?: Array<{ orderId: string; order: OrderDetailsType }>;
        };
        const firstInvoice = data.invoices?.[0];
        if (firstInvoice) {
          printWindow.close();
          setSelectedInvoice({ ...firstInvoice, ...(cid ? { companyId: cid } : {}) });
        } else if (data.guestOrders && data.guestOrders.length > 0) {
          printWindow.close();
          const { storeGuestPrintPayload } = await import("../PrintMultipleInvoices");
          const guestKey = storeGuestPrintPayload({
            company: { companyName: meta.companyName, companyPhone: meta.companyPhone, companyLogo: meta.companyLogo },
            orders: data.guestOrders.map((entry) => entry.order as unknown as GuestOrderPrint),
          });
          navigate(inOrderCompany(`/orders/invoices/print-multiple?guestKey=${encodeURIComponent(guestKey)}`, cid || undefined));
        } else {
          printWindow.close();
        }
      } else {
        printWindow.close();
      }
    } catch (error: unknown) {
      console.error("Error generating invoice:", error);
      alert(t("orders.invoiceGenerationError", { defaultValue: "تعذر توليد الفاتورة" }));
    } finally {
      inFlightRef.current = false;
      setPrintingInvoices(false);
    }
  }, [selectedOrders, companyNames, t, user, navigate, setSelectedOrders]);

  return { printingInvoices, selectedInvoice, setSelectedInvoice, handleBulkPrintInvoices };
};
