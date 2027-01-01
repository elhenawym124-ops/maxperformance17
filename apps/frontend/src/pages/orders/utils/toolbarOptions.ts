import type { TFunction } from "i18next";
import type { MultiSelectOption } from "../components/MultiSelectFilter";
import { CONFIRMATION_SOURCE_KEYS, getConfirmationSourceLabel } from "../confirmationSource";
import type {
  OrdersFilters,
  OrderStatusDefinition,
} from "../Orders";
import type { AffiliateFilterOption, MerchantFilterOption } from "../hooks/useOrdersLookupData.types";
import type { AffiliateStoreOption } from "./orderTransformer";

export interface QuickViewItem {
  key: string;
  label: string;
  isActive: (f: OrdersFilters) => boolean;
  apply: () => void;
}

export const buildQuickViews = (
  t: TFunction,
  onSetQuickDate: (range: string) => void,
  onFilterChange: (key: keyof OrdersFilters, value: OrdersFilters[keyof OrdersFilters]) => void,
): QuickViewItem[] => [
  {
    key: "all",
    label: String(t("orders.allOrders")),
    isActive: (f: OrdersFilters) =>
      !f.timeRange && f.status.length === 0 && !f.onlyUnseen && !f.needsAddressDetails,
    apply: () => {
      onFilterChange("status", []);
      onFilterChange("timeRange", "");
      onFilterChange("onlyUnseen", false);
      onFilterChange("needsAddressDetails", false);
    },
  },
  {
    key: "today",
    label: String(t("orders.today")),
    isActive: (f: OrdersFilters) => f.timeRange === "today",
    apply: () => onSetQuickDate("today"),
  },
  {
    key: "pending",
    label: String(t("orders.pending")),
    isActive: (f: OrdersFilters) =>
      f.status.length === 1 && f.status[0]?.toUpperCase() === "PENDING",
    apply: () => onFilterChange("status", ["PENDING"]),
  },
  {
    key: "processing",
    label: String(t("orders.processing")),
    isActive: (f: OrdersFilters) =>
      f.status.length === 1 && f.status[0]?.toUpperCase() === "PROCESSING",
    apply: () => onFilterChange("status", ["PROCESSING"]),
  },
  {
    key: "cancelled",
    label: String(t("orders.cancelled")),
    isActive: (f: OrdersFilters) =>
      f.status.length === 1 && f.status[0]?.toUpperCase() === "CANCELLED",
    apply: () => onFilterChange("status", ["CANCELLED"]),
  },
  {
    key: "needsAddressDetails",
    label: "عناوين تحتاج توضيح",
    isActive: (f: OrdersFilters) => Boolean(f.needsAddressDetails),
    apply: () => onFilterChange("needsAddressDetails", true),
  },
];

export const buildStatusOptions = (
  filterableOrderStatuses: OrderStatusDefinition[],
  t: TFunction,
): MultiSelectOption[] => [
  ...filterableOrderStatuses.map((status) => ({
    code: status.code.toLowerCase(),
    name: status.name,
    color: status.color,
  })),
  { code: "trash", name: String(t("orders.trash")) },
];

export const buildPaymentStatusOptions = (
  filterablePaymentStatuses: Array<{ code: string; name: string }>,
): MultiSelectOption[] =>
  filterablePaymentStatuses.map((status) => ({
    code: status.code.toLowerCase(),
    name: status.name,
  }));

export const buildSourceOptions = (t: TFunction): MultiSelectOption[] => [
  { code: "affiliate_direct", name: String(t("orders.sourceAffiliateDirect")) },
  { code: "regular", name: String(t("orders.sourceRegular")) },
  { code: "wholesale", name: "موزع جملة" },
  { code: "ai_conversation", name: String(t("orders.sourceAutoConversation")) },
  { code: "manual", name: String(t("orders.sourceManual")) },
  { code: "storefront", name: String(t("orders.sourceStorefront")) },
  { code: "woocommerce", name: String(t("orders.sourceWooCommerce")) },
  { code: "pos", name: String(t("orders.sourcePOS")) },
  { code: "api", name: String(t("orders.sourceAPI")) },
  { code: "import", name: String(t("orders.sourceImport")) },
  { code: "unknown", name: String(t("orders.sourceUnknown")) },
];

