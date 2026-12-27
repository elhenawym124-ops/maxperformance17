export type DocumentDateDisplayMode = "none" | "order" | "print" | "both";
export type ItemQuantityDisplayMode = "grouped" | "split";

export interface OrderDocumentDisplayOptions {
  showOrderDate?: boolean;
  showPrintDate?: boolean;
  showDateTime?: boolean;
  splitItemQuantityRows?: boolean;
}

export interface ResolvedOrderDocumentDateEntry {
  kind: "order" | "print";
  label: string;
  value: string;
}

export type ExpandedDocumentItem<T> = T & {
  __pieceIndex?: number;
  __pieceCount?: number;
};

const MAX_EXPANDABLE_PIECES_PER_ITEM = 200;

export function getDocumentDateMode(
  options?: Pick<OrderDocumentDisplayOptions, "showOrderDate" | "showPrintDate"> | null,
): DocumentDateDisplayMode {
  const showOrder = Boolean(options?.showOrderDate);
  const showPrint = Boolean(options?.showPrintDate);
  if (showOrder && showPrint) return "both";
  if (showOrder) return "order";
  if (showPrint) return "print";
  return "none";
}

export function dateModeToFlags(mode: DocumentDateDisplayMode): {
  showOrderDate: boolean;
  showPrintDate: boolean;
} {
  switch (mode) {
    case "order":
      return { showOrderDate: true, showPrintDate: false };
    case "print":
      return { showOrderDate: false, showPrintDate: true };
    case "both":
      return { showOrderDate: true, showPrintDate: true };
    case "none":
    default:
      return { showOrderDate: false, showPrintDate: false };
  }
}

export function getItemQuantityMode(
  options?: Pick<OrderDocumentDisplayOptions, "splitItemQuantityRows"> | null,
): ItemQuantityDisplayMode {
  return options?.splitItemQuantityRows ? "split" : "grouped";
}

export function formatOrderDocumentDate(
  value: Date | string | number | null | undefined,
  options?: {
    includeTime?: boolean;
    isEnglish?: boolean;
  },
): string {
  if (value === null || value === undefined || value === "") return "";

  const dateObj = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(dateObj.getTime()) || dateObj.getTime() <= 0) {
    return "";
  }

  const pad = (n: number) => String(n).padStart(2, "0");
  const day = pad(dateObj.getDate());
  const month = pad(dateObj.getMonth() + 1);
  const year = String(dateObj.getFullYear());
  const datePart = `${day}/${month}/${year}`;

  if (!options?.includeTime) {
    return datePart;
  }

  const rawHours = dateObj.getHours();
  const minutes = pad(dateObj.getMinutes());
  const isPm = rawHours >= 12;
  const hours12 = pad(rawHours % 12 === 0 ? 12 : rawHours % 12);
  const period = options?.isEnglish
    ? isPm
      ? "PM"
      : "AM"
    : isPm
      ? "م"
      : "ص";

  return `${datePart} - ${hours12}:${minutes} ${period}`;
}

export function resolveOrderDocumentDates(params: {
  orderDate?: Date | string | number | null;
  printedAt?: Date | string | number | null;
  settings?: OrderDocumentDisplayOptions | null;
  labels?: {
    orderDate?: string;
    printDate?: string;
  };
  isEnglish?: boolean;
}): ResolvedOrderDocumentDateEntry[] {
  const { orderDate, printedAt, settings, labels, isEnglish = false } = params;
  const entries: ResolvedOrderDocumentDateEntry[] = [];
  const includeTime = Boolean(settings?.showDateTime);

  if (settings?.showOrderDate) {
    const formattedOrderDate = formatOrderDocumentDate(orderDate, {
      includeTime,
      isEnglish,
    });
    entries.push({
      kind: "order",
      label: labels?.orderDate || (isEnglish ? "Order Date" : "تاريخ الطلب"),
      value: formattedOrderDate || "—",
    });
  }

  if (settings?.showPrintDate) {
    const formattedPrintDate = formatOrderDocumentDate(printedAt ?? new Date(), {
      includeTime,
      isEnglish,
    });
    entries.push({
      kind: "print",
      label: labels?.printDate || (isEnglish ? "Print Date" : "تاريخ الطباعة"),
      value: formattedPrintDate || "—",
    });
  }

  return entries;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

export function expandOrderDocumentItems<
  T extends {
    id?: string;
    quantity?: number | string | null;
    price?: number | string | null;
    total?: number | string | null;
    totalPrice?: number | string | null;
  },
>(items: T[], splitItemQuantityRows?: boolean): Array<ExpandedDocumentItem<T>> {
  if (!Array.isArray(items) || items.length === 0) return [];
  if (!splitItemQuantityRows) {
    return items.map((item) => item as ExpandedDocumentItem<T>);
  }

  const expanded: Array<ExpandedDocumentItem<T>> = [];

  items.forEach((item, itemIdx) => {
    const qty = Number(item.quantity ?? 1);
    if (
      !Number.isInteger(qty) ||
      qty <= 1 ||
      qty > MAX_EXPANDABLE_PIECES_PER_ITEM
    ) {
      expanded.push(item as ExpandedDocumentItem<T>);
      return;
    }

    const unitPrice = Number(item.price ?? 0);
    const rawTotal = item.total ?? item.totalPrice;
    const lineTotal =
      rawTotal !== null && rawTotal !== undefined && Number.isFinite(Number(rawTotal))
        ? Number(rawTotal)
        : round2(unitPrice * qty);

    const perPieceTotal = round2(lineTotal / qty);
    const baseId = item.id ? String(item.id) : `row-${itemIdx}`;

    for (let i = 0; i < qty; i += 1) {
      const pieceTotal =
        i === qty - 1
          ? round2(lineTotal - perPieceTotal * (qty - 1))
          : perPieceTotal;

      const clone: ExpandedDocumentItem<T> = {
        ...item,
        id: `${baseId}__p${i + 1}`,
        quantity: 1,
        total: pieceTotal,
        ...(item.totalPrice !== undefined ? { totalPrice: pieceTotal } : {}),
        __pieceIndex: i + 1,
        __pieceCount: qty,
      };
      expanded.push(clone);
    }
  });

  return expanded;
}
