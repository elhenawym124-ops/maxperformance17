import React from "react";
import {
  ChevronDown,
  Edit2,
  FileSpreadsheet,
  Megaphone,
  MessageCircle,
  Plus,
  Printer,
  Trash2,
} from "lucide-react";
import { Button } from "../../../components/ui/button";
import AgencyMetaSyncControl from "../AgencyMetaSyncControl";
import { AgencyClient, PRICING_MODEL_LABELS } from "./types";
import { AgencyToneChip, Money, ROW, Tone } from "./ui/AgencySurface";

interface AgencyClientCardProps {
  client: AgencyClient;
  currency: string;
  selectedMonth: string;
  expanded: boolean;
  onToggle: () => void;
  onOpenPerfModal: (client: AgencyClient) => void;
  onOpenExtraModal: (client: AgencyClient) => void;
  onOpenFormalInvoiceFromClient: (client: AgencyClient) => void;
  onOpenEditClient: (client: AgencyClient) => void;
  onDeleteClient: (id: string, name: string) => void;
  onMetaSynced: () => void;
  onNavigateToMetaAds: (adAccountId: string) => void;
}

const STATUS: Record<string, { label: string; tone: Tone }> = {
  active: { label: "نشط", tone: "success" },
  lead: { label: "محتمل", tone: "primary" },
  paused: { label: "متوقف", tone: "warning" },
  completed: { label: "مكتمل", tone: "neutral" },
};

const Cell: React.FC<{ label: string; value: React.ReactNode; tone?: Tone }> = ({
  label,
  value,
  tone = "neutral",
}) => (
  <div className="min-w-0">
    <p className="text-[10px] font-bold text-muted-foreground">{label}</p>
    <p className="font-mono tabular-nums text-xs font-black truncate">
      <span className={tone === "neutral" ? "text-foreground" : tone === "success" ? "text-success" : tone === "warning" ? "text-warning" : tone === "primary" ? "text-primary" : "text-destructive"}>
        {value}
      </span>
    </p>
  </div>
);

