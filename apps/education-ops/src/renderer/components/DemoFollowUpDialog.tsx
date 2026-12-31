import { useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { apiRequest } from '../api';
import { fmtDayLabel, fmtNum } from '../lib/format';
import { Drawer } from './Drawer';
import { Banner } from './Banner';
import { Empty } from './Empty';
import { SkeletonRows } from './Skeleton';
import { StatusChip } from './StatusChip';
import { ConvertAttendeeDialog } from './ConvertAttendeeDialog';
import { toast } from '../lib/toast';

export function DemoFollowUpDialog({
  events,
  canConvert = false,
  onChanged,
  onClose,
}: {
  events: any[];
  canConvert?: boolean;
  onChanged?: () => void;
  onClose: () => void;
}) {
  const pendingEvents = events
    .map((e) => ({ ...e, pending: Math.max(0, Number(e.attendedCount || 0) - Number(e.convertedCount || 0)) }))
    .filter((e) => e.pending > 0);
  const [selectedId, setSelectedId] = useState<string>(pendingEvents[0]?.id || '');
  const [attendees, setAttendees] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  const [convertFor, setConvertFor] = useState<any>(null);

  useEffect(() => {
    if (!selectedId) return;
    let alive = true;
    setLoading(true);
    setError('');
    (async () => {
      const res = await apiRequest('GET', `/api/v1/education/demo-day/${selectedId}`);
      if (!alive) return;
      if (res.ok) {
        const rows = Array.isArray(res.body?.data?.attendees) ? res.body.data.attendees : [];
        setAttendees(
          rows.filter(
            (a: any) =>
              String(a.conversionStatus || '').toUpperCase() !== 'CONVERTED' &&
              ['ATTENDED', 'REGISTERED'].includes(String(a.attendanceStatus || '').toUpperCase())
          )
        );
      } else {
        setError(res.error || 'تعذر تحميل الحضور');
        setAttendees([]);
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [selectedId, tick]);

  const selected = pendingEvents.find((e) => e.id === selectedId);

  return (
    <>
    <Drawer title="متابعة الديمو داي" subtitle={`${fmtNum(pendingEvents.length)} فعالية فيها متابعات`} onClose={onClose}>
      {pendingEvents.length === 0 ? (
        <Empty icon={Users}>لا توجد متابعات معلقة</Empty>
      ) : (
        <div>
          <div className="flex flex-wrap gap-1.5 border-b border-line px-4 py-3">
            {pendingEvents.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={() => setSelectedId(ev.id)}
                className={`chip-btn ${ev.id === selectedId ? 'border-petrol bg-petrol text-white' : 'border-line bg-surface text-muted hover:bg-hover'}`}
              >
                {ev.title} ({fmtNum(ev.pending)})
              </button>
            ))}
          </div>
          {selected && (
            <div className="border-b border-line-subdued px-4 py-2.5 text-[11px] text-muted">
              {fmtDayLabel(new Date(selected.scheduledAt))}
              {selected.subjectName ? ` · ${selected.subjectName}` : ''}
              {` · حضر ${fmtNum(selected.attendedCount)} · تحول ${fmtNum(selected.convertedCount)}`}
            </div>
          )}
          {loading ? (
            <SkeletonRows rows={4} />
          ) : error ? (
            <div className="p-4"><Banner tone="danger">{error}</Banner></div>
          ) : attendees.length === 0 ? (
            <Empty icon={Users}>لا يوجد حضور يحتاج متابعة</Empty>
          ) : (
            attendees.map((a: any) => {
              const attended = String(a.attendanceStatus || '').toUpperCase() === 'ATTENDED';
              return (
                <div key={a.id} className="flex items-center justify-between gap-3 border-b border-line-subdued px-4 py-2.5 last:border-b-0">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold">{a.studentName || '—'}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-muted" dir="ltr">{a.phone || '—'}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <StatusChip label={attended ? 'حضر' : 'مسجل'} tone={attended ? 'success' : 'info'} />
                    {canConvert && (
                      <button type="button" className="btn btn-outline !py-1" onClick={() => setConvertFor(a)}>
                        تحويل لطالب
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </Drawer>
    {convertFor && (
      <ConvertAttendeeDialog
        attendee={convertFor}
        onClose={() => setConvertFor(null)}
        onDone={(message) => {
          setConvertFor(null);
          toast(message);
          setTick((t) => t + 1);
          onChanged?.();
        }}
      />
    )}
    </>
  );
}
