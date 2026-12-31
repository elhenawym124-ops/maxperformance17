import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CalendarDays, CalendarX, DoorOpen, FileText, RefreshCw, Wallet } from 'lucide-react';
import type { SessionUser } from '../../shared/types';
import { apiRequest, hasPerm } from '../api';
import { dayRange, fmtDayLabel, fmtMoney, fmtNum, fmtTime, personName, todayStr } from '../lib/format';
import { toast } from '../lib/toast';
import { Banner } from '../components/Banner';
import { SessionLine } from '../components/SessionLine';
import { StatusChip } from '../components/StatusChip';
import { AttendanceDrawer } from '../components/AttendanceDrawer';
import { Kpi, MonoNumber } from '../components/Kpi';
import { Money } from '../components/Money';
import { Empty } from '../components/Empty';
import { SkeletonRows } from '../components/Skeleton';
import { DailyReportDialog } from '../components/DailyReportDialog';
import { DemoFollowUpDialog } from '../components/DemoFollowUpDialog';
import { AbsenceAlertsDialog } from '../components/AbsenceAlertsDialog';

export function TodayPage({
  user,
  onNavigate,
}: {
  user: SessionUser;
  onNavigate?: (page: 'sessions' | 'followups', tab?: 'enrollments' | 'groups' | 'promises' | 'issues') => void;
}) {
  const [sessions, setSessions] = useState<any[]>([]);
  const [rooms, setRooms] = useState<any>(null);
  const [summary, setSummary] = useState<any>(null);
  const [dues, setDues] = useState<any>(null);
  const [renewals, setRenewals] = useState<any>(null);
  const [promises, setPromises] = useState<any[]>([]);
  const [demoEvents, setDemoEvents] = useState<any[]>([]);
  const [openIssues, setOpenIssues] = useState<any[]>([]);
  const [absenceAlerts, setAbsenceAlerts] = useState<any[]>([]);
  const [overdueGroups, setOverdueGroups] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attendance, setAttendance] = useState<any>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [absenceOpen, setAbsenceOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const range = dayRange(todayStr());
    const now = new Date();
    const yesterdayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0, 0);
    const [s, r, p, past, d, rep, pr, dm, oi, ab] = await Promise.all([
      apiRequest('GET', '/api/v1/education/sessions', range),
      apiRequest('GET', '/api/v1/education/groups/rooms/live'),
      apiRequest('GET', '/api/v1/education/finance/payments/summary'),
      apiRequest('GET', '/api/v1/education/sessions', { from: yesterdayStart.toISOString(), to: range.to }),
      apiRequest('GET', '/api/v1/education/finance/dues'),
      apiRequest('GET', '/api/v1/education/enrollments/renewals-report', { months: 6 }),
      apiRequest('GET', '/api/v1/education/finance/promises', { status: 'OPEN' }),
      apiRequest('GET', '/api/v1/education/demo-day'),
      apiRequest('GET', '/api/v1/education/groups/ops-issues', { status: 'OPEN' }),
      apiRequest('GET', '/api/v1/education/finance/absence-alerts'),
    ]);
    if (!s.ok && s.status !== 401) setError(s.error || 'تعذر تحميل حصص اليوم');
    setSessions(
      s.ok && Array.isArray(s.body?.data)
        ? [...s.body.data].sort(
            (a: any, b: any) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
          )
        : []
    );
    if (r.ok) setRooms(r.body?.data || null);
    if (p.ok) setSummary(p.body?.data || null);
    if (d.ok) setDues(d.body?.data || null);
    if (rep.ok) setRenewals(rep.body?.data || null);
    if (pr.ok && Array.isArray(pr.body?.data)) setPromises(pr.body.data);
    else setPromises([]);
    if (dm.ok && Array.isArray(dm.body?.data)) setDemoEvents(dm.body.data);
    else setDemoEvents([]);
    if (oi.ok && Array.isArray(oi.body?.data)) setOpenIssues(oi.body.data);
    else setOpenIssues([]);
    if (ab.ok && Array.isArray(ab.body?.data)) setAbsenceAlerts(ab.body.data);
    else setAbsenceAlerts([]);

    const nowMs = Date.now();
    const pastSessions: any[] = past.ok && Array.isArray(past.body?.data) ? past.body.data : [];
    setOverdueGroups(
      pastSessions
        .filter(
          (x) =>
            x.sessionType === 'GROUP' &&
            x.status === 'SCHEDULED' &&
            new Date(x.scheduledAt).getTime() + (Number(x.plannedDuration) || 60) * 60000 < nowMs
        )
        .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime())
    );
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const doneCount = sessions.filter((s) => ['CONFIRMED', 'COMPLETED'].includes(s.status)).length;
  const roomSummary = rooms?.summary;
  const roomsList: any[] = (rooms?.branches || []).flatMap((b: any) =>
    (b.rooms || []).map((r: any) => ({ ...r, branchName: b.name }))
  );

  type OpsTask = { key: string; title: string; meta: string; action: string; primary?: boolean; run: () => void };
  const tasks: OpsTask[] = [];
  if (overdueGroups.length > 0) {
    tasks.push({
      key: 'attendance',
      title: 'حضور مجموعات غير مسجل',
      meta: `${fmtNum(overdueGroups.length)} حصة منتهية بدون تسجيل حضور`,
      action: 'تسجيل الحضور',
      primary: true,
      run: () => setAttendance(overdueGroups[0]),
    });
  }
  const overdueAmount = Number(dues?.totals?.overdueAmount) || 0;
  if (overdueAmount > 0) {
    tasks.push({
      key: 'dues',
      title: 'أقساط متأخرة',
      meta: `${fmtNum(dues?.totals?.overdueStudents)} طالب · ${fmtMoney(overdueAmount)}`,
      action: 'متابعة',
      run: () => onNavigate?.('followups', 'enrollments'),
    });
  }
  const groupRenewals: any[] = Array.isArray(dues?.groupRenewals) ? dues.groupRenewals : [];
  if (groupRenewals.length > 0) {
    const total = groupRenewals.reduce((sum, g) => sum + (Number(g.remaining) || 0), 0);
    tasks.push({
      key: 'group-renewals',
      title: 'تجديدات مجموعات مستحقة',
      meta: `${fmtNum(groupRenewals.length)} طالب · ${fmtMoney(total)}`,
      action: 'متابعة',
      run: () => onNavigate?.('followups', 'groups'),
    });
  }
  const expiring = Number(renewals?.expiringIn7Days) || 0;
  if (expiring > 0) {
    tasks.push({
      key: 'expiring',
      title: 'اشتراكات تنتهي خلال 7 أيام',
      meta: `${fmtNum(expiring)} اشتراك`,
      action: 'متابعة',
      run: () => onNavigate?.('followups', 'enrollments'),
    });
  }
  const endOfDay = new Date();
  endOfDay.setHours(23, 59, 59, 999);
  const duePromises = promises.filter(
    (p) => String(p.status || 'OPEN') === 'OPEN' && new Date(p.promisedDate).getTime() <= endOfDay.getTime()
  );
  if (duePromises.length > 0) {
    const total = duePromises.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    tasks.push({
      key: 'promises',
      title: 'وعود سداد مستحقة',
      meta: `${fmtNum(duePromises.length)} وعد · ${fmtMoney(total)}`,
      action: 'متابعة',
      run: () => onNavigate?.('followups', 'promises'),
    });
  }
  const demoPendingCount = demoEvents.reduce(
    (sum, e) => sum + Math.max(0, (Number(e.attendedCount) || 0) - (Number(e.convertedCount) || 0)),
    0
  );
  if (demoPendingCount > 0) {
    tasks.push({
      key: 'demo',
      title: 'متابعة الديمو داي',
      meta: `${fmtNum(demoPendingCount)} مهتم حضروا ولم يتحولوا`,
      action: 'عرض',
      run: () => setDemoOpen(true),
    });
  }
  if (openIssues.length > 0) {
    tasks.push({
      key: 'issues',
      title: 'شكاوى وملاحظات مفتوحة',
      meta: `${fmtNum(openIssues.length)} بانتظار الحل`,
      action: 'متابعة',
      run: () => onNavigate?.('followups', 'issues'),
    });
  }
  if (absenceAlerts.length > 0) {
    tasks.push({
      key: 'absence',
      title: 'غياب متكرر يحتاج متابعة',
      meta: `${fmtNum(absenceAlerts.length)} طالب`,
      action: 'مراجعة',
      run: () => setAbsenceOpen(true),
    });
  }

  return (
    <div className="animate-page mx-auto w-full max-w-[1280px] px-6 py-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold">لوحة اليوم</h1>
          <p className="mt-0.5 text-xs text-muted">{fmtDayLabel(new Date())}</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn btn-outline" onClick={() => setReportOpen(true)}>
            <FileText size={14} />
            تقرير اليوم
          </button>
          <button type="button" className="btn btn-outline" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            تحديث
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-3">
          <Banner tone="danger" onClose={() => setError('')}>{error}</Banner>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-line bg-surface">
        <div className="grid grid-cols-4 divide-x divide-x-reverse divide-line-subdued border-b border-line">
          <Kpi icon={CalendarDays} label="حصص اليوم" value={<MonoNumber>{fmtNum(sessions.length)}</MonoNumber>} hint={`${fmtNum(doneCount)} مؤكدة / مكتملة`} />
          <Kpi
            icon={DoorOpen}
            label="القاعات الآن"
            value={
              <span className="font-mono tabular-nums" dir="ltr">
                {roomSummary ? `${fmtNum(roomSummary.occupiedRooms)} / ${fmtNum(roomSummary.totalRooms)}` : '—'}
              </span>
            }
            hint="قاعات مشغولة"
          />
          <Kpi icon={Wallet} label="تحصيل اليوم" value={<Money value={summary?.today?.amount ?? 0} className="font-semibold" />} hint={summary ? `${fmtNum(summary.today?.count)} عملية` : ''} />
          <Kpi
            icon={AlertTriangle}
            valueClassName={(Number(summary?.overdueInstallments?.amount) || 0) > 0 ? 'text-danger' : ''}
            label="أقساط متأخرة"
            value={<Money value={summary?.overdueInstallments?.amount ?? 0} className="font-semibold" />}
            hint={summary ? `${fmtNum(summary.overdueInstallments?.count)} قسط` : ''}
          />
        </div>

        {tasks.length > 0 && (
          <div className="border-b border-line">
            <div className="flex items-center justify-between px-4 py-3">
              <h2 className="text-[13px] font-bold">مهام اليوم</h2>
              <span className="font-mono text-[11px] tabular-nums text-muted">{fmtNum(tasks.length)}</span>
            </div>
            <div className="border-t border-line-subdued">
              {tasks.map((task) => (
                <div key={task.key} className="flex items-center gap-3 border-b border-line-subdued px-4 py-2.5 last:border-b-0">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">{task.title}</p>
                    <p className="mt-0.5 truncate text-[11px] text-muted">{task.meta}</p>
                  </div>
                  <button
                    type="button"
                    className={`btn ${task.primary ? 'btn-accent' : 'btn-outline'} !py-1`}
                    onClick={task.run}
                  >
                    {task.action}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between px-4 py-3">
          <h2 className="text-[13px] font-bold">خط حصص اليوم</h2>
          <span className="font-mono text-[11px] tabular-nums text-muted">{fmtNum(sessions.length)}</span>
        </div>

        {loading ? (
          <SkeletonRows rows={4} />
        ) : sessions.length === 0 ? (
          <Empty icon={CalendarX}>لا توجد حصص مجدولة اليوم</Empty>
        ) : (
          <div className="border-t border-line-subdued">
            {sessions.map((s) => (
              <SessionLine
                key={`${s.sessionType}-${s.id}`}
                session={s}
                user={user}
                onChanged={() => void load()}
                onNotice={(text, tone = 'success') => toast(text, tone)}
                onOpenAttendance={setAttendance}
              />
            ))}
          </div>
        )}
      </section>

      <section className="mt-4 rounded-xl border border-line bg-surface">
        <div className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="text-[13px] font-bold">القاعات الآن</h2>
          <span className="font-mono text-[11px] text-muted">{rooms?.at ? fmtTime(rooms.at) : ''}</span>
        </div>
        {roomsList.length === 0 ? (
          <Empty icon={DoorOpen}>لا توجد قاعات مسجلة</Empty>
        ) : (
          <table className="w-full">
            <thead className="sticky-head">
              <tr>
                <th className="th">القاعة</th>
                <th className="th">الفرع</th>
                <th className="th">الحالة</th>
                <th className="th">الآن</th>
                <th className="th">القادمة</th>
              </tr>
            </thead>
            <tbody>
              {roomsList.map((r: any) => (
                <tr key={`${r.branchName}-${r.id}`} className="border-t border-line-subdued transition-colors hover:bg-subtle">
                  <td className="td font-semibold">{r.name}</td>
                  <td className="td text-muted">{r.branchName}</td>
                  <td className="td">
                    <StatusChip label={r.isOccupied ? 'مشغولة' : 'متاحة'} tone={r.isOccupied ? 'accent' : 'success'} />
                  </td>
                  <td className="td">
                    {r.current ? (
                      <>
                        <p className="font-medium">{r.current.groupName}</p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {r.current.teacherName || '—'} ·{' '}
                          <span className="font-mono tabular-nums" dir="ltr">{r.current.startTime}–{r.current.endTime}</span>
                        </p>
                      </>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                  <td className="td">
                    {r.next ? (
                      <>
                        <p className="font-medium">{r.next.groupName}</p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {r.next.teacherName || '—'} ·{' '}
                          <span className="font-mono tabular-nums" dir="ltr">{r.next.startTime}</span>
                        </p>
                      </>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {attendance && (
        <AttendanceDrawer
          session={attendance}
          onClose={() => setAttendance(null)}
          onDone={() => void load()}
          onNotice={(text, tone = 'success') => toast(text, tone)}
        />
      )}
      {reportOpen && (
        <DailyReportDialog
          companyName={user.company?.name}
          userName={personName(user.firstName, user.lastName) || user.email}
          onClose={() => setReportOpen(false)}
        />
      )}
      {demoOpen && (
        <DemoFollowUpDialog
          events={demoEvents}
          canConvert={hasPerm(user, 'education.demoday.manage')}
          onChanged={() => void load()}
          onClose={() => setDemoOpen(false)}
        />
      )}
      {absenceOpen && <AbsenceAlertsDialog alerts={absenceAlerts} onClose={() => setAbsenceOpen(false)} />}
    </div>
  );
}
