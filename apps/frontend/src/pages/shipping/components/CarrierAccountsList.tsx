import React from "react";
import { PencilIcon, PlusIcon, TrashIcon } from "@heroicons/react/24/outline";
import { parseSettings, type ShippingCompany } from "../types";

export interface CarrierAccountsListProps {
  accounts: ShippingCompany[];
  canAddAccount: boolean;
  togglingId: string | null;
  settingDefaultId?: string | null;
  onSetDefault: (account: ShippingCompany, e: React.MouseEvent) => void;
  onOpenSettings: (account: ShippingCompany) => void;
  onToggleActive: (account: ShippingCompany, e: React.MouseEvent) => void;
  onDelete: (account: ShippingCompany, e: React.MouseEvent) => void;
  onAddAccount: () => void;
  embedded?: boolean;
}

export const CarrierAccountsList: React.FC<CarrierAccountsListProps> = ({
  accounts,
  canAddAccount,
  togglingId,
  settingDefaultId = null,
  onSetDefault,
  onOpenSettings,
  onToggleActive,
  onDelete,
  onAddAccount,
  embedded = false,
}) => {
  const showList = accounts.length > 1;

  if (!showList && !canAddAccount) {
    return null;
  }

  return (
    <div className={embedded ? "space-y-1.5" : "mt-3 border-t border-border/60 pt-2.5 space-y-1.5"}>
      {showList && (
        <div className="divide-y divide-border/50">
          {accounts.map((account) => {
            const clientCode = parseSettings(account.settings)["mainClientCode"];
            const isDefault = Boolean(account.isDefaultAccount);
            const canSetDefault = !isDefault && account.isActive;
            const canDelete = account.accountRole === "extra" && !isDefault;

            return (
              <div
                key={account.id}
                className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 py-2 first:pt-0"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`truncate text-xs font-semibold ${
                        account.isActive ? "text-foreground" : "text-muted-foreground"
                      }`}
                    >
                      {account.name}
                    </span>
                    {isDefault && (
                      <span className="inline-flex shrink-0 items-center rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                        افتراضي
                      </span>
                    )}
                  </div>
                  {clientCode !== undefined && clientCode !== null && String(clientCode).trim() !== "" && (
                    <div className="text-[11px] font-mono tabular-nums text-muted-foreground">
                      <span dir="ltr">{String(clientCode)}</span>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1">
                  {canSetDefault && (
                    <button
                      type="button"
                      onClick={(e) => onSetDefault(account, e)}
                      disabled={settingDefaultId === account.id}
                      className="inline-flex min-h-9 items-center justify-center rounded-md px-2 py-1 text-[11px] font-medium text-primary transition hover:bg-primary/10 active:scale-[0.97] disabled:opacity-50 sm:min-h-7"
                    >
                      اجعله الافتراضي
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onOpenSettings(account)}
                    className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground active:scale-[0.97] sm:min-h-7 sm:min-w-7"
                    title="إعدادات الحساب"
                    aria-label={`إعدادات ${account.name}`}
                  >
                    <PencilIcon className="size-3.5" />
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={account.isActive}
                    aria-label={account.isActive ? `إيقاف ${account.name}` : `تفعيل ${account.name}`}
                    onClick={(e) => onToggleActive(account, e)}
                    disabled={togglingId === account.id}
                    className="inline-flex min-h-9 items-center justify-center rounded-md px-1 transition active:scale-[0.97] disabled:opacity-50 sm:min-h-7"
                  >
                    <span
                      className={`relative inline-flex h-5 w-9 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ${
                        account.isActive ? "bg-success" : "bg-muted-foreground/30"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block size-4 transform rounded-full bg-card shadow-2xs transition duration-200 ${
                          account.isActive ? "translate-x-0" : "-translate-x-4"
                        }`}
                      />
                    </span>
                  </button>

                  {canDelete && (
                    <button
                      type="button"
                      onClick={(e) => onDelete(account, e)}
                      className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-md text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive active:scale-[0.97] sm:min-h-7 sm:min-w-7"
                      title="حذف الحساب"
                      aria-label={`حذف ${account.name}`}
                    >
                      <TrashIcon className="size-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {canAddAccount && (
        <button
          type="button"
          onClick={onAddAccount}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-muted/60 hover:text-foreground active:scale-[0.97] sm:min-h-8"
        >
          <PlusIcon className="size-3.5" />
          <span>إضافة حساب</span>
        </button>
      )}
    </div>
  );
};
