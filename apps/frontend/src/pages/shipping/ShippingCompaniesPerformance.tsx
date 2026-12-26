import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Download, RefreshCw, Search, Truck, Wallet } from 'lucide-react';
import PeriodSelector, { PeriodRange } from '../../components/common/PeriodSelector';
import { Button } from '../../components/ui/button';
import {
  shippingReportsService,
  ShippingCompanyReportResponse,
  ShippingCompanyRow,
  ShippingCompanyTotals,
} from '../../services/shippingReportsService';

const formatNumber = (value: number | null | undefined): string =>
  Number(value || 0).toLocaleString('en-US');

const formatCurrency = (value: number | null | undefined, currency = 'EGP'): string =>
  `${Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`;

const round1 = (value: number): number => (Number.isFinite(value) ? Math.round(value * 10) / 10 : 0);
const round2 = (value: number): number => (Number.isFinite(value) ? Math.round(value * 100) / 100 : 0);

const getResolvedCount = (row: Pick<ShippingCompanyRow, 'resolvedCount' | 'delivered' | 'returned' | 'failed'>): number =>
  row.resolvedCount !== undefined ? row.resolvedCount : row.delivered + row.returned + row.failed;

function extractErrorMessage(err: unknown): string {
  const responseData = (err as { response?: { data?: { message?: string; error?: string } } })?.response?.data;
  if (responseData?.message && typeof responseData.message === 'string') {
    return responseData.message;
  }
  if (responseData?.error && typeof responseData.error === 'string') {
    return responseData.error;
  }
  if (err instanceof Error && err.message && !err.message.startsWith('Request failed with status code')) {
    return err.message;
  }
  return 'تعذر جلب مقارنة أداء شركات الشحن';
}

function computeTotalsFromRows(rows: ShippingCompanyRow[]): ShippingCompanyTotals {
  const totalShipments = rows.reduce((s, r) => s + r.shipments, 0);
  const delivered = rows.reduce((s, r) => s + r.delivered, 0);
  const returned = rows.reduce((s, r) => s + r.returned, 0);
  const failed = rows.reduce((s, r) => s + r.failed, 0);
  const cancelled = rows.reduce((s, r) => s + r.cancelled, 0);
  const inProgress = rows.reduce((s, r) => s + r.inProgress, 0);
  const awaitingPickup = rows.reduce((s, r) => s + (r.awaitingPickup || 0), 0);
  const codCollected = round2(rows.reduce((s, r) => s + r.codCollected, 0));
  const resolvedCount = delivered + returned + failed;

  let weightedHoursSum = 0;
  let totalDeliverySamples = 0;
  let weightedActualCostSum = 0;
  let weightedShippingChargeSum = 0;
  let totalCostSamples = 0;

  for (const r of rows) {
    if (r.avgDeliveryHours > 0 && r.avgDeliverySamples > 0) {
      weightedHoursSum += r.avgDeliveryHours * r.avgDeliverySamples;
      totalDeliverySamples += r.avgDeliverySamples;
    }
    if (r.costSamples > 0 && r.avgActualCost !== null && r.avgShippingCharge !== null) {
      weightedActualCostSum += r.avgActualCost * r.costSamples;
      weightedShippingChargeSum += r.avgShippingCharge * r.costSamples;
      totalCostSamples += r.costSamples;
    }
  }

  return {
    totalShipments,
    delivered,
    returned,
    failed,
    cancelled,
    inProgress,
    awaitingPickup,
    resolvedCount,
    deliveryRate: resolvedCount > 0 ? round1((delivered / resolvedCount) * 100) : 0,
    returnRate: resolvedCount > 0 ? round1((returned / resolvedCount) * 100) : 0,
    avgDeliveryHours: totalDeliverySamples > 0 ? round1(weightedHoursSum / totalDeliverySamples) : 0,
    avgDeliverySamples: totalDeliverySamples,
    avgDeliveryCoveragePct: delivered > 0 ? round1((Math.min(totalDeliverySamples, delivered) / delivered) * 100) : 0,
    avgActualCost: totalCostSamples > 0 ? round2(weightedActualCostSum / totalCostSamples) : null,
    avgShippingCharge: totalCostSamples > 0 ? round2(weightedShippingChargeSum / totalCostSamples) : null,
    shippingMarginPerShipment: totalCostSamples > 0 ? round2((weightedShippingChargeSum - weightedActualCostSum) / totalCostSamples) : null,
    costSamples: totalCostSamples,
    costCoveragePct: delivered > 0 ? round1((Math.min(totalCostSamples, delivered) / delivered) * 100) : 0,
    codCollected,
  };
}

