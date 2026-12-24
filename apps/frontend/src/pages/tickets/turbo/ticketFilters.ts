import type { TurboTicketItem } from "./types";
import { parseSafeDate } from "./ticketDateUtils";

/** عدد الرسائل غير المقروءة لتذكرة — المصدر الوحيد للحقيقة عبر الشاشة */
export const getUnreadCount = (t: Partial<TurboTicketItem> | null | undefined): number =>
  Number(
    t?.un_read_messages_count ||
      t?.unread_messages_count ||
      (t?.unread ? 1 : 0) ||
      (t?.is_seen === false ? 1 : 0) ||
      0
  );

/** كود الشحنة المرتبطة: تربو بيرجّع رقم التذكرة نفسه في code لما مفيش شحنة */
export const getShipmentCode = (t: TurboTicketItem): string => {
  const code = String(t.code ?? "").trim();
  if (code && code !== String(t.id)) return code;
  return t.category?.related_to === "shipments" ? String(t.related_value ?? "").trim() : "";
};

const SHIPMENT_CATEGORY_IDS = [2, 9, 19, 22, 23, 26, 63, 64, 65, 67, 68, 14, 40, 41, 42, 44];
const FINANCE_CATEGORY_IDS = [49, 59, 60];
const SUPPORT_CATEGORY_IDS = [1, 3, 4, 5, 6, 7, 8, 10, 16, 28, 29, 61, 62, 69];

const categoryText = (t: TurboTicketItem) => ({
  id: Number(t.category_id || t.category?.id || 0),
  name: String(t.category_name || t.category?.name || "").toLowerCase(),
  relatedTo: String(t.category?.related_to || t.related_to || "").toLowerCase(),
});

const matchesCategory = (t: TurboTicketItem, category: string): boolean => {
  const { id, name, relatedTo } = categoryText(t);

  switch (category) {
    case "unread":
      return getUnreadCount(t) > 0;
    case "shipments":
      return (
        SHIPMENT_CATEGORY_IDS.includes(id) ||
        relatedTo === "shipments" ||
        relatedTo === "branches" ||
        Boolean(t.code) ||
        ["تسليم", "كابتن", "طرد", "مرتجع", "تأخير", "شكوى"].some((w) => name.includes(w))
      );
    case "finance":
      return (
        FINANCE_CATEGORY_IDS.includes(id) ||
        ["مالي", "توريد", "حسابات"].some((w) => name.includes(w))
      );
    case "support":
      return (
        SUPPORT_CATEGORY_IDS.includes(id) ||
        ["استفسار", "مقترح", "شكر", "سيستم", "أخرى", "دعم"].some((w) => name.includes(w))
      );
    default:
      return true;
  }
};

const statusValue = (t: TurboTicketItem): string => {
  const raw = t.status;
  if (raw && typeof raw === "object") return String(raw.value ?? "").toLowerCase();
  return String(raw ?? "").toLowerCase();
};

export const isClosed = (t: TurboTicketItem) => t.is_closed === true || statusValue(t) === "closed";

/**
 * ترتيب ذكي: غير المقروء → المفتوح → الأحدث (Highest ID).
 * لا يعدّل المصفوفة الأصلية.
 */
export const filterAndSortTickets = (
  tickets: TurboTicketItem[],
  category: string
): TurboTicketItem[] => {
  const list = tickets.filter((t) => matchesCategory(t, category));

  return list.sort((a, b) => {
    const unreadDiff = getUnreadCount(b) - getUnreadCount(a);
    if (unreadDiff !== 0) return unreadDiff;

    if (isClosed(a) !== isClosed(b)) return isClosed(a) ? 1 : -1;

    const idDiff = (Number(b.id) || 0) - (Number(a.id) || 0);
    if (idDiff !== 0) return idDiff;

    const timeA = parseSafeDate(a.created_at)?.getTime() || parseSafeDate(a.updated_at)?.getTime() || 0;
    const timeB = parseSafeDate(b.created_at)?.getTime() || parseSafeDate(b.updated_at)?.getTime() || 0;
    return timeB - timeA;
  });
};
