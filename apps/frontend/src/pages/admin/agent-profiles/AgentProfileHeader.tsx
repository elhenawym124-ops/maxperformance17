import React from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  PenLine,
  Save,
  X,
  RefreshCw,
  Trash2,
  Archive,
  Loader2,
  MessageSquare,
  GitFork,
  ChevronDown,
  Plus,
  CreditCard,
  MoreHorizontal,
  Store,
  Unlock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { getAgentChannelLabel } from "@/lib/agentLabels";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { getAgentCategoryLabel, getAgentRoleLabel } from "@/lib/agentCategories";

const initialsOf = (name: string) => (name || "").trim().charAt(0).toUpperCase() || "أ";

const MENU_ITEM =
  "gap-2 rounded-md px-2 py-1.5 text-xs font-medium focus:bg-muted focus:text-foreground";

interface AgentProfileHeaderProps {
  agentRole: string;
  agentCategory?: string;
  agentStatus: string;
  /** "open" means write tools execute without asking (set in the tools tab). */
  approvalMode?: string;
  /** The inline edit toggle belongs to the identity tab only (no duplicate entry point). */
  canEdit?: boolean;
  channels: string[];
  subscription?: {
    id: string;
    monthlyPrice: number;
    currency?: string;
    status: string;
    nextBillingAt?: string;
  } | null;
  editing: boolean;
  setEditing: (v: boolean) => void;
  draftName: string;
  hasUnsavedChanges: boolean;
  statusSaving: boolean;
  profileSaving: boolean;
  onToggleStatus: (nextActive: boolean) => void;
  onSave: () => void;
  onDiscard: () => void;
  onDelete: () => void;
  onArchive?: () => void;
  onRefresh: () => void;
  refreshLoading: boolean;
  onOpenDrawer?: () => void;
  onCreateAgent?: () => void;
}

