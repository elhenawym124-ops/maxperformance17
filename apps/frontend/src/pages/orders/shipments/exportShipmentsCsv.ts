import { format } from "date-fns";
import { toast } from "sonner";
import { ShipmentRowItem } from "./ShipmentStatementTable";
import { getShipmentStatusBadge } from "./shipmentStatusBadge";

export const formatSafeShipmentDate = (dateVal: string | Date | null | undefined): string => {
  if (!dateVal) return "-";
  try {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return "-";
    return format(d, "yyyy-MM-dd HH:mm");
  } catch {
    return "-";
  }
};

const displayDate = new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const displayTime = new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
});

/**
 * Human date for the statement grid: DD/MM/YYYY · h:mm م — matches the
 * DD/MM/YYYY filter inputs and keeps Latin digits throughout the page.
 *
 * Intl wraps each numeric segment with RLM marks for ar-EG; inside an RTL
 * paragraph that splits the date into separate runs and flips the visual order
 * to 2026/12/11. Strip the bidi controls so the date stays one LTR run.
 */
export const formatShipmentDisplayDate = (
  dateVal: string | Date | null | undefined
): string => {
  if (!dateVal) return "-";
  const d = new Date(dateVal);
  if (isNaN(d.getTime())) return "-";
  const clean = (s: string) => s.replace(/[\u200e\u200f\u061c]/g, "");
  return `${clean(displayDate.format(d))} · ${clean(displayTime.format(d))}`;
};

/**
 * Exports current shipments array to a downloadable CSV manifest with UTF-8 BOM
 */
export function exportShipmentsCsv(shipments: ShipmentRowItem[]) {
  if (shipments.length === 0) {
    toast.error("لا توجد شحنات في العرض الحالي لتصديرها");
    return;
  }

  const headers = [
    "رقم الشحنة",
    "رقم الطلب",
    "تاريخ الطلب",
    "اسم العميل",
    "هاتف العميل",
    "المحافظة",
    "المدينة",
    "العنوان التفصيلي",
    "شركة الشحن",
    "نوع الربط",
    "رقم البوليصة والتتبع (AWB)",
    "مندوب التوصيل",
    "هاتف المندوب",
    "فرع الشحن",
    "هاتف الفرع",
    "الفرع المتوقع",
    "سبب التأجيل",
    "سبب الإرجاع",
    "قيمة التحصيل COD",
    "المبلغ المستلم",
    "الحالة",
  ];

  const rows = shipments.map((s) => [
    s.id,
    s.order?.orderNumber || s.orderId || "",
    formatSafeShipmentDate(s.createdAt),
    s.order?.customerName || s.order?.customer?.name || "",
    s.order?.customerPhone || s.order?.customer?.phone || "",
    s.destinationGovernorate || s.order?.governorate || "",
    s.destinationCity || s.order?.city || "",
    s.destinationAddress || "",
    s.shippingCompany?.name || s.carrierType || "يدوي",
    s.shippingCompany?.integrationMode || "MANUAL",
    s.trackingNumber || s.externalShipmentId || "",
    s.captainName || "",
    s.captainPhone || "",
    s.branchName || "",
    s.branchPhone || "",
    s.expectedBranch || "",
    s.delayReason || "",
    s.returnReason || "",
    s.order?.total || s.cost || 0,
    s.receivedAmount || 0,
    getShipmentStatusBadge(s.status, s).label,
  ]);

  const csvContent =
    "\uFEFF" +
    [headers, ...rows]
      .map((e) => e.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(","))
      .join("\r\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.setAttribute("download", `shipment_statement_${format(new Date(), "yyyyMMdd_HHmm")}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  toast.success("تم تصدير بيان تفاصيل الشحنات بنجاح");
}
