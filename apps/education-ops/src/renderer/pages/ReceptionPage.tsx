import { useEffect, useState } from 'react';
import { RefreshCw, Search, UserPlus, Users } from 'lucide-react';
import type { SessionUser } from '../../shared/types';
import { hasPerm } from '../api';
import { useApi } from '../hooks/useApi';
import { fmtNum, personName } from '../lib/format';
import { toast } from '../lib/toast';
import { Banner } from '../components/Banner';
import { Empty } from '../components/Empty';
import { StudentDrawer } from '../components/StudentDrawer';
import { PaymentDialog } from '../components/PaymentDialog';
import { NewStudentDialog } from '../components/NewStudentDialog';
import { SkeletonRows } from '../components/Skeleton';

type PayTarget = { student: any; enrollment: any; remaining: number } | null;

export function ReceptionPage({ user }: { user: SessionUser }) {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<any>(null);
  const [payTarget, setPayTarget] = useState<PayTarget>(null);
  const [newOpen, setNewOpen] = useState(false);
  const canCollect = hasPerm(user, 'education.financials.collect');
  const canManage = hasPerm(user, 'education.students.manage');
  const canManageIssues =
    hasPerm(user, 'education.groups.manage') || hasPerm(user, 'education.sessions.manage');

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const { body, loading, error, reload } = useApi('/api/v1/education/students', {
    search: query || undefined,
    page,
    pageSize: 25,
    sortBy: 'createdAt',
    sortDir: 'desc',
  });

  const rows: any[] = Array.isArray(body?.data) ? body.data : [];
  const total = Number(body?.total) || 0;
  const totalAll = Number(body?.totalAll) || total;
  const totalPages = Math.max(1, Number(body?.totalPages) || 1);

  return (
    <div className="animate-page mx-auto w-full max-w-[1280px] px-6 py-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold">الاستقبال</h1>
        <div className="flex items-center gap-2">
          {canManage && (
            <button type="button" className="btn btn-primary" onClick={() => setNewOpen(true)}>
              <UserPlus size={14} />
              طالب جديد
            </button>
          )}
          <button type="button" className="btn btn-outline" onClick={() => void reload()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            تحديث
          </button>
        </div>
      </div>

      <section className="rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <div className="relative min-w-[260px] flex-1">
            <Search size={14} className="pointer-events-none absolute inset-y-0 end-3 my-auto text-muted" />
            <input
              className="input w-full pe-9"
              placeholder="ابحث بالاسم أو الكود أو الهاتف"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="بحث عن طالب"
            />
          </div>
          <span className="text-[11px] text-muted">
            <span className="font-mono tabular-nums text-ink">{fmtNum(total)}</span> من{' '}
            <span className="font-mono tabular-nums">{fmtNum(totalAll)}</span> طالب
          </span>
        </div>

        {error ? (
          <div className="p-4"><Banner tone="danger">{error}</Banner></div>
        ) : loading && rows.length === 0 ? (
          <SkeletonRows rows={6} />
        ) : rows.length === 0 ? (
          <Empty
            icon={Users}
            action={
              canManage ? (
                <button type="button" className="btn btn-outline !py-1" onClick={() => setNewOpen(true)}>
                  <UserPlus size={13} />
                  طالب جديد
                </button>
              ) : undefined
            }
          >
            لا توجد نتائج
          </Empty>
        ) : (
          <table className="w-full">
            <thead className="sticky-head">
              <tr>
                <th className="th">الطالب</th>
                <th className="th">السن / المرحلة</th>
                <th className="th">ولي الأمر</th>
                <th className="th">الهاتف</th>
                <th className="th">الاشتراكات</th>
                <th className="th"></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s: any) => {
                const enrollment = Array.isArray(s.enrollments) ? s.enrollments[0] : null;
                return (
                  <tr
                    key={s.id}
                    className="cursor-pointer border-t border-line-subdued transition-colors hover:bg-subtle"
                    onClick={() => setSelected(s)}
                  >
                    <td className="td">
                      <div className="flex items-center gap-2.5">
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-petrol-tint text-[11px] font-bold text-petrol">
                          {`${(s.firstName || '').trim().charAt(0)}${(s.lastName || '').trim().charAt(0)}`}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{personName(s.firstName, s.lastName)}</p>
                          <p className="mt-0.5 font-mono text-[11px] text-muted">{s.code || '—'}</p>
                        </div>
                      </div>
                    </td>
                    <td className="td text-muted">
                      {s.age != null ? `${fmtNum(s.age)} سنة` : '—'}
                      {s.grade ? ` · ${s.grade}` : ''}
                    </td>
                    <td className="td">{personName(s.customer?.firstName, s.customer?.lastName) || '—'}</td>
                    <td className="td font-mono tabular-nums" dir="ltr">{s.customer?.phone || s.phone || '—'}</td>
                    <td className="td">
                      {enrollment ? (
                        <span className="text-muted">
                          {enrollment.package?.name || 'باقة'}
                          {Number(s.enrollments.length) > 1 ? ` +${fmtNum(Number(s.enrollments.length) - 1)}` : ''}
                        </span>
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                    <td className="td text-end">
                      <button
                        type="button"
                        className="btn btn-outline !py-1"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelected(s);
                        }}
                      >
                        عرض
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-[11px] text-muted">
            <span>
              صفحة <span className="font-mono tabular-nums">{fmtNum(page)}</span> من{' '}
              <span className="font-mono tabular-nums">{fmtNum(totalPages)}</span>
            </span>
            <div className="flex gap-1">
              <button type="button" className="btn btn-outline !py-1" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                السابق
              </button>
              <button type="button" className="btn btn-outline !py-1" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                التالي
              </button>
            </div>
          </div>
        )}
      </section>

      {selected && (
        <StudentDrawer
          student={selected}
          canCollect={canCollect}
          canManageIssues={canManageIssues}
          onClose={() => setSelected(null)}
          onCollect={(enrollment, remaining) => setPayTarget({ student: selected, enrollment, remaining })}
        />
      )}

      {payTarget && (
        <PaymentDialog
          title={`تحصيل من ${personName(payTarget.student.firstName, payTarget.student.lastName)}`}
          subtitle={payTarget.enrollment.package?.name}
          remaining={payTarget.remaining}
          target={{ enrollmentId: payTarget.enrollment.id }}
          onClose={() => setPayTarget(null)}
          onDone={(message) => {
            setPayTarget(null);
            setSelected(null);
            toast(message);
            void reload();
          }}
        />
      )}

      {newOpen && (
        <NewStudentDialog
          onClose={() => setNewOpen(false)}
          onDone={(message) => {
            setNewOpen(false);
            setSearch('');
            setQuery('');
            setPage(1);
            toast(message);
            void reload();
          }}
        />
      )}
    </div>
  );
}
