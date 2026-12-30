import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { SessionUser } from '../../shared/types';
import { hasPerm } from '../api';
import { useApi } from '../hooks/useApi';
import { fmtDate, fmtNum } from '../lib/format';
import { Banner } from '../components/Banner';
import { Empty } from '../components/Empty';
import { Kpi, MonoNumber } from '../components/Kpi';
import { Money } from '../components/Money';
import { PaymentDialog, type PaymentTarget } from '../components/PaymentDialog';

type Notice = { tone: 'success' | 'danger'; text: string } | null;
type Target = { target: PaymentTarget; title: string; subtitle?: string; remaining: number };

export function FollowUpsPage({
  user,
  initialTab = 'enrollments',
}: {
  user: SessionUser;
  initialTab?: 'enrollments' | 'groups';
}) {
  const canCollect = hasPerm(user, 'education.financials.collect');
  const [tab, setTab] = useState<'enrollments' | 'groups'>(initialTab);
  const [payTarget, setPayTarget] = useState<Target | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const duesApi = useApi('/api/v1/education/finance/dues');
  const reportApi = useApi('/api/v1/education/enrollments/renewals-report', { months: 6 });

  const dues = duesApi.body?.data || null;
  const report = reportApi.body?.data || null;
  const enrollments: any[] = Array.isArray(dues?.enrollments) ? dues.enrollments : [];
  const groups: any[] = Array.isArray(dues?.groupRenewals) ? dues.groupRenewals : [];
  const error = duesApi.error || reportApi.error;

  const refresh = () => {
    void duesApi.reload();
    void reportApi.reload();
  };

  return (
    <div className="mx-auto w-full max-w-[1280px] px-6 py-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-lg font-bold">المتابعات</h1>
        <button type="button" className="btn btn-outline" onClick={refresh} disabled={duesApi.loading}>
          <RefreshCw size={14} className={duesApi.loading ? 'animate-spin' : ''} />
          تحديث
        </button>
      </div>

      {notice && (
        <div className="mb-3">
          <Banner tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Banner>
        </div>
      )}
      {error && (
        <div className="mb-3">
          <Banner tone="danger">{error}</Banner>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-line bg-surface">
        <div className="grid grid-cols-4 divide-x divide-x-reverse divide-line-subdued border-b border-line">
          <Kpi label="الإيراد الشهري المتكرر" value={<Money value={report?.mrr ?? 0} className="text-xl font-semibold" />} hint="MRR" />
          <Kpi label="اشتراكات نشطة" value={<MonoNumber>{report ? fmtNum(report.activeSubscriptions) : '—'}</MonoNumber>} />
          <Kpi label="تجديدات آخر 6 شهور" value={<Money value={report?.totals?.amount ?? 0} className="text-xl font-semibold" />} hint={report ? `${fmtNum(report.totals?.renewals)} عملية تجديد` : ''} />
          <Kpi label="تنتهي خلال 7 أيام" value={<MonoNumber>{report ? fmtNum(report.expiringIn7Days) : '—'}</MonoNumber>} hint="اشتراك" />
        </div>

        <div className="flex items-center gap-1 border-b border-line px-4 py-3">
          <button
            type="button"
            onClick={() => setTab('enrollments')}
            className={`chip-btn ${tab === 'enrollments' ? 'border-petrol bg-petrol text-white' : 'border-line bg-surface text-muted hover:bg-hover'}`}
          >
            مستحقات الاشتراكات ({fmtNum(enrollments.length)})
          </button>
          <button
            type="button"
            onClick={() => setTab('groups')}
            className={`chip-btn ${tab === 'groups' ? 'border-petrol bg-petrol text-white' : 'border-line bg-surface text-muted hover:bg-hover'}`}
          >
            تجديدات المجموعات ({fmtNum(groups.length)})
          </button>
        </div>

        {duesApi.loading && !dues ? (
          <Empty>جارٍ التحميل…</Empty>
        ) : tab === 'enrollments' ? (
          enrollments.length === 0 ? (
            <Empty>لا توجد مستحقات على الاشتراكات</Empty>
          ) : (
            <table className="w-full">
              <thead className="bg-subtle">
                <tr>
                  <th className="th">الطالب</th>
                  <th className="th">الباقة</th>
                  <th className="th">المتبقي</th>
                  <th className="th">متأخر</th>
                  <th className="th">الاستحقاق القادم</th>
                  {canCollect && <th className="th"></th>}
                </tr>
              </thead>
              <tbody>
                {enrollments.map((d: any) => (
                  <tr key={d.enrollmentId} className="border-t border-line-subdued">
                    <td className="td">
                      <p className="font-semibold">{d.studentName || '—'}</p>
                      {d.phone && <p className="mt-0.5 font-mono text-[10px] text-muted" dir="ltr">{d.phone}</p>}
                    </td>
                    <td className="td text-muted">{d.packageName || '—'}</td>
                    <td className="td"><Money value={d.remaining} className="font-semibold" /></td>
                    <td className="td">
                      {Number(d.overdueAmount) > 0 ? (
                        <span className="text-danger">
                          <Money value={d.overdueAmount} />
                          <span className="ms-1 text-[10px] text-muted">({fmtNum(d.overdueCount)} قسط)</span>
                        </span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="td text-muted">{fmtDate(d.nextDueDate)}</td>
                    {canCollect && (
                      <td className="td text-end">
                        {Number(d.remaining) > 0 && (
                          <button
                            type="button"
                            className="btn btn-accent !py-1"
                            onClick={() =>
                              setPayTarget({
                                target: { enrollmentId: d.enrollmentId },
                                title: `تحصيل من ${d.studentName || 'طالب'}`,
                                subtitle: d.packageName,
                                remaining: Number(d.remaining),
                              })
                            }
                          >
                            تحصيل
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : groups.length === 0 ? (
          <Empty>لا توجد تجديدات مستحقة للمجموعات</Empty>
        ) : (
          <table className="w-full">
            <thead className="bg-subtle">
              <tr>
                <th className="th">الطالب</th>
                <th className="th">المجموعة</th>
                <th className="th">المتبقي</th>
                <th className="th">موعد التجديد</th>
                {canCollect && <th className="th"></th>}
              </tr>
            </thead>
            <tbody>
              {groups.map((g: any) => (
                <tr key={g.groupMemberId} className="border-t border-line-subdued">
                  <td className="td">
                    <p className="font-semibold">{g.studentName || '—'}</p>
                    {g.phone && <p className="mt-0.5 font-mono text-[10px] text-muted" dir="ltr">{g.phone}</p>}
                  </td>
                  <td className="td text-muted">{g.groupName || '—'}</td>
                  <td className="td"><Money value={g.remaining} className="font-semibold" /></td>
                  <td className="td text-muted">{fmtDate(g.nextRenewalDate)}</td>
                  {canCollect && (
                    <td className="td text-end">
                      {Number(g.remaining) > 0 && (
                        <button
                          type="button"
                          className="btn btn-accent !py-1"
                          onClick={() =>
                            setPayTarget({
                              target: { groupMemberId: g.groupMemberId },
                              title: `تحصيل من ${g.studentName || 'طالب'}`,
                              subtitle: g.groupName,
                              remaining: Number(g.remaining),
                            })
                          }
                        >
                          تحصيل
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {payTarget && (
        <PaymentDialog
          title={payTarget.title}
          subtitle={payTarget.subtitle}
          remaining={payTarget.remaining}
          target={payTarget.target}
          onClose={() => setPayTarget(null)}
          onDone={(message) => {
            setPayTarget(null);
            setNotice({ tone: 'success', text: message });
            refresh();
          }}
        />
      )}
    </div>
  );
}
