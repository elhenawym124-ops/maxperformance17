import React, { useState } from "react";
import { Database, Loader2, Search, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CompanySummary, MetafieldRow } from "./types";

interface MetafieldsPanelProps {
  companies: CompanySummary[];
  metafields: MetafieldRow[];
  loading: boolean;
  companyId: string;
  onCompanyChange: (id: string) => void;
  ownerType: string;
  onOwnerTypeChange: (type: string) => void;
  search: string;
  onSearchChange: (q: string) => void;
  onDeleteMetafield: (row: MetafieldRow) => Promise<void>;
}

const formatDate = (iso?: string | null) => {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("ar-EG", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return iso;
  }
};

export const MetafieldsPanel: React.FC<MetafieldsPanelProps> = ({
  companies,
  metafields,
  loading,
  companyId,
  onCompanyChange,
  ownerType,
  onOwnerTypeChange,
  search,
  onSearchChange,
  onDeleteMetafield,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleDelete = async (row: MetafieldRow) => {
    setBusyId(row.id);
    try {
      await onDeleteMetafield(row);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Database className="h-4 w-4 text-primary" />
          <span>حقول Metafields المخصصة عبر المتاجر</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="بحث بالمفتاح أو Namespace أو القيمة..."
              className="h-9 w-60 pr-8 text-xs"
            />
          </div>

          <select
            value={companyId}
            onChange={(e) => onCompanyChange(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
          >
            <option value="">كل الشركات</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={ownerType}
            onChange={(e) => onOwnerTypeChange(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
          >
            <option value="">كل الموارد</option>
            <option value="PRODUCT">منتجات (PRODUCT)</option>
            <option value="ORDER">طلبات (ORDER)</option>
            <option value="CUSTOMER">عملاء (CUSTOMER)</option>
          </select>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : (
          <table className="w-full text-right text-xs">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5 font-medium">الشركة</th>
                <th className="px-3 py-2.5 font-medium">المورد (Owner)</th>
                <th className="px-3 py-2.5 font-medium">Namespace / Key</th>
                <th className="px-3 py-2.5 font-medium">النوع والقيمة</th>
                <th className="px-3 py-2.5 font-medium">التحديث</th>
                <th className="px-3 py-2.5 font-medium">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {metafields.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                    لا توجد حقول Metafields مسجلة مطابقة للفلاتر
                  </td>
                </tr>
              ) : (
                metafields.map((row) => (
                  <tr key={row.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2.5 font-medium text-foreground">
                      {row.companyName}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge variant="outline">{row.ownerType}</Badge>
                      <div className="mt-1 font-mono text-[10px] text-muted-foreground">
                        {row.ownerId}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px]">
                      <span className="text-muted-foreground">{row.namespace}.</span>
                      <span className="font-semibold text-foreground">{row.key}</span>
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge variant="secondary" className="mb-1 text-[10px]">
                        {row.type}
                      </Badge>
                      <div className="max-w-xs truncate font-mono text-[11px] text-muted-foreground">
                        {row.valuePreview || "—"}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      {formatDate(row.updatedAt)}
                    </td>
                    <td className="px-3 py-2.5">
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={busyId === row.id}
                        onClick={() => handleDelete(row)}
                        className="gap-1 text-[11px]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        حذف
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};
