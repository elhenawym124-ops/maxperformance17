import React, { useMemo } from "react";
import { ChevronLeft, ChevronRight, Plus, Search, Users } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { AgencyClientRow, Money } from "./AgencyClientRow";
import { AgencyClientDetail } from "./AgencyClientDetail";
import { AgencyPartnershipsSection } from "./AgencyPartnershipsSection";
import { calculateClientStatement } from "./invoiceCalculations";
import { AgencyClient } from "./types";

interface AgencyClientsTabProps {
  searchTerm: string;
  onSearchChange: (val: string) => void;
  onOpenNewClient: () => void;
  filteredClients: AgencyClient[];
  paginatedClients: AgencyClient[];
  clientPage: number;
  totalClientPages: number;
  onPageChange: (page: number) => void;
  currency: string;
  selectedMonth: string;
  budgetWarningPercent?: number;
  budgetCriticalPercent?: number;
  feeByClient: Record<string, number>;
  onOpenPerfModal: (client: AgencyClient) => void;
  onOpenExtraModal: (client: AgencyClient) => void;
  onOpenFormalInvoiceFromClient: (client: AgencyClient) => void;
  onOpenEditClient: (client: AgencyClient) => void;
  onDeleteClient: (id: string, name: string) => void;
  onMetaSynced: () => void;
  onNavigateToMetaAds: (adAccountId: string) => void;
  onlyMine?: boolean;
  onToggleOnlyMine?: () => void;
}

