import React, { useMemo } from "react";
import i18n from "../../i18n";
import InvoiceBarcode from "./InvoiceBarcode";
import { resolveCustomFieldsForDisplay } from "../../utils/orderCustomFields";
import { isPostPurchaseOfferItem } from "../../utils/postPurchaseOfferBadge";
import {
  expandOrderDocumentItems,
  resolveOrderDocumentDates,
  type ExpandedDocumentItem,
} from "../../utils/orderDocumentFormatting";

export type { InvoicePrintSettings } from "../../types/invoiceSettings";
export { DEFAULT_INVOICE_SETTINGS } from "../../types/invoiceSettings";
import { InvoicePrintSettings, DEFAULT_INVOICE_SETTINGS } from "../../types/invoiceSettings";
import {
  getOrderItemMetadata,
  normalizeVariantBadges,
} from "../../pages/orders/components/order-items/orderItemsHelpers";

interface InvoiceItem {
  id?: string;
  productName: string;
  quantity: number;
  price: number | string;
  total?: number | string;
  totalPrice?: number | string;
  productSku?: string | null;
  sku?: string | null;
  code?: string | null;
  barcode?: string | null;
  variantSku?: string | null;
  productColor?: string | null;
  productSize?: string | null;
  [key: string]: any;
}

const resolveItemCode = (item: InvoiceItem): string | null => {
  if (item.productSku && String(item.productSku).trim()) return String(item.productSku).trim();
  const raw = item as Record<string, any>;
  if (raw.sku && String(raw.sku).trim()) return String(raw.sku).trim();
  if (raw.code && String(raw.code).trim()) return String(raw.code).trim();
  if (raw.barcode && String(raw.barcode).trim()) return String(raw.barcode).trim();
  if (raw.variantSku && String(raw.variantSku).trim()) return String(raw.variantSku).trim();
  if (raw.productVariant?.sku && String(raw.productVariant.sku).trim()) return String(raw.productVariant.sku).trim();
  if (raw.variant?.sku && String(raw.variant.sku).trim()) return String(raw.variant.sku).trim();
  if (raw.product?.sku && String(raw.product.sku).trim()) return String(raw.product.sku).trim();
  if (raw.product?.barcode && String(raw.product.barcode).trim()) return String(raw.product.barcode).trim();
  if (typeof raw.metadata === "string" && raw.metadata.includes("sku")) {
    try {
      const parsed = JSON.parse(raw.metadata);
      if (parsed?.sku) return String(parsed.sku).trim();
      if (parsed?.variantSku) return String(parsed.variantSku).trim();
    } catch {}
  } else if (raw.metadata && typeof raw.metadata === "object") {
    if (raw.metadata.sku) return String(raw.metadata.sku).trim();
    if (raw.metadata.variantSku) return String(raw.metadata.variantSku).trim();
  }
  return null;
};

/** Color and size; older card orders keep them only in the item metadata. */
const resolveItemVariant = (item: InvoiceItem): string[] => {
  // The product name is left out: its words must never be printed as a color or size.
  const source = { ...item, name: undefined, productName: "" } as any;
  const { color, size } = normalizeVariantBadges(source, getOrderItemMetadata(source));
  return [color, size].filter(Boolean);
};

export interface InvoiceData {
  id?: string;
  invoiceNumber?: string;
  issueDate?: string | null;
  companyName: string;
  companyPhone?: string | null;
  companyLogo?: string | null;
  customerName: string;
  customerPhone?: string | null;
  customerEmail?: string | null;
  customerAddress?: string | null;
  city?: string | null;
  governorate?: string | null;
  paymentMethod?: string | null;
  paymentStatus: string;
  currency?: string;
  subtotal?: number | string;
  tax?: number | string;
  shipping?: number | string;
  discount?: number | string;
  discountReason?: string | null;
  totalAmount?: number | string;
  notes?: string | null;
  metadata?: any;
  order?: {
    orderNumber?: string;
    createdAt?: string | null;
    status?: string;
    trackingNumber?: string | null;
    turboTrackingNumber?: string | null;
    carrierName?: string | null;
    carrierProviderKey?: string | null;
    notes?: string | null;
    metadata?: any;
    shippingAddress?: any;
    orderItems?: InvoiceItem[];
  };
}

export interface InvoicePageInfo {
  pageIndex: number;
  totalPages: number;
  isFirst: boolean;
  isLast: boolean;
  chunkItems: Array<ExpandedDocumentItem<InvoiceItem>>;
}

