import type { AgentRecord, ApprovalRecord } from '@shared/contract';
import { approvalDetails, approvalOwner, approvalToolLabel, describeApproval, toDraft } from '@/components/chat';
import type { UnifiedApprovalDraft } from '@/components/chat';

/** One decision to take. Repeated requests for exactly the same thing are one case, newest first. */
export interface ApprovalCase {
  key: string;
  /** What kind of action it is; cases are listed under it. */
  label: string;
  subject: string;
  note: string;
  agent: AgentRecord | null;
  companyId?: string;
  /** Named when the user works in several. */
  companyName?: string;
  elsewhere?: boolean;
  drafts: [UnifiedApprovalDraft, ...UnifiedApprovalDraft[]];
}

/** Why it was asked and by whom does not change what will be done. */
const NOT_THE_ACTION = new Set(['reason', 'rationale', 'customer_phone', 'agent_id', 'agentId', 'thread_id', 'conversation_id', 'draft_id', 'company_id']);
const SUBJECT_ARGS = ['product_name', 'customer_name', 'campaign_name', 'title', 'name', 'task_type', 'description', 'summary'];

const text = (value: unknown): string => String(value ?? '').trim();

function actionKey({ id, tool, args }: UnifiedApprovalDraft): string {
  const action = Object.keys(args)
    .filter((key) => !NOT_THE_ACTION.has(key))
    .sort()
    .map((key) => [key, args[key]]);
  return action.length ? `${tool}:${JSON.stringify(action)}` : id;
}

function describe({ tool, args, reason }: UnifiedApprovalDraft, label: string): { subject: string; note: string } {
  const why = text(args.reason) || text(args.rationale) || text(reason);
  if (text(args.order_number)) return { subject: `الأوردر ${text(args.order_number)}`, note: why };
  if (text(args.message)) {
    return { subject: text(args.message), note: approvalDetails(tool, args, []).find((row) => row.label === 'الموعد')?.value ?? why };
  }
  const title = describeApproval(tool, args);
  const named = SUBJECT_ARGS.map((key) => text(args[key])).find(Boolean);
  return { subject: title !== label ? title : named || label, note: why };
}

export function toCases(rows: ApprovalRecord[], agents: AgentRecord[]): ApprovalCase[] {
  const cases = new Map<string, ApprovalCase>();
  const newestFirst = [...rows].sort((a, b) => text(b.created_at).localeCompare(text(a.created_at)));
  for (const row of newestFirst) {
    const draft = toDraft(row);
    if (!draft.id) continue;
    // The same thing asked in two companies is two decisions.
    const key = `${row.company_id ?? ''}:${actionKey(draft)}`;
    const known = cases.get(key);
    if (known) {
      known.drafts.push(draft);
      continue;
    }
    const label = approvalToolLabel(draft.tool, draft.args);
    cases.set(key, {
      key,
      label,
      ...describe(draft, label),
      agent: (!row.elsewhere && agents.find((agent) => agent.id === approvalOwner(row))) || null,
      companyId: row.company_id,
      companyName: row.companyName,
      elsewhere: row.elsewhere,
      drafts: [draft],
    });
  }
  return [...cases.values()];
}

/** Cases under their kind, the largest group first. */
export function groupCases(cases: ApprovalCase[]): Array<{ label: string; cases: ApprovalCase[] }> {
  const labels = [...new Set(cases.map((item) => item.label))];
  return labels
    .map((label) => ({ label, cases: cases.filter((item) => item.label === label) }))
    .sort((a, b) => b.cases.length - a.cases.length);
}