export const AgencyClientsTab: React.FC<AgencyClientsTabProps> = ({
  searchTerm,
  onSearchChange,
  onOpenNewClient,
  filteredClients,
  paginatedClients,
  clientPage,
  totalClientPages,
  onPageChange,
  currency,
  selectedMonth,
  budgetWarningPercent = 85,
  budgetCriticalPercent = 100,
  feeByClient,
  onOpenPerfModal,
  onOpenExtraModal,
  onOpenFormalInvoiceFromClient,
  onOpenEditClient,
  onDeleteClient,
  onMetaSynced,
  onNavigateToMetaAds,
  onlyMine = false,
  onToggleOnlyMine,
}) => {
  const [expandedId, setExpandedId] = React.useState<string | null>(null);
  const toggleExpand = React.useCallback((client: AgencyClient) => {
    setExpandedId((current) => (current === client.id ? null : client.id));
  }, []);

  const monthTotal = useMemo(
    () => filteredClients.reduce((sum, c) => sum + (feeByClient[c.id] || 0), 0),
    [filteredClients, feeByClient],
  );

  return (
    <div className="space-y-3">
      {/* Toolbar */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="البحث بالاسم أو الحساب الإعلاني..."
            className="h-10 pe-9 text-base sm:h-9 sm:text-[13px]"
            value={searchTerm}
            onChange={(e) => onSearchChange(e.target.value)}
          />
        </div>
        <p className="hidden text-[12px] text-muted-foreground sm:block">
          {filteredClients.length} عميل
        </p>
      </div>

      {onToggleOnlyMine && (
        <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <button
            type="button"
            onClick={onToggleOnlyMine}
            className={`whitespace-nowrap rounded-full border px-2.5 py-1 text-[12px] font-semibold transition-colors ${
              onlyMine
                ? "border-primary/40 bg-primary/10 text-primary"
                : "border-border/70 text-muted-foreground hover:text-foreground"
            }`}
          >
            عملائي فقط
          </button>
        </div>
      )}

      {filteredClients.length === 0 ? (
        <div className="space-y-3 rounded-xl border border-dashed border-border/70 bg-card px-4 py-12 text-center">
          <Users className="mx-auto size-8 text-muted-foreground/50" />
          <div className="space-y-1">
            <h3 className="text-[14px] font-bold text-foreground">
              {searchTerm ? "لا توجد نتائج مطابقة لبحثك" : "لا يوجد عملاء مضافون حتى الآن"}
            </h3>
            <p className="mx-auto max-w-sm text-[12px] text-muted-foreground">
              {searchTerm
                ? "جرب البحث باسم مختلف أو بحساب إعلاني آخر."
                : "ابدأ بإضافة أول عميل وحدد نموذج التسعير المعتمد."}
            </p>
          </div>
          {!searchTerm && (
            <Button type="button" onClick={onOpenNewClient} className="h-9 text-[12px] font-bold">
              <Plus className="me-1.5 size-4" />
              إضافة أول عميل للوكالة
            </Button>
          )}
        </div>
      ) : (
        <div>
          {/* Header — desktop only */}
          <div className="hidden grid-cols-[minmax(0,1.5fr)_minmax(0,1.1fr)_124px_150px] items-center gap-x-3 border-b border-border/70 px-4 py-2 text-[12px] font-semibold text-muted-foreground md:grid xl:grid-cols-[minmax(0,1.6fr)_92px_minmax(0,1.15fr)_128px_88px_150px]">
            <span>العميل</span>
            <span className="hidden xl:block">الحالة</span>
            <span>الإنفاق / الميزانية</span>
            <span>أجرة الشهر</span>
            <span className="hidden xl:block">آخر سحب</span>
            <span />
          </div>

          <div className="divide-y divide-border/70">
            {paginatedClients.map((client) => (
              <div key={client.id}>
                <AgencyClientRow
                  client={client}
                  currency={currency}
                  fee={feeByClient[client.id] || 0}
                  budgetWarningPercent={budgetWarningPercent}
                  budgetCriticalPercent={budgetCriticalPercent}
                  expanded={expandedId === client.id}
                  onToggleExpand={toggleExpand}
                  onOpenPerfModal={onOpenPerfModal}
                  onOpenExtraModal={onOpenExtraModal}
                  onOpenFormalInvoiceFromClient={onOpenFormalInvoiceFromClient}
                  onOpenEditClient={onOpenEditClient}
                  onDeleteClient={onDeleteClient}
                  onMetaSynced={onMetaSynced}
                  onNavigateToMetaAds={onNavigateToMetaAds}
                />
                {expandedId === client.id && (
                  <AgencyClientDetail
                    client={client}
                    statement={calculateClientStatement(client, selectedMonth, currency)}
                    currency={currency}
                    onOpenPerfModal={onOpenPerfModal}
                    onOpenExtraModal={onOpenExtraModal}
                    onOpenFormalInvoiceFromClient={onOpenFormalInvoiceFromClient}
                  />
                )}
              </div>
            ))}
          </div>

          {/* Footer totals */}
          <div className="flex items-center justify-between gap-3 border-t border-border/70 px-3 py-2.5 md:px-4">
            <span className="text-[12px] font-semibold text-muted-foreground">
              إجمالي أجرة الشهر · {filteredClients.length} عميل
            </span>
            <Money value={monthTotal} currency={currency} className="text-[14px] font-bold" />
          </div>
        </div>
      )}

      {totalClientPages > 1 && (
        <div className="flex items-center justify-between gap-2 border-t border-border/40 pt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={clientPage <= 1}
            onClick={() => onPageChange(Math.max(1, clientPage - 1))}
            className="h-9 px-3 text-[12px] font-bold"
          >
            <ChevronRight className="me-1 size-4" />
            السابق
          </Button>
          <span className="text-[12px] font-bold text-muted-foreground tabular-nums" dir="ltr">
            {clientPage} / {totalClientPages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={clientPage >= totalClientPages}
            onClick={() => onPageChange(Math.min(totalClientPages, clientPage + 1))}
            className="h-9 px-3 text-[12px] font-bold"
          >
            التالي
            <ChevronLeft className="ms-1 size-4" />
          </Button>
        </div>
      )}

      <AgencyPartnershipsSection onRefreshClients={onMetaSynced} />
    </div>
  );
};