export const AgencyClientCard: React.FC<AgencyClientCardProps> = ({
  client,
  currency,
  selectedMonth,
  expanded,
  onToggle,
  onOpenPerfModal,
  onOpenExtraModal,
  onOpenFormalInvoiceFromClient,
  onOpenEditClient,
  onDeleteClient,
  onMetaSynced,
  onNavigateToMetaAds,
}) => {
  const budget = Number(client.monthlyBudget) || 0;
  const spend = Number(client.currentSpend) || 0;
  const sales = Number(client.monthlySales) || 0;
  const orders = Number(client.monthlyOrders) || 0;
  const roas = spend > 0 ? (sales / spend).toFixed(2) : null;
  const cpa = orders > 0 ? Math.round(spend / orders) : null;
  const aov = orders > 0 ? Math.round(sales / orders) : null;
  const pacingPct = budget > 0 ? Math.round((spend / budget) * 100) : 0;
  const model = PRICING_MODEL_LABELS[client.pricingModel] || PRICING_MODEL_LABELS.RETAINER;
  const status = STATUS[(client.status || "active").toLowerCase()] || {
    label: client.status,
    tone: "neutral" as Tone,
  };

  const feeLabel = (() => {
    switch (client.pricingModel) {
      case "PERCENT_SPEND":
        return `${client.pricingRate}% من الإنفاق`;
      case "PERCENT_SALES":
        return `${client.pricingRate}% من المبيعات`;
      case "FIXED_ORDER":
        return `${client.feePerOrder} ${currency} / طلب`;
      case "FIXED_ITEM":
        return `${client.feePerItem} ${currency} / قطعة`;
      case "HYBRID":
        return `${client.baseRetainer?.toLocaleString("en-US")} + ${
          client.hybridType === "PERCENT_SPEND"
            ? `${client.pricingRate}% إنفاق`
            : client.hybridType === "PERCENT_SALES"
              ? `${client.pricingRate}% مبيعات`
              : `${client.feePerOrder} / طلب`
        }`;
      default:
        return `${client.baseRetainer?.toLocaleString("en-US")} ${currency} / شهر`;
    }
  })();

  const dailyLogsThisMonth = Array.isArray(client.dailyLogs)
    ? client.dailyLogs.filter((log) => log.date?.startsWith(selectedMonth))
    : [];

  return (
    <li className={`${ROW} flex-col gap-0`}>
      <div className="flex items-center gap-3 w-full">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="flex-1 min-w-0 text-start space-y-1"
        >
          <span className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-black text-foreground truncate">{client.name}</span>
            <AgencyToneChip tone={status.tone}>{status.label}</AgencyToneChip>
            {client.isOffPlatform && (
              <span className="hidden sm:inline text-[10px] font-bold text-muted-foreground whitespace-nowrap">
                تتبع يدوي
              </span>
            )}
          </span>
          <span className="flex items-center gap-2 text-[11px] text-muted-foreground truncate">
            <span className="truncate">{model.label}</span>
            {client.contactPerson && (
              <>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span className="hidden sm:inline truncate">{client.contactPerson}</span>
              </>
            )}
            {dailyLogsThisMonth.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="whitespace-nowrap font-bold text-primary">متابعة يومية</span>
              </>
            )}
          </span>
          <span className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 w-full">
            {budget > 0 ? (
              <>
                <span className="w-full sm:flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                  <span
                    className={`block h-full rounded-full ${
                      pacingPct > 100 ? "bg-destructive" : pacingPct > 85 ? "bg-warning" : "bg-success"
                    }`}
                    style={{ width: `${Math.min(pacingPct, 100)}%` }}
                  />
                </span>
                <span className="text-[11px] font-mono tabular-nums text-muted-foreground whitespace-nowrap">
                  {spend.toLocaleString("en-US")} / {budget.toLocaleString("en-US")} {currency}
                </span>
              </>
            ) : (
              <span className="text-[11px] font-bold text-muted-foreground">بدون ميزانية إعلانية</span>
            )}
          </span>
        </button>

        <span
          className={`text-[11px] font-mono tabular-nums font-black shrink-0 ${
            budget <= 0
              ? "text-muted-foreground"
              : pacingPct > 100
                ? "text-destructive"
                : pacingPct > 85
                  ? "text-warning"
                  : "text-success"
          }`}
        >
          {budget > 0 ? `${pacingPct}%` : "—"}
        </span>

        <div className="flex items-center gap-0.5 shrink-0">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onOpenEditClient(client)}
            aria-label={`تعديل ${client.name}`}
            className="h-10 sm:h-8 w-10 sm:w-8 px-0"
          >
            <Edit2 className="size-4" />
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => onDeleteClient(client.id, client.name)}
            aria-label={`حذف ${client.name}`}
            className="h-10 sm:h-8 w-10 sm:w-8 px-0 text-destructive hover:text-destructive"
          >
            <Trash2 className="size-4" />
          </Button>
          <button
            type="button"
            onClick={onToggle}
            aria-label={expanded ? "إغلاق تفاصيل العميل" : "عرض تفاصيل العميل"}
            aria-expanded={expanded}
            className="inline-flex items-center justify-center size-10 sm:size-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60"
          >
            <ChevronDown className={`size-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
          </button>
        </div>
      </div>

      {expanded && (
        <div className="w-full mt-3 border-t border-border/50 divide-y divide-border/50 text-xs">
          <div className="py-2.5 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2">
            <Cell label="نموذج التسعير" value={feeLabel} tone="primary" />
            <Cell label="ROAS" value={roas ? `${roas}x` : "—"} tone={roas && Number(roas) >= 3 ? "success" : "neutral"} />
            <Cell label="CPA" value={cpa ? `${cpa} ${currency}` : "—"} />
            <Cell label="AOV" value={aov ? `${aov} ${currency}` : "—"} />
          </div>

          {sales > 0 && (
            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-[11px] font-bold text-muted-foreground">مبيعات الشهر</span>
              <Money value={sales} currency={currency} tone="success" />
            </div>
          )}

          {!client.isOffPlatform && (
            <div className="py-2.5">
              <AgencyMetaSyncControl
                clientId={client.id}
                adAccountId={client.adAccountId}
                dataSource={client.dataSource}
                lastSyncedAt={client.lastSyncedAt}
                onSynced={onMetaSynced}
              />
            </div>
          )}

          <div className="py-2.5 flex items-center gap-1.5 flex-wrap">
            <Button
              size="sm"
              variant="outline"
              onClick={() => onOpenPerfModal(client)}
              className="h-9 text-[11px] font-bold gap-1"
            >
              <FileSpreadsheet className="size-3.5 text-primary" />
              تسجيل الأداء
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => onOpenExtraModal(client)}
              className="h-9 text-[11px] font-bold gap-1"
            >
              <Plus className="size-3.5 text-success" />
              بند إضافي
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => onOpenFormalInvoiceFromClient(client)}
              className="h-9 text-[11px] font-bold gap-1"
            >
              <Printer className="size-3.5" />
              الفاتورة
            </Button>
            {client.phone && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() =>
                  window.open(`https://wa.me/${client.phone?.replace(/[^0-9]/g, "")}`, "_blank")
                }
                aria-label="واتساب"
                className="h-9 px-2 text-[11px] font-bold gap-1 text-success"
              >
                <MessageCircle className="size-3.5" />
                واتساب
              </Button>
            )}
            {client.adAccountId && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onNavigateToMetaAds(client.adAccountId!)}
                aria-label="فتح حساب إعلانات ميتا"
                className="h-9 px-2 text-[11px] font-bold gap-1 text-primary"
              >
                <Megaphone className="size-3.5" />
                ميتا ادز
              </Button>
            )}
          </div>
        </div>
      )}
    </li>
  );
};
