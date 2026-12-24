import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../hooks/useAuthSimple';
import { apiClient } from '../../../services/apiClient';

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'expired';

export interface ApprovalItem {
  id?: string;
  draft_id?: string;
  thread_id?: string;
  conversationId?: string;
  action_type?: string;
  toolName?: string;
  action_args?: Record<string, unknown>;
  params?: Record<string, unknown>;
  reasoning?: string;
  status?: string;
  channel?: string;
  created_at?: string | null;
  createdAt?: string | null;
  expiresAt?: string | null;
  expires_at?: string | null;
  /** The company it waits in; set only for someone who works in several. */
  companyId?: string;
  companyName?: string;
}

type Company = [id: string, name: string];

const askedAt = (item: ApprovalItem) => Date.parse(item.created_at || item.createdAt || '') || 0;

export const approvalId = (item: ApprovalItem) => item.draft_id || item.id || '';
export const approvalKey = (item: ApprovalItem) => `${item.companyId ?? ''}:${approvalId(item)}`;

/** The requests of every company the user works in. Each is asked on its own, so the server applies their role there. */
export function useAgentApprovals(status: ApprovalStatus) {
  const { user } = useAuth();
  const [items, setItems] = useState<ApprovalItem[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const round = useRef(0);

  const mine = (user?.companies ?? []).filter((company) => company.isActive !== false).map(({ id, name }): Company => [id, name]);
  // A platform admin can be in a company they are not a member of.
  if (user?.companyId && !mine.some(([id]) => id === user.companyId)) mine.push([user.companyId, user.company?.name ?? '']);
  // A string, so that a refreshed user with the same companies does not load the list again.
  const several = mine.length > 1 ? JSON.stringify(mine) : '';

  const refresh = useCallback(async () => {
    round.current += 1;
    const asked = round.current;
    setLoading(true);
    setError(null);
    const url = `/agent-approvals?status=${encodeURIComponent(status)}`;
    const companies: Company[] = several ? JSON.parse(several) : [];
    const answers = await Promise.allSettled(
      companies.length
        ? companies.map(async ([companyId, companyName]) => {
            const res = await apiClient.get<{ approvals?: ApprovalItem[] }>(url, { _companyId: companyId, _skipErrorToast: true });
            return (res.data?.approvals ?? []).map((item) => ({ ...item, companyId, companyName }));
          })
        : [apiClient.get<{ approvals?: ApprovalItem[] }>(url).then((res) => res.data?.approvals ?? [])],
    );
    if (asked !== round.current) return;

    const problems = answers.map((answer) => (answer.status === 'rejected' ? answer.reason?.response ?? {} : null));
    if (problems.every(Boolean)) {
      setError(problems[0].data?.message || problems[0].data?.error || 'تعذر تحميل قائمة الموافقات');
    }
    // Refused in a company: its requests are not theirs to decide, so nothing is missing.
    setMissing(companies.filter((_, index) => problems[index] && problems[index].status !== 403).map(([, name]) => name));
    const found = answers.flatMap((answer) => (answer.status === 'fulfilled' ? answer.value : []));
    setItems(companies.length ? found.sort((a, b) => askedAt(b) - askedAt(a)) : found);
    setLoading(false);
  }, [several, status]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Decides in the company of the request, whichever one is open. Resolves to the outcome in words. */
  const decide = useCallback(async (item: ApprovalItem, approved: boolean, reason: string): Promise<string | undefined> => {
    const res = await apiClient.post<{ note?: string }>(
      `/agent-approvals/${encodeURIComponent(approvalId(item))}/${approved ? 'approve' : 'reject'}`,
      {
        threadId: item.thread_id || item.conversationId || null,
        reason,
        tool: item.action_type || item.toolName || null,
        args: item.action_args || item.params || null,
      },
      item.companyId ? { _companyId: item.companyId } : undefined,
    );
    setItems((prev) => prev.filter((row) => approvalKey(row) !== approvalKey(item)));
    return res.data?.note;
  }, []);

  return { items, missing, loading, error, refresh, decide };
}