export const buildConfirmationSourceOptions = (t: TFunction): MultiSelectOption[] =>
  CONFIRMATION_SOURCE_KEYS.map((code) => ({
    code,
    name: getConfirmationSourceLabel(code, t),
  }));

export const buildFulfillmentOptions = (t: TFunction): MultiSelectOption[] => [
  { code: "MERCHANT", name: String(t("orders.fromMerchant")) },
  { code: "COMPANY_WAREHOUSE", name: String(t("orders.fromCompanyWarehouse")) },
];

export const buildOperationOptions = (t: TFunction): MultiSelectOption[] => [
  { code: "PREPARATION", name: String(t("orders.preparation")) },
  { code: "IN_SHIPPING", name: String(t("orders.inShipping")) },
  { code: "DELIVERED", name: String(t("orders.delivered")) },
  { code: "NOT_DELIVERED", name: String(t("orders.returnedOrNotDelivered")) },
];

export const buildSettlementOptions = (t: TFunction): MultiSelectOption[] => [
  { code: "PAYABLE", name: String(t("orders.settlementPayable")) },
  { code: "PAID", name: String(t("orders.settlementPaid")) },
  { code: "NOT_PAYABLE", name: String(t("orders.settlementNotPayable")) },
];

export const buildMerchantOptionsList = (
  merchantOptions: MerchantFilterOption[],
): MultiSelectOption[] => {
  const showCompany = new Set(merchantOptions.map((m) => m.companyId).filter(Boolean)).size > 1;
  return merchantOptions.map((merchantOption) => {
    const baseName = merchantOption.name || merchantOption.email || merchantOption.id;
    return {
      code: merchantOption.id,
      name: showCompany && merchantOption.companyName ? `${baseName} (${merchantOption.companyName})` : baseName,
    };
  });
};

export const buildAffiliateOptionsList = (
  affiliateOptions: AffiliateFilterOption[],
  getAffiliateDisplayName: (affiliate: AffiliateFilterOption) => string,
): MultiSelectOption[] => {
  const showCompany = new Set(affiliateOptions.map((a) => a.companyId).filter(Boolean)).size > 1;
  return affiliateOptions.map((affiliateOption) => {
    const displayName =
      affiliateOption.name ||
      getAffiliateDisplayName(affiliateOption) ||
      affiliateOption.affiliateCode ||
      affiliateOption.id;
    const code =
      affiliateOption.affiliateCode && affiliateOption.affiliateCode !== "PENDING"
        ? affiliateOption.affiliateCode
        : "";

    // كل صف يعرض: الاسم + الكود + عدد الطلبات + إجمالي العمولة + بادج الشركة الأخرى
    const details: string[] = [];
    if (typeof affiliateOption.orderCount === "number") {
      details.push(`${affiliateOption.orderCount} طلب`);
    }
    if (
      typeof affiliateOption.totalCommission === "number" &&
      affiliateOption.totalCommission > 0
    ) {
      details.push(
        `عمولة ${affiliateOption.totalCommission.toLocaleString("ar-EG", {
          maximumFractionDigits: 2,
        })}`,
      );
    }
    if (affiliateOption.isOtherCompany) {
      details.push("مسوق في شركة تانية");
    }
    if (affiliateOption.isPendingAffiliateRecord) {
      details.push("بانتظار التفعيل");
    }

    const baseName = code ? `${displayName} - ${code}` : displayName;
    return {
      code: affiliateOption.affiliateId || affiliateOption.id,
      name: showCompany && affiliateOption.companyName ? `${baseName} (${affiliateOption.companyName})` : baseName,
      description: details.join(" · "),
      // صفوف "بانتظار التفعيل" لا تملك affiliateId فلا يمكن الفلترة عليها
      disabled: !affiliateOption.affiliateId && affiliateOption.canFilterOrders === false,
    };
  });
};

export const buildStoreOptionsList = (
  storeOptions: AffiliateStoreOption[],
): MultiSelectOption[] =>
  storeOptions.map((storeOption) => ({
    code: storeOption.companyId,
    name: storeOption.companyName || storeOption.companyId,
    description: `${storeOption.orderCount} طلب · ${storeOption.activeMarketersCount} مسوق نشط`,
  }));
