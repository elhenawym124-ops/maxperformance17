import React from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  ChatBubbleLeftRightIcon,
  EyeIcon,
  PencilIcon,
  PhoneIcon,
} from "@heroicons/react/24/outline";
import { Customer } from "@/services/customerService";
import {
  getAutoDiscountBadge,
  getRatingBadge,
  getSourceBadge,
  getStatusBadge,
  getTierBadge,
  parseTags,
} from "./CustomerListBadges";

interface CustomerMobileRowsProps {
  customers: Customer[];
  selectedIds: Set<string>;
  statusOptions: { value: string; label: string; color: string }[];
  onToggleSelectAll: () => void;
  onToggleSelect: (id: string) => void;
}

const ACTION =
  "inline-flex h-10 w-10 items-center justify-center rounded-lg text-muted-foreground transition-all active:scale-[0.94]";

export const CustomerMobileRows: React.FC<CustomerMobileRowsProps> = ({
  customers,
  selectedIds,
  statusOptions,
  onToggleSelectAll,
  onToggleSelect,
}) => {
  const { t } = useTranslation();

  return (
    <div className="divide-y divide-border/70">
      <label className="flex items-center gap-3 bg-muted/60 px-3 py-2.5 text-xs font-medium text-muted-foreground">
        <input
          type="checkbox"
          checked={customers.length > 0 && selectedIds.size === customers.length}
          onChange={onToggleSelectAll}
          className="h-5 w-5 rounded border-border"
        />
        تحديد الكل
      </label>

      {customers.map((customer) => {
        const name =
          `${customer.firstName || ""} ${customer.lastName || ""}`.trim() ||
          customer.phone ||
          "عميل بدون اسم";
        const whatsapp = (
          (customer as { whatsappPhone?: string }).whatsappPhone ||
          customer.phone ||
          ""
        ).replace(/[^0-9]/g, "");
        const tags = parseTags(customer.tags);

        return (
          <div
            key={customer.id}
            className={`flex gap-3 px-3 py-3 ${selectedIds.has(customer.id) ? "bg-muted/70" : ""}`}
          >
            <input
              type="checkbox"
              checked={selectedIds.has(customer.id)}
              onChange={() => onToggleSelect(customer.id)}
              aria-label={`تحديد ${name}`}
              className="mt-0.5 h-5 w-5 shrink-0 rounded border-border"
            />

            <div className="min-w-0 flex-1">
              <Link to={`/customers/${customer.id}`} className="block">
                <span className="flex items-start justify-between gap-2">
                  <span className="min-w-0 truncate text-sm font-semibold text-foreground">
                    {name}
                  </span>
                  <span className="shrink-0">
                    {getStatusBadge(customer.status, statusOptions)}
                  </span>
                </span>
                <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                  {customer.phone && (
                    <span dir="ltr" className="font-mono tabular-nums">
                      {customer.phone}
                    </span>
                  )}
                  <span>
                    {t("customers.orders")}:{" "}
                    <span className="font-mono tabular-nums text-foreground">
                      {customer._count?.orders || 0}
                    </span>
                  </span>
                  <span>
                    {t("customers.conversations")}:{" "}
                    <span className="font-mono tabular-nums text-foreground">
                      {customer._count?.conversations || 0}
                    </span>
                  </span>
                </span>
              </Link>

              <div className="mt-1 flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-wrap items-center gap-1">
                  {getSourceBadge(customer.leadSource)}
                  {getRatingBadge(
                    customer.customerRating,
                    (customer as { deliveryRate?: number | null }).deliveryRate,
                  )}
                  {getTierBadge(customer.loyaltyTier)}
                  {getAutoDiscountBadge(customer.autoDiscountStatus)}
                  {tags.slice(0, 2).map((tag) => (
                    <span
                      key={tag}
                      className="rounded border border-border bg-muted px-1.5 text-[11px] font-medium text-foreground"
                    >
                      {tag}
                    </span>
                  ))}
                </div>

                <div className="-me-2 flex shrink-0 items-center">
                  {customer.phone && (
                    <a href={`tel:${customer.phone}`} aria-label="اتصال" className={ACTION}>
                      <PhoneIcon className="h-4 w-4" />
                    </a>
                  )}
                  {whatsapp && (
                    <a
                      href={`https://wa.me/${whatsapp}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label="واتساب"
                      className={`${ACTION} text-success`}
                    >
                      <ChatBubbleLeftRightIcon className="h-4 w-4" />
                    </a>
                  )}
                  <Link
                    to={`/customers/${customer.id}/portal`}
                    aria-label="صفحة العميل"
                    className={ACTION}
                  >
                    <EyeIcon className="h-4 w-4" />
                  </Link>
                  <Link
                    to={`/customers/${customer.id}/edit`}
                    aria-label="تعديل العميل"
                    className={ACTION}
                  >
                    <PencilIcon className="h-4 w-4" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
