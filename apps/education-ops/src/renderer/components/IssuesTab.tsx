import { useState } from 'react';
import { ClipboardList, Plus } from 'lucide-react';
import { apiRequest } from '../api';
import { fmtDate } from '../lib/format';
import type { Tone } from '../lib/labels';
import { toast } from '../lib/toast';
import { Banner } from './Banner';
import { Empty } from './Empty';
import { NewIssueDialog } from './NewIssueDialog';
import { SkeletonRows } from './Skeleton';
import { StatusChip } from './StatusChip';

const CATEGORY_LABELS: Record<string, string> = {
  COMPLAINT: 'شكوى',
  NOTE: 'ملاحظة',
  MAINTENANCE: 'صيانة',
  OTHER: 'أخرى',
};
const SEVERITY: Record<string, { label: string; tone: Tone }> = {
  HIGH: { label: 'عالية', tone: 'danger' },
  MEDIUM: { label: 'متوسطة', tone: 'warn' },
  LOW: { label: 'منخفضة', tone: 'neutral' },
};

export function IssuesTab({
  issues,
  loading,
  error,
  canManage,
  reload,
}: {
  issues: any[];
  loading: boolean;
  error?: string;
  canManage: boolean;
  reload: () => void;
}) {
  const [newOpen, setNewOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const resolve = async (id: string) => {
    setBusyId(id);
    const res = await apiRequest('PATCH', `/api/v1/education/groups/ops-issues/${id}`, undefined, {
      status: 'RESOLVED',
    });
    setBusyId(null);
    if (res.ok) {
      toast(res.body?.message || 'تم تحديث الملاحظة');
      reload();
    } else {
      toast(res.error || 'تعذر تحديث الملاحظة', 'danger');
    }
  };

  return (
    <div>
      {error && <div className="p-4"><Banner tone="danger">{error}</Banner></div>}
      {canManage && (
        <div className="flex justify-end border-b border-line px-4 py-2.5">
          <button type="button" className="btn btn-primary !py-1" onClick={() => setNewOpen(true)}>
            <Plus size={14} />
            ملاحظة جديدة
          </button>
        </div>
      )}
      {loading && issues.length === 0 ? (
        <SkeletonRows rows={3} />
      ) : issues.length === 0 ? (
        <Empty icon={ClipboardList}>لا توجد شكاوى أو ملاحظات مفتوحة</Empty>
      ) : (
        <table className="w-full">
          <thead className="sticky-head">
            <tr>
              <th className="th">الموضوع</th>
              <th className="th">النوع</th>
              <th className="th">الأهمية</th>
              <th className="th">ملاحظات</th>
              <th className="th">التاريخ</th>
              {canManage && <th className="th"></th>}
            </tr>
          </thead>
          <tbody>
            {issues.map((issue: any) => {
              const sev = SEVERITY[issue.severity] || SEVERITY.MEDIUM;
              return (
                <tr key={issue.id} className="border-t border-line-subdued transition-colors hover:bg-subtle">
                  <td className="td">
                    <p className="font-semibold">{issue.title || '—'}</p>
                    {issue.studentName && (
                      <p className="mt-0.5 text-[11px] text-muted">
                        {issue.studentName}
                        {issue.phone ? ` · ${issue.phone}` : ''}
                      </p>
                    )}
                  </td>
                  <td className="td text-muted">{CATEGORY_LABELS[issue.category] || issue.category || '—'}</td>
                  <td className="td"><StatusChip label={sev.label} tone={sev.tone} /></td>
                  <td className="td max-w-[240px] truncate text-muted" title={issue.description || ''}>{issue.description || '—'}</td>
                  <td className="td text-muted">{fmtDate(issue.createdAt)}</td>
                  {canManage && (
                    <td className="td text-end">
                      <button type="button" className="btn btn-outline !py-1" disabled={busyId === issue.id} onClick={() => void resolve(issue.id)}>
                        تم الحل
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {newOpen && (
        <NewIssueDialog
          onClose={() => setNewOpen(false)}
          onDone={(message) => {
            setNewOpen(false);
            toast(message);
            reload();
          }}
        />
      )}
    </div>
  );
}
