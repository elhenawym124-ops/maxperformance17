import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { describeApproval } from '../../../components/unified-agent-chat/describeApproval';
import { cn } from '../../../lib/utils';
import { approvalId, approvalKey, useAgentApprovals } from './useAgentApprovals';
import type { ApprovalItem, ApprovalStatus } from './useAgentApprovals';

const STATUS_TABS: { key: ApprovalStatus; label: string }[] = [
  { key: 'pending', label: 'قيد الانتظار' },
  { key: 'approved', label: 'معتمدة' },
  { key: 'rejected', label: 'مرفوضة' },
  { key: 'expired', label: 'منتهية' },
];

const FAILED_STATUSES = ['failed', 'blocked'];

function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('ar-EG', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const AgentApprovalsInboxPage: React.FC = () => {
  const [statusFilter, setStatusFilter] = useState<ApprovalStatus>('pending');
  const { items, missing, loading, error, refresh, decide } = useAgentApprovals(statusFilter);
  const [companyId, setCompanyId] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});

  const companies = [...new Map(items.map((item) => [item.companyId ?? '', item.companyName ?? ''])).entries()];
  // A company with nothing left leaves the filter, and the list goes back to all of them.
  const picked = companies.some(([id]) => id === companyId) ? companyId : '';
  const shown = picked ? items.filter((item) => item.companyId === picked) : items;

  const handleDecision = async (item: ApprovalItem, approved: boolean) => {
    const key = approvalKey(item);
    if (!approvalId(item)) return;
    setBusyKey(key);
    try {
      const reason = approved
        ? 'تم الاعتماد من مركز موافقات الوكلاء'
        : rejectReasons[key]?.trim() || 'تم الرفض من مركز موافقات الوكلاء';
      const note = await decide(item, approved, reason);
      toast.success(note || (approved ? 'تم الاعتماد والتنفيذ' : 'تم رفض الإجراء'));
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.response?.data?.detail || err?.response?.data?.error || 'فشل تنفيذ القرار';
      toast.error(msg);
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div dir="rtl" className="min-h-screen bg-card text-foreground">
      {/* Header Bar */}
      <header className="border-b border-border/70 px-3 sm:px-6 py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="size-9 rounded-lg border border-border/70 bg-muted/50 flex items-center justify-center shrink-0">
            <ShieldCheck className="size-4 text-primary" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-semibold tracking-tight truncate">
              مركز موافقات الوكلاء
            </h1>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border/70 bg-card hover:bg-muted active:scale-[0.97] text-xs font-medium transition-all disabled:opacity-50 cursor-pointer shrink-0"
        >
          <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
          <span>تحديث</span>
        </button>
      </header>

      {/* Filter Tabs (MOB-015 horizontal scroll toolbar) */}
      <nav
        aria-label="تصفية حالة الموافقات"
        className="border-b border-border/70 px-3 sm:px-6 flex items-center gap-1 overflow-x-auto scrollbar-none"
      >
        {STATUS_TABS.map((tab) => {
          const active = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={cn(
                'px-3 py-2.5 text-xs sm:text-sm font-medium border-b-2 whitespace-nowrap transition-colors cursor-pointer',
                active
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground'
              )}
            >
              {tab.label}
            </button>
          );
        })}
        {companies.length > 1 && (
          <select
            aria-label="الشركة"
            value={picked}
            onChange={(e) => setCompanyId(e.target.value)}
            className="ms-auto max-w-40 shrink-0 rounded-lg border border-border/70 bg-card px-2 py-1 text-xs text-foreground focus:outline-none focus:border-primary cursor-pointer"
          >
            <option value="">كل الشركات ({items.length})</option>
            {companies.map(([id, name]) => (
              <option key={id} value={id}>
                {name} ({items.filter((item) => item.companyId === id).length})
              </option>
            ))}
          </select>
        )}
      </nav>

      {/* Error Alert */}
      {(error || missing.length > 0) && (
        <div className="border-b border-destructive/30 bg-destructive/10 px-3 sm:px-6 py-3 flex items-center gap-2 text-xs sm:text-sm text-destructive">
          <AlertCircle className="size-4 shrink-0" />
          <span>{error || `تعذر تحميل طلبات ${missing.join('، ')}`}</span>
        </div>
      )}

      {/* Single-Surface List */}
      <main className="divide-y divide-border/70">
        {loading ? (
          <div className="px-3 sm:px-6 py-12 text-center text-xs sm:text-sm text-muted-foreground">
            جاري تحميل الطلبات...
          </div>
        ) : shown.length === 0 ? (
          <div className="px-3 sm:px-6 py-16 text-center space-y-2">
            <ShieldCheck className="size-8 mx-auto text-muted-foreground/60" />
            <p className="text-sm font-medium text-foreground">لا توجد طلبات في هذه الحالة</p>
          </div>
        ) : (
          shown.map((item) => {
            const key = approvalKey(item);
            const toolKey = item.action_type || item.toolName || 'action';
            const args = item.action_args || item.params || {};
            const [title, ...details] = describeApproval(toolKey, args).split('\n');
            const isBusy = busyKey === key;
            const isPending = (item.status || statusFilter).toLowerCase() === 'pending';

            return (
              <section key={key} className="px-3 sm:px-6 py-4 space-y-3 hover:bg-muted/20 transition-colors">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    {item.companyName && <p className="text-xs font-medium text-primary">{item.companyName}</p>}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">{title}</span>
                      {FAILED_STATUSES.includes((item.status || '').toLowerCase()) && (
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-destructive/10 text-destructive">
                          فشل التنفيذ
                        </span>
                      )}
                    </div>
                    {details.length > 0 && (
                      <p className="whitespace-pre-line break-words text-xs text-foreground/90 leading-relaxed">
                        {details.join('\n')}
                      </p>
                    )}
                    {item.reasoning && (
                      <p className="text-xs text-muted-foreground leading-relaxed">{item.reasoning}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-3 text-[11px] text-muted-foreground font-mono tabular-nums shrink-0">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="size-3" />
                      {formatDateTime(item.created_at || item.createdAt)}
                    </span>
                  </div>
                </div>

                {/* Whoever decides must be able to see everything the short description leaves out */}
                {isPending && details.length === 0 && Object.keys(args).length > 0 && (
                  <details className="text-xs text-muted-foreground">
                    <summary className="cursor-pointer w-fit">كل البيانات</summary>
                    <pre
                      dir="ltr"
                      className="mt-2 rounded-lg border border-border/70 bg-muted/40 p-2.5 text-[11px] font-mono tabular-nums text-foreground overflow-x-auto max-h-40"
                    >
                      {JSON.stringify(args, null, 2)}
                    </pre>
                  </details>
                )}

                {/* Actions */}
                {isPending && (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={rejectReasons[key] || ''}
                      onChange={(e) =>
                        setRejectReasons((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                      placeholder="سبب الرفض (اختياري)"
                      disabled={isBusy}
                      className="flex-1 min-w-0 rounded-lg border border-border/70 bg-card px-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDecision(item, true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.97] text-xs font-semibold transition-all disabled:opacity-50 cursor-pointer"
                      >
                        <Check className="size-3.5" />
                        <span>اعتماد وتنفيذ</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDecision(item, false)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-destructive/40 text-destructive hover:bg-destructive/10 active:scale-[0.97] text-xs font-semibold transition-all disabled:opacity-50 cursor-pointer"
                      >
                        <X className="size-3.5" />
                        <span>رفض</span>
                      </button>
                    </div>
                  </div>
                )}
              </section>
            );
          })
        )}
      </main>
    </div>
  );
};

export default AgentApprovalsInboxPage;
