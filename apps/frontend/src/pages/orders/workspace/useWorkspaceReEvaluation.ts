import { useCallback, useEffect, useRef, useState } from "react";
import { apiClient } from "../../../services/apiClient";
import type { WorkspaceOrder } from "./types";
import type { ChatMessage } from "./WorkspaceWhatsAppMessages";
import {
  getOrderSnapshot,
  subscribeAgentActivity,
  type AgentActivityKind,
  type AgentOrderSnapshot,
  type ReviewTranscriptMessage,
} from "./agentActivityBus";

export interface ConversationReviewNextAction {
  kind: "message" | "site_action" | "none";
  label: string;
  draft_message: string;
}

export interface ConversationReview {
  id: string;
  order_id: string;
  trigger: AgentActivityKind | "manual";
  activity_label: string | null;
  score: number | null;
  verdict: "excellent" | "good" | "needs_improvement" | "risky" | null;
  summary: string;
  issues: string[];
  strengths: string[];
  next_action: ConversationReviewNextAction;
  model_used: string | null;
  latency_ms: number | null;
  created_at: string | null;
}

const REVIEWS_ENDPOINT = "/proxy/ai-service/agents/re-evaluate";
const MAX_TRANSCRIPT_MESSAGES = 12;

interface ReviewsListResponse {
  success?: boolean;
  data?: ConversationReview[];
}

interface ReviewCreateResponse {
  success?: boolean;
  data?: ConversationReview;
  error?: string;
}

export const buildReviewTranscript = (messages: ChatMessage[]): ReviewTranscriptMessage[] =>
  messages
    .slice(-MAX_TRANSCRIPT_MESSAGES)
    .filter((msg) => typeof msg.content === "string" && msg.content.trim())
    .map((msg) => ({
      role: msg.fromMe ? ("agent" as const) : ("customer" as const),
      text: msg.content.trim().slice(0, 2000),
      at: msg.createdAt || null,
    }));

export const buildOrderContext = (order: WorkspaceOrder): Record<string, unknown> => ({
  orderNumber: order.orderNumber,
  status: order.status,
  total: order.total,
  shipping: order.shipping,
  discount: order.discount ?? 0,
  customerName: order.customerName,
  governorate: order.governorate,
  city: order.city,
  callAttempts: order.callAttempts,
  customerRating: order.customerRating ?? null,
  items: (order.items || []).slice(0, 10).map((item) => ({
    name: item.productName || item.name || "",
    quantity: item.quantity,
    price: item.price,
  })),
});

export const buildOrderSnapshot = (
  order: WorkspaceOrder,
  messages: ChatMessage[],
): AgentOrderSnapshot => ({
  transcript: buildReviewTranscript(messages),
  orderContext: buildOrderContext(order),
  agentName: order.assignedToName || null,
});

export interface UseWorkspaceReEvaluationParams {
  order: WorkspaceOrder | null;
  /** History is only fetched while the chat drawer is open. */
  isOpen?: boolean;
  /** WhatsApp session of the open thread — lets the server rebuild the full transcript. */
  sessionId?: string | null;
}

export interface UseWorkspaceReEvaluationReturn {
  reviews: ConversationReview[];
  loading: boolean;
  running: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  runNow: () => Promise<void>;
}

export const useWorkspaceReEvaluation = ({
  order,
  isOpen = true,
  sessionId = null,
}: UseWorkspaceReEvaluationParams): UseWorkspaceReEvaluationReturn => {
  const [reviews, setReviews] = useState<ConversationReview[]>([]);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const orderRef = useRef<WorkspaceOrder | null>(order);
  orderRef.current = order;
  const orderId = order?.id || null;

  const load = useCallback(async (targetOrderId: string) => {
    setLoading(true);
    setError(null);
    try {
      const response = await apiClient.get<ReviewsListResponse>(REVIEWS_ENDPOINT, {
        params: { threadId: targetOrderId, limit: 10 },
      });
      setReviews(Array.isArray(response.data?.data) ? response.data.data : []);
    } catch {
      setReviews([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!orderId) {
      setReviews([]);
      return;
    }
    if (!isOpen) return;
    void load(orderId);
  }, [orderId, isOpen, load]);

  const run = useCallback(
    async (
      kind: AgentActivityKind | "manual",
      label: string,
      snapshot: AgentOrderSnapshot | null,
      targetOrderId: string | null,
    ) => {
      if (!targetOrderId || !snapshot || snapshot.transcript.length === 0) return;

      setRunning(true);
      setError(null);
      try {
        const response = await apiClient.post<ReviewCreateResponse>(REVIEWS_ENDPOINT, {
          threadId: targetOrderId,
          sessionId: sessionId || null,
          scope: 'human',
          trigger: kind,
          activityLabel: label,
          messages: snapshot.transcript,
          orderContext: snapshot.orderContext,
          agentName: snapshot.agentName || null,
        });
        const review = response.data?.data;
        if (response.data?.success && review) {
          setReviews((prev) =>
            orderRef.current?.id === targetOrderId
              ? [review, ...prev.filter((row) => row.id !== review.id)].slice(0, 10)
              : prev,
          );
        } else if (response.data?.error) {
          setError(String(response.data.error));
        }
      } catch {
        setError("REVIEW_FAILED");
      } finally {
        setRunning(false);
      }
    },
    [sessionId],
  );

  useEffect(
    () =>
      subscribeAgentActivity((event) => {
        // The action may have already switched the selected order (queue
        // advance) — score the order it actually happened on.
        void run(event.kind, event.label, event.snapshot || null, event.orderId);
      }),
    [run],
  );

  const refresh = useCallback(async () => {
    if (!orderRef.current) return;
    await load(orderRef.current.id);
  }, [load]);

  const runNow = useCallback(async () => {
    const current = orderRef.current;
    if (!current) return;
    await run("manual", "تقييم يدوي", getOrderSnapshot(current.id), current.id);
  }, [run]);

  return { reviews, loading, running, error, refresh, runNow };
};

export default useWorkspaceReEvaluation;
