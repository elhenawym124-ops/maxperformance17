import { useEffect, useState } from 'react';
import { Clock, ListChecks, RefreshCw, TrendingUp, Users } from 'lucide-react';
import type { SessionUser } from '../../shared/types';
import { apiRequest, hasPerm } from '../api';
import { useApi } from '../hooks/useApi';
import { fmtDate, fmtNum, toDateInput } from '../lib/format';
import { toast } from '../lib/toast';
import { Banner } from '../components/Banner';
import { Empty } from '../components/Empty';
import { Kpi, MonoNumber } from '../components/Kpi';
import { Money } from '../components/Money';
import { PaymentDialog, type PaymentTarget } from '../components/PaymentDialog';
import { PromiseDialog } from '../components/PromiseDialog';
import { SkeletonRows } from '../components/Skeleton';
import { StatusChip } from '../components/StatusChip';
import { IssuesTab } from '../components/IssuesTab';

type Target = { target: PaymentTarget; title: string; subtitle?: string; remaining: number };
type Tab = 'enrollments' | 'groups' | 'promises' | 'issues';
type PromiseTargetState = {
  target: { enrollmentId?: string; groupMemberId?: string };
  title: string;
  subtitle?: string;
  amount: number;
  date: string;
};

const promiseDateFor = (value?: string | null): string => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const due = value ? new Date(value) : null;
  if (due && !Number.isNaN(due.getTime()) && due.getTime() >= today.getTime()) return toDateInput(due);
  const fallback = new Date(today);
  fallback.setDate(fallback.getDate() + 2);
  return toDateInput(fallback);
};

