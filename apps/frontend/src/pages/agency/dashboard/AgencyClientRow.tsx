import React from "react";
import { Link } from "react-router-dom";
import {
  Archive,
  ChevronDown,
  Edit2,
  FileSpreadsheet,
  Megaphone,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Printer,
  RefreshCw,
  Upload,
} from "lucide-react";
import { Button } from "../../../components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "../../../components/ui/dropdown-menu";
import { AgencyClient, PRICING_MODEL_LABELS } from "./types";
import { formatNumber, formatSyncAge } from "./money";
import { useAgencyMetaSync } from "./useAgencyMetaSync";

interface AgencyClientRowProps {
  client: AgencyClient;
  currency: string;
  fee: number;
  budgetWarningPercent?: number;
  budgetCriticalPercent?: number;
  onOpenPerfModal: (client: AgencyClient) => void;
  onOpenExtraModal: (client: AgencyClient) => void;
  onOpenFormalInvoiceFromClient: (client: AgencyClient) => void;
  onOpenEditClient: (client: AgencyClient) => void;
  onDeleteClient: (id: string, name: string) => void;
  onNavigateToMetaAds: (adAccountId: string) => void;
  onMetaSynced: () => void;
  expanded: boolean;
  onToggleExpand: (client: AgencyClient) => void;
}

const STATUS_META: Record<string, { label: string; dot: string; tone: string }> = {
  active: { label: "نشط", dot: "bg-success", tone: "text-foreground/80" },
  lead: { label: "محتمل", dot: "bg-primary", tone: "text-foreground/80" },
  paused: { label: "متوقف", dot: "bg-warning", tone: "text-foreground/80" },
  completed: { label: "مكتمل", dot: "bg-muted-foreground", tone: "text-muted-foreground" },
};

const SOURCE_LABEL: Record<string, string> = {
  META: "أرقام ميتا",
  CSV: "ملف CSV",
  MANUAL: "إدخال يدوي",
};

export function Money({
  value,
  currency,
  className = "",
  currencyClassName = "text-[12px] font-normal text-muted-foreground",
}: {
  value: number;
  currency: string;
  className?: string;
  currencyClassName?: string;
}) {
  return (
    <span className={`whitespace-nowrap ${className}`}>
      <span dir="ltr" className="tabular-nums">
        {formatNumber(value)}
      </span>
      <span className={`ms-1 ${currencyClassName}`}>{currency}</span>
    </span>
  );
}