interface InvoiceContentProps {
  invoice: InvoiceData;
  settings?: Partial<InvoicePrintSettings>;
  compact?: boolean;
  page?: InvoicePageInfo;
  /** Products-table density for tight labels — 1 keeps the default sizing. */
  fitScale?: number;
  printedAt?: Date | string;
}

const parseNumber = (v: number | string | null | undefined): number => Number(v || 0);

const getItemTotal = (item: InvoiceItem): number => {
  const x = item.total ?? item.totalPrice;
  if (x != null) return parseNumber(x);
  return parseNumber(item.price) * parseNumber(item.quantity);
};

const formatAddress = (address: unknown): string => {
  if (!address) return "";
  if (typeof address === "string") {
    if (address.startsWith("{")) {
      try { return formatAddress(JSON.parse(address)); } catch { return address; }
    }
    return address;
  }
  if (typeof address === "object") {
    const o = address as Record<string, unknown>;
    const p = [o.street, o.address, o.area, o.district, o.landmark, o.city, o.governorate]
      .map(v => String(v ?? "").trim()).filter(Boolean)
      .filter((v, i, a) => a.indexOf(v) === i);
    return p.length > 0 ? p.join(" - ") : "";
  }
  return "";
};

export const ITEMS_PER_PAGE = 7;

/**
 * Splits invoice items over as many label slots as needed.
 * The print cell has a fixed height with `overflow: hidden`, so anything above
 * `itemsPerPage` rows would be silently clipped instead of printed.
 */
export function getInvoicePages(
  invoice: InvoiceData,
  itemsPerPage: number = ITEMS_PER_PAGE,
  options?: { splitItemQuantityRows?: boolean },
): InvoicePageInfo[] {
  const all = expandOrderDocumentItems(
    invoice.order?.orderItems || [],
    Boolean(options?.splitItemQuantityRows),
  );
  const perSlot = Number.isFinite(itemsPerPage) && itemsPerPage > 0 ? Math.floor(itemsPerPage) : all.length;
  if (perSlot <= 0 || all.length <= perSlot) {
    return [{ pageIndex: 0, totalPages: 1, isFirst: true, isLast: true, chunkItems: all }];
  }
  const totalPages = Math.ceil(all.length / perSlot);
  return Array.from({ length: totalPages }, (_, i) => ({
    pageIndex: i,
    totalPages,
    isFirst: i === 0,
    isLast: i === totalPages - 1,
    chunkItems: all.slice(i * perSlot, (i + 1) * perSlot),
  }));
}

