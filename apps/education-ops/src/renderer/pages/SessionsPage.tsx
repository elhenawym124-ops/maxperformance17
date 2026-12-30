import { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { SessionUser } from '../../shared/types';
import { useApi } from '../hooks/useApi';
import { dayRange, fmtNum, todayStr } from '../lib/format';
import { SESSION_STATUS } from '../lib/labels';
import { Banner } from '../components/Banner';
import { Empty } from '../components/Empty';
import { SessionLine } from '../components/SessionLine';
import { AttendanceDrawer } from '../components/AttendanceDrawer';

const STATUS_FILTERS = ['ALL', 'SCHEDULED', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];
const TYPE_FILTERS = [
  { value: 'ALL', label: 'الكل' },
  { value: 'PRIVATE', label: 'فردية' },
  { value: 'GROUP', label: 'جماعية' },
];

export function SessionsPage({ user }: { user: SessionUser }) {
  const [date, setDate] = useState(todayStr());
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [attendance, setAttendance] = useState<any>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const range = useMemo(() => dayRange(date), [date]);
  const { body, loading, error, reload } = useApi('/api/v1/education/sessions', range);

  const all: any[] = Array.isArray(body?.data)
    ? [...body.data].sort(
        (a: any, b: any) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
      )
    : [];
  const rows = all.filter(
    (s) =>
      (statusFilter === 'ALL' || s.status === statusFilter) &&
      (typeFilter === 'ALL' || s.sessionType === typeFilter)
  );

  return (
    <div className="mx-auto w-full max-w-[1280px] px-6 py-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-lg font-bold">الحصص</h1>
        <button type="button" className="btn btn-outline" onClick={() => void reload()} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          تحديث
        </button>
      </div>

      {notice && (
        <div className="mb-3">
          <Banner tone={notice.tone} onClose={() => setNotice(null)}>{notice.text}</Banner>
        </div>
      )}

      <section className="overflow-hidden rounded-xl border border-line bg-surface">
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="input font-mono"
            dir="ltr"
            aria-label="التاريخ"
          />
          <div className="flex gap-1">
            {TYPE_FILTERS.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => setTypeFilter(t.value)}
                className={`chip-btn ${typeFilter === t.value ? 'border-petrol bg-petrol text-white' : 'border-line bg-surface text-muted hover:bg-hover'}`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1">
            {STATUS_FILTERS.map((value) => (
              <button
                key={value}
                type="button"
                onClick={() => setStatusFilter(value)}
                className={`chip-btn ${statusFilter === value ? 'border-petrol bg-petrol text-white' : 'border-line bg-surface text-muted hover:bg-hover'}`}
              >
                {value === 'ALL' ? 'كل الحالات' : SESSION_STATUS[value]?.label || value}
              </button>
            ))}
          </div>
          <span className="ms-auto font-mono text-[11px] tabular-nums text-muted">{fmtNum(rows.length)} حصة</span>
        </div>

        {error ? (
          <div className="p-4"><Banner tone="danger">{error}</Banner></div>
        ) : loading ? (
          <Empty>جارٍ التحميل…</Empty>
        ) : rows.length === 0 ? (
          <Empty>لا توجد حصص مطابقة</Empty>
        ) : (
          <div>
            {rows.map((s) => (
              <SessionLine
                key={`${s.sessionType}-${s.id}`}
                session={s}
                user={user}
                onChanged={() => void reload()}
                onNotice={(text, tone = 'success') => setNotice({ tone, text })}
                onOpenAttendance={setAttendance}
              />
            ))}
          </div>
        )}
      </section>

      {attendance && (
        <AttendanceDrawer
          session={attendance}
          onClose={() => setAttendance(null)}
          onDone={() => void reload()}
          onNotice={(text, tone = 'success') => setNotice({ tone, text })}
        />
      )}
    </div>
  );
}