export function FollowUpsPage({
  user,
  initialTab = 'enrollments',
}: {
  user: SessionUser;
  initialTab?: Tab;
}) {
  const canCollect =
    hasPerm(user, 'education.financials.collect') || hasPerm(user, 'education.financials.manage');
  const canRemindGroups = hasPerm(user, 'education.financials.manage');
  const canManageIssues =
    hasPerm(user, 'education.groups.manage') || hasPerm(user, 'education.sessions.manage');
  const [tab, setTab] = useState<Tab>(initialTab);
  const [payTarget, setPayTarget] = useState<Target | null>(null);
  const [promiseTarget, setPromiseTarget] = useState<PromiseTargetState | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const duesApi = useApi('/api/v1/education/finance/dues');
  const reportApi = useApi('/api/v1/education/enrollments/renewals-report', { months: 6 });
  const promisesApi = useApi('/api/v1/education/finance/promises', { status: 'OPEN' });
  const issuesApi = useApi('/api/v1/education/groups/ops-issues', { status: 'OPEN' });

  const dues = duesApi.body?.data || null;
  const report = reportApi.body?.data || null;
  const enrollments: any[] = Array.isArray(dues?.enrollments) ? dues.enrollments : [];
  const groups: any[] = Array.isArray(dues?.groupRenewals) ? dues.groupRenewals : [];
  const promises: any[] = Array.isArray(promisesApi.body?.data) ? promisesApi.body.data : [];
  const issues: any[] = Array.isArray(issuesApi.body?.data) ? issuesApi.body.data : [];
  const error =
    duesApi.error ||
    reportApi.error ||
    (tab === 'promises' ? promisesApi.error : '') ||
    (tab === 'issues' ? issuesApi.error : '');

  const refresh = () => {
    void duesApi.reload();
    void reportApi.reload();
    void promisesApi.reload();
    void issuesApi.reload();
  };

  const updatePromise = async (id: string, status: string) => {
    const res = await apiRequest('PATCH', `/api/v1/education/finance/promises/${id}`, undefined, { status });
    if (res.ok) {
      toast(res.body?.message || 'تم تحديث وعد السداد');
      void promisesApi.reload();
    } else {
      toast(res.error || 'تعذر تحديث وعد السداد', 'danger');
    }
  };

  const remindEnrollment = async (d: any) => {
    if (!d.studentId) return;
    const res = await apiRequest('POST', '/api/v1/education/finance/statement-due/notify', undefined, {
      studentId: d.studentId,
    });
    if (!res.ok) {
      toast(res.error || 'تعذر إرسال التذكير', 'danger');
      return;
    }
    const data = res.body?.data || {};
    const sent = Number(data.sent ?? 0);
    const skipped = Number(data.skipped ?? 0);
    const failed = Number(data.failed ?? 0);
    if (sent > 0) toast('تم إرسال تذكير السداد عبر واتساب');
    else if (skipped > 0) toast('تم تخطي التذكير — أُرسل تذكير لهذا الطالب مؤخرًا', 'danger');
    else if (failed > 0) toast('تعذر إرسال التذكير — راجع قالب واتساب', 'danger');
    else toast(res.body?.message || 'تم تنفيذ التذكير');
  };

  const remindGroup = async (g: any) => {
    const res = await apiRequest('POST', `/api/v1/education/groups/${g.groupId}/remind-due`);
    if (!res.ok) {
      toast(res.error || 'تعذر إرسال التذكير', 'danger');
      return;
    }
    const sent = Number(res.body?.data?.sent ?? 0);
    if (sent > 0) toast(res.body?.message || 'تم إرسال التذكير');
    else toast(res.body?.message || 'لا يوجد أعضاء مستحقون حاليًا', 'danger');
  };

  const todayStr = toDateInput(new Date());
  const loading = duesApi.loading || promisesApi.loading || issuesApi.loading || reportApi.loading;

  return (
    <div className="animate-page mx-auto w-full max-w-[1280px] px-6 py-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold">المتابعات</h1>
        <button type="button" className="btn btn-outline" onClick={refresh} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          تحديث
        </button>
      </div>

      {error && (
        <div className="mb-3">
          <Banner tone="danger">{error}</Banner>
        </div>
      )}

      <section className="rounded-xl border border-line bg-surface">
        <div className="grid grid-cols-4 divide-x divide-x-reverse divide-line-subdued border-b border-line">
          <Kpi icon={TrendingUp} label="الإيراد الشهري المتكرر" value={<Money value={report?.mrr ?? 0} className="font-semibold" />} hint="MRR" />
          <Kpi icon={Users} label="اشتراكات نشطة" value={<MonoNumber>{report ? fmtNum(report.activeSubscriptions) : '—'}</MonoNumber>} />
          <Kpi icon={RefreshCw} label="تجديدات آخر 6 شهور" value={<Money value={report?.totals?.amount ?? 0} className="font-semibold" />} hint={report ? `${fmtNum(report.totals?.renewals)} عملية تجديد` : ''} />
          <Kpi
            icon={Clock}
            valueClassName={(Number(report?.expiringIn7Days) || 0) > 0 ? 'text-accent' : ''}
            label="تنتهي خلال 7 أيام"
            value={<MonoNumber>{report ? fmtNum(report.expiringIn7Days) : '—'}</MonoNumber>}
            hint="اشتراك"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1 border-b border-line px-4 py-3">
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
          <button
            type="button"
            onClick={() => setTab('promises')}
            className={`chip-btn ${tab === 'promises' ? 'border-petrol bg-petrol text-white' : 'border-line bg-surface text-muted hover:bg-hover'}`}
          >
            وعود السداد ({fmtNum(promises.length)})
          </button>
          <button
            type="button"
            onClick={() => setTab('issues')}
            className={`chip-btn ${tab === 'issues' ? 'border-petrol bg-petrol text-white' : 'border-line bg-surface text-muted hover:bg-hover'}`}
          >
            شكاوى وملاحظات ({fmtNum(issues.length)})
          </button>
        </div>

        {tab === 'issues' ? (
          <IssuesTab
            issues={issues}
            loading={issuesApi.loading}
            error={issuesApi.error}
            canManage={canManageIssues}
            reload={() => void issuesApi.reload()}
          />
        ) : tab === 'promises' ? (
          promisesApi.loading && promises.length === 0 ? (
            <SkeletonRows rows={4} />
          ) : promises.length === 0 ? (
            <Empty icon={ListChecks}>لا توجد وعود سداد مفتوحة</Empty>
          ) : (
            <table className="w-full">
              <thead className="sticky-head">
                <tr>
                  <th className="th">الطالب</th>
                  <th className="th">المبلغ</th>
                  <th className="th">تاريخ الوعد</th>
                  <th className="th">الحالة</th>
                  <th className="th">ملاحظات</th>
                  <th className="th"></th>
                </tr>
              </thead>
              <tbody>
                {promises.map((p: any) => {
                  const isOverdue =
                    Boolean(p.isOverdue) || new Date(p.promisedDate).getTime() < new Date().setHours(0, 0, 0, 0);
                  const isToday = toDateInput(new Date(p.promisedDate)) === todayStr;
                  return (
                    <tr key={p.id} className="border-t border-line-subdued transition-colors hover:bg-subtle">
                      <td className="td font-semibold">{p.studentName || '—'}</td>
                      <td className="td"><Money value={p.amount} className="font-semibold" /></td>
                      <td className="td text-muted">{fmtDate(p.promisedDate)}</td>
                      <td className="td">
                        <StatusChip
                          label={isOverdue ? 'متأخر' : isToday ? 'اليوم' : 'قادم'}
                          tone={isOverdue ? 'danger' : isToday ? 'accent' : 'info'}
                        />
                      </td>
                      <td className="td max-w-[220px] truncate text-muted" title={p.notes || ''}>{p.notes || '—'}</td>
                      <td className="td text-end">
                        <div className="flex items-center justify-end gap-1">
                          <button type="button" className="btn btn-outline !py-1" onClick={() => void updatePromise(p.id, 'KEPT')}>
                            تم الالتزام
                          </button>
                          <button type="button" className="btn btn-ghost !py-1 text-danger" onClick={() => void updatePromise(p.id, 'BROKEN')}>
                            لم يلتزم
                          </button>
                          <button type="button" className="btn btn-ghost !py-1" onClick={() => void updatePromise(p.id, 'CANCELLED')}>
                            إلغاء
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )
        ) : duesApi.loading && !dues ? (
          <SkeletonRows rows={5} />
        ) : tab === 'enrollments' ? (
          enrollments.length === 0 ? (
            <Empty icon={ListChecks}>لا توجد مستحقات على الاشتراكات</Empty>
          ) : (
            <table className="w-full">
              <thead className="sticky-head">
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
                  <tr key={d.enrollmentId} className="border-t border-line-subdued transition-colors hover:bg-subtle">
                    <td className="td">
                      <p className="font-semibold">{d.studentName || '—'}</p>
                      {d.phone && <p className="mt-0.5 font-mono text-[11px] text-muted" dir="ltr">{d.phone}</p>}
                    </td>
                    <td className="td text-muted">{d.packageName || '—'}</td>
                    <td className="td"><Money value={d.remaining} className="font-semibold" /></td>
                    <td className="td">
                      {Number(d.overdueAmount) > 0 ? (
                        <span className="text-danger">
                          <Money value={d.overdueAmount} />
                          <span className="ms-1 text-[11px] text-muted">({fmtNum(d.overdueCount)} قسط)</span>
                        </span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="td text-muted">{fmtDate(d.nextDueDate)}</td>
                    {canCollect && (
                      <td className="td text-end">
                        {Number(d.remaining) > 0 && (
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              className="btn btn-ghost !px-2 !py-1"
                              onClick={() => void remindEnrollment(d)}
                            >
                              تذكير
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost !py-1"
                              onClick={() =>
                                setPromiseTarget({
                                  target: { enrollmentId: d.enrollmentId },
                                  title: `وعد سداد — ${d.studentName || 'طالب'}`,
                                  subtitle: d.packageName,
                                  amount: Number(d.remaining),
                                  date: promiseDateFor(d.nextDueDate),
                                })
                              }
                            >
                              وعد
                            </button>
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
                          </div>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : groups.length === 0 ? (
          <Empty icon={ListChecks}>لا توجد تجديدات مستحقة للمجموعات</Empty>
        ) : (
          <table className="w-full">
            <thead className="sticky-head">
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
                <tr key={g.groupMemberId} className="border-t border-line-subdued transition-colors hover:bg-subtle">
                  <td className="td">
                    <p className="font-semibold">{g.studentName || '—'}</p>
                    {g.phone && <p className="mt-0.5 font-mono text-[11px] text-muted" dir="ltr">{g.phone}</p>}
                  </td>
                  <td className="td text-muted">{g.groupName || '—'}</td>
                  <td className="td"><Money value={g.remaining} className="font-semibold" /></td>
                  <td className="td text-muted">{fmtDate(g.nextRenewalDate)}</td>
                  {canCollect && (
                    <td className="td text-end">
                      {Number(g.remaining) > 0 && (
                        <div className="flex items-center justify-end gap-1">
                          {canRemindGroups && (
                            <button
                              type="button"
                              className="btn btn-ghost !px-2 !py-1"
                              onClick={() => void remindGroup(g)}
                            >
                              تذكير
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-ghost !py-1"
                            onClick={() =>
                              setPromiseTarget({
                                target: { groupMemberId: g.groupMemberId },
                                title: `وعد سداد — ${g.studentName || 'طالب'}`,
                                subtitle: g.groupName,
                                amount: Number(g.remaining),
                                date: promiseDateFor(g.nextRenewalDate),
                              })
                            }
                          >
                            وعد
                          </button>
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
                        </div>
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
            toast(message);
            refresh();
          }}
        />
      )}

      {promiseTarget && (
        <PromiseDialog
          title={promiseTarget.title}
          subtitle={promiseTarget.subtitle}
          defaultAmount={promiseTarget.amount}
          defaultDate={promiseTarget.date}
          target={promiseTarget.target}
          onClose={() => setPromiseTarget(null)}
          onDone={(message) => {
            setPromiseTarget(null);
            toast(message);
            refresh();
          }}
        />
      )}
    </div>
  );
}
