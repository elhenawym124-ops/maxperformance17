export type ArchiveItemType =
  | "client"
  | "proposal"
  | "approval"
  | "service"
  | "dailyLog"
  | "extraService"
  | "payment"
  | string;

export interface ArchiveItem {
  id: string;
  type: ArchiveItemType;
  typeLabel: string;
  name: string | null;
  parentId: string | null;
  parentName: string | null;
  archivedAt: string | null;
  archivedBy: string | null;
  /** الأيام المتبقية قبل الحذف النهائي التلقائي */
  daysLeft: number;
}

export interface ArchiveResponse {
  items: ArchiveItem[];
  total: number;
  retentionDays: number;
}

/** فلتر النوع في شاشة الأرشيف — كل نوع بيتجمّع تحت فلتر واحد. */
export type ArchiveFilter = "all" | "client" | "proposal" | "approval" | "service" | "log";

export const ARCHIVE_FILTERS: Array<{ key: ArchiveFilter; label: string; types: ArchiveItemType[] }> = [
  { key: "all", label: "الكل", types: [] },
  { key: "client", label: "عملاء", types: ["client"] },
  { key: "proposal", label: "عروض", types: ["proposal"] },
  { key: "approval", label: "موافقات", types: ["approval"] },
  { key: "service", label: "خدمات", types: ["service"] },
  { key: "log", label: "بنود وأرقام", types: ["dailyLog", "extraService", "payment"] },
];

const ITEM_LABEL: Record<string, string> = {
  client: "عميل",
  proposal: "عرض نمو",
  approval: "موافقة",
  service: "خدمة",
  dailyLog: "سجل أداء",
  extraService: "بند إضافي",
  payment: "دفعة",
};

export const itemTypeLabel = (item: ArchiveItem) =>
  item.typeLabel || ITEM_LABEL[item.type] || "سجل";
