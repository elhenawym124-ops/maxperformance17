/**
 * Cross-component signal for "the agent just acted on this order".
 *
 * The orders chat drawer owns the live transcript, while order actions fire
 * from the inspector/queue — a different subtree. Both talk through this
 * module so a site action can still be re-evaluated after the editor moved on
 * to the next order (the snapshot is captured before the switch).
 */

export type AgentActivityKind = "message_sent" | "site_action";

export interface ReviewTranscriptMessage {
  role: "customer" | "agent";
  text: string;
  at?: string | null;
}

export interface AgentOrderSnapshot {
  transcript: ReviewTranscriptMessage[];
  orderContext: Record<string, unknown>;
  agentName?: string | null;
}

export interface AgentActivityEvent {
  orderId: string;
  kind: AgentActivityKind;
  label: string;
  snapshot?: AgentOrderSnapshot;
}

const AGENT_ACTIVITY_EVENT = "maxp:agent-activity";
const MAX_CACHED_ORDERS = 20;

const snapshots = new Map<string, AgentOrderSnapshot>();

export const publishOrderSnapshot = (orderId: string, snapshot: AgentOrderSnapshot): void => {
  if (!orderId) return;
  snapshots.delete(orderId);
  snapshots.set(orderId, snapshot);
  while (snapshots.size > MAX_CACHED_ORDERS) {
    const oldest = snapshots.keys().next().value;
    if (typeof oldest !== "string") break;
    snapshots.delete(oldest);
  }
};

export const getOrderSnapshot = (orderId: string | null | undefined): AgentOrderSnapshot | null => {
  if (!orderId) return null;
  return snapshots.get(orderId) || null;
};

export const emitAgentActivity = ({
  orderId,
  kind,
  label,
}: Omit<AgentActivityEvent, "snapshot">): void => {
  if (typeof window === "undefined" || !orderId) return;
  const snapshot = getOrderSnapshot(orderId) || undefined;
  window.dispatchEvent(
    new CustomEvent<AgentActivityEvent>(AGENT_ACTIVITY_EVENT, {
      detail: { orderId, kind, label, snapshot },
    }),
  );
};

export const subscribeAgentActivity = (
  handler: (event: AgentActivityEvent) => void,
): (() => void) => {
  if (typeof window === "undefined") return () => undefined;
  const listener = (nativeEvent: Event) => {
    const detail = (nativeEvent as CustomEvent<AgentActivityEvent>).detail;
    if (detail?.orderId) handler(detail);
  };
  window.addEventListener(AGENT_ACTIVITY_EVENT, listener);
  return () => window.removeEventListener(AGENT_ACTIVITY_EVENT, listener);
};
