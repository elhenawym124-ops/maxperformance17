import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Download, RefreshCw, Search, Truck, Wallet } from 'lucide-react';
import PeriodSelector, { PeriodRange } from '../../components/common/PeriodSelector';
import { Button } from '../../components/ui/button';
import {
  shippingReportsService,
  ShippingCompanyReportResponse,
} from '../../services/shippingReportsService';

const formatNumber = (value: number | null | undefined): string =>
  Number(value || 0).toLocaleString('en-US');

const formatCurrency = (value: number | null | undefined): string =>
  `${Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} EGP`;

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
      setError(err instanceof Error ? err.message : 'تعذر جلب مقارنة أداء شركات الشحن');
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredRows = useMemo(() => {
    if (!data?.rows) return [];
    if (!searchTerm.trim()) return data.rows;
    const q = searchTerm.trim().toLowerCase();
    return data.rows.filter(
      (r) => r.name.toLowerCase().includes(q)
        || (r.providerKey || '').toLowerCase().includes(q)
        || (CARRIER_SEARCH_ALIASES[(r.providerKey || '').toUpperCase()] || []).some((alias) => alias.includes(q)),
    );
  }, [data?.rows, searchTerm]);

  const handleExportCsv = () => {
    if (!data?.rows?.length) return;
    exportToCsv(
      'shipping-companies-performance',
      ['شركة الشحن', 'المزود', 'الشحنات', 'مسلّمة', 'مرتجعة', 'قيد التنفيذ', 'فاشلة', 'ملغية', 'نسبة التسليم %', 'نسبة المرتجع %', 'متوسط زمن التسليم (ساعة)', 'شحنات محتسبة في الزمن', 'تغطية الزمن %', 'COD محصّل', 'متوسط تكلفة الشحن المسجلة', 'متوسط المحصّل من العميل', 'فرق الشحن للشحنة', 'شحنات بتكلفة مسجلة', 'تغطية التكلفة %'],
      data.rows.map((r) => [
        r.name,
        r.providerKey,
        r.shipments,
        r.delivered,
        r.returned,
        r.inProgress,
        r.failed,
        r.cancelled,
        r.shipments > 0 ? r.deliveryRate : '',
        r.shipments > 0 ? r.returnRate : '',
        r.avgDeliveryHours > 0 ? r.avgDeliveryHours : '',
        r.avgDeliverySamples,
        r.avgDeliveryCoveragePct,
        r.codCollected,
        r.avgActualCost ?? '',
        r.avgShippingCharge ?? '',
        r.shippingMarginPerShipment ?? '',
        r.costSamples,
        r.costCoveragePct,
      ]),
    );
  };

  const totals = data?.totals;
  const hasRows = Boolean(data?.rows?.length);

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
          <Button variant="outline" size="sm" onClick={handleExportCsv} disabled={!hasRows} className="h-8 gap-1.5 text-xs border-border/70">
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
              <div className="relative max-w-xs w-full">
                <Search className="w-3.5 h-3.5 absolute start-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="بحث بشركة الشحن..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full text-xs ps-8 pe-3 py-1.5 rounded-lg border border-border/70 bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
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
                    <th className="py-3 px-4 text-center">قيد التنفيذ</th>
                    <th className="py-3 px-4 text-center">فاشلة/ملغية</th>
                    <th className="py-3 px-4 text-center">نسبة التسليم</th>
                    <th className="py-3 px-4 text-center">نسبة المرتجع</th>
                    <th className="py-3 px-4 text-center">متوسط زمن التسليم</th>
                    <th className="py-3 px-4 text-end">COD محصّل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredRows.map((row) => (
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
                      <td className="py-2.5 px-4 text-center tabular-nums text-muted-foreground">
                        {formatNumber(row.failed + row.cancelled)}
                      </td>
                      <td className="py-2.5 px-4 text-center tabular-nums">
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold ${
                          row.shipments === 0
                            ? 'bg-muted text-muted-foreground'
                            : row.deliveryRate >= 80
                            ? 'bg-success/10 text-success'
                            : row.deliveryRate >= 60
                            ? 'bg-warning/10 text-warning'
                            : 'bg-destructive/10 text-destructive'
                        }`}>
                          {row.shipments > 0 ? `${row.deliveryRate}%` : '—'}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-center tabular-nums text-foreground">
                        {row.shipments > 0 ? `${row.returnRate}%` : '—'}
                      </td>
                      <td
                        className="py-2.5 px-4 text-center tabular-nums text-foreground"
                        title={row.avgDeliverySamples > 0 ? `المتوسط محسوب من ${formatNumber(row.avgDeliverySamples)} شحنة` : undefined}
                      >
                        <div>{row.avgDeliveryHours > 0 ? `${row.avgDeliveryHours} ساعة` : '…'}</div>
                        {row.avgDeliverySamples > 0 && (
                          <div className="text-[10px] font-normal text-muted-foreground">
                            {formatNumber(row.avgDeliverySamples)} شحنة · {row.avgDeliveryCoveragePct}%
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-end tabular-nums text-foreground">
                        {formatCurrency(row.codCollected)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                {totals && (
                  <tfoot className="bg-muted/40 text-foreground font-bold border-t-2 border-border/70">
                    <tr>
                      <td className="py-3 px-4">الإجمالي الكلي</td>
                      <td className="py-3 px-4 text-center tabular-nums">{formatNumber(totals.totalShipments)}</td>
                      <td className="py-3 px-4 text-center tabular-nums text-success">{formatNumber(totals.delivered)}</td>
                      <td className="py-3 px-4 text-center tabular-nums text-destructive">{formatNumber(totals.returned)}</td>
                      <td className="py-3 px-4 text-center tabular-nums">{formatNumber(totals.inProgress)}</td>
                      <td className="py-3 px-4 text-center tabular-nums">{formatNumber(totals.failed + totals.cancelled)}</td>
                      <td className="py-3 px-4 text-center tabular-nums">{totals.deliveryRate}%</td>
                      <td className="py-3 px-4 text-center tabular-nums">{totals.returnRate}%</td>
                      <td className="py-3 px-4 text-center tabular-nums">
                        <div>{totals.avgDeliveryHours > 0 ? `${totals.avgDeliveryHours} ساعة` : '…'}</div>
                        {totals.avgDeliverySamples > 0 && (
                          <div className="text-[10px] font-normal text-muted-foreground">
                            {formatNumber(totals.avgDeliverySamples)} شحنة · {totals.avgDeliveryCoveragePct}%
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-end tabular-nums">{formatCurrency(totals.codCollected)}</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            {totals && totals.costSamples > 0 && (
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
                        {filteredRows.filter((row) => row.delivered > 0).map((row) => (
                          <tr key={row.shippingCompanyId} className="hover:bg-muted/20 transition-colors">
                            <td className="py-2.5 px-4 font-semibold text-foreground">{row.name}</td>
                            <td className="py-2.5 px-4 text-center tabular-nums">{formatNumber(row.delivered)}</td>
                            <td className="py-2.5 px-4 text-center tabular-nums">
                              {row.costSamples > 0 ? formatNumber(row.costSamples) : 'غير مسجل'}
                            </td>
                            <td className="py-2.5 px-4 text-center tabular-nums">{row.costCoveragePct}%</td>
                            <td className="py-2.5 px-4 text-center tabular-nums">
                              {row.avgActualCost !== null ? formatCurrency(row.avgActualCost) : '—'}
                            </td>
                            <td className="py-2.5 px-4 text-center tabular-nums">
                              {row.avgShippingCharge !== null ? formatCurrency(row.avgShippingCharge) : '—'}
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
                              {row.shippingMarginPerShipment !== null
                                ? `${row.shippingMarginPerShipment > 0 ? '+' : ''}${formatCurrency(row.shippingMarginPerShipment)}`
                                : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-muted/40 text-foreground font-bold border-t-2 border-border/70">
                        <tr>
                          <td className="py-2.5 px-4">الإجمالي الكلي</td>
                          <td className="py-2.5 px-4 text-center tabular-nums">{formatNumber(totals.delivered)}</td>
                          <td className="py-2.5 px-4 text-center tabular-nums">{formatNumber(totals.costSamples)}</td>
                          <td className="py-2.5 px-4 text-center tabular-nums">{totals.costCoveragePct}%</td>
                          <td className="py-2.5 px-4 text-center tabular-nums">
                            {totals.avgActualCost !== null ? formatCurrency(totals.avgActualCost) : '—'}
                          </td>
                          <td className="py-2.5 px-4 text-center tabular-nums">
                            {totals.avgShippingCharge !== null ? formatCurrency(totals.avgShippingCharge) : '—'}
                          </td>
                          <td className={`py-2.5 px-4 text-center tabular-nums ${
                            totals.shippingMarginPerShipment !== null && totals.shippingMarginPerShipment < 0
                              ? 'text-destructive'
                              : totals.shippingMarginPerShipment !== null && totals.shippingMarginPerShipment > 0
                              ? 'text-success'
                              : 'text-foreground'
                          }`}>
                            {totals.shippingMarginPerShipment !== null
                              ? `${totals.shippingMarginPerShipment > 0 ? '+' : ''}${formatCurrency(totals.shippingMarginPerShipment)}`
                              : '—'}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  فرق الشحن = المحصّل من العميل − تكلفة شركة الشحن، للشحنات المسلّمة اللي لها تكلفة مسجلة.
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
