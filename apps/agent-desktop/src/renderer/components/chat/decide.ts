import type { ApprovalDecision, ApprovalDecisionRequest } from "@shared/contract";
import { APPROVAL_NOTE } from "./approvalRows";

export interface Outcome {
  /** `unclear`: taken, but its result never arrived. `refused`: not taken, still waiting. */
  kind: "done" | "failed" | "unclear" | "refused";
  text: string;
}

/**
 * Sends one decision and says what became of it. Without a clear answer the queue is asked:
 * a request that left it was taken, so a decision is never sent twice blindly.
 */
export async function settleDecision(
  request: ApprovalDecisionRequest,
  decide: (request: ApprovalDecisionRequest) => Promise<ApprovalDecision>,
  waitingIds: () => Promise<string[] | null>,
): Promise<Outcome> {
  const result = await decide(request);
  const note = (result.note || "").replace(APPROVAL_NOTE, "").trim();
  if (result.success) {
    return result.failed
      ? { kind: "failed", text: note || "تم الاعتماد، لكن التنفيذ فشل" }
      : { kind: "done", text: note || (request.approved ? "تم الاعتماد والتنفيذ" : "تم الرفض ولم يُنفَّذ شيء") };
  }
  const waiting = result.uncertain ? await waitingIds() : null;
  if (!waiting) return { kind: "refused", text: result.error || "تعذر تنفيذ القرار" };
  return waiting.includes(request.id)
    ? { kind: "refused", text: "لم يصل رد من الخادم، والطلب ما زال بانتظارك" }
    : { kind: "unclear", text: "سُجّل قرارك، لكن نتيجة التنفيذ لم تصل. راجعها قبل تكرار الطلب." };
}
