import { useState } from 'react';
import type { SessionUser } from '../../shared/types';
import { apiRequest, hasPerm } from '../api';
import { fmtNum, fmtTime, personName } from '../lib/format';
import { SESSION_STATUS } from '../lib/labels';
import { StatusChip } from './StatusChip';
import { Spinner } from './Spinner';
import { SubstituteTeacherDialog } from './SubstituteTeacherDialog';

export function SessionLine({
  session,
  user,
  onChanged,
  onNotice,
  onOpenAttendance,
}: {
  session: any;
  user: SessionUser;
  onChanged: () => void;
  onNotice: (text: string, tone?: 'success' | 'danger') => void;
  onOpenAttendance: (session: any) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [subOpen, setSubOpen] = useState(false);
  const isGroup = session.sessionType === 'GROUP';
  const status = SESSION_STATUS[session.status] || { label: session.status || '—', tone: 'neutral' as const };
  const canManage = hasPerm(user, 'education.sessions.manage');
  const title = isGroup
    ? session.groupName || 'مجموعة'
    : personName(session.student?.firstName, session.student?.lastName) || 'طالب';
  const meta = [session.subject?.name, session.teacher?.name, session.room].filter(Boolean).join(' · ');
  const minutes = Number(session.plannedDuration) || 60;

  const confirm = async () => {
    if (!window.confirm(`تأكيد حصة ${title}؟ سيتم خصم ${fmtNum(minutes / 60)} ساعة من رصيد الباقة.`)) return;
    setBusy(true);
    const res = await apiRequest('PUT', `/api/v1/education/sessions/${session.id}/confirm`, undefined, {
      actualDuration: minutes,
    });
    setBusy(false);
    if (res.ok) {
      onNotice('تم تأكيد الحصة وخصم الساعات');
      onChanged();
    } else {
      onNotice(res.error || 'تعذر تأكيد الحصة', 'danger');
    }
  };

  const cancel = async () => {
    if (!window.confirm(`إلغاء حصة ${title}؟`)) return;
    setBusy(true);
    const res = await apiRequest('PUT', `/api/v1/education/sessions/${session.id}/cancel`);
    setBusy(false);
    if (res.ok) {
      onNotice('تم إلغاء الحصة');
      onChanged();
    } else {
      onNotice(res.error || 'تعذر إلغاء الحصة', 'danger');
    }
  };

  return (
    <>
    <div className="flex items-center gap-3 border-b border-line-subdued px-4 py-2.5 last:border-b-0">
      <div className="w-[62px] shrink-0 text-end">
        <p className="font-mono text-[13px] font-medium tabular-nums" dir="ltr">{fmtTime(session.scheduledAt)}</p>
        <p className="mt-0.5 font-mono text-[11px] text-muted" dir="ltr">{fmtNum(minutes)}د</p>
      </div>
      <div className="h-8 w-px shrink-0 bg-line-subdued" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <p className="truncate text-xs font-semibold">{title}</p>
          <StatusChip label={isGroup ? 'جماعية' : 'فردية'} tone="neutral" />
          <StatusChip label={status.label} tone={status.tone} />
          {isGroup && Number(session.presentCount || 0) + Number(session.absentCount || 0) > 0 && (
            <span className="font-mono text-[11px] text-muted">
              حضر <span className="tabular-nums">{fmtNum(session.presentCount)}</span> · غاب <span className="tabular-nums">{fmtNum(session.absentCount)}</span>
            </span>
          )}
        </div>
        {meta && <p className="mt-0.5 truncate text-[11px] text-muted">{meta}</p>}
      </div>
      {canManage && (
        <div className="flex shrink-0 items-center gap-1">
          {isGroup && session.status !== 'CANCELLED' && (
            <button type="button" className="btn btn-outline" onClick={() => onOpenAttendance(session)}>
              {session.status === 'COMPLETED' ? 'تعديل الحضور' : 'تسجيل الحضور'}
            </button>
          )}
          {isGroup && session.status === 'SCHEDULED' && (
            <button type="button" className="btn btn-ghost !px-2" onClick={() => setSubOpen(true)}>
              بديل
            </button>
          )}
          {!isGroup && session.status === 'SCHEDULED' && (
            <>
              <button type="button" className="btn btn-ghost !px-2" onClick={() => setSubOpen(true)}>
                بديل
              </button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void confirm()}>
                {busy ? <Spinner /> : 'تأكيد'}
              </button>
              <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void cancel()}>
                {busy ? <Spinner /> : 'إلغاء'}
              </button>
            </>
          )}
        </div>
      )}
    </div>
    {subOpen && (
      <SubstituteTeacherDialog
        session={session}
        title={title}
        onClose={() => setSubOpen(false)}
        onDone={(message) => {
          setSubOpen(false);
          onNotice(message);
          onChanged();
        }}
      />
    )}
    </>
  );
}
