import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { apiClient } from "../../../services/apiClient";
import type { DraftItem, Message, ToolCall } from "./types";

export type AdApprovalStatus = "pending" | "approved" | "rejected" | "failed" | "closed";

export const isAwaitingApproval = (call: ToolCall) =>
  call.status === "awaiting_approval" && Boolean(call.draft_id);

interface Decision {
  note?: string;
  approvalStatus?: string | null;
  drafts?: DraftItem[];
}

interface Options {
  threadId: string;
  messages: Message[];
  enabled: boolean;
  /** Adds the outcome to the chat on screen. The server keeps its own copy. */
  onOutcome: (message: Message) => void;
}

export function useAdApprovals({ threadId, messages, enabled, onOutcome }: Options) {
  const [decisions, setDecisions] = useState<Record<string, AdApprovalStatus>>({});
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [pending, setPending] = useState<{ key: string; ids: Set<string> } | null>(null);
  const [reload, setReload] = useState(0);

  const key = useMemo(
    () =>
      messages
        .flatMap((message) => message.toolCalls ?? [])
        .filter(isAwaitingApproval)
        .map((call) => call.draft_id)
        .join("|"),
    [messages],
  );

  // A card from an earlier visit may have been decided since, here or on another screen.
  useEffect(() => {
    if (!enabled || !key) return;
    let current = true;
    apiClient
      .get<{ approvals?: Array<{ draft_id?: string; id?: string }> }>("/agent-approvals?status=pending")
      .then(({ data }) => {
        if (!current) return;
        setPending({ key, ids: new Set((data.approvals ?? []).map((row) => String(row.draft_id || row.id))) });
      })
      .catch(() => {
        // Without the list the buttons stay, and the server refuses a request that is already decided.
      });
    return () => {
      current = false;
    };
  }, [enabled, key, reload]);

  const statusOf = useCallback(
    (id: string): AdApprovalStatus => {
      const decided = decisions[id];
      if (decided) return decided;
      return pending?.key === key && !pending.ids.has(id) ? "closed" : "pending";
    },
    [decisions, pending, key],
  );

  const decide = useCallback(
    async (id: string, approved: boolean) => {
      setDecidingId(id);
      try {
        const { data } = await apiClient.post<Decision>(
          `/agent-approvals/${encodeURIComponent(id)}/${approved ? "approve" : "reject"}`,
          { threadId },
          { timeout: 120000, _skipErrorToast: true } as object,
        );
        const outcome = !approved ? "rejected" : data.approvalStatus === "ok" ? "approved" : "failed";
        setDecisions((previous) => ({ ...previous, [id]: outcome }));
        if (data.note) {
          onOutcome({
            id: `approval-${id}`,
            sender: "agent",
            text: data.note,
            toolCalls: data.drafts
              ? [{ tool: "facebook_ad_create_full_draft", status: "success", result: { drafts: data.drafts } }]
              : undefined,
            timestamp: new Date().toISOString(),
          });
        }
      } catch (error: any) {
        // No answer is not a refusal: the action may have run, so ask the server what is still pending.
        toast.error(error?.response?.data?.message || "ماوصلناش نتيجة. راجع حالة الحملة قبل ما تحاول تاني.");
        setReload((count) => count + 1);
      } finally {
        setDecidingId(null);
      }
    },
    [threadId, onOutcome],
  );

  return { statusOf, decide, decidingId };
}