const CARRIER_SEARCH_ALIASES: Record<string, string[]> = {
  TURBO: ['تربو', 'توربو'],
  MEGA: ['ميجا'],
  BOSTA: ['بوسطة', 'بوستا'],
  QP_EXPRESS: ['كيو بي', 'qp'],
  HASHTAG: ['هاشتاج'],
  LG_EXPRESS: ['ال جي'],
};

function exportToCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const csv = [
    headers.map((h) => `"${String(h).replace(/"/g, '""')}"`).join(','),
    ...rows.map((row) => row.map((val) => `"${String(val ?? '').replace(/"/g, '""')}"`).join(',')),
  ].join('\r\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const ShippingCompaniesPerformance: React.FC = () => {
  const [range, setRange] = useState<PeriodRange | null>(null);
  const [data, setData] = useState<ShippingCompanyReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [showInactiveZero, setShowInactiveZero] = useState(false);

  const loadData = useCallback(async () => {
    if (!range) return;
    try {
      setLoading(true);
      setError(null);
      const res = await shippingReportsService.getByShippingCompany({
        from: range.startDate || undefined,
        to: range.endDate || undefined,
      });
      setData(res);
    } catch (err: unknown) {
      console.error('Error fetching shipping companies performance:', err);
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const currency = data?.currency || 'EGP';

  const inactiveZeroCount = useMemo(() => {
    if (!data?.rows) return 0;
    return data.rows.filter((r) => !r.isActive && r.shipments === 0).length;
  }, [data?.rows]);

  const isFiltered = Boolean(searchTerm.trim());

  const filteredRows = useMemo(() => {
    if (!data?.rows) return [];
    const q = searchTerm.trim().toLowerCase();
    return data.rows.filter((r) => {
      if (!showInactiveZero && !q && !r.isActive && r.shipments === 0) {
        return false;
      }
      if (!q) return true;
      return r.name.toLowerCase().includes(q)
        || (r.providerKey || '').toLowerCase().includes(q)
        || (CARRIER_SEARCH_ALIASES[(r.providerKey || '').toUpperCase()] || []).some((alias) => alias.includes(q));
    });
  }, [data?.rows, searchTerm, showInactiveZero]);

  const displayTotals = useMemo<ShippingCompanyTotals | null>(() => {
    if (!data?.totals) return null;
    if (!isFiltered) return data.totals;
    return computeTotalsFromRows(filteredRows);
  }, [data?.totals, filteredRows, isFiltered]);

  const hasExportableRows = Boolean(
    data &&
    filteredRows.length > 0 &&
    (displayTotals?.totalShipments ?? 0) > 0,
  );

  const handleExportCsv = () => {
    if (!hasExportableRows) return;
    exportToCsv(
      'shipping-companies-performance',
      [
        'شركة الشحن',
        'المزود',
        'الشحنات',
        'مسلّمة',
        'مرتجعة',
        'قيد التنفيذ (مع الشركة)',
        'بانتظار التسليم',
        'فاشلة',
        'ملغية',
        'نسبة التسليم %',
        'نسبة المرتجع %',
        'متوسط زمن التسليم (ساعة)',
        'شحنات محتسبة في الزمن',
        'تغطية الزمن %',
        `COD محصّل (${currency})`,
        `متوسط تكلفة الشحن المسجلة (${currency})`,
        `متوسط المحصّل من العميل (${currency})`,
        `فرق الشحن للشحنة (${currency})`,
        'شحنات بتكلفة مسجلة',
        'تغطية التكلفة %',
      ],
      filteredRows.map((r) => {
        const resolved = getResolvedCount(r);
        return [
          r.name,
          r.providerKey,
          r.shipments,
          r.delivered,
          r.returned,
          r.inProgress,
          r.awaitingPickup ?? 0,
          r.failed,
          r.cancelled,
          resolved > 0 ? r.deliveryRate : '',
          resolved > 0 ? r.returnRate : '',
          r.avgDeliveryHours > 0 ? r.avgDeliveryHours : '',
          r.avgDeliverySamples,
          r.avgDeliveryCoveragePct,
          r.codCollected,
          r.avgActualCost ?? '',
          r.avgShippingCharge ?? '',
          r.shippingMarginPerShipment ?? '',
          r.costSamples,
          r.costCoveragePct,
        ];
      }),
    );
  };

  const displayResolvedTotal = displayTotals ? getResolvedCount(displayTotals) : 0;
  const deliveredFilteredRows = useMemo(
    () => filteredRows.filter((row) => row.delivered > 0),
    [filteredRows],
  );

  return (
    <div className="w-full max-w-[1600px] mx-auto px-2 py-4 md:p-6 space-y-4" dir="rtl">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl border border-border/80 bg-muted/40 text-foreground shrink-0">
            <Truck className="size-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">مقارنة أداء شركات الشحن</h1>
            <p className="text-xs text-muted-foreground">الشحنات والتسليم والمرتجع وزمن التوصيل والتكلفة المسجلة حسب شركة الشحن</p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link
            to="/shipping-companies"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-border/80 bg-card hover:bg-muted text-foreground transition active:scale-[0.98]"
          >
            <ArrowRight className="size-3.5" />
            <span>شركات الشحن</span>
          </Link>
          <Button variant="outline" size="sm" onClick={loadData} disabled={loading} className="h-8 gap-1.5 text-xs border-border/70">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin text-primary' : ''}`} />
            تحديث
          </Button>
          <Button variant="outline" size="sm" onClick={handleExportCsv} disabled={!hasExportableRows} className="h-8 gap-1.5 text-xs border-border/70">
            <Download className="h-3.5 w-3.5" />
            تصدير CSV
          </Button>
        </div>
      </div>

      <PeriodSelector initialPeriod="30" onRangeChange={setRange} />

      {error && (
        <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-medium">
          {error}
        </div>
      )}

      <div className="border border-border/70 rounded-xl bg-card overflow-hidden">
        {loading ? (
          <div className="py-16 flex justify-center items-center">
            <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          </div>
        ) : !data || !data.rows || data.rows.length === 0 || data.totals.totalShipments === 0 ? (
          <div className="p-10 text-center text-muted-foreground text-sm">
            لا توجد شحنات مسجلة لشركات الشحن في هذه الفترة
          </div>
        ) : (
          <>
            <div className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-border/70">
              <div className="flex items-center gap-3 flex-wrap">
                <div className="relative max-w-xs w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="بحث بشركة الشحن..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-full text-xs ps-8 pe-3 py-1.5 rounded-lg border border-border/70 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
                {inactiveZeroCount > 0 && !isFiltered && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showInactiveZero}
                      onChange={(e) => setShowInactiveZero(e.target.checked)}
                      className="rounded border-border text-primary focus:ring-primary"
                    />
                    <span>إظهار الشركات الموقوفة بدون شحنات ({inactiveZeroCount})</span>
                  </label>
                )}
              </div>
              <div className="text-xs text-muted-foreground">
                عدد الشركات: <span className="font-semibold tabular-nums text-foreground">{filteredRows.length}</span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead className="bg-muted/40 text-muted-foreground border-b border-border/70 font-medium">
                  <tr>
                    <th className="py-3 px-4 text-start">شركة الشحن</th>
                    <th className="py-3 px-4 text-center">الشحنات</th>
                    <th className="py-3 px-4 text-center text-success">مسلّمة</th>
                    <th className="py-3 px-4 text-center text-destructive">مرتجعة</th>
                    <th
                      className="py-3 px-4 text-center"
                      title="شحنات في عهدة شركة الشحن فعلياً (بالفرع / مع المندوب / مؤجلة)"
                    >
                      قيد التنفيذ
                    </th>
                    <th
                      className="py-3 px-4 text-center text-warning"
                      title="بوالص محجوزة لم تُسلَّم لمندوب شركة الشحن بعد (قيد الانتظار / غير مكتملة)"
                    >
                      بانتظار التسليم
                    </th>
                    <th className="py-3 px-4 text-center">فاشلة/ملغية</th>
                    <th
                      className="py-3 px-4 text-center"
                      title="تحسب من الشحنات المنتهية فقط (مسلّمة + مرتجعة + فاشلة)"
                    >
                      نسبة التسليم
                    </th>
                    <th
                      className="py-3 px-4 text-center"
                      title="تحسب من الشحنات المنتهية فقط (مسلّمة + مرتجعة + فاشلة)"
                    >
                      نسبة المرتجع
                    </th>
                    <th className="py-3 px-4 text-center">متوسط زمن التسليم</th>
                    <th className="py-3 px-4 text-end">COD محصّل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-8 px-4 text-center text-muted-foreground text-xs">
                        لا توجد شركات شحن مطابقة للبحث
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row) => {
                      const resolvedCount = getResolvedCount(row);
                      return (
                        <tr key={row.shippingCompanyId} className="hover:bg-muted/20 transition-colors">
                          <td className="py-2.5 px-4 font-semibold text-foreground">
                            <div className="flex items-center gap-2">
                              <span>{row.name}</span>
                              {!row.isActive && (
                                <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                                  موقوفة
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-muted-foreground font-normal tabular-nums">{row.providerKey}</div>
                          </td>
                          <td className="py-2.5 px-4 text-center tabular-nums font-semibold text-foreground">
                            {formatNumber(row.shipments)}
                          </td>
                          <td className="py-2.5 px-4 text-center tabular-nums text-success font-semibold">
                            {formatNumber(row.delivered)}
                          </td>
                          <td className="py-2.5 px-4 text-center tabular-nums text-destructive font-semibold">
                            {formatNumber(row.returned)}
                          </td>
                          <td className="py-2.5 px-4 text-center tabular-nums text-foreground">
                            {formatNumber(row.inProgress)}
                          </td>
                          <td className="py-2.5 px-4 text-center tabular-nums text-warning font-medium">
                            {formatNumber(row.awaitingPickup ?? 0)}
                          </td>
                          <td className="py-2.5 px-4 text-center tabular-nums text-muted-foreground">
                            {formatNumber(row.failed + row.cancelled)}
                          </td>
                          <td className="py-2.5 px-4 text-center tabular-nums">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                              resolvedCount === 0
                                ? 'bg-muted text-muted-foreground'
                                : row.deliveryRate >= 80
                                ? 'bg-success/10 text-success'
                                : row.deliveryRate >= 60
                                ? 'bg-warning/10 text-warning'
                                : 'bg-destructive/10 text-destructive'
                            }`}>
                              {resolvedCount > 0 ? `${row.deliveryRate}%` : '—'}
                            </span>
                          </td>
                          <td className="py-2.5 px-4 text-center tabular-nums text-foreground">
                            {resolvedCount > 0 ? `${row.returnRate}%` : '—'}
                          </td>
                          <td
                            className="py-2.5 px-4 text-center tabular-nums text-foreground"
                            title={row.avgDeliverySamples > 0 ? `المتوسط محسوب من ${formatNumber(row.avgDeliverySamples)} شحنة` : undefined}
                          >
                            <div>{row.avgDeliveryHours > 0 ? `${row.avgDeliveryHours} ساعة` : '—'}</div>
                            {row.avgDeliverySamples > 0 && (
                              <div className="text-[10px] font-normal text-muted-foreground">
                                {formatNumber(row.avgDeliverySamples)} شحنة · {row.avgDeliveryCoveragePct}%
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-4 text-end tabular-nums text-foreground">
                            <bdi dir="ltr">{formatCurrency(row.codCollected, currency)}</bdi>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                {displayTotals && filteredRows.length > 0 && (
                  <tfoot className="bg-muted/40 text-foreground font-bold border-t-2 border-border/70">
                    <tr>
                      <td className="py-3 px-4">{isFiltered ? 'إجمالي نتائج البحث' : 'الإجمالي الكلي'}</td>
                      <td className="py-3 px-4 text-center tabular-nums">{formatNumber(displayTotals.totalShipments)}</td>
                      <td className="py-3 px-4 text-center tabular-nums text-success">{formatNumber(displayTotals.delivered)}</td>
                      <td className="py-3 px-4 text-center tabular-nums text-destructive">{formatNumber(displayTotals.returned)}</td>
                      <td className="py-3 px-4 text-center tabular-nums">{formatNumber(displayTotals.inProgress)}</td>
                      <td className="py-3 px-4 text-center tabular-nums text-warning">{formatNumber(displayTotals.awaitingPickup ?? 0)}</td>
                      <td className="py-3 px-4 text-center tabular-nums">{formatNumber(displayTotals.failed + displayTotals.cancelled)}</td>
                      <td className="py-3 px-4 text-center tabular-nums">
                        {displayResolvedTotal > 0 ? `${displayTotals.deliveryRate}%` : '—'}
                      </td>
                      <td className="py-3 px-4 text-center tabular-nums">
                        {displayResolvedTotal > 0 ? `${displayTotals.returnRate}%` : '—'}
                      </td>
                      <td className="py-3 px-4 text-center tabular-nums">
                        <div>{displayTotals.avgDeliveryHours > 0 ? `${displayTotals.avgDeliveryHours} ساعة` : '—'}</div>
                        {displayTotals.avgDeliverySamples > 0 && (
                          <div className="text-[10px] font-normal text-muted-foreground">
                            {formatNumber(displayTotals.avgDeliverySamples)} شحنة · {displayTotals.avgDeliveryCoveragePct}%
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-end tabular-nums">
                        <bdi dir="ltr">{formatCurrency(displayTotals.codCollected, currency)}</bdi>
                      </td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            <div className="px-4 py-2 border-t border-border/50 bg-muted/15 text-[11px] text-muted-foreground">
              قيد التنفيذ = شحنات في عهدة شركة الشحن فعلياً (بالفرع / مع المندوب / مؤجلة) · بانتظار التسليم = بوالص محجوزة لم تُسلَّم لمندوب الشحن بعد.
            </div>
            {displayTotals && displayTotals.costSamples > 0 && deliveredFilteredRows.length > 0 && (
              <div className="border-t border-border/70 p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                  <Wallet className="h-4 w-4 text-primary" /> التكلفة المسجلة وفرق الشحن
                </div>
                <div className="border border-border/70 rounded-lg overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs">
                      <thead className="bg-muted/40 text-muted-foreground border-b border-border/70 font-medium">
                        <tr>
                          <th className="py-2.5 px-4 text-start">شركة الشحن</th>
                          <th className="py-2.5 px-4 text-center">شحنات مسلّمة</th>
                          <th className="py-2.5 px-4 text-center">شحنات بتكلفة مسجلة</th>
                          <th className="py-2.5 px-4 text-center">تغطية التكلفة</th>
                          <th className="py-2.5 px-4 text-center">متوسط تكلفة الشحن</th>
                          <th className="py-2.5 px-4 text-center">متوسط المحصّل من العميل</th>
                          <th className="py-2.5 px-4 text-center">فرق الشحن للشحنة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {deliveredFilteredRows.map((row) => (
                          <tr key={row.shippingCompanyId} className="hover:bg-muted/20 transition-colors">
                            <td className="py-2.5 px-4 font-semibold text-foreground">{row.name}</td>
                            <td className="py-2.5 px-4 text-center tabular-nums">{formatNumber(row.delivered)}</td>
                            <td className="py-2.5 px-4 text-center tabular-nums">
                              {row.costSamples > 0 ? formatNumber(row.costSamples) : 'غير مسجل'}
                            </td>
                            <td className="py-2.5 px-4 text-center tabular-nums">{row.costCoveragePct}%</td>
                            <td className="py-2.5 px-4 text-center tabular-nums">
                              {row.avgActualCost !== null ? <bdi dir="ltr">{formatCurrency(row.avgActualCost, currency)}</bdi> : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-center tabular-nums">
                              {row.avgShippingCharge !== null ? <bdi dir="ltr">{formatCurrency(row.avgShippingCharge, currency)}</bdi> : '—'}
                            </td>
                            <td className={`py-2.5 px-4 text-center tabular-nums font-semibold ${
                              row.shippingMarginPerShipment === null
                                ? 'text-muted-foreground'
                                : row.shippingMarginPerShipment > 0
                                ? 'text-success'
                                : row.shippingMarginPerShipment < 0
                                ? 'text-destructive'
                                : 'text-foreground'
                            }`}>
                              {row.shippingMarginPerShipment !== null ? (
                                <bdi dir="ltr">
                                  {`${row.shippingMarginPerShipment > 0 ? '+' : ''}${formatCurrency(row.shippingMarginPerShipment, currency)}`}
                                </bdi>
                              ) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-muted/40 text-foreground font-bold border-t-2 border-border/70">
                        <tr>
                          <td className="py-2.5 px-4">{isFiltered ? 'إجمالي نتائج البحث' : 'الإجمالي الكلي'}</td>
                          <td className="py-2.5 px-4 text-center tabular-nums">{formatNumber(displayTotals.delivered)}</td>
                          <td className="py-2.5 px-4 text-center tabular-nums">{formatNumber(displayTotals.costSamples)}</td>
                          <td className="py-2.5 px-4 text-center tabular-nums">{displayTotals.costCoveragePct}%</td>
                          <td className="py-2.5 px-4 text-center tabular-nums">
                            {displayTotals.avgActualCost !== null ? <bdi dir="ltr">{formatCurrency(displayTotals.avgActualCost, currency)}</bdi> : '—'}
                          </td>
                          <td className="py-2.5 px-4 text-center tabular-nums">
                            {displayTotals.avgShippingCharge !== null ? <bdi dir="ltr">{formatCurrency(displayTotals.avgShippingCharge, currency)}</bdi> : '—'}
                          </td>
                          <td className={`py-2.5 px-4 text-center tabular-nums ${
                            displayTotals.shippingMarginPerShipment !== null && displayTotals.shippingMarginPerShipment < 0
                              ? 'text-destructive'
                              : displayTotals.shippingMarginPerShipment !== null && displayTotals.shippingMarginPerShipment > 0
                              ? 'text-success'
                              : 'text-foreground'
                          }`}>
                            {displayTotals.shippingMarginPerShipment !== null ? (
                              <bdi dir="ltr">
                                {`${displayTotals.shippingMarginPerShipment > 0 ? '+' : ''}${formatCurrency(displayTotals.shippingMarginPerShipment, currency)}`}
                              </bdi>
                            ) : '—'}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  فرق الشحن = المحصّل من العميل − تكلفة شركة الشحن، للشحنات المسلّمة التي لها تكلفة مسجلة.
                </p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default ShippingCompaniesPerformance;
