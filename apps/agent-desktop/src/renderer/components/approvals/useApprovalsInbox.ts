import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { AgentRecord, ApprovalRecord } from '@shared/contract';
import { approvalBelongsTo, settleDecision } from '@/components/chat';
import { bridge } from '@/lib/desktopTransport';
import type { Grace } from '@/hooks/useGrace';
import { toCases } from './cases';
import type { ApprovalCase } from './cases';

/** Every waiting request in the user's companies, and the decisions taken on them outside a conversation. */
export function useApprovalsInbox(agents: AgentRecord[], grace: Grace) {
  const [rows, setRows] = useState<ApprovalRecord[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const api = bridge();

  useEffect(
    () =>
      api.approvals.onChanged((payload) => {
        if (!payload.approvals) return;
        setRows(payload.approvals);
        setMissing(payload.missing ?? []);
        setProblem(null);
      }),
    [api],
  );

  const refresh = useCallback(async (): Promise<string[] | null> => {
    const result = await api.approvals.listAll('pending');
    if (!result.success) {
      setProblem(result.error || 'تعذر تحميل الطلبات');
      return null;
    }
    setRows(result.approvals);
    setMissing(result.missing);
    setProblem(null);
    // With a company missing, a request that is not listed may still be waiting.
    return result.missing.length ? null : result.approvals.map((row) => String(row.id || row.draft_id));
  }, [api]);

  const cases = useMemo(() => toCases(rows, agents), [rows, agents]);
  const waitingIds = useMemo(
    () => agents.filter((agent) => rows.some((row) => !row.elsewhere && approvalBelongsTo(row, agent.id))).map((agent) => agent.id),
    [agents, rows],
  );

  const { schedule } = grace;
  const decide = useCallback(
    (chosen: ApprovalCase[], approved: boolean, reason?: string) => {
      const send = (item: ApprovalCase, index: number, ok: boolean, why?: string) =>
        settleDecision(
          { id: item.drafts[index].id, approved: ok, reason: why, tool: item.drafts[index].tool, agentId: item.agent?.id, companyId: item.companyId },
          api.approvals.decide,
          refresh,
        );
      const where = [...new Set(chosen.flatMap((item) => item.companyName ?? []))].join('، ');
      const what = (chosen.length === 1 ? chosen[0].label : `${chosen.length} طلبات`) + (where && ` (${where})`);
      schedule(
        chosen.flatMap((item) => item.drafts.map((draft) => draft.id)),
        `${approved ? 'سيُنفَّذ' : 'سيُرفض'} بعد 5 ثوانٍ: ${what}`,
        async () => {
          const problems: string[] = [];
          let last = '';
          for (const item of chosen) {
            const outcome = await send(item, 0, approved, reason);
            last = outcome.text;
            if (outcome.kind === 'failed' || outcome.kind === 'refused') {
              problems.push(outcome.text);
              continue;
            }
            // The action ran once, or was turned down: its copies must not run after it.
            for (let copy = 1; copy < item.drafts.length; copy += 1) {
              await send(item, copy, false, approved ? 'طلب مكرر، ونُفّذ الطلب الأحدث' : reason);
            }
          }
          if (problems.length) toast.error(problems[0], { duration: 10_000 });
          else toast.success(chosen.length === 1 ? last : `تم رفض ${chosen.length} طلبات`);
          await refresh();
        },
      );
    },
    [api, refresh, schedule],
  );

  return { cases, missing, waitingIds, refresh, decide, problem };
}
