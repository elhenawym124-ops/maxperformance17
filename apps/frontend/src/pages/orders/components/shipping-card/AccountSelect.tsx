import React from "react";
import type { ShippingCompany } from "./shippingCardTypes";

export interface AccountSelectProps {
  id: string;
  accounts?: ShippingCompany[];
  selectedAccountId?: string;
  onSelectAccount?: (accountId: string) => void;
  disabled?: boolean;
}

export const AccountSelect: React.FC<AccountSelectProps> = ({
  id,
  accounts,
  selectedAccountId,
  onSelectAccount,
  disabled = false,
}) => {
  if (!accounts || accounts.length <= 1) {
    return null;
  }

  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
      <label
        htmlFor={id}
        className="shrink-0 text-xs font-medium text-muted-foreground"
      >
        الحساب
      </label>
      <select
        id={id}
        value={selectedAccountId || ""}
        onChange={(e) => onSelectAccount?.(e.target.value)}
        disabled={disabled}
        className="min-h-9 w-full rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs font-medium text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary/40 disabled:opacity-50 sm:max-w-xs"
      >
        {accounts.map((account) => (
          <option key={account.id} value={account.id}>
            {account.isDefaultAccount ? `${account.name} (افتراضي)` : account.name}
          </option>
        ))}
      </select>
    </div>
  );
};