export default function AgentProfileHeader({
  agentRole,
  agentCategory,
  agentStatus,
  approvalMode,
  canEdit = true,
  channels,
  subscription = null,
  editing,
  setEditing,
  draftName,
  hasUnsavedChanges,
  statusSaving,
  profileSaving,
  onToggleStatus,
  onSave,
  onDiscard,
  onDelete,
  onArchive,
  onRefresh,
  refreshLoading,
  onOpenDrawer,
  onCreateAgent,
}: AgentProfileHeaderProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const active = agentStatus?.toUpperCase() === "ACTIVE";
  const statusLabel = active
    ? t("agentProfiles.header.status.active", "نشط")
    : t("agentProfiles.header.status.paused", "متوقف");
  // Role and category are often the same words ("دعم فني" / "خدمة العملاء" and
  // sometimes literally identical) — render each fact once, with one separator.
  const roleLabel = getAgentRoleLabel(agentRole);
  const categoryLabel = agentCategory ? getAgentCategoryLabel(agentCategory) : "";
  const showCategory = Boolean(categoryLabel) && categoryLabel !== roleLabel;
  const canArchive = agentRole !== "CEO";
  const isOpenMode = String(approvalMode || "").toLowerCase() === "open";
  const openModeChip = isOpenMode ? (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[10.5px] font-semibold text-warning"
      title={t(
        "agentProfiles.header.openModeHint",
        "أدوات الكتابة تتنفذ فورًا — ما عدا الدفع والاسترجاع والإلغاء وتعديل الوكيل",
      )}
    >
      <Unlock className="size-3 stroke-[1.5]" />
      <span>{t("agentProfiles.header.openMode", "مفتوح")}</span>
    </span>
  ) : null;

  /* ── Secondary destinations + destructive actions live in one overflow menu ── */
  const actionsMenu = (withCreate: boolean) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-8 shrink-0 text-muted-foreground hover:text-foreground"
          aria-label={t("agentProfiles.header.actions", "خيارات الوكيل")}
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52 text-end" dir="rtl">
        <DropdownMenuItem onClick={onRefresh} className={MENU_ITEM}>
          <RefreshCw className={cn("size-3.5 text-muted-foreground", refreshLoading && "animate-spin")} />
          {t("agentProfiles.header.refresh", "تحديث")}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => navigate("/marketplace/agents")}
          className={MENU_ITEM}
        >
          <Store className="size-3.5 text-muted-foreground" />
          {t("agentProfiles.page.marketplace", "سوق الوكلاء")}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => navigate("/admin/agent-chat")}
          className={MENU_ITEM}
        >
          <MessageSquare className="size-3.5 text-muted-foreground" />
          {t("agentProfiles.header.chat", "محادثة الوكيل")}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => navigate("/admin/ai-hub?tab=routing")}
          className={MENU_ITEM}
        >
          <GitFork className="size-3.5 text-muted-foreground" />
          {t("agentProfiles.header.routing", "توزيع القنوات")}
        </DropdownMenuItem>
        {withCreate && onCreateAgent && (
          <DropdownMenuItem onClick={onCreateAgent} className={MENU_ITEM}>
            <Plus className="size-3.5 text-muted-foreground" />
            {t("agentProfiles.sidebar.addTitle", "إضافة وكيل ذكي")}
          </DropdownMenuItem>
        )}
        {canArchive && (
          <>
            <DropdownMenuSeparator className="my-1" />
            <DropdownMenuItem
              onClick={onArchive}
              className={cn(MENU_ITEM, "text-warning focus:bg-warning/10 focus:text-warning")}
            >
              <Archive className="size-3.5" />
              {t("agentProfiles.archive.title", "أرشفة الوكيل")}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={onDelete}
              className={cn(MENU_ITEM, "text-destructive focus:bg-destructive/10 focus:text-destructive")}
            >
              <Trash2 className="size-3.5" />
              {t("agentProfiles.delete.title", "حذف الوكيل نهائياً")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const statusToggle = (showLabel: boolean) => (
    <span className="flex shrink-0 items-center gap-1.5">
      <Switch
        checked={active}
        onCheckedChange={onToggleStatus}
        disabled={statusSaving}
        aria-label={
          active
            ? t("agentProfiles.header.turnOff", "إيقاف الوكيل")
            : t("agentProfiles.header.turnOn", "تشغيل الوكيل")
        }
      />
      {statusSaving ? (
        <Loader2 className="size-3 animate-spin text-muted-foreground" />
      ) : (
        showLabel && (
          <span
            className={cn(
              "text-[11px] font-semibold",
              active ? "text-success" : "text-muted-foreground",
            )}
          >
            {statusLabel}
          </span>
        )
      )}
    </span>
  );

  /* ── Compact identity block (avatar + name + category/status) ── */
  const identityCompact = (withChevron: boolean) => (
    <>
      <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-border/70 bg-primary/10 text-[11px] font-bold text-primary">
        {initialsOf(draftName)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1">
          <span className="truncate text-[13px] font-bold text-foreground">
            {draftName}
          </span>
          {withChevron && (
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-y-0.5" />
          )}
        </span>
        <span className="mt-0.5 flex items-center gap-1 text-[10.5px] text-muted-foreground">
          <span className="truncate">{getAgentCategoryLabel(agentCategory)}</span>
          <span className="inline-block size-1 shrink-0 rounded-full bg-border" />
          <span className="shrink-0">{statusLabel}</span>
          {openModeChip}
        </span>
      </span>
    </>
  );
  return (
    <div className="shrink-0 border-b border-border/70 bg-card">
      {/* ── Compact (< xl): identity, live status, overflow — one row ── */}
      <div className="flex items-center gap-2 px-3 py-2 xl:hidden">
        {onOpenDrawer ? (
          <button
            type="button"
            onClick={onOpenDrawer}
            className="group flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1 py-0.5 text-start transition-transform active:scale-[0.99]"
            aria-label={t("agentProfiles.sidebar.title", "فريق الايجنت")}
          >
            {identityCompact(true)}
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2 px-1 py-0.5">
            {identityCompact(false)}
          </div>
        )}

        {statusToggle(false)}
        {actionsMenu(true)}
      </div>

      {/* ── Desktop: identity, live status, actions — a single 60px band ── */}
      <div className="hidden items-center gap-3 px-5 py-2.5 xl:flex">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-border/70 bg-primary/10 text-xs font-bold text-primary">
            {initialsOf(draftName)}
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              {/* The name is edited in the identity form below — the header mirrors it live. */}
              <h2 className="truncate text-[15px] font-bold leading-tight text-foreground">
                {draftName}
              </h2>

              {statusToggle(true)}
              {openModeChip}

              {subscription && (
                <span
                  className={cn(
                    "inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium",
                    subscription.status === "SUSPENDED"
                      ? "bg-destructive/10 text-destructive"
                      : "bg-primary/10 text-primary",
                  )}
                  title={t("agentProfiles.header.subscription", "اشتراك الوكيل")}
                >
                  <CreditCard className="size-3 stroke-[1.5]" />
                  <span>
                    {subscription.status === "SUSPENDED"
                      ? t("agentProfiles.header.subSuspended", "موقوف لنقص الرصيد")
                      : t("agentProfiles.header.subPro", "اشتراك Pro")}
                  </span>
                  {subscription.nextBillingAt && subscription.status === "ACTIVE" && (
                    <span className="font-mono tabular-nums opacity-80">
                      · {new Date(subscription.nextBillingAt).toLocaleDateString("en-CA")}
                    </span>
                  )}
                </span>
              )}
            </div>

            <div className="mt-1 flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
              <span className="truncate">{roleLabel}</span>
              {showCategory && (
                <>
                  <span className="size-0.5 shrink-0 rounded-full bg-muted-foreground/40" />
                  <span className="shrink-0">{categoryLabel}</span>
                </>
              )}
              {channels.length > 0 && (
                <>
                  <span
                    className="size-0.5 shrink-0 rounded-full bg-muted-foreground/40"
                    aria-hidden="true"
                  />
                  <span className="flex min-w-0 items-center gap-1 overflow-hidden">
                    {channels.map((ch) => (
                      <span
                        key={ch}
                        title={String(ch)}
                        className="whitespace-nowrap rounded bg-muted/70 px-1.5 py-px text-[10.5px] font-medium text-muted-foreground"
                      >
                        {t(`agentProfiles.channel.${String(ch).toLowerCase()}`, getAgentChannelLabel(ch))}
                      </span>
                    ))}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {editing ? (
            <>
              <Button
                size="sm"
                className="h-8 text-xs px-2.5"
                onClick={onSave}
                disabled={profileSaving || !hasUnsavedChanges}
              >
                {profileSaving ? (
                  <Loader2 className="size-3.5 animate-spin ms-1" />
                ) : (
                  <Save className="size-3.5 ms-1" />
                )}
                <span>
                  {profileSaving
                    ? t("agentProfiles.header.saving", "جارٍ الحفظ...")
                    : t("agentProfiles.header.save", "حفظ")}
                </span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-8 text-xs px-2"
                onClick={onDiscard}
                disabled={profileSaving}
              >
                <X className="size-3.5 ms-1" />
                <span>{t("agentProfiles.header.discard", "تراجع")}</span>
              </Button>
            </>
          ) : (
            canEdit && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs px-2.5"
                onClick={() => setEditing(true)}
              >
                <PenLine className="size-3.5 ms-1" />
                <span>{t("agentProfiles.settings.edit", "تعديل")}</span>
              </Button>
            )
          )}

          <Button
            variant="ghost"
            size="icon"
            className="size-8 text-muted-foreground hover:text-foreground"
            onClick={onRefresh}
            disabled={refreshLoading}
            aria-label={t("agentProfiles.header.refresh", "تحديث")}
            title={t("agentProfiles.header.refresh", "تحديث")}
          >
            <RefreshCw className={cn("size-3.5", refreshLoading && "animate-spin")} />
          </Button>

          {actionsMenu(false)}
        </div>
      </div>
    </div>
  );
}
