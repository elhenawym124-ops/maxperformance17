import { useEffect, useState } from 'react';
import { AlertTriangle, CalendarRange, HandCoins, Receipt, RefreshCw, Search, Wallet } from 'lucide-react';
import type { SessionUser } from '../../shared/types';
import { useApi } from '../hooks/useApi';
import { fmtDate, fmtNum, fmtTime } from '../lib/format';
import { PAYMENT_METHODS, PAYMENT_SOURCES, PAYMENT_STATUS } from '../lib/labels';
import { Banner } from '../components/Banner';
import { Empty } from '../components/Empty';
import { Kpi, MonoNumber } from '../components/Kpi';
import { Money } from '../components/Money';
import { StatusChip } from '../components/StatusChip';
import { SkeletonRows } from '../components/Skeleton';
import { CashierShiftCard } from '../components/CashierShiftCard';

export function PaymentsPage({ user }: { user: SessionUser }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const summaryApi = useApi('/api/v1/education/finance/payments/summary');
  const listApi = useApi('/api/v1/education/finance/payments', { page, limit: 25, q: query || undefined });

  const summary = summaryApi.body?.data || null;
  const rows: any[] = Array.isArray(listApi.body?.data) ? listApi.body.data : [];
  const pg = listApi.body?.pagination || { total: rows.length, page: 1, limit: 25, totalPages: 1 };
  const error = listApi.error || summaryApi.error;

  const refresh = () => {
    void summaryApi.reload();
    void listApi.reload();
  };

  return (
    <div className="animate-page mx-auto w-full max-w-[1280px] px-6 py-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold">التحصيل</h1>
        <button type="button" className="btn btn-outline" onClick={refresh} disabled={listApi.loading}>
          <RefreshCw size={14} className={listApi.loading ? 'animate-spin' : ''} />
          تحديث
        </button>
      </div>

      {error && (
        <div className="mb-3">
          <Banner tone="danger">{error}</Banner>
        </div>
      )}

      <CashierShiftCard user={user} onChanged={refresh} />

      <section className="rounded-xl border border-line bg-surface">
        <div className="grid grid-cols-4 divide-x divide-x-reverse divide-line-subdued border-b border-line">
          <Kpi icon={Wallet} label="تحصيل اليوم" value={<Money value={summary?.today?.amount ?? 0} className="font-semibold" />} hint={summary ? `${fmtNum(summary.today?.count)} عملية` : ''} />
          <Kpi icon={CalendarRange} label="تحصيل الشهر" value={<Money value={summary?.month?.amount ?? 0} className="font-semibold" />} hint={summary ? `${fmtNum(summary.month?.count)} عملية` : ''} />
          <Kpi icon={HandCoins} label="إجمالي المستحق" value={<Money value={summary?.outstanding?.amount ?? 0} className="font-semibold" />} hint={summary ? `${fmtNum(summary.outstanding?.count)} اشتراك` : ''} />
          <Kpi
            icon={AlertTriangle}
            valueClassName={(Number(summary?.overdueInstallments?.amount) || 0) > 0 ? 'text-danger' : ''}
            label="أقساط متأخرة"
            value={<Money value={summary?.overdueInstallments?.amount ?? 0} className="font-semibold" />}
            hint={summary ? `${fmtNum(summary.overdueInstallments?.count)} قسط` : ''}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <div className="relative min-w-[240px] flex-1">
            <Search size={14} className="pointer-events-none absolute inset-y-0 end-3 my-auto text-muted" />
            <input
              className="input w-full pe-9"
              placeholder="ابحث بالطالب أو رقم الإيصال"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="بحث في المدفوعات"
            />
          </div>
          <span className="text-[11px] text-muted">
            <span className="font-mono tabular-nums text-ink">{fmtNum(pg.total)}</span> دفعة
          </span>
        </div>

        {listApi.loading && rows.length === 0 ? (
          <SkeletonRows rows={6} />
        ) : rows.length === 0 ? (
          <Empty icon={Receipt}>لا توجد مدفوعات</Empty>
        ) : (
          <table className="w-full">
            <thead className="sticky-head">
              <tr>
                <th className="th">الإيصال</th>
                <th className="th">الطالب</th>
                <th className="th">المبلغ</th>
                <th className="th">الطريقة</th>
                <th className="th">المصدر</th>
                <th className="th">الحالة</th>
                <th className="th">التاريخ</th>
                <th className="th">الكاشير</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p: any) => {
                const status = PAYMENT_STATUS[p.status] || { label: p.status || '—', tone: 'neutral' as const };
                return (
                  <tr key={p.id} className="border-t border-line-subdued transition-colors hover:bg-subtle">
                    <td className="td">
                      <span className="font-mono text-[11px] tabular-nums" dir="ltr">{p.receiptNumber || p.paymentNumber || '—'}</span>
                    </td>
                    <td className="td font-medium">{p.studentName || '—'}</td>
                    <td className="td"><Money value={p.amount} className="font-medium" /></td>
                    <td className="td text-muted">{PAYMENT_METHODS[p.method] || p.method || '—'}</td>
                    <td className="td text-muted">{PAYMENT_SOURCES[p.source] || p.source || '—'}</td>
                    <td className="td"><StatusChip label={status.label} tone={status.tone} /></td>
                    <td className="td text-muted">
                      <span>{fmtDate(p.paidAt)}</span>{' '}
                      <span className="font-mono text-[11px] tabular-nums" dir="ltr">{fmtTime(p.paidAt)}</span>
                    </td>
                    <td className="td text-muted">{p.cashierName || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {Number(pg.totalPages) > 1 && (
          <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-[11px] text-muted">
            <span>
              صفحة <span className="font-mono tabular-nums">{fmtNum(pg.page)}</span> من{' '}
              <span className="font-mono tabular-nums">{fmtNum(pg.totalPages)}</span>
            </span>
            <div className="flex gap-1">
              <button type="button" className="btn btn-outline !py-1" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                السابق
              </button>
              <button type="button" className="btn btn-outline !py-1" disabled={page >= Number(pg.totalPages)} onClick={() => setPage((p) => p + 1)}>
                التالي
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