const InvoiceContent: React.FC<InvoiceContentProps> = ({ invoice, settings: ps, compact = false, page, fitScale = 1, printedAt }) => {
  const s: InvoicePrintSettings = { ...DEFAULT_INVOICE_SETTINGS, ...(ps || {}) };
  const currency = invoice.currency || "EGP";
  // Product rows shrink (never grow) so a tight label can still hold every item.
  const k = compact ? Math.min(1, Math.max(0.4, fitScale)) : 1;
  const rowPad = compact ? `${4 * k}px ${6 * k}px` : "4px 6px";
  const cellFs = (base: number) => (compact ? `${Math.round(base * k * 10) / 10}px` : undefined);
  const resolvedPrintedAt = useMemo(() => printedAt ?? new Date(), [printedAt]);

  // Total calculation (always based on the full order items list, never only one page chunk)
  const allOrderItems = invoice.order?.orderItems || [];
  const items: Array<ExpandedDocumentItem<InvoiceItem>> =
    page?.chunkItems ?? expandOrderDocumentItems(allOrderItems, Boolean(s.splitItemQuantityRows));
  const calculatedItemsSubtotal = allOrderItems.length > 0
    ? allOrderItems.reduce((sum, item) => sum + getItemTotal(item), 0)
    : parseNumber(invoice.subtotal);

  const isEn = Boolean(i18n.language && i18n.language.startsWith("en"));
  const dateEntries = resolveOrderDocumentDates({
    orderDate: invoice.order?.createdAt || invoice.issueDate,
    printedAt: resolvedPrintedAt,
    settings: s,
    labels: {
      orderDate: i18n.t("invoiceContent.orderDate", { defaultValue: "تاريخ الطلب" }),
      printDate: i18n.t("invoiceContent.printDate", { defaultValue: "تاريخ الطباعة" }),
    },
    isEnglish: isEn,
  });

  const rawOrder = invoice.order as any;
  const orderSubtotal = rawOrder?.subtotal != null ? parseNumber(rawOrder.subtotal) : null;
  const orderShipping = rawOrder?.shipping != null ? parseNumber(rawOrder.shipping) : null;
  const orderDiscount = rawOrder?.discount != null ? parseNumber(rawOrder.discount) : null;
  const orderTotal = rawOrder?.total != null ? parseNumber(rawOrder.total) : null;
  const orderTax = rawOrder?.tax != null ? parseNumber(rawOrder.tax) : null;

  const effectiveSubtotal = orderSubtotal != null ? orderSubtotal : calculatedItemsSubtotal;
  const effectiveShipping = orderShipping != null ? orderShipping : parseNumber(invoice.shipping);
  const effectiveDiscount = orderDiscount != null ? orderDiscount : parseNumber(invoice.discount);
  const effectiveTax = orderTax != null ? orderTax : parseNumber(invoice.tax);

  const invoiceSubtotalNum = parseNumber(invoice.subtotal);
  const isInvoiceSubtotalStale = Math.abs(invoiceSubtotalNum - calculatedItemsSubtotal) > 0.01;

  const discountVal = effectiveDiscount;
  const discountReasonVal =
    invoice.discountReason ||
    (invoice as any).metadata?.discountReason ||
    (invoice.order as any)?.discountReason ||
    (invoice.order as any)?.metadata?.discountReason ||
    null;

  const totalAmount = orderTotal != null
    ? orderTotal
    : (invoice.totalAmount != null && !isInvoiceSubtotalStale)
      ? parseNumber(invoice.totalAmount)
      : Math.max(0, effectiveSubtotal + effectiveShipping + effectiveTax - discountVal);
  
  const addressText = invoice.customerAddress ? formatAddress(invoice.customerAddress) : "";
  const { customFields, displayNotes } = resolveCustomFieldsForDisplay(invoice, {
    showCustomFields: s.showCustomFields ? true : undefined,
  });
  
  let governorate = invoice.governorate;
  let city = invoice.city;
  
  if (!governorate || !city) {
    if (typeof invoice.customerAddress === "string" && invoice.customerAddress.startsWith("{")) {
       try {
         const addr = JSON.parse(invoice.customerAddress);
         if (!governorate) governorate = addr.governorate || addr.state;
         if (!city) city = addr.city;
       } catch (e) {}
    } else if (typeof invoice.customerAddress === "object" && invoice.customerAddress) {
       const addr = invoice.customerAddress as any;
       if (!governorate) governorate = addr.governorate || addr.state;
       if (!city) city = addr.city;
    }
  }
  
  // Format total (e.g. 854.94 جنيه)
  const curLabel = currency === "EGP" ? "ج.م" : currency;
  const fm = (a: number) => `${new Intl.NumberFormat("ar-EG").format(a)} ${curLabel}`;
  
  const trackingNumberVal =
    invoice.order?.trackingNumber ||
    invoice.order?.turboTrackingNumber ||
    (invoice as any).trackingNumber ||
    (invoice.order as any)?.shipment?.trackingNumber ||
    (invoice.order as any)?.shipments?.[0]?.trackingNumber ||
    null;

  const showOrderBarcode = s.showBarcodeOrderCode !== false && invoice.order?.orderNumber;
  const showShipBarcode = s.showBarcodeShippingCode !== false && Boolean(trackingNumberVal);

  const borderStyle = "2px solid #000";
  const innerBorderStyle = "1.5px solid #000";
  
  // Reusable cell styles
  const titleStyle: React.CSSProperties = {
    fontSize: compact ? "11px" : "13px",
    fontWeight: 700,
    marginBottom: "2px",
    color: "#000",
    textAlign: "right"
  };
  
  const valueStyle: React.CSSProperties = {
    fontSize: compact ? "13px" : "15px",
    fontWeight: 700,
    color: "#000",
    textAlign: "right",
    direction: "rtl"
  };

  return (
    <div dir="rtl" style={{ 
      fontFamily: s.fontFamily, 
      color: "#000", 
      width: "100%", 
      height: "100%", 
      boxSizing: "border-box",
      padding: compact ? "6px" : "12px",
      backgroundColor: "#fff"
    }}>
      <div style={{
        border: borderStyle,
        display: "flex",
        flexDirection: "column",
        height: "100%",
        boxSizing: "border-box"
      }}>
        
        {/* Row 1: Header (Sender + Order Barcode) */}
        <div style={{ borderBottom: borderStyle, display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px", minHeight: compact ? "55px" : "75px" }}>
           <div style={{ display: "flex", flexDirection: "column", gap: "4px", justifyContent: "center", alignItems: "flex-start" }}>
             {invoice.companyLogo && (
               <img src={invoice.companyLogo} alt="" style={{ maxHeight: compact ? "30px" : "40px", maxWidth: "120px", objectFit: "contain" }} />
             )}
              <div style={{ fontSize: compact ? "12px" : "14px", fontWeight: 800, color: "#000" }}>{i18n.t("invoiceContent.sender", { companyName: invoice.companyName })}</div>
              <div
                data-testid="invoice-carrier-name"
                style={{
                  fontSize: compact ? "11px" : "13px",
                  fontWeight: 800,
                  color: "#000",
                  border: "1.5px solid #000",
                  padding: compact ? "1px 6px" : "2px 8px",
                  lineHeight: 1.35,
                  maxWidth: "100%",
                }}
              >
                شركة الشحن: {invoice.order?.carrierName || (invoice.order?.carrierProviderKey ? invoice.order.carrierProviderKey : "غير محددة")}
              </div>
              {dateEntries.length > 0 && (
                <div
                  data-testid="invoice-dates-bar"
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: compact ? "2px 8px" : "2px 12px",
                    fontSize: compact ? "10px" : "11.5px",
                    fontWeight: 700,
                    color: "inherit",
                    lineHeight: 1.25,
                  }}
                >
                  {dateEntries.map((entry) => (
                    <span key={entry.kind} data-testid={`invoice-date-${entry.kind}`}>
                      {entry.label}:{" "}
                      <span dir="ltr" style={{ unicodeBidi: "embed" }}>
                        {entry.value}
                      </span>
                    </span>
                  ))}
                </div>
              )}
           </div>
           <div style={{ display: "flex", gap: "12px", alignItems: "center", justifyContent: "center" }}>
             {showOrderBarcode && (
                <div
                  data-testid="order-barcode-container"
                  className="rounded-md border border-border/60 bg-white p-1 shadow-none print:border-0 print:bg-transparent print:p-0"
                >
                  <InvoiceBarcode value={invoice.order!.orderNumber!} label={i18n.t("invoiceContent.orderCode")} height={compact ? 35 : 45} width={compact ? 1.2 : 1.5} compact={compact} />
                </div>
             )}
             {page && page.totalPages > 1 && (
               <div style={{ fontSize: compact ? "10px" : "12px", fontWeight: 800, color: "#000", whiteSpace: "nowrap" }}>
                 صفحة {page.pageIndex + 1}/{page.totalPages}
               </div>
             )}
           </div>
        </div>

        {/* Row 2: Customer Data (4 columns) */}
        <div style={{ borderBottom: borderStyle, display: "grid", gridTemplateColumns: "1.5fr 1.2fr 1fr 1fr" }}>
           <div style={{ borderLeft: innerBorderStyle, padding: compact ? "4px 6px" : "8px 12px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
              <div style={titleStyle}>{i18n.t("invoiceContent.recipientName")}</div>
              <div style={valueStyle}>{invoice.customerName}</div>
           </div>
           <div style={{ borderLeft: innerBorderStyle, padding: compact ? "4px 6px" : "8px 12px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
              <div style={titleStyle}>{i18n.t("invoiceContent.phone")}</div>
             <div style={{ ...valueStyle, direction: "ltr", textAlign: "right", fontSize: compact ? "12px" : "14px" }}>{invoice.customerPhone || "—"}</div>
           </div>
           <div style={{ borderLeft: innerBorderStyle, padding: compact ? "4px 6px" : "8px 12px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
              <div style={titleStyle}>{i18n.t("invoiceContent.governorate")}</div>
             <div style={valueStyle}>{governorate || "—"}</div>
           </div>
           <div style={{ padding: compact ? "4px 6px" : "8px 12px", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
              <div style={titleStyle}>{i18n.t("invoiceContent.city")}</div>
             <div style={valueStyle}>{city || "—"}</div>
           </div>
        </div>

        {/* Row 4: Address */}
        <div style={{ borderBottom: borderStyle, padding: compact ? "4px 8px" : "8px 12px", minHeight: compact ? "45px" : "60px", display: "flex", flexDirection: "column" }}>
           <div style={titleStyle}>{i18n.t("invoiceContent.address")}</div>
           <div style={{ ...valueStyle, flex: 1, display: "flex", alignItems: "flex-end", justifyContent: "flex-end" }}>{addressText || "—"}</div>
        </div>

        {/* Row 4b: Custom Fields (Car Make & Model / Custom Specs) */}
        {customFields.length > 0 && (
          <div
            style={{
              borderBottom: borderStyle,
              padding: compact ? "6px 8px" : "8px 12px",
              backgroundColor: "#f8fafc",
              display: "flex",
              flexDirection: "column",
              gap: "4px",
            }}
          >
            {customFields.map((cf, idx) => (
              <div
                key={idx}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                  flexWrap: "wrap",
                }}
              >
                <span
                  style={{
                    fontSize: compact ? "11px" : "13px",
                    fontWeight: 700,
                    color: "#334155",
                  }}
                >
                  {cf.label}:
                </span>
                <span
                  style={{
                    fontSize: compact ? "13px" : "15px",
                    fontWeight: 900,
                    color: "#000",
                    direction: "rtl",
                    textAlign: "right",
                  }}
                >
                  {cf.value}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Row 5: Products Table (Replaces string concatenation) */}
        <div style={{ borderBottom: borderStyle, flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
           <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
             <thead>
               <tr style={{ borderBottom: innerBorderStyle }}>
                  <th style={{ ...titleStyle, fontSize: cellFs(11) ?? titleStyle.fontSize, padding: rowPad, borderLeft: innerBorderStyle, width: "38%", textAlign: "center" }}>{i18n.t("invoiceContent.product")}</th>
                  <th style={{ ...titleStyle, fontSize: cellFs(11) ?? titleStyle.fontSize, padding: rowPad, borderLeft: innerBorderStyle, width: "20%", textAlign: "center" }}>{i18n.t("invoiceContent.sku")}</th>
                  <th style={{ ...titleStyle, fontSize: cellFs(11) ?? titleStyle.fontSize, padding: rowPad, borderLeft: innerBorderStyle, width: "10%", textAlign: "center" }}>{i18n.t("invoiceContent.qty")}</th>
                  <th style={{ ...titleStyle, fontSize: cellFs(11) ?? titleStyle.fontSize, padding: rowPad, borderLeft: innerBorderStyle, width: "15%", textAlign: "center" }}>{i18n.t("invoiceContent.price")}</th>
                  <th style={{ ...titleStyle, fontSize: cellFs(11) ?? titleStyle.fontSize, padding: rowPad, width: "17%", textAlign: "center" }}>{i18n.t("invoiceContent.total")}</th>
               </tr>
             </thead>
             <tbody>
               {items.map((item, idx) => {
                 const variant = resolveItemVariant(item);
                 return (
                 <tr key={item.id || idx} style={{ borderBottom: idx < items.length - 1 ? "1.5px solid #000" : "none" }}>
                   <td style={{ padding: rowPad, borderLeft: innerBorderStyle, textAlign: "right" }}>
                     <div style={{ display: "flex", alignItems: "flex-start", gap: "4px" }}>
                       <div style={{
                         flex: 1,
                         fontSize: compact ? `${Math.round(12 * k * 10) / 10}px` : "14px",
                         fontWeight: 700,
                         lineHeight: "1.2",
                         ...(compact
                           ? { display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" as const, overflow: "hidden" }
                           : {}),
                       }}>
                         {item.productName}
                         {item.__pieceCount && item.__pieceCount > 1 && (
                           <span
                             data-testid="item-piece-badge"
                             style={{
                               fontSize: compact ? "10px" : "11px",
                               fontWeight: 800,
                               color: "inherit",
                               marginInlineStart: "4px",
                               whiteSpace: "nowrap",
                             }}
                           >
                             ({item.__pieceIndex}/{item.__pieceCount})
                           </span>
                         )}
                       </div>
                       {isPostPurchaseOfferItem(item) && (
                         <span style={{ fontSize: `${Math.round(10 * k * 10) / 10}px`, fontWeight: 800, padding: "1px 5px", borderRadius: "4px", backgroundColor: "#fef3c7", color: "#92400e", display: "inline-block", whiteSpace: "nowrap" }}>
                           [🎁 عرض بعد الشراء]
                         </span>
                       )}
                     </div>
                     {/* Own line: the name above is cut after two lines on small labels. */}
                     {variant.length > 0 && (
                       <div style={{ fontSize: cellFs(11) ?? "13px", lineHeight: compact ? "1.2" : undefined, fontWeight: 700, color: "#000", marginTop: "2px" }}>
                         {variant.join(" | ")}
                       </div>
                     )}
                   </td>
                    <td style={{ padding: rowPad, borderLeft: innerBorderStyle, textAlign: "center", fontFamily: "monospace", fontSize: cellFs(11) ?? "13px", fontWeight: 900 }}>
                      {resolveItemCode(item) || "—"}
                    </td>
                    <td style={{ padding: rowPad, borderLeft: innerBorderStyle, textAlign: "center", fontSize: cellFs(12) ?? "14px", fontWeight: 800 }}>
                      {item.quantity}
                    </td>
                    <td style={{ padding: rowPad, borderLeft: innerBorderStyle, textAlign: "center", fontSize: cellFs(11) ?? "13px", fontWeight: 700 }}>
                      {fm(parseNumber(item.price))}
                    </td>
                    <td style={{ padding: rowPad, textAlign: "center", fontSize: cellFs(12) ?? "14px", fontWeight: 900 }}>
                      {fm(getItemTotal(item))}
                    </td>
                 </tr>
                 );
               })}
             </tbody>
           </table>
        </div>

        {/* Row 6: Notes (skipped when empty — the box would only steal product space) */}
        {String(displayNotes ?? "").trim() !== "" && (
        <div style={{ borderBottom: borderStyle, padding: compact ? "4px 8px" : "8px 12px", minHeight: compact ? "35px" : "45px", display: "flex", flexDirection: "column" }}>
           <div style={titleStyle}>{i18n.t("invoiceContent.notes")}</div>
           <div style={{ ...valueStyle, flex: 1, fontSize: compact ? "11px" : "13px", fontWeight: 600 }}>{displayNotes}</div>
        </div>
        )}

        {/* Row 7: Shipping Barcode & Total (Footer) */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: discountVal > 0 ? "1.1fr 0.9fr 1fr 1.2fr" : "1.2fr 1fr 1.2fr",
            minHeight: compact ? "50px" : "65px",
            alignItems: "stretch",
          }}
        >
           <div style={{ borderLeft: innerBorderStyle, padding: compact ? "4px 8px" : "8px 12px", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
             {showShipBarcode && trackingNumberVal ? (
                <div
                  data-testid="shipping-barcode-container"
                  className="rounded-md border border-border/60 bg-white p-1 shadow-none print:border-0 print:bg-transparent print:p-0"
                >
                  <InvoiceBarcode value={String(trackingNumberVal)} label={i18n.t("invoiceContent.shippingCode")} height={compact ? 35 : 45} width={compact ? 1.2 : 1.5} compact={compact} />
                </div>
             ) : (
               <span style={{ color: "#94a3b8" }}>—</span>
             )}
           </div>
           <div style={{ borderLeft: innerBorderStyle, padding: compact ? "4px 8px" : "8px 12px", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
              <div style={{ ...titleStyle, textAlign: "center", marginBottom: "4px" }}>{i18n.t("invoiceContent.shippingCost")}</div>
             <div style={{ ...valueStyle, textAlign: "center", fontWeight: 700 }}>{fm(effectiveShipping)}</div>
           </div>
           {discountVal > 0 && (
             <div style={{ borderLeft: innerBorderStyle, padding: compact ? "4px 6px" : "8px 10px", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
               <div style={{ ...titleStyle, textAlign: "center", marginBottom: "2px", color: "#dc2626" }}>الخصم</div>
               <div style={{ ...valueStyle, textAlign: "center", fontWeight: 700, color: "#dc2626" }}>-{fm(discountVal)}</div>
               {discountReasonVal && (
                 <div style={{ fontSize: compact ? "9px" : "10px", color: "#475569", fontWeight: 600, textAlign: "center", marginTop: "2px" }}>
                   {discountReasonVal}
                 </div>
               )}
             </div>
           )}
           <div style={{ padding: compact ? "4px 8px" : "8px 12px", display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center" }}>
              <div style={{ ...titleStyle, textAlign: "center", marginBottom: "4px" }}>{i18n.t("invoiceContent.amountToCollect")}</div>
             <div style={{ ...valueStyle, textAlign: "center", fontWeight: 900, fontSize: compact ? "16px" : "20px" }}>{fm(totalAmount)}</div>
           </div>
        </div>
      </div>
    </div>
  );
};

export default InvoiceContent;
