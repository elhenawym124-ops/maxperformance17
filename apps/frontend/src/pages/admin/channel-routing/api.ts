import tokenManager from "../../../utils/tokenManager";
import { buildApiUrl } from "../../../utils/urlHelper";
import type { AgentSummary } from "./types";

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(buildApiUrl(path), {
    ...init,
    headers: { ...tokenManager.createAuthHeaders(), "Content-Type": "application/json", ...(init.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.error || data.message || `Error ${res.status}`);
  return data as T;
}

export interface ChannelAssignment {
  channel: string;
  before: string | null;
  after: string | null;
}

/**
 * Routing is stored on the agent (`allowedChannels`), and one agent owns each
 * channel. Collapse every change into ONE PUT per affected agent so parallel
 * writes can never lose an update.
 */
export function buildAgentChannelUpdates(
  agents: AgentSummary[],
  assignments: ChannelAssignment[],
): { agentId: string; allowedChannels: string[] }[] {
  const wanted = new Map<string, Set<string>>();
  agents.forEach((agent) => wanted.set(agent.id, new Set((agent.allowedChannels || []).map((c) => c.toUpperCase()))));

  for (const change of assignments) {
    if (change.before === change.after) continue;
    wanted.forEach((channels) => channels.delete(change.channel));
    const target = change.after ? wanted.get(change.after) : undefined;
    target?.add(change.channel);
  }

  return agents.flatMap((agent) => {
    const before = new Set((agent.allowedChannels || []).map((c) => c.toUpperCase()));
    const after = wanted.get(agent.id);
    if (!after) return [];
    const changed = before.size !== after.size || [...after].some((c) => !before.has(c));
    return changed ? [{ agentId: agent.id, allowedChannels: [...after] }] : [];
  });
}
