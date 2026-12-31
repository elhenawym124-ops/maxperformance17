import { Users } from 'lucide-react';
import { fmtDate, fmtNum } from '../lib/format';
import { Drawer } from './Drawer';
import { Empty } from './Empty';
import { StatusChip } from './StatusChip';

export function AbsenceAlertsDialog({ alerts, onClose }: { alerts: any[]; onClose: () => void }) {
  return (
    <Drawer title="متابعة الغياب المتكرر" subtitle={`${fmtNum(alerts.length)} طالب يحتاج متابعة`} onClose={onClose}>
      {alerts.length === 0 ? (
        <Empty icon={Users}>لا يوجد غياب متكرر</Empty>
      ) : (
        alerts.map((a: any) => (
          <div
            key={`${a.studentId}-${a.groupName || ''}`}
            className="flex items-center justify-between gap-3 border-b border-line-subdued px-4 py-2.5 last:border-b-0"
          >
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold">{a.studentName || '—'}</p>
              <p className="mt-0.5 text-[11px] text-muted">
                {a.groupName || '—'} · آخر حضور {fmtDate(a.lastSessionAt)}
              </p>
              {a.parentPhone && (
                <p className="mt-0.5 font-mono text-[11px] text-muted" dir="ltr">{a.parentPhone}</p>
              )}
            </div>
            <StatusChip label={`${fmtNum(a.streak)} غياب متتالي`} tone="danger" />
          </div>
        ))
      )}
    </Drawer>
  );
}
