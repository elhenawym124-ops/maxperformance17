import { useEffect, useState } from 'react';
import { apiRequest } from '../api';
import { fmtNum, fmtTime } from '../lib/format';
import { ATTENDANCE_OPTIONS } from '../lib/labels';
import { Drawer } from './Drawer';
import { Banner } from './Banner';
import { Empty } from './Empty';
import { SkeletonRows } from './Skeleton';
import { Spinner } from './Spinner';

type Mark = 'PRESENT' | 'ABSENT' | 'EXCUSED';

export function AttendanceDrawer({
  session,
  onClose,
  onDone,
  onNotice,
}: {
  session: any;
  onClose: () => void;
  onDone: () => void;
  onNotice: (text: string, tone?: 'success' | 'danger') => void;
}) {
  const [group, setGroup] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [marks, setMarks] = useState<Record<string, Mark>>({});
  const [topic, setTopic] = useState(session.topic || '');
  const [notifyAbsent, setNotifyAbsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      const res = await apiRequest('GET', `/api/v1/education/groups/${session.groupId}`);
      if (!alive) return;
      if (res.ok) {
        const g = res.body?.data;
        setGroup(g);
        const initial: Record<string, Mark> = {};
        for (const m of g?.members || []) {
          if (String(m.status || '').toUpperCase() === 'ACTIVE') initial[m.studentId] = 'PRESENT';
        }
        setMarks(initial);
      } else {
        setLoadError(res.error || 'تعذر تحميل المجموعة');
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [session.groupId]);

  const activeMembers: any[] = (group?.members || []).filter(
    (m: any) => String(m.status || '').toUpperCase() === 'ACTIVE'
  );
  const present = activeMembers.filter((m: any) => (marks[m.studentId] || 'PRESENT') === 'PRESENT').length;
  const absent = activeMembers.filter((m: any) => marks[m.studentId] === 'ABSENT').length;
  const excused = activeMembers.filter((m: any) => marks[m.studentId] === 'EXCUSED').length;
  const markAllPresent = () => {
    const next: Record<string, Mark> = {};
    for (const m of activeMembers) next[m.studentId] = 'PRESENT';
    setMarks(next);
  };

  const save = async () => {
    if (activeMembers.length === 0) {
      setError('لا يوجد طلاب نشطون في المجموعة');
      return;
    }
    setBusy(true);
    setError('');
    const res = await apiRequest('POST', `/api/v1/education/groups/${session.groupId}/sessions`, undefined, {
      sessionId: session.id,
      sessionDate: session.scheduledAt,
      teacherId: session.teacher?.id || group?.teacherId || null,
      topic: topic.trim() || undefined,
      notifyAbsentWhatsApp: notifyAbsent,
      attendanceList: activeMembers.map((m: any) => ({
        studentId: m.studentId,
        status: marks[m.studentId] || 'PRESENT',
      })),
    });
    setBusy(false);
    if (res.ok) {
      onNotice(res.body?.data?.message || 'تم تسجيل الحضور', 'success');
      onDone();
      onClose();
    } else {
      setError(res.error || 'تعذر حفظ الحضور');
    }
  };

  return (
    <Drawer
      title={session.groupName || group?.name || 'المجموعة'}
      subtitle={`${fmtTime(session.scheduledAt)} · ${session.subject?.name || group?.subjectName || ''}${session.room ? ` · ${session.room}` : ''}`}
      onClose={onClose}
      footer={
        <div className="space-y-3">
          {error && <Banner tone="danger" onClose={() => setError('')}>{error}</Banner>}
          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-muted">
            <input type="checkbox" className="accent-petrol" checked={notifyAbsent} onChange={(e) => setNotifyAbsent(e.target.checked)} />
            إشعار ولي الأمر عند الغياب (واتساب)
          </label>
          <button type="button" className="btn btn-primary w-full py-2" disabled={busy || loading || Boolean(loadError)} onClick={() => void save()}>
            {busy ? (<><Spinner /> جارٍ الحفظ…</>) : 'حفظ الحضور'}
          </button>
        </div>
      }
    >
      {loading ? (
        <SkeletonRows rows={5} />
      ) : loadError ? (
        <div className="p-4"><Banner tone="danger">{loadError}</Banner></div>
      ) : activeMembers.length === 0 ? (
        <Empty>لا يوجد طلاب نشطون في هذه المجموعة</Empty>
      ) : (
        <div>
          <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-line bg-surface px-4 py-2.5">
            <div className="flex items-center gap-1.5 text-[11px] font-medium">
              <span className="rounded-full bg-success/10 px-2 py-0.5 text-success">حاضر {fmtNum(present)}</span>
              <span className="rounded-full bg-danger/10 px-2 py-0.5 text-danger">غائب {fmtNum(absent)}</span>
              <span className="rounded-full bg-warning/10 px-2 py-0.5 text-warning">معذور {fmtNum(excused)}</span>
            </div>
            <button type="button" className="btn btn-ghost !px-2 !py-1 text-petrol" onClick={markAllPresent}>
              الكل حاضر
            </button>
          </div>
          <div className="border-b border-line-subdued px-4 py-3">
            <label className="label" htmlFor="att-topic">موضوع الحصة</label>
            <input id="att-topic" className="input w-full" value={topic} onChange={(e) => setTopic(e.target.value)} />
          </div>
          {activeMembers.map((m: any) => (
            <div key={m.studentId} className="flex items-center justify-between gap-3 border-b border-line-subdued px-4 py-2.5 last:border-b-0">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold">{m.studentName}</p>
                {m.guardianPhone && <p className="mt-0.5 font-mono text-[11px] text-muted" dir="ltr">{m.guardianPhone}</p>}
              </div>
              <div className="flex shrink-0 overflow-hidden rounded-lg border border-line">
                {ATTENDANCE_OPTIONS.map((opt) => {
                  const selected = (marks[m.studentId] || 'PRESENT') === opt.value;
                  const tone =
                    selected && opt.value === 'PRESENT'
                      ? 'bg-success text-white'
                      : selected && opt.value === 'ABSENT'
                        ? 'bg-danger text-white'
                        : selected
                          ? 'bg-warning text-white'
                          : 'bg-surface text-muted hover:bg-hover';
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setMarks((prev) => ({ ...prev, [m.studentId]: opt.value as Mark }))}
                      className={`px-2.5 py-1 text-[11px] font-semibold transition-colors active:scale-[0.97] ${tone}`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </Drawer>
  );
}
