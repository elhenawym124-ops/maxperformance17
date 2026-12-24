import type { MatchedOrderData } from "./types";

export { getStatusBadge } from "../getStatusBadge";

/**
 * استخراج كافة روابط الصور والمرفقات من التذكرة أو الرد أياً كان شكلها في استجابة Turbo
 */
export const extractMediaUrls = (item: any): string[] => {
  const urls: string[] = [];
  if (!item) return urls;

  const normalizeUrl = (raw: any): string | null => {
    if (!raw) return null;
    const s = String(raw).trim();
    if (!s) return null;
    if (s.startsWith("http://") || s.startsWith("https://") || s.startsWith("blob:") || s.startsWith("data:")) {
      return s;
    }
    if (s.startsWith("/")) {
      return `https://backoffice.turbo-eg.com${s}`;
    }
    return `https://backoffice.turbo-eg.com/${s}`;
  };

  const addUrl = (val: any) => {
    if (!val) return;
    if (typeof val === "string") {
      const u = normalizeUrl(val);
      if (u && !urls.includes(u)) urls.push(u);
    } else if (typeof val === "object") {
      const u = normalizeUrl(val.url || val.file_url || val.path || val.media_url || val.src);
      if (u && !urls.includes(u)) urls.push(u);
    }
  };

  addUrl(item.image);
  addUrl(item.media_url);
  addUrl(item.file);
  addUrl(item.file_url);
  addUrl(item.attachment);
  addUrl(item.attachment_url);

  const mediaList = Array.isArray(item.media)
    ? item.media
    : Array.isArray(item.attachments)
    ? item.attachments
    : Array.isArray(item.images)
    ? item.images
    : [];

  mediaList.forEach(addUrl);
  return urls;
};

/** تحويل نتيجة البحث في الطلبات لشكل لوحة تفاصيل الأوردر */
export const toMatchedOrder = (ord: any): MatchedOrderData => ({
  id: ord.id,
  orderNumber: ord.orderNumber,
  status: ord.status,
  turboStatus: ord.turboShipmentStatus || ord.shippingStatus,
  turboTrackingNumber: ord.turboTrackingNumber,
  turboShipmentId: ord.turboShipmentId,
  turboCaptainName: ord.turboCaptainName,
  turboCaptainPhone: ord.turboCaptainPhone,
  customer: {
    name: ord.customerName || ord.customer?.name,
    phone: ord.customerPhone || ord.customer?.phone,
    address:
      ord.shippingAddress ||
      ord.customerAddress ||
      ord.customer?.address,
    city: ord.city || ord.customer?.city,
    governorate: ord.governorate || ord.customer?.governorate,
  },
  items: (ord.orderItems || ord.items || []).map((it: any) => ({
    id: it.id,
    productName: it.productName || it.product?.name || "منتج",
    variantName: it.variantName || it.productVariant?.name,
    quantity: it.quantity,
    unitPrice: Number(it.price || it.unitPrice || 0),
    total: Number(it.total || (it.quantity || 1) * (it.price || 0)),
  })),
  financials: {
    subtotal: Number(ord.subtotal || 0),
    shippingFee: Number(ord.shippingFee || ord.shippingCost || 0),
    discount: Number(ord.discount || 0),
    total: Number(ord.total || 0),
  },
});