export const AgencyClientRow: React.FC<AgencyClientRowProps> = ({
  client,
  currency,
  fee,
  budgetWarningPercent = 85,
  budgetCriticalPercent = 100,
  onOpenPerfModal,
  onOpenExtraModal,
  onOpenFormalInvoiceFromClient,
  onOpenEditClient,
  onDeleteClient,
  onNavigateToMetaAds,
  onMetaSynced,
  expanded,
  onToggleExpand,
}) => {
  const { syncing, uploading, isLinked, syncNow, importCsv, fileInputRef } = useAgencyMetaSync(
    client.id,
    client.adAccountId,
    onMetaSynced,
  );
  const budget = Number(client.monthlyBudget) || 0;
  const spend = Number(client.currentSpend) || 0;
  const pacingPct = budget > 0 ? Math.round((spend / budget) * 100) : 0;
  const overBudget = budget > 0 && spend > budget;
  const criticalBudget = budget > 0 && pacingPct >= budgetCriticalPercent;
  const nearBudget = budget > 0 && !criticalBudget && pacingPct >= budgetWarningPercent;

  const status = STATUS_META[client.status] || {
    label: client.status || "—",
    dot: "bg-muted-foreground",
    tone: "text-muted-foreground",
  };
  const model = PRICING_MODEL_LABELS[client.pricingModel]?.label || "—";
  const source = SOURCE_LABEL[String(client.dataSource || "MANUAL").toUpperCase()] || "إدخال يدوي";

  const barTone = overBudget || criticalBudget
    ? "bg-destructive"
    : nearBudget
      ? "bg-warning"
      : client.status === "paused" || client.status === "completed"
        ? "bg-muted-foreground/50"
        : "bg-primary";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-2.5 md:h-[60px] md:grid-cols-[minmax(0,1.5fr)_minmax(0,1.1fr)_124px_150px] xl:grid-cols-[minmax(0,1.6fr)_92px_minmax(0,1.15fr)_128px_88px_150px] md:items-center md:px-4 md:py-0 hover:bg-card transition-colors">
      {/* العميل */}
      <div className="col-span-2 flex items-start justify-between gap-3 min-w-0 md:col-span-1 md:block">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleExpand(client)}
              aria-expanded={expanded}
              aria-label={`تفاصيل ${client.name}`}
              className="shrink-0 rounded p-0.5 text-muted-foreground hover:text-foreground"
            >
              <ChevronDown className={`size-3.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
            </button>
            <Link
              to={`/agency/clients/${client.id}`}
              className={`min-w-0 truncate text-[14px] font-bold hover:underline ${
                client.status === "completed" ? "text-foreground/60" : "text-foreground"
              }`}
            >
              {client.name}
            </Link>
            <span className={`flex items-center gap-1 text-[12px] xl:hidden ${status.tone}`}>
              <span className={`size-1.5 shrink-0 rounded-full ${status.dot}`} />
              {status.label}
            </span>
          </div>
          <p className="truncate text-[12px] text-muted-foreground">
            {client.contactPerson || "بدون مسؤول"} · {source}
          </p>
        </div>
        {fee > 0 ? (
          <Money
            value={fee}
            currency={currency}
            className="shrink-0 text-[15px] font-bold md:hidden"
          />
        ) : (
          <span className="shrink-0 text-[14px] text-muted-foreground md:hidden">—</span>
        )}
      </div>

      {/* الحالة — عمود مستقل على الديسكتوب فقط */}
      <div className={`hidden items-center gap-1.5 text-[12px] xl:flex ${status.tone}`}>
        <span className={`size-1.5 shrink-0 rounded-full ${status.dot}`} />
        <span>{status.label}</span>
      </div>

      {/* الإنفاق / الميزانية */}
      <div className="min-w-0 space-y-1">
        {budget > 0 ? (
          <>
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span dir="ltr" className="whitespace-nowrap tabular-nums">
                <span className="text-foreground/85">{formatNumber(spend)}</span>
                <span className="mx-1 text-muted-foreground/70">/</span>
                <span className="text-muted-foreground">{formatNumber(budget)}</span>
              </span>
              <span
                dir="ltr"
                className={`tabular-nums font-semibold ${
                  overBudget || criticalBudget
                    ? "text-destructive"
                    : nearBudget
                      ? "text-warning"
                      : "text-muted-foreground"
                }`}
              >
                {pacingPct}%
              </span>
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full ${barTone}`}
                style={{ width: `${Math.min(pacingPct, 100)}%` }}
              />
            </div>
          </>
        ) : (
          <p className="text-[12px] text-muted-foreground">بدون ميزانية محددة</p>
        )}
      </div>

      {/* أجرة الشهر */}
      <div className="hidden md:block">
        {fee > 0 ? (
          <Money value={fee} currency={currency} className="text-[15px] font-bold text-foreground" />
        ) : (
          <span className="text-[14px] text-muted-foreground">—</span>
        )}
      </div>

      {/* آخر سحب */}
      <p className="hidden text-[12px] text-muted-foreground xl:block">
        {formatSyncAge(client.lastSyncedAt)}
      </p>

      {/* الأفعال */}
      <div className="col-span-1 flex items-center justify-end gap-1">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="hidden h-8 px-2 text-[12px] font-bold text-primary hover:bg-primary/10 md:inline-flex"
          onClick={() => onOpenPerfModal(client)}
        >
          <FileSpreadsheet className="me-1 size-3.5" />
          تسجيل الأداء
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-10 rounded-lg text-muted-foreground hover:bg-muted md:size-8"
              aria-label={`خيارات ${client.name}`}
            >
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <div className="px-2 py-1.5 text-[12px] text-muted-foreground">{model}</div>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onOpenPerfModal(client)}>
              <FileSpreadsheet className="me-2 size-3.5" />
              تسجيل الأداء
            </DropdownMenuItem>
            <DropdownMenuItem disabled={syncing || !isLinked} onClick={() => syncNow()}>
              <RefreshCw className={`me-2 size-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "جاري السحب..." : "سحب من ميتا"}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={uploading} onClick={() => fileInputRef.current?.click()}>
              <Upload className="me-2 size-3.5" />
              {uploading ? "جاري الاستيراد..." : "استيراد CSV"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onOpenExtraModal(client)}>
              <Plus className="me-2 size-3.5" />
              بند إضافي / نفقة
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onOpenFormalInvoiceFromClient(client)}>
              <Printer className="me-2 size-3.5" />
              معاينة الفاتورة
            </DropdownMenuItem>
            {client.phone ? (
              <DropdownMenuItem
                onClick={() =>
                  window.open(`https://wa.me/${client.phone?.replace(/[^0-9]/g, "")}`, "_blank")
                }
              >
                <MessageCircle className="me-2 size-3.5" />
                واتساب
              </DropdownMenuItem>
            ) : null}
            {client.adAccountId ? (
              <DropdownMenuItem onClick={() => onNavigateToMetaAds(client.adAccountId!)}>
                <Megaphone className="me-2 size-3.5" />
                ميتا ادز
              </DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => onOpenEditClient(client)}>
              <Edit2 className="me-2 size-3.5" />
              تعديل العميل
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-destructive"
              onClick={() => onDeleteClient(client.id, client.name)}
            >
              <Archive className="me-2 size-3.5" />
              أرشفة العميل
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={importCsv}
        />
      </div>
    </div>
  );
};
