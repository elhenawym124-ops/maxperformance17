import React, { useState } from "react";
import { ChevronLeft, ChevronRight, Plus, Search, Users } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { AgencyClientCard } from "./AgencyClientCard";
import { AgencyClient } from "./types";
import {
  AgencyEmptyState,
  AgencyFilterBar,
  AgencyList,
  AgencySurface,
  AgencySurfaceHeader,
} from "./ui/AgencySurface";

interface AgencyClientsTabProps {
  searchTerm: string;
  onSearchChange: (val: string) => void;
  statusFilter: string;
  onStatusFilterChange: (val: string) => void;
  onOpenNewClient: () => void;
  filteredClients: AgencyClient[];
  paginatedClients: AgencyClient[];
  clientPage: number;
  totalClientPages: number;
  onPageChange: (page: number) => void;
  currency: string;
  selectedMonth: string;
  onOpenPerfModal: (client: AgencyClient) => void;
  onOpenExtraModal: (client: AgencyClient) => void;
  onOpenFormalInvoiceFromClient: (client: AgencyClient) => void;
  onOpenEditClient: (client: AgencyClient) => void;
  onDeleteClient: (id: string, name: string) => void;
  onMetaSynced: () => void;
  onNavigateToMetaAds: (adAccountId: string) => void;
}

export const AgencyClientsTab: React.FC<AgencyClientsTabProps> = ({
  searchTerm,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  onOpenNewClient,
  filteredClients,
  paginatedClients,
  clientPage,
  totalClientPages,
  onPageChange,
  currency,
  selectedMonth,
  onOpenPerfModal,
  onOpenExtraModal,
  onOpenFormalInvoiceFromClient,
  onOpenEditClient,
  onDeleteClient,
  onMetaSynced,
  onNavigateToMetaAds,
}) => {
  const [expanded, setExpanded] = useState<string | null>(null);

  return (
    <AgencySurface aria-label="عملاء الوكالة">
      <AgencySurfaceHeader
        icon={<Users className="size-4" />}
        title="العملاء"
        count={filteredClients.length}
        actions={
          <Button
            size="sm"
            onClick={onOpenNewClient}
            className="h-9 text-xs font-black active:scale-[0.97]"
          >
            <Plus className="size-4 ms-1" />
            عميل جديد
          </Button>
        }
      >
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 px-3.5 sm:px-5 py-2.5 border-b border-border/60">
          <div className="relative w-full sm:max-w-[280px]">
            <Search className="absolute end-2.5 top-2.5 size-4 text-muted-foreground" aria-hidden="true" />
            <Input
              placeholder="البحث بالاسم أو الحساب الإعلاني..."
              aria-label="بحث في العملاء"
              className="h-9 pe-8 text-xs"
              value={searchTerm}
              onChange={(event) => onSearchChange(event.target.value)}
            />
          </div>
          <AgencyFilterBar
            aria-label="تصفية العملاء بالحالة"
            value={statusFilter}
            onChange={onStatusFilterChange}
            variant="inline"
            options={[
              { value: "all", label: "الكل" },
              { value: "active", label: "نشط" },
              { value: "paused", label: "متوقف" },
              { value: "lead", label: "محتمل" },
              { value: "completed", label: "مكتمل" },
            ]}
          />
        </div>
      </AgencySurfaceHeader>

      {paginatedClients.length === 0 ? (
        <AgencyEmptyState
          icon={<Users className="size-9" />}
          title={
            searchTerm || statusFilter !== "all"
              ? "لا يوجد عملاء مطابقون للبحث أو التصفية"
              : "لا يوجد عملاء بعد"
          }
          action={
            searchTerm || statusFilter !== "all" ? (
              <Button
                variant="outline"
                onClick={() => {
                  onSearchChange("");
                  onStatusFilterChange("all");
                }}
                className="h-10 text-xs font-bold"
              >
                مسح التصفية
              </Button>
            ) : (
              <Button onClick={onOpenNewClient} className="h-10 text-xs font-black">
                <Plus className="size-4 ms-1" />
                إضافة أول عميل
              </Button>
            )
          }
        />
      ) : (
        <AgencyList>
          {paginatedClients.map((client) => (
            <AgencyClientCard
              key={client.id}
              client={client}
              currency={currency}
              selectedMonth={selectedMonth}
              expanded={expanded === client.id}
              onToggle={() => setExpanded((current) => (current === client.id ? null : client.id))}
              onOpenPerfModal={onOpenPerfModal}
              onOpenExtraModal={onOpenExtraModal}
              onOpenFormalInvoiceFromClient={onOpenFormalInvoiceFromClient}
              onOpenEditClient={onOpenEditClient}
              onDeleteClient={onDeleteClient}
              onMetaSynced={onMetaSynced}
              onNavigateToMetaAds={onNavigateToMetaAds}
            />
          ))}
        </AgencyList>
      )}

      {totalClientPages > 1 && (
        <div className="flex items-center justify-between gap-2 px-3.5 sm:px-5 py-2.5 border-t border-border/60">
          <Button
            variant="ghost"
            size="sm"
            disabled={clientPage <= 1}
            onClick={() => onPageChange(Math.max(1, clientPage - 1))}
            className="h-9 text-xs font-bold gap-1"
          >
            <ChevronRight className="size-4" />
            السابق
          </Button>
          <span className="text-[11px] font-bold text-muted-foreground font-mono tabular-nums">
            {clientPage} / {totalClientPages}
          </span>
          <Button
            variant="ghost"
            size="sm"
            disabled={clientPage >= totalClientPages}
            onClick={() => onPageChange(Math.min(totalClientPages, clientPage + 1))}
            className="h-9 text-xs font-bold gap-1"
          >
            التالي
            <ChevronLeft className="size-4" />
          </Button>
        </div>
      )}
    </AgencySurface>
  );
};
