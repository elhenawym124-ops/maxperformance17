import React from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Save,
  X,
  RefreshCw,
  Trash2,
  Archive,
  Copy,
  Loader2,
  GitFork,
  Menu,
  Plus,
  CreditCard,
  MoreHorizontal,
  Store,
  Settings2,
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
import { initialsOf } from "./AgentTeamList";

const MENU_ITEM =
  "gap-2 rounded-md px-2 py-1.5 text-xs font-medium focus:bg-muted focus:text-foreground";

interface AgentProfileHeaderProps {
  agentRole: string;
  agentCategory?: string;
  agentStatus: string;
  /** "open" means write tools execute without asking (set in the tools section). */
  approvalMode?: string;
  channels: string[];
  subscription?: {
    id: string;
    monthlyPrice: number;
    currency?: string;
    status: string;
    nextBillingAt?: string;
  } | null;
  editing: boolean;
  hasUnsavedChanges: boolean;
  statusSaving: boolean;
  profileSaving: boolean;
  onToggleStatus: (nextActive: boolean) => void;
  onSave: () => void;
  onDiscard: () => void;
  onDelete: () => void;
  onArchive?: () => void;
  /** Offered to someone with another company to copy the agent to. */
  onCopy?: () => void;
  onRefresh: () => void;
  refreshLoading: boolean;
  onOpenDrawer?: () => void;
  onCreateAgent?: () => void;
  /** The agent switcher: the open agent's name doubles as the way to change it. */
  switcher: React.ReactNode;
  /** Phone: the drawer button already opens the team, so its label is plain text (no button in a button). */
  name: string;
  settingsOpen: boolean;
  onToggleSettings: () => void;
  /** A newer template exists: marked on the settings button until it is applied. */
  updateAvailable?: boolean;
  /** Section-specific icon buttons, placed before settings. */
  children?: React.ReactNode;
}

export default function AgentProfileHeader({
  agentRole,
  agentCategory,
  agentStatus,
  approvalMode,
  channels,
  subscription = null,
  editing,
  hasUnsavedChanges,
  statusSaving,
  profileSaving,
  onToggleStatus,
  onSave,
  onDiscard,
  onDelete,
  onArchive,
  onCopy,
  onRefresh,
  refreshLoading,
  onOpenDrawer,
  onCreateAgent,
  switcher,
  name,
  settingsOpen,
  onToggleSettings,
  updateAvailable = false,
  children,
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
  const settingsLabel = t("agentProfiles.settings.title", "الإعدادات");
  const openModeChip = isOpenMode ? (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-warning/30 bg-warning/10 px-1.5 py-0.5 text-[10.5px] font-semibold text-warning"
      title={t(
        "agentProfiles.header.openModeHint",
        "أدوات الكتابة تتنفذ فورًا، ما عدا الدفع والاسترجاع والإلغاء وتعديل الوكيل",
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
        {onCopy && (
          <DropdownMenuItem onClick={onCopy} className={MENU_ITEM}>
            <Copy className="size-3.5 text-muted-foreground" />
            {t("agentProfiles.copy.title", "نسخ لشركة أخرى")}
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

  const updateDot = updateAvailable && (
    <span
      aria-hidden="true"
      className="absolute end-1.5 top-1.5 size-1.5 rounded-full bg-warning"
    />
  );
  const openMenuLabel = t("agentProfiles.header.openMenu", "فتح القائمة");

  return (
    <div className="shrink-0 border-b border-border/70">
      {/* ── Phone / tablet: drawer button, identity, live status, settings, overflow ── */}
      <div className="flex h-12 items-center gap-1.5 px-2 lg:hidden">
        <button
          type="button"
          onClick={onOpenDrawer}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg px-1.5 py-1 text-start transition-transform active:scale-[0.99]"
          aria-label={openMenuLabel}
        >
          <Menu className="size-5 shrink-0 text-muted-foreground stroke-[1.5]" />
          <span className="grid size-7 shrink-0 place-items-center rounded-md bg-primary/10 text-[11px] font-bold text-primary">
            {initialsOf(name)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-semibold text-foreground" dir="auto">
              {name}
            </span>
            <span className="flex items-center gap-1 text-[10.5px] text-muted-foreground">
              <span className="shrink-0">{statusLabel}</span>
              {openModeChip}
            </span>
          </span>
        </button>
        {statusToggle(false)}
        {children}
        <Button
          variant="ghost"
          size="icon"
          aria-pressed={settingsOpen}
          aria-label={settingsLabel}
          title={settingsLabel}
          onClick={onToggleSettings}
          className="relative size-8 shrink-0 text-muted-foreground hover:text-foreground data-[aria-pressed=true]:bg-muted data-[aria-pressed=true]:text-foreground"
        >
          <Settings2 className="size-4" />
          {updateDot}
        </Button>
        {actionsMenu(true)}
      </div>

      {/* ── Desktop: one thin line ── */}
      <div className="hidden h-12 items-center gap-2.5 px-4 lg:flex">
        {switcher}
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

        <span className="hidden min-w-0 flex-1 truncate text-[11.5px] text-muted-foreground xl:block">
          {[
            roleLabel,
            showCategory ? categoryLabel : "",
            channels
              .map((ch) => t(`agentProfiles.channel.${String(ch).toLowerCase()}`, getAgentChannelLabel(ch)))
              .join("، "),
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>

        <div className="ms-auto flex shrink-0 items-center gap-1">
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
          ) : null}

          {children}

          <Button
            variant="ghost"
            size="sm"
            aria-pressed={settingsOpen}
            onClick={onToggleSettings}
            className={cn(
              "relative h-8 gap-1.5 px-2.5 text-xs",
              settingsOpen ? "bg-muted text-foreground hover:bg-muted" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Settings2 className="size-3.5" />
            <span>{settingsLabel}</span>
            {updateDot}
          </Button>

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
