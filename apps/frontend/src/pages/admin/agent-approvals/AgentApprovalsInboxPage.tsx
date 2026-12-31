import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckSquare,
  Clock,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { describeApproval } from '../../../components/unified-agent-chat/describeApproval';
import { cn } from '../../../lib/utils';
import tokenManager from '../../../utils/tokenManager';
import { buildApiUrl } from '../../../utils/urlHelper';
import { approvalId, approvalKey, useAgentApprovals } from './useAgentApprovals';
import type { ApprovalItem, ApprovalStatus } from './useAgentApprovals';

interface TrustPolicyItem {
  id: string;
  tool: string;
  maxValue: number | null;
  dailyLimit: number | null;
  allowAllTools?: boolean;
  allowedDomains?: string[] | null;
  enabled: boolean;
  expiresAt?: string | null;
}

interface AutoApprovedItem {
  id: string;
  tool: string;
  summary: string;
  createdAt: string;
}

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
  const [selectedKeys, setSelectedKeys] = useState<Record<string, boolean>>({});
  const [batchBusy, setBatchBusy] = useState(false);
  const [policiesOpen, setPoliciesOpen] = useState(false);
  const [policies, setPolicies] = useState<TrustPolicyItem[]>([]);
  const [autoLog, setAutoLog] = useState<AutoApprovedItem[]>([]);
  const [policyTool, setPolicyTool] = useState('discount_create');
  const [policyMax, setPolicyMax] = useState('15');
  const [policyDaily, setPolicyDaily] = useState('20');
  const [policyDays, setPolicyDays] = useState('');
  const [policyMinutes, setPolicyMinutes] = useState('');
  const [policyDomains, setPolicyDomains] = useState('');
  const [savingPolicy, setSavingPolicy] = useState(false);

  const loadPolicies = useCallback(async () => {
    try {
      const res = await fetch(buildApiUrl('agent/trust-policies'), {
        headers: tokenManager.createAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setPolicies(Array.isArray(data.policies) ? data.policies : []);
        setAutoLog(Array.isArray(data.autoApprovedToday) ? data.autoApprovedToday : []);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (policiesOpen) void loadPolicies();
  }, [policiesOpen, loadPolicies]);

  // Live SSE auto-refresh on approval events (same bus as Desktop)
  useEffect(() => {
    const token = tokenManager.getAccessToken?.() || '';
    if (!token || typeof fetch !== 'function') return;
    const ctrl = new AbortController();
    void (async () => {
      try {
        const res = await fetch(buildApiUrl('agent/events/stream'), {
          headers: tokenManager.createAuthHeaders({ Accept: 'text/event-stream' }),
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        while (!ctrl.signal.aborted) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          if (buf.includes('agent:approval_created') || buf.includes('agent:approval_decided')) {
            buf = '';
            void refresh();
          }
          if (buf.length > 8192) buf = buf.slice(-1024);
        }
      } catch {
        // fallback remains manual refresh
      }
    })();
    return () => ctrl.abort();
  }, [refresh]);

  const companies = [...new Map(items.map((item) => [item.companyId ?? '', item.companyName ?? ''])).entries()];
  // A company with nothing left leaves the filter, and the list goes back to all of them.
  const picked = companies.some(([id]) => id === companyId) ? companyId : '';
  const shown = picked ? items.filter((item) => item.companyId === picked) : items;
  const selectedPending = shown.filter((item) => selectedKeys[approvalKey(item)] && (item.status || statusFilter).toLowerCase() === 'pending');

  const handleBatchApprove = async () => {
    if (!selectedPending.length) return;
    setBatchBusy(true);
    try {
      const byCompany = new Map<string, ApprovalItem[]>();
      for (const item of selectedPending) {
        const cid = item.companyId || '';
        const list = byCompany.get(cid) || [];
        list.push(item);
        byCompany.set(cid, list);
      }
      let okTotal = 0;
      let failTotal = 0;
      for (const [cid, group] of byCompany.entries()) {
        const res = await fetch(buildApiUrl('agent-approvals/batch-approve'), {
          method: 'POST',
          headers: tokenManager.createAuthHeaders({
            'Content-Type': 'application/json',
            ...(cid ? { 'X-Company-Id': cid } : {}),
          }),
          body: JSON.stringify({
            items: group.map((it) => ({
              id: approvalId(it),
              tool: it.action_type || it.toolName,
              threadId: it.thread_id || it.conversationId || null,
            })),
          }),
        });
        const data = await res.json().catch(() => ({}));
        okTotal += Number(data.approvedCount || 0);
        failTotal += Number(data.failedCount || 0);
      }
      setSelectedKeys({});
      if (okTotal) toast.success(`تم اعتماد ${okTotal} طلب بنجاح`);
      if (failTotal) toast.error(`تعذر اعتماد ${failTotal} طلب (قد تتطلب اعتمادًا فرديًا)`);
      await refresh();
    } finally {
      setBatchBusy(false);
    }
  };

  const handleCreatePolicy = async () => {
    setSavingPolicy(true);
    try {
      const parsedDomains = policyDomains
        .split(/[\s,،]+/)
        .map((d) => d.trim())
        .filter(Boolean);
      const supportsDomains =
        policyTool === 'desktop_browser_act' ||
        policyTool === 'browser_fill_and_click' ||
        policyTool === 'browser_submit_form' ||
        policyTool === '*';
      const res = await fetch(buildApiUrl('agent/trust-policies'), {
        method: 'POST',
        headers: tokenManager.createAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          tool: policyTool,
          maxValue: policyMax.trim() ? Number(policyMax) : null,
          dailyLimit: Number(policyDaily) || 20,
          ...(policyMinutes.trim() ? { expiresInMinutes: Number(policyMinutes) } : policyDays.trim() ? { expiresInDays: Number(policyDays) } : {}),
          ...(supportsDomains && parsedDomains.length > 0 ? { allowedDomains: parsedDomains } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        toast.error(data.error || 'تعذر حفظ السياسة (متاحة للمالك والمدير العام فقط)');
        return;
      }
      toast.success('تم إنشاء سياسة الثقة التلقائية');
      setPolicyDomains('');
      await loadPolicies();
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleTogglePolicy = async (policy: TrustPolicyItem) => {
    const res = await fetch(buildApiUrl(`agent/trust-policies/${policy.id}`), {
      method: 'PATCH',
      headers: tokenManager.createAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ enabled: !policy.enabled }),
    });
    if (res.ok) {
      setPolicies((prev) => prev.map((p) => (p.id === policy.id ? { ...p, enabled: !p.enabled } : p)));
      toast.success(policy.enabled ? 'تم إيقاف السياسة مؤقتًا' : 'تم تفعيل السياسة');
    }
  };

  const handleDeletePolicy = async (id: string) => {
    const res = await fetch(buildApiUrl(`agent/trust-policies/${id}`), {
      method: 'DELETE',
      headers: tokenManager.createAuthHeaders(),
    });
    if (res.ok) {
      setPolicies((prev) => prev.filter((p) => p.id !== id));
      toast.success('تم حذف السياسة');
    }
  };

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
    <div dir="rtl" className="h-full overflow-y-auto bg-card text-foreground pb-20">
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

        <div className="flex items-center gap-2 shrink-0">
          {statusFilter === 'pending' && selectedPending.length > 0 && (
            <button
              type="button"
              disabled={batchBusy}
              onClick={() => void handleBatchApprove()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-xs font-semibold transition-all disabled:opacity-50 cursor-pointer"
            >
              {batchBusy ? <Loader2 className="size-3.5 animate-spin" /> : <CheckSquare className="size-3.5" />}
              <span>اعتماد المحدد ({selectedPending.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setPoliciesOpen((v) => !v)}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all cursor-pointer',
              policiesOpen ? 'border-primary bg-primary/10 text-primary' : 'border-border/70 bg-card hover:bg-muted',
            )}
          >
            <SlidersHorizontal className="size-3.5" />
            <span>سياسات الثقة</span>
          </button>
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border/70 bg-card hover:bg-muted active:scale-[0.97] text-xs font-medium transition-all disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
            <span>تحديث</span>
          </button>
        </div>
      </header>

      {policiesOpen && (
        <section className="border-b border-border/70 bg-muted/20 px-3 sm:px-6 py-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">سياسات الثقة والاعتماد التلقائي المشروط (OWNER / COMPANY_ADMIN)</h2>
              <p className="text-xs text-muted-foreground">يُعتمد الإجراء تلقائيًا فقط إذا كان أقل من السقف الرقمي والحد اليومي. أدوات الدفع والبريد والبث لا تُعتمد تلقائيًا أبدًا.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <select
              value={policyTool}
              onChange={(e) => setPolicyTool(e.target.value)}
              className="rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs text-foreground"
            >
              <option value="discount_create">إنشاء خصم (%)</option>
              <option value="order_update_details">تحديث بيانات طلب</option>
              <option value="shipping_update">تحديث شحنة</option>
              <option value="product_update_price">تعديل سعر منتج</option>
              <option value="product_configure_conversion">ضبط عروض الكمية للمنتج</option>
              <option value="inventory_adjust">تعديل المخزون</option>
              <option value="facebook_ad_update_budget">تعديل ميزانية إعلان</option>
              <option value="facebook_ad_update_status">إيقاف/تفعيل حملة إعلانية</option>
              <option value="facebook_ad_bulk_action">إجراء جماعي على الحملات</option>
              <option value="facebook_ad_publish_draft">نشر مسودة إعلان</option>
              <option value="desktop_browser_act">التحكم في المتصفح المكتبي</option>
              <option value="browser_fill_and_click">تعبئة نموذج المتصفح والضغط</option>
              <option value="browser_submit_form">إرسال نموذج المتصفح</option>
              <option value="*">كامل الصلاحيات التشغيلية</option>
            </select>
            {(policyTool === 'desktop_browser_act' ||
              policyTool === 'browser_fill_and_click' ||
              policyTool === 'browser_submit_form' ||
              policyTool === '*') && (
              <input
                type="text"
                dir="ltr"
                value={policyDomains}
                onChange={(e) => setPolicyDomains(e.target.value)}
                placeholder="نطاقات مسموحة (مثل maxp.online)"
                className="w-52 rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs text-foreground"
              />
            )}
            <select
              aria-label="مدة جلسة الثقة"
              value={policyMinutes ? `m:${policyMinutes}` : policyDays ? `d:${policyDays}` : ''}
              onChange={(e) => {
                const val = e.target.value;
                if (val.startsWith('m:')) {
                  setPolicyMinutes(val.slice(2));
                  setPolicyDays('');
                } else if (val.startsWith('d:')) {
                  setPolicyDays(val.slice(2));
                  setPolicyMinutes('');
                } else {
                  setPolicyMinutes('');
                  setPolicyDays('');
                }
              }}
              className="rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs text-foreground"
            >
              <option value="">دائمة</option>
              <option value="m:60">جلسة ساعة (60 د)</option>
              <option value="m:120">جلسة ساعتين (120 د)</option>
              <option value="d:1">24 ساعة</option>
              <option value="d:7">7 أيام</option>
              <option value="d:30">30 يومًا</option>
            </select>
            <input
              type="number"
              min="1"
              value={policyMax}
              onChange={(e) => setPolicyMax(e.target.value)}
              placeholder="الحد الأقصى (اختياري)"
              className="w-36 rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs text-foreground"
            />
            <input
              type="number"
              min="1"
              max="200"
              value={policyDaily}
              onChange={(e) => setPolicyDaily(e.target.value)}
              placeholder="الحد اليومي"
              className="w-28 rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs text-foreground"
            />
            <input
              type="number"
              min="1"
              max="365"
              value={policyDays}
              onChange={(e) => setPolicyDays(e.target.value)}
              placeholder="صلاحية بالأيام"
              className="w-28 rounded-lg border border-border/70 bg-card px-2.5 py-1.5 text-xs text-foreground"
            />
            <button
              type="button"
              disabled={savingPolicy}
              onClick={() => void handleCreatePolicy()}
              className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 cursor-pointer"
            >
              {savingPolicy ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
              إضافة سياسة
            </button>
          </div>
          {policies.length > 0 && (
            <ul className="divide-y divide-border/60 rounded-lg border border-border/70 bg-card">
              {policies.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                  <span>
                    <strong dir="ltr" className="font-mono">{p.tool}</strong>
                    {p.maxValue !== null ? ` · سقف ≤ ${p.maxValue}` : ''} · حد يومي: {p.dailyLimit ?? 'غير محدود'}
                    {Array.isArray(p.allowedDomains) && p.allowedDomains.length > 0 ? ` · نطاقات: ${p.allowedDomains.join(', ')}` : ''}
                    {p.expiresAt ? ` · حتى ${formatDateTime(p.expiresAt)}` : ''}
                    {!p.enabled ? ' · (متوقفة)' : ''}
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleTogglePolicy(p)}
                      className="text-primary hover:underline cursor-pointer"
                    >
                      {p.enabled ? 'إيقاف' : 'تفعيل'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeletePolicy(p.id)}
                      className="inline-flex items-center gap-1 text-destructive hover:underline cursor-pointer"
                    >
                      <Trash2 className="size-3.5" />
                      حذف
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {autoLog.length > 0 && (
            <div className="rounded-lg border border-primary/20 bg-primary/5 p-2.5 text-xs space-y-1">
              <p className="font-semibold text-foreground">نُفّذ تلقائيًا اليوم ({autoLog.length}):</p>
              {autoLog.slice(0, 5).map((entry) => (
                <p key={entry.id} className="text-muted-foreground">• {entry.summary || entry.tool}</p>
              ))}
            </div>
          )}
        </section>
      )}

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
                      {isPending && (
                        <input
                          type="checkbox"
                          aria-label={`تحديد ${title}`}
                          checked={Boolean(selectedKeys[key])}
                          onChange={(e) => setSelectedKeys((prev) => ({ ...prev, [key]: e.target.checked }))}
                          className="size-3.5 accent-primary cursor-pointer"
                        />
                      )}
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
