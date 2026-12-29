import { useReportCurrency } from "../../hooks/useReportCurrency";
import { useTranslation } from "react-i18next";
import React, { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { apiClient } from "../../services/apiClient";
import { MultiSelect, MultiSelectOption } from "../../components/ui/MultiSelect";
import {
  ArrowPathIcon,
  ArrowDownTrayIcon,
  FunnelIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronDownIcon,
  ChevronUpIcon,
} from "@heroicons/react/24/outline";
import { DateInput } from '../../components/ui/DateInput';

interface StatusRow {
  status: string;
  ordersCount: number;
  itemsCount: number;
  productsValue: number;
  shippingValue: number;
}

interface StatusSummaryData {
  rows: StatusRow[];
  totals: { ordersCount: number; itemsCount: number; productsValue: number; shippingValue: number };
}

interface OrderItem {
  id: string;
  productName: string | null;
  productColor: string | null;
  productSize: string | null;
  productSku: string | null;
  quantity: number;
  price: number;
  total: number;
  product?: { name: string; sku: string } | null;
}

interface OrderDetail {
  id: string;
  orderNumber: string;
  status: string;
  total: number;
  shipping: number;
  governorate: string | null;
  city: string | null;
  paymentMethod: string;
  sourceType: string | null;
  createdAt: string;
  customer?: { firstName: string; lastName: string; phone: string } | null;
  orderItems?: OrderItem[];
}

interface ItemDetail {
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  itemId: string;
  productName: string | null;
  productColor: string | null;
  productSize: string | null;
  productSku: string | null;
  quantity: number;
  price: number;
  total: number;
  createdAt: string;
}

interface GroupedVariation {
  productColor: string | null;
  productSize: string | null;
  productSku: string | null;
  quantity: number;
  total: number;
}

interface GroupedItem {
  productName: string | null;
  quantity: number;
  total: number;
  variations: GroupedVariation[];
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

type DatePreset = 'today' | 'last7' | 'last30' | 'thisMonth' | 'all' | 'custom';

const DATE_PRESETS: { key: DatePreset; label: string }[] = [
  { key: 'today', label: 'اليوم' },
  { key: 'last7', label: 'آخر 7 أيام' },
  { key: 'last30', label: 'آخر 30 يوم' },
  { key: 'thisMonth', label: 'هذا الشهر' },
  { key: 'all', label: 'كل الفترات' },
  { key: 'custom', label: 'تخصيص' },
];

const getDateRangeForPreset = (preset: DatePreset): { start: string; end: string } | null => {
  if (preset === 'all' || preset === 'custom') return null;
  const now = new Date();
  const end = now.toISOString().split('T')[0];
  let start: string;
  switch (preset) {
    case 'today':
      start = end;
      break;
    case 'last7':
      start = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      break;
    case 'last30':
      start = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      break;
    case 'thisMonth':
      start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
      break;
    default:
      return null;
  }
  return { start, end };
};

const StatusSummaryReport: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [statusOptions, setStatusOptions] = useState<MultiSelectOption[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [reportData, setReportData] = useState<StatusSummaryData | null>(null);
  const [datePreset, setDatePreset] = useState<DatePreset>('last30');
  const [dateRange, setDateRange] = useState({ start: '', end: '' });
  const [loading, setLoading] = useState(false);
  const [fetchingStatuses, setFetchingStatuses] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Inline drill-down state
  const [inlineExpanded, setInlineExpanded] = useState(false);
  const [inlineMode, setInlineMode] = useState<"orders" | "items">("orders");
  const [inlineOrders, setInlineOrders] = useState<OrderDetail[]>([]);
  const [inlineItems, setInlineItems] = useState<ItemDetail[]>([]);
  const [inlinePagination, setInlinePagination] = useState<Pagination>({ page: 1, limit: 50, total: 0, totalPages: 0 });
  const [inlineLoading, setInlineLoading] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);

  // Expanded rows
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [expandedOrders, setExpandedOrders] = useState<Set<string>>(new Set());

  useEffect(() => {
    const loadStatuses = async () => {
      setFetchingStatuses(true);
      try {
        const res = await apiClient.get("/analytics/statuses", { params: { statusType: "order,preparation" } });
        const statuses: { code: string; name: string }[] = res.data?.data || [];
        setStatusOptions(statuses.map((s) => ({ value: s.code, label: s.name })));
      } catch (err) {
        console.error("Failed to load statuses:", err);
      } finally {
        setFetchingStatuses(false);
      }
    };
    loadStatuses();
  }, []);

  const fetchReport = useCallback(async () => {
    if (selectedStatuses.length === 0) return;
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = { statuses: selectedStatuses.join(",") };
      if (datePreset !== 'all') {
        const range = datePreset === 'custom' ? dateRange : getDateRangeForPreset(datePreset);
        if (range) {
          if (range.start) params.startDate = range.start;
          if (range.end) params.endDate = range.end;
        }
      }
      const res = await apiClient.get("/analytics/status-summary", { params });
      setReportData(res.data?.data || null);
    } catch (err: any) {
      setError(err?.response?.data?.message || t('reports.k_1'));
      setReportData(null);
    } finally {
      setLoading(false);
    }
  }, [selectedStatuses, datePreset, dateRange]);

  const openDrillDown = async (mode: "orders" | "items", pageNum = 1) => {
    if (inlineExpanded && inlineMode === mode && pageNum === 1) {
      setInlineExpanded(false);
      return;
    }
    // Reset expanded rows when switching modes
    if (mode !== inlineMode) {
      setExpandedOrders(new Set());
      setExpandedGroups(new Set());
    }
    setInlineMode(mode);
    setInlineExpanded(true);
    setInlineLoading(true);
    setInlineError(null);
    try {
      const params: Record<string, string> = {
        statuses: selectedStatuses.join(","),
        page: String(pageNum),
        limit: mode === "items" ? "5000" : "50",
      };
      if (datePreset !== 'all') {
        const range = datePreset === 'custom' ? dateRange : getDateRangeForPreset(datePreset);
        if (range) {
          if (range.start) params.startDate = range.start;
          if (range.end) params.endDate = range.end;
        }
      }
      const res = await apiClient.get(`/analytics/status-summary/${mode}`, { params });
      const data = res.data?.data;
      if (mode === "orders") {
        setInlineOrders(data.orders || []);
      } else {
        setInlineItems(data.items || []);
      }
      setInlinePagination(data.pagination || { page: 1, limit: 50, total: 0, totalPages: 0 });
    } catch (err: any) {
      setInlineError(err?.response?.data?.message || t('reports.k_2'));
    } finally {
      setInlineLoading(false);
    }
  };

  const handleExportCSV = () => {
    if (!reportData) return;
    const headers = [t('reports.k_3'), t('reports.k_4'), t('reports.k_5'), t('reports.k_6'), t('reports.k_7')];
    const rows = reportData.rows.map((r) => [
      statusOptions.find((o) => o.value === r.status)?.label || r.status,
      r.ordersCount,
      r.itemsCount,
      r.productsValue,
      r.shippingValue,
    ]);
    const totalsRow = [t('reports.k_8'), reportData.totals.ordersCount, reportData.totals.itemsCount, reportData.totals.productsValue, reportData.totals.shippingValue];
    const csvContent = [headers.join(","), ...rows.map((r) => r.join(",")), totalsRow.join(",")].join("\n");
    const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `تقرير_الحالات_${new Date().toISOString().split("T")[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const { financialsHidden } = useReportCurrency();
  const formatEGP = (val: number) =>
    new Intl.NumberFormat("ar-EG", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(val) + t('reports.k_9');

  const formatNumber = (val: number) => new Intl.NumberFormat("ar-EG").format(val);

  const formatDate = (d: string) =>
    new Date(d).toLocaleDateString("ar-EG", { year: "numeric", month: "short", day: "numeric" });

  const groupedItems = useMemo(() => {
    const groups = new Map<string, GroupedItem>();
    for (const item of inlineItems) {
      const key = item.productName || t('reports.k_10');
      if (groups.has(key)) {
        const g = groups.get(key)!;
        g.quantity += item.quantity;
        g.total += item.total;
        
        const varKey = `${item.productColor || ""}|${item.productSize || ""}`;
        const existingVar = g.variations.find(v => `${v.productColor || ""}|${v.productSize || ""}` === varKey);
        
        if (existingVar) {
          existingVar.quantity += item.quantity;
          existingVar.total += item.total;
        } else {
          g.variations.push({
            productColor: item.productColor,
            productSize: item.productSize,
            productSku: item.productSku,
            quantity: item.quantity,
            total: item.total,
          });
        }
      } else {
        groups.set(key, {
          productName: item.productName || t('reports.k_10'),
          quantity: item.quantity,
          total: item.total,
          variations: [{
            productColor: item.productColor,
            productSize: item.productSize,
            productSku: item.productSku,
            quantity: item.quantity,
            total: item.total,
          }],
        });
      }
    }
    return Array.from(groups.values());
  }, [inlineItems]);

  const toggleGroup = (key: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleOrder = (orderId: string) => {
    setExpandedOrders((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  };

  const statusLabel = (code: string) =>
    statusOptions.find((o) => o.value === code.toUpperCase())?.label || code;

  return (
    <div className="flex h-full flex-col" dir="rtl">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-5">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{t('reports.k_11')}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">{t('reports.k_12')}</p>
        </div>
        {reportData && (
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-2 rounded-xl border border-border bg-white px-4 py-2 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-muted hover:text-foreground dark:border-border dark:bg-muted dark:text-muted-foreground dark:hover:bg-muted dark:hover:text-white"
          >
            <ArrowDownTrayIcon className="h-4 w-4" />
            {t('reports.k_49')}
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="px-6 pb-5">
        <div className="rounded-xl border border-border bg-white p-4 shadow-sm dark:border-border dark:bg-muted">
          <div className="flex flex-wrap items-end gap-4">
            <div className="min-w-0 flex-1">
              <label className="mb-1.5 block text-sm font-medium text-foreground dark:text-muted-foreground">{t('reports.k_13')}</label>
              {fetchingStatuses ? (
                <div className="flex h-10 items-center gap-2 text-sm text-muted-foreground">
                  <ArrowPathIcon className="h-4 w-4 animate-spin" />
                  {t('reports.k_50')}
                </div>
              ) : (
                <MultiSelect
                  options={statusOptions}
                  selected={selectedStatuses}
                  onChange={setSelectedStatuses}
                  placeholder={t('reports.k_14')}
                  searchPlaceholder={t('reports.k_15')}
                  emptyText={t('reports.k_16')}
                />
              )}
            </div>
            <div className="min-w-0">
              <label className="mb-1.5 block text-sm font-medium text-foreground dark:text-muted-foreground">{t('reports.k_17')}</label>
              <div className="flex flex-wrap items-center gap-1.5">
                {DATE_PRESETS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setDatePreset(p.key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                      datePreset === p.key
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'border border-border bg-white text-foreground hover:bg-muted dark:border-border dark:bg-muted dark:text-muted-foreground dark:hover:bg-muted'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              {datePreset === 'custom' && (
                <div className="mt-2 flex items-center gap-2">
                  <DateInput
                    value={dateRange.start}
                    onChange={(e) => setDateRange((prev) => ({ ...prev, start: e.target.value }))}
                    className="block w-40 rounded-xl border border-border bg-muted px-3 py-2 text-sm transition-colors focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/20 dark:border-border dark:bg-muted dark:text-white dark:focus:border-primary dark:focus:bg-muted"
                  />
                  <span className="text-muted-foreground">{'…'}</span>
                  <DateInput
                    value={dateRange.end}
                    onChange={(e) => setDateRange((prev) => ({ ...prev, end: e.target.value }))}
                    className="block w-40 rounded-xl border border-border bg-muted px-3 py-2 text-sm transition-colors focus:border-primary focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary/20 dark:border-border dark:bg-muted dark:text-white dark:focus:border-primary dark:focus:bg-muted"
                  />
                </div>
              )}
            </div>
            <div>
              <button
                type="button"
                onClick={fetchReport}
                disabled={selectedStatuses.length === 0 || loading}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-primary focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {loading ? <ArrowPathIcon className="h-4 w-4 animate-spin" /> : <FunnelIcon className="h-4 w-4" />}
                {t('reports.k_51')}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="px-6 pb-5">
          <div className="rounded-xl border border-destructive bg-destructive/10 px-4 py-3 text-sm text-destructive dark:border-destructive dark:bg-destructive/20 dark:text-destructive">{error}</div>
        </div>
      )}

      {/* Loading */}
      {loading && (
        <div className="flex flex-1 items-center justify-center">
          <div className="flex flex-col items-center gap-3">
            <ArrowPathIcon className="h-10 w-10 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">{t('reports.k_19')}</p>
          </div>
        </div>
      )}

      {/* Results */}
      {reportData && !loading && (
        <div className="flex flex-1 flex-col gap-0 overflow-hidden px-6 pb-6">
          {/* Selected statuses tags */}
          <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
            <span className="font-medium text-foreground dark:text-muted-foreground">{t('reports.k_20')}</span>
            {selectedStatuses.map((code) => (
              <span key={code} className="inline-flex items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary dark:bg-primary/15 dark:text-primary">
                {statusLabel(code)}
              </span>
            ))}
          </div>

          {/* Per-status cards */}
          {reportData.rows.length > 0 && (
            <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {reportData.rows.map((row) => (
                <div key={row.status} className="overflow-hidden rounded-xl border border-border bg-white transition-shadow hover:shadow-md dark:border-border dark:bg-muted">
                  <div className="border-b border-border bg-muted px-4 py-2.5 dark:border-border dark:bg-muted">
                    <h5 className="text-sm font-semibold text-foreground">{statusLabel(row.status)}</h5>
                  </div>
                  <div className="space-y-0">
                    {[
                      [t('reports.k_4'), formatNumber(row.ordersCount)],
                      [t('reports.k_5'), formatNumber(row.itemsCount)],
                      [t('reports.k_6'), financialsHidden ? "—" : formatEGP(row.productsValue)],
                      [t('reports.k_7'), financialsHidden ? "—" : formatEGP(row.shippingValue)],
                    ].map(([label, value]) => (
                      <div key={label} className="flex items-center justify-between border-t border-border px-4 py-2.5 text-sm dark:border-border">
                        <span className="text-muted-foreground">{label}</span>
                        <span className="font-semibold text-foreground">{value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Totals Table */}
          <div className="flex-1 overflow-hidden rounded-xl border border-border bg-white shadow-sm dark:border-border dark:bg-muted">
            <div className="border-b border-border px-6 py-4 dark:border-border">
              <h2 className="text-lg font-bold text-foreground">{t('reports.k_21')}</h2>
            </div>
            <div className="overflow-auto">
              <table className="w-full text-right">
                <thead>
                  <tr className="bg-gray-800 text-white dark:bg-muted">
                    <th className="px-6 py-4 text-sm font-semibold">{t('reports.k_4')}</th>
                    <th className="px-6 py-4 text-sm font-semibold">{t('reports.k_5')}</th>
                    <th className="px-6 py-4 text-sm font-semibold">{t('reports.k_6')}</th>
                    <th className="px-6 py-4 text-sm font-semibold">{t('reports.k_7')}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    className="border-b border-border bg-white transition-colors hover:bg-muted cursor-pointer dark:border-border dark:bg-muted dark:hover:bg-muted"
                    onClick={() => openDrillDown("orders")}
                  >
                    <td className="px-6 py-5 text-lg font-bold text-primary">
                      {formatNumber(reportData.totals.ordersCount)}
                    </td>
                    <td className="px-6 py-5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openDrillDown("items");
                        }}
                        className="text-lg font-bold text-primary transition-colors hover:text-primary hover:underline dark:text-primary dark:hover:text-primary"
                      >
                        {formatNumber(reportData.totals.itemsCount)}
                      </button>
                    </td>
                    <td className="px-6 py-5 text-lg font-bold text-foreground">
                      {financialsHidden ? "—" : formatEGP(reportData.totals.productsValue)}
                    </td>
                    <td className="px-6 py-5 text-lg font-bold text-foreground">
                      {financialsHidden ? "—" : formatEGP(reportData.totals.shippingValue)}
                    </td>
                  </tr>
                  {inlineExpanded && (
                    <tr className="bg-muted/30/50 dark:bg-muted">
                      <td colSpan={4} className="p-0 border-b border-border dark:border-border">
                        <div className="border-t-2 border-primary bg-white/50 p-6 dark:border-primary/30 dark:bg-muted">
                          <div className="mb-4 flex items-center justify-between">
                            <h3 className="text-lg font-bold text-foreground">
                              {inlineMode === "orders" ? t('reports.k_22') : t('reports.k_23')}
                              <span className="me-2 text-sm font-normal text-muted-foreground">
                                ({formatNumber(inlinePagination.total ?? 0)})
                              </span>
                            </h3>
                          </div>
                          <div className="overflow-auto rounded-xl border border-border bg-white shadow-sm dark:border-border dark:bg-muted max-h-[60vh]">
                            {inlineLoading ? (
                              <div className="flex items-center justify-center py-16">
                                <ArrowPathIcon className="h-8 w-8 animate-spin text-primary" />
                              </div>
                            ) : inlineError ? (
                              <div className="m-4 rounded-lg border border-destructive bg-destructive/10 p-4 text-sm text-destructive dark:border-destructive dark:bg-destructive/20 dark:text-destructive">{inlineError}</div>
                            ) : inlineMode === "orders" ? (
                              inlineOrders.length === 0 ? (
                                <p className="py-16 text-center text-sm text-muted-foreground">{t('reports.k_24')}</p>
                              ) : (
                                <table className="w-full text-right text-sm">
                                  <thead>
                                    <tr className="sticky top-0 z-10 border-b-2 border-border bg-muted dark:border-border dark:bg-muted">
                                      <th className="px-4 py-3 font-semibold text-foreground dark:text-muted-foreground">{t('reports.k_25')}</th>
                                      <th className="px-4 py-3 font-semibold text-foreground dark:text-muted-foreground">{t('reports.k_26')}</th>
                                      <th className="px-4 py-3 font-semibold text-foreground dark:text-muted-foreground">{t('reports.k_27')}</th>
                                      <th className="px-4 py-3 font-semibold text-foreground dark:text-muted-foreground">{t('reports.k_3')}</th>
                                      <th className="px-4 py-3 font-semibold text-foreground dark:text-muted-foreground">{t('reports.k_8')}</th>
                                      <th className="px-4 py-3 font-semibold text-foreground dark:text-muted-foreground">{t('reports.k_28')}</th>
                                      <th className="px-4 py-3 font-semibold text-foreground dark:text-muted-foreground">{t('reports.k_29')}</th>
                                      <th className="px-4 py-3 font-semibold text-foreground dark:text-muted-foreground">{t('reports.k_30')}</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {inlineOrders.map((o: any) => {
                                      const isExpanded = expandedOrders.has(o.id);
                                      return (
                                        <React.Fragment key={o.id}>
                                          <tr
                                            onClick={() => toggleOrder(o.id)}
                                            className="cursor-pointer border-b border-border transition-colors hover:bg-primary/20 dark:border-border dark:hover:bg-primary/20"
                                          >
                                            <td className="px-4 py-3 font-medium text-primary">
                                              <span className="inline-flex items-center gap-1">
                                                {isExpanded ? <ChevronUpIcon className="h-3 w-3" /> : <ChevronDownIcon className="h-3 w-3" />}
                                                {o.orderNumber}
                                              </span>
                                            </td>
                                            <td className="px-4 py-3 text-foreground dark:text-muted-foreground">
                                              {o.customer ? `${o.customer.firstName} ${o.customer.lastName}`.trim() || "…" : "…"}
                                            </td>
                                            <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                                              {o.customer?.phone || "…"}
                                            </td>
                                            <td className="px-4 py-3">
                                              <span className="inline-flex rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground dark:bg-muted dark:text-muted-foreground">
                                                {statusLabel(o.status)}
                                              </span>
                                            </td>
                                            <td className="px-4 py-3 font-medium text-foreground">{formatEGP(o.total)}</td>
                                            <td className="px-4 py-3 text-foreground dark:text-muted-foreground">{o.governorate || o.city || "…"}</td>
                                            <td className="px-4 py-3 text-muted-foreground">{formatDate(o.createdAt)}</td>
                                            <td className="px-4 py-3">
                                              <div className="flex items-center gap-2">
                                                <button
                                                  type="button"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    toggleOrder(o.id);
                                                  }}
                                                  className="whitespace-nowrap text-sm font-medium text-primary transition-colors hover:text-primary hover:underline dark:text-primary dark:hover:text-primary"
                                                >
                                                  {isExpanded ? t('reports.k_31') : t('reports.items_count', { count: o.orderItems?.length ?? 0 })}
                                                </button>
                                                <span className="text-gray-300 dark:text-foreground">|</span>
                                                <button
                                                  type="button"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    navigate(`/orders/${o.orderNumber}`);
                                                  }}
                                                  className="whitespace-nowrap text-sm font-medium text-success transition-colors hover:text-success hover:underline dark:text-success dark:hover:text-success"
                                                >
                                                  {t('reports.k_52')}
                                                </button>
                                              </div>
                                            </td>
                                          </tr>
                                          {isExpanded && (
                                            <tr className="bg-indigo-50/30 dark:bg-primary/10">
                                              <td colSpan={8} className="p-0">
                                                <div className="border-y border-primary px-6 py-3 dark:border-primary/30">
                                                  {o.orderItems && o.orderItems.length > 0 ? (
                                                    <table className="w-full text-right text-xs">
                                                      <thead>
                                                        <tr className="border-b border-border text-muted-foreground dark:border-border dark:text-muted-foreground">
                                                          <th className="px-3 py-2 font-semibold">{t('reports.k_32')}</th>
                                                          <th className="px-3 py-2 font-semibold">{t('reports.k_33')}</th>
                                                          <th className="px-3 py-2 font-semibold">{t('reports.k_34')}</th>
                                                          <th className="px-3 py-2 font-semibold">{t('reports.k_35')}</th>
                                                          <th className="px-3 py-2 font-semibold">{t('reports.k_36')}</th>
                                                          <th className="px-3 py-2 font-semibold">{t('reports.k_37')}</th>
                                                          <th className="px-3 py-2 font-semibold">{t('reports.k_8')}</th>
                                                        </tr>
                                                      </thead>
                                                      <tbody>
                                                        {o.orderItems.map((item: any, iidx: number) => (
                                                          <tr
                                                            key={item.id || iidx}
                                                            className="border-t border-border dark:border-border"
                                                          >
                                                            <td className="px-3 py-2 font-semibold text-foreground">
                                                              {item.productName || item.product?.name || "…"}
                                                            </td>
                                                            <td className="px-3 py-2 font-mono text-muted-foreground">
                                                              {item.productSku || item.product?.sku || "…"}
                                                            </td>
                                                            <td className="px-3 py-2">
                                                              {item.productColor ? (
                                                                <span className="inline-flex rounded-md bg-muted px-2 py-0.5 text-foreground dark:bg-muted dark:text-muted-foreground">
                                                                  {item.productColor}
                                                                </span>
                                                              ) : "…"}
                                                            </td>
                                                            <td className="px-3 py-2">
                                                              {item.productSize ? (
                                                                <span className="inline-flex rounded-md bg-primary/10 px-2 py-0.5 text-primary dark:bg-primary/15 dark:text-primary">
                                                                  {item.productSize}
                                                                </span>
                                                              ) : "…"}
                                                            </td>
                                                            <td className="px-3 py-2 font-bold text-foreground">{item.quantity}</td>
                                                            <td className="px-3 py-2 text-foreground dark:text-muted-foreground">{formatEGP(item.price)}</td>
                                                            <td className="px-3 py-2 font-semibold text-foreground">{formatEGP(item.total)}</td>
                                                          </tr>
                                                        ))}
                                                      </tbody>
                                                    </table>
                                                  ) : (
                                                    <p className="py-3 text-center text-xs text-muted-foreground">{t('reports.k_38')}</p>
                                                  )}
                                                </div>
                                              </td>
                                            </tr>
                                          )}
                                        </React.Fragment>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              )
                            ) : (
                              inlineItems.length === 0 ? (
                                <p className="py-16 text-center text-sm text-muted-foreground">{t('reports.k_39')}</p>
                              ) : (
                                <table className="w-full text-right text-sm">
                                  <thead>
                                    <tr className="sticky top-0 z-10 border-b-2 border-border bg-muted dark:border-border dark:bg-muted">
                                      <th className="px-4 py-3 font-semibold text-foreground dark:text-muted-foreground">{t('reports.k_32')}</th>
                                      <th className="px-4 py-3 font-semibold text-foreground dark:text-muted-foreground">{t('reports.k_40')}</th>
                                      <th className="px-4 py-3 font-semibold text-foreground dark:text-muted-foreground">{t('reports.k_41')}</th>
                                      <th className="px-4 py-3 font-semibold text-foreground dark:text-muted-foreground">{t('reports.k_8')}</th>
                                      <th className="px-4 py-3 font-semibold text-foreground dark:text-muted-foreground">{t('reports.k_30')}</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {groupedItems.map((group, idx) => {
                                      const groupKey = `${group.productName || ""}|${idx}`;
                                      const isExpanded = expandedGroups.has(groupKey);
                                      return (
                                        <React.Fragment key={groupKey}>
                                          <tr
                                            onClick={() => toggleGroup(groupKey)}
                                            className="cursor-pointer border-b border-border bg-white transition-colors hover:bg-primary/20 dark:border-border dark:bg-muted dark:hover:bg-primary/20"
                                          >
                                            <td className="px-4 py-3 font-medium text-foreground">
                                              <span className="inline-flex items-center gap-1">
                                                {isExpanded ? <ChevronUpIcon className="h-3 w-3" /> : <ChevronDownIcon className="h-3 w-3" />}
                                                {group.productName || "…"}
                                              </span>
                                            </td>
                                            <td className="px-4 py-3 text-foreground dark:text-muted-foreground">{formatNumber(group.variations.length)}</td>
                                            <td className="px-4 py-3 font-bold text-foreground">{formatNumber(group.quantity)}</td>
                                            <td className="px-4 py-3 font-medium text-foreground">{formatEGP(group.total)}</td>
                                            <td className="px-4 py-3">
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  toggleGroup(groupKey);
                                                }}
                                                className="text-sm font-medium text-primary transition-colors hover:text-primary hover:underline dark:text-primary dark:hover:text-primary"
                                              >
                                                {isExpanded ? t('reports.k_42') : t('reports.k_43')}
                                              </button>
                                            </td>
                                          </tr>
                                          {isExpanded && (
                                            <tr className="bg-muted/30/50 dark:bg-muted">
                                              <td colSpan={5} className="p-0">
                                                <div className="border-b border-border bg-muted px-6 py-3 dark:border-border dark:bg-muted">
                                                  <table className="w-full text-right text-xs">
                                                    <thead>
                                                      <tr className="border-b border-border text-muted-foreground dark:border-border dark:text-muted-foreground">
                                                        <th className="px-3 py-2 font-semibold">{t('reports.k_34')}</th>
                                                        <th className="px-3 py-2 font-semibold">{t('reports.k_35')}</th>
                                                        <th className="px-3 py-2 font-semibold">{t('reports.k_33')}</th>
                                                        <th className="px-3 py-2 font-semibold">{t('reports.k_44')}</th>
                                                        <th className="px-3 py-2 font-semibold">{t('reports.k_8')}</th>
                                                      </tr>
                                                    </thead>
                                                    <tbody>
                                                      {group.variations.map((v, vidx) => (
                                                        <tr
                                                          key={vidx}
                                                          className="border-t border-border transition-colors hover:bg-primary/20 dark:border-border dark:hover:bg-primary/10"
                                                        >
                                                          <td className="px-3 py-2">
                                                            {v.productColor ? (
                                                              <span className="inline-flex rounded-md bg-muted px-2 py-0.5 text-foreground dark:bg-muted dark:text-muted-foreground">
                                                                {v.productColor}
                                                              </span>
                                                            ) : "…"}
                                                          </td>
                                                          <td className="px-3 py-2">
                                                            {v.productSize ? (
                                                              <span className="inline-flex rounded-md bg-primary/10 px-2 py-0.5 text-primary dark:bg-primary/15 dark:text-primary">
                                                                {v.productSize}
                                                              </span>
                                                            ) : "…"}
                                                          </td>
                                                          <td className="px-3 py-2 font-mono text-muted-foreground">
                                                            {v.productSku || "…"}
                                                          </td>
                                                          <td className="px-3 py-2 font-bold text-foreground">{v.quantity}</td>
                                                          <td className="px-3 py-2 font-semibold text-foreground">{formatEGP(v.total)}</td>
                                                        </tr>
                                                      ))}
                                                    </tbody>
                                                  </table>
                                                </div>
                                              </td>
                                            </tr>
                                          )}
                                        </React.Fragment>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              )
                            )}
                          </div>
                          {!inlineLoading && inlinePagination.totalPages > 1 && (
                            <div className="mt-4 flex items-center justify-between px-2">
                              <span className="text-sm text-muted-foreground">
                                {t('reports.k_53')} {formatNumber(inlinePagination.page)}{t('reports.from')}{formatNumber(inlinePagination.totalPages)}
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={inlinePagination.page <= 1}
                                  onClick={() => openDrillDown(inlineMode, inlinePagination.page - 1)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-white px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 dark:border-border dark:bg-muted dark:text-muted-foreground dark:hover:bg-muted"
                                >
                                  <ChevronRightIcon className="h-4 w-4" />
                                  {t('reports.k_54')}
                                </button>
                                <button
                                  type="button"
                                  disabled={inlinePagination.page >= inlinePagination.totalPages}
                                  onClick={() => openDrillDown(inlineMode, inlinePagination.page + 1)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-white px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40 dark:border-border dark:bg-muted dark:text-muted-foreground dark:hover:bg-muted"
                                >
                                  {t('reports.k_55')}
                                  <ChevronLeftIcon className="h-4 w-4" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Empty: no selection */}
      {selectedStatuses.length === 0 && !loading && !reportData && (
        <div className="flex flex-1 items-center justify-center px-6 pb-6">
          <div className="text-center">
            <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-xl bg-muted dark:bg-muted">
              <FunnelIcon className="h-10 w-10 text-muted-foreground/80" />
            </div>
            <h3 className="text-lg font-semibold text-foreground">{t('reports.k_45')}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{t('reports.k_46')}</p>
          </div>
        </div>
      )}

      {/* Empty: no results */}
      {!reportData && !loading && selectedStatuses.length > 0 && (
        <div className="flex flex-1 items-center justify-center px-6 pb-6">
          <div className="text-center">
            <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-xl bg-muted dark:bg-muted">
              <svg className="h-10 w-10 text-muted-foreground/80" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 7.5l-.625 10.632a2.25 2.25 0 01-2.247 2.118H6.622a2.25 2.25 0 01-2.247-2.118L3.75 7.5m6 4.125l2.25 2.25m0 0l2.25 2.25M12 13.875l2.25-2.25M12 13.875l-2.25 2.25M3.375 7.5h17.25c.621 0 1.125-.504 1.125-1.125v-1.5c0-.621-.504-1.125-1.125-1.125H3.375c-.621 0-1.125.504-1.125 1.125v1.5c0 .621.504 1.125 1.125 1.125z" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-foreground">{t('reports.k_47')}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{t('reports.k_48')}</p>
          </div>
        </div>
      )}
    </div>
  );
};

export default StatusSummaryReport;
