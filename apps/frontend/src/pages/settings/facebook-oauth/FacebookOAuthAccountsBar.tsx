import React, { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, History, Loader2, Plus, Star, Trash2, Unplug, UserCheck } from "lucide-react";
import { Button, buttonVariants } from "../../../components/ui/button";
import ConfirmDialog from "../../../components/common/ConfirmDialog";
import { cn } from "../../../lib/utils";
import type { FacebookAccountSummary } from "./types";

interface FacebookOAuthAccountsBarProps {
  accounts: FacebookAccountSummary[];
  loading: boolean;
  switchingAccountId: string | null;
  disconnectingAccountId: string | null;
  deletingAccountId: string | null;
  onSetPrimary: (accountId: string) => void;
  onDisconnectAccount: (accountId: string) => void;
  onDeleteAccount: (accountId: string) => void;
  onAddAccount: () => void;
}

export const FacebookOAuthAccountsBar: React.FC<FacebookOAuthAccountsBarProps> = ({
  accounts,
  loading,
  switchingAccountId,
  disconnectingAccountId,
  deletingAccountId,
  onSetPrimary,
  onDisconnectAccount,
  onDeleteAccount,
  onAddAccount,
}) => {
  const [accountToDelete, setAccountToDelete] = useState<FacebookAccountSummary | null>(null);

  if (accounts.length === 0) return null;

  return (
    <div className="rounded-lg border border-border/70 bg-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-semibold text-foreground">
            حسابات فيسبوك المربوطة
          </h3>
          <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-muted-foreground">
            {accounts.length}
          </span>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onAddAccount}
          disabled={loading}
          className="h-7 gap-1 text-[11px]"
        >
          <Plus className="h-3 w-3" />
          إضافة حساب فيسبوك آخر
        </Button>
      </div>

      <div className="divide-y divide-border/60">
        {accounts.map((acc) => {
          const isConnected = acc.status === "connected" && acc.hasToken !== false;
          const isSwitching = switchingAccountId === acc.id;
          const isDisconnecting = disconnectingAccountId === acc.id;
          const isDeleting = deletingAccountId === acc.id;
          const isBusy = loading || isSwitching || isDisconnecting || isDeleting;

          return (
            <div
              key={acc.id}
              className="flex flex-col gap-2.5 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate text-xs font-semibold text-foreground">
                    {acc.name || acc.facebookUserId || "حساب فيسبوك"}
                  </span>
                  {acc.isPrimary && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                      <Star className="h-2.5 w-2.5 fill-current" />
                      الحساب الأساسي
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                      isConnected
                        ? "bg-success/10 text-success"
                        : "bg-warning/10 text-warning"
                    }`}
                  >
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    {isConnected ? "متصل" : "مفصول"}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                  {acc.facebookUserId && (
                    <span className="font-mono tabular-nums">
                      ID: {acc.facebookUserId}
                    </span>
                  )}
                  <span className="font-mono tabular-nums">
                    {acc.connectedPagesCount}/{acc.pagesCount} صفحة نشطة
                  </span>
                  {acc.connectedByUser?.name && (
                    <span className="inline-flex items-center gap-1 text-foreground/80">
                      <UserCheck className="h-3 w-3 text-primary" />
                      ربطه: {acc.connectedByUser.name}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Link
                  to={`/settings/facebook-oauth/activity?scope=page&accountId=${encodeURIComponent(acc.id)}`}
                  className={cn(buttonVariants({ variant: "outline", size: "sm" }), "h-7 gap-1 text-[11px]")}
                >
                  <History className="h-3 w-3" />
                  سجل الحساب
                </Link>
                {isConnected && !acc.isPrimary && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onSetPrimary(acc.id)}
                    disabled={isBusy}
                    className="h-7 gap-1 text-[11px]"
                  >
                    {isSwitching ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Star className="h-3 w-3" />
                    )}
                    تعيين كأساسي
                  </Button>
                )}

                {isConnected && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onDisconnectAccount(acc.id)}
                    disabled={isBusy}
                    className="h-7 gap-1 border-destructive/40 text-[11px] text-destructive hover:bg-destructive/10"
                  >
                    {isDisconnecting ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Unplug className="h-3 w-3" />
                    )}
                    فصل الحساب
                  </Button>
                )}

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAccountToDelete(acc)}
                  disabled={isBusy}
                  className="h-7 gap-1 border-destructive/40 text-[11px] text-destructive hover:bg-destructive/10"
                >
                  {isDeleting ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Trash2 className="h-3 w-3" />
                  )}
                  حذف الحساب
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      <ConfirmDialog
        open={accountToDelete !== null}
        title={`حذف حساب ${accountToDelete?.name || accountToDelete?.facebookUserId || "فيسبوك"}؟`}
        content={
          accountToDelete?.pagesCount
            ? `هيتشال الحساب من القائمة نهائيًا. صفحاته (${accountToDelete.pagesCount}) ومحادثاتها مش هتتحذف.`
            : "هيتشال الحساب من القائمة نهائيًا."
        }
        confirmLabel="حذف الحساب"
        confirmColor="error"
        autoFocusConfirm={false}
        onCancel={() => setAccountToDelete(null)}
        onConfirm={() => {
          if (accountToDelete) onDeleteAccount(accountToDelete.id);
          setAccountToDelete(null);
        }}
      />
    </div>
  );
};
