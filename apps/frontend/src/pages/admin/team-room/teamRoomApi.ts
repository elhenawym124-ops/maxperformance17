import tokenManager from "@/utils/tokenManager";
import { buildApiUrl } from "@/utils/urlHelper";
import { extractCompanyIdFromToken } from "@/utils/portalSessionManager";
import { formatTeamRoleAr } from "./roleLabels";
import type {
  TeamAgent,
  TeamApprovalDraft,
  TeamAttachment,
  TeamEffortLevel,
  TeamLookupItem,
  TeamOrgNode,
  TeamPlanStep,
  TeamRoomDetail,
  TeamRoomSchedule,
  TeamRoomSummary,
  TeamRoomTelemetrySummary,
  TeamScheduleCadence,
  TeamStreamEvent,
} from "./types";

function getTeamAuthHeaders(extra?: Record<string, string>, companyIdOverride?: string | null): Record<string, string> {
  const companyId = companyIdOverride || extractCompanyIdFromToken(tokenManager.getAccessToken());
  return tokenManager.createAuthHeaders({
    ...(companyId ? { "X-Company-Id": companyId } : {}),
    ...(extra || {}),
  });
}

function buildTeamApiUrl(path: string, companyIdOverride?: string | null): string {
  const url = buildApiUrl(path);
  const override = String(companyIdOverride || "").trim();
  if (!override) return url;
  if (/(?:[?&])companyId=/.test(url)) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}companyId=${encodeURIComponent(override)}`;
}

async function jsonRequest<T>(path: string, init?: RequestInit, companyIdOverride?: string | null): Promise<T> {
  const response = await fetch(buildTeamApiUrl(path, companyIdOverride), {
    ...init,
    headers: {
      ...getTeamAuthHeaders(init?.body ? { "Content-Type": "application/json" } : undefined, companyIdOverride),
      ...(init?.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data?.success === false) {
    throw new Error(data?.error || data?.message || `تعذر إتمام الطلب (${response.status})`);
  }
  return data as T;
}

export async function fetchActiveTeamAgents(companyIdOverride?: string | null): Promise<TeamAgent[]> {
  const data = await jsonRequest<{ success: true; agents?: TeamAgent[] }>("agent/agents", undefined, companyIdOverride);
  const list = Array.isArray(data.agents) ? data.agents : [];
  return list.filter((a) => String(a.status || "ACTIVE").toUpperCase() === "ACTIVE");
}

export async function listTeamRooms(limit = 30, companyIdOverride?: string | null): Promise<TeamRoomSummary[]> {
  const data = await jsonRequest<{ success: true; rooms?: TeamRoomSummary[] }>(
    `agent/team-rooms?limit=${encodeURIComponent(String(limit))}`,
    undefined,
    companyIdOverride,
  );
  return Array.isArray(data.rooms) ? data.rooms : [];
}

export async function getTeamRoom(roomId: string, companyIdOverride?: string | null): Promise<TeamRoomDetail> {
  const data = await jsonRequest<{ success: true; room: TeamRoomDetail }>(
    `agent/team-rooms/${encodeURIComponent(roomId)}`,
    undefined,
    companyIdOverride,
  );
  return data.room;
}

export async function renameTeamRoom(roomId: string, title: string, companyIdOverride?: string | null): Promise<TeamRoomSummary> {
  const data = await jsonRequest<{ success: true; room: TeamRoomSummary }>(
    `agent/team-rooms/${encodeURIComponent(roomId)}`,
    { method: "PATCH", body: JSON.stringify({ title }) },
    companyIdOverride,
  );
  return data.room;
}

export async function deleteTeamRoom(roomId: string, companyIdOverride?: string | null): Promise<void> {
  await jsonRequest(`agent/team-rooms/${encodeURIComponent(roomId)}`, { method: "DELETE" }, companyIdOverride);
}

export async function stopTeamRun(
  runId: string,
  companyIdOverride?: string | null,
): Promise<{ stopped: boolean }> {
  const data = await jsonRequest<{ success?: boolean; stopped?: boolean }>(
    `agent/team-rooms/runs/${encodeURIComponent(runId)}/stop`,
    { method: "POST" },
    companyIdOverride,
  );
  return { stopped: Boolean(data?.stopped) };
}

export async function cancelPlannedTeamRun(runId: string, companyIdOverride?: string | null): Promise<void> {
  await jsonRequest(`agent/team-rooms/runs/${encodeURIComponent(runId)}`, { method: "DELETE" }, companyIdOverride);
}

export async function decideTeamDraft(
  runId: string,
  draft: TeamApprovalDraft,
  approved: boolean,
  reason?: string,
  companyIdOverride?: string | null,
): Promise<{ status: "approved" | "rejected" | "failed"; note?: string }> {
  const id = String(draft.id || draft.draftId || "");
  const action = approved ? "approve" : "reject";
  const res = await fetch(buildTeamApiUrl(`agent-approvals/${encodeURIComponent(id)}/${action}`, companyIdOverride), {
    method: "POST",
    headers: getTeamAuthHeaders({ "Content-Type": "application/json" }, companyIdOverride),
    body: JSON.stringify({
      threadId: draft.threadId || undefined,
      tool: draft.tool || draft.action_type,
      agentId: draft.agentId,
      reason: reason?.trim() || (approved ? "اعتماد من غرفة الفريق" : "رفض من غرفة الفريق"),
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data?.success === false) {
    throw new Error(data?.message || data?.error || `تعذر تسجيل القرار (${res.status})`);
  }

  const executionFailed = approved && Boolean(data?.approvalStatus) && data.approvalStatus !== "ok";
  const nextStatus: "approved" | "rejected" | "failed" = !approved
    ? "rejected"
    : executionFailed
      ? "failed"
      : "approved";
  const note = typeof data?.note === "string" ? data.note : undefined;

  if (runId) {
    await fetch(
      buildTeamApiUrl(
        `agent/team-rooms/runs/${encodeURIComponent(runId)}/drafts/${encodeURIComponent(id)}`,
        companyIdOverride,
      ),
      {
        method: "PATCH",
        headers: getTeamAuthHeaders({ "Content-Type": "application/json" }, companyIdOverride),
        body: JSON.stringify({ status: nextStatus, note }),
      },
    ).catch(() => null);
  }

  return { status: nextStatus, note };
}

export async function fetchTeamOrgMap(companyIdOverride?: string | null): Promise<TeamOrgNode[]> {
  const data = await jsonRequest<{ success: true; tree?: TeamOrgNode[] }>("agent/team-map", undefined, companyIdOverride);
  return Array.isArray(data.tree) ? data.tree : [];
}

export async function fetchTeamTelemetry(
  { days = 30, scope = "company", limit = 25 }: { days?: number; scope?: "company" | "all"; limit?: number } = {},
  companyIdOverride?: string | null,
): Promise<TeamRoomTelemetrySummary> {
  const qs = new URLSearchParams({
    days: String(days),
    scope,
    limit: String(limit),
  });
  const data = await jsonRequest<{ success: true; telemetry: TeamRoomTelemetrySummary }>(
    `agent/team-rooms/telemetry?${qs.toString()}`,
    undefined,
    scope === "all" ? null : companyIdOverride,
  );
  return data.telemetry;
}

export async function listTeamSchedules(companyIdOverride?: string | null): Promise<TeamRoomSchedule[]> {
  const data = await jsonRequest<{ success: true; schedules?: TeamRoomSchedule[] }>(
    "agent/team-rooms/schedules",
    undefined,
    companyIdOverride,
  );
  return Array.isArray(data.schedules) ? data.schedules : [];
}

export interface CreateTeamScheduleInput {
  title: string;
  goal: string;
  cadence: TeamScheduleCadence;
  timeOfDay: string;
  dayOfWeek?: number | null;
  dayOfMonth?: number | null;
  agentIds?: string[];
  effort?: TeamEffortLevel;
  peerReview?: boolean;
  pauseForApprovals?: boolean;
  enabled?: boolean;
}

export async function createTeamSchedule(
  input: CreateTeamScheduleInput,
  companyIdOverride?: string | null,
): Promise<TeamRoomSchedule> {
  const data = await jsonRequest<{ success: true; schedule: TeamRoomSchedule }>(
    "agent/team-rooms/schedules",
    { method: "POST", body: JSON.stringify(input) },
    companyIdOverride,
  );
  return data.schedule;
}

export async function updateTeamSchedule(
  scheduleId: string,
  patch: Partial<CreateTeamScheduleInput>,
  companyIdOverride?: string | null,
): Promise<TeamRoomSchedule> {
  const data = await jsonRequest<{ success: true; schedule: TeamRoomSchedule }>(
    `agent/team-rooms/schedules/${encodeURIComponent(scheduleId)}`,
    { method: "PATCH", body: JSON.stringify(patch) },
    companyIdOverride,
  );
  return data.schedule;
}

export async function deleteTeamSchedule(scheduleId: string, companyIdOverride?: string | null): Promise<void> {
  await jsonRequest(
    `agent/team-rooms/schedules/${encodeURIComponent(scheduleId)}`,
    { method: "DELETE" },
    companyIdOverride,
  );
}

export async function runTeamScheduleNow(
  scheduleId: string,
  companyIdOverride?: string | null,
): Promise<{ started: boolean; roomId?: string | null; alreadyRunning?: boolean; schedule?: TeamRoomSchedule }> {
  return jsonRequest(
    `agent/team-rooms/schedules/${encodeURIComponent(scheduleId)}/run-now`,
    { method: "POST" },
    companyIdOverride,
  );
}

export interface StreamTeamPayload {
  clientRunId?: string;
  goal?: string;
  agentIds?: string[];
  roomId?: string | null;
  mode?: "execute" | "plan";
  peerReview?: boolean;
  effort?: "fast" | "standard" | "deep";
  budgetTokens?: number;
  pauseForApprovals?: boolean;
  approvedPlan?: TeamPlanStep[];
  resumeRunId?: string | null;
  resumeCheckpointRunId?: string | null;
  retryRunId?: string | null;
  retryAgentId?: string | null;
  attachments?: TeamAttachment[];
}

async function consumeTeamSseResponse(
  response: Response,
  onEvent: (event: TeamStreamEvent) => void,
): Promise<void> {
  if (!response.ok || !response.body) {
    const errData = await response.json().catch(() => ({}));
    const err = new Error(
      errData?.error || errData?.message || `تعذر تشغيل غرفة الفريق (${response.status})`,
    ) as Error & { status?: number };
    err.status = response.status;
    throw err;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const dispatchFrame = (rawFrame: string) => {
    const dataLine = rawFrame
      .split("\n")
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .join("\n");
    if (!dataLine) return;
    try {
      const parsed = JSON.parse(dataLine) as TeamStreamEvent;
      if (parsed && parsed.type) onEvent(parsed);
    } catch {
      // ignore keepalive comments or malformed chunks
    }
  };

  const drainBuffer = () => {
    buffer = buffer.replace(/\r\n/g, "\n");
    let sep = buffer.indexOf("\n\n");
    while (sep !== -1) {
      const frame = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      if (frame.trim()) dispatchFrame(frame);
      sep = buffer.indexOf("\n\n");
    }
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      drainBuffer();
    }
    buffer += decoder.decode();
    drainBuffer();
    if (buffer.trim()) dispatchFrame(buffer);
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }
}

export async function streamTeamOrchestration(
  payload: StreamTeamPayload,
  onEvent: (event: TeamStreamEvent) => void,
  signal: AbortSignal,
  companyIdOverride?: string | null,
): Promise<void> {
  const response = await fetch(buildTeamApiUrl("agent/agents/orchestrate/stream", companyIdOverride), {
    method: "POST",
    headers: getTeamAuthHeaders(
      {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      companyIdOverride,
    ),
    body: JSON.stringify(payload),
    signal,
  });
  await consumeTeamSseResponse(response, onEvent);
}

export async function reconnectTeamRunStream(
  runId: string,
  onEvent: (event: TeamStreamEvent) => void,
  signal: AbortSignal,
  companyIdOverride?: string | null,
  lastEventId?: string | number,
): Promise<void> {
  const hasCursor =
    typeof lastEventId === "string"
      ? lastEventId.trim().length > 0 && lastEventId.trim() !== "0"
      : typeof lastEventId === "number" && Number.isFinite(lastEventId) && lastEventId > 0;
  const cursorStr = hasCursor ? String(lastEventId).trim() : "";
  const qs = cursorStr ? `?lastEventId=${encodeURIComponent(cursorStr)}` : "";
  const response = await fetch(
    buildTeamApiUrl(`agent/team-rooms/runs/${encodeURIComponent(runId)}/stream${qs}`, companyIdOverride),
    {
      method: "GET",
      headers: getTeamAuthHeaders(
        {
          Accept: "text/event-stream",
          ...(cursorStr ? { "Last-Event-ID": cursorStr } : {}),
        },
        companyIdOverride,
      ),
      signal,
    },
  );
  await consumeTeamSseResponse(response, onEvent);
}

const LOOKUP_LIMIT = 4;

export async function lookupTeamMentions(
  query: string,
  agents: TeamAgent[],
  companyIdOverride?: string | null,
): Promise<TeamLookupItem[]> {
  const q = query.trim();
  const lower = q.toLowerCase();

  const agentMatches: TeamLookupItem[] = agents
    .filter((a) => {
      if (!lower) return true;
      const roleAr = formatTeamRoleAr(a.role);
      return `${a.name} ${a.role} ${roleAr}`.toLowerCase().includes(lower);
    })
    .slice(0, LOOKUP_LIMIT)
    .map((a) => ({
      kind: "agent",
      id: a.id,
      title: a.name,
      detail: formatTeamRoleAr(a.role),
      text: `الوكيل «${a.name}»`,
    }));

  if (q.length < 2) return agentMatches;

  const headers = getTeamAuthHeaders(undefined, companyIdOverride);
  const safeGet = async (path: string): Promise<any> => {
    try {
      const res = await fetch(buildTeamApiUrl(path, companyIdOverride), { headers });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  };

  const encoded = encodeURIComponent(q);
  const [ordersRes, productsRes, customersRes, campaignsRes] = await Promise.all([
    safeGet(`orders-new/simple?search=${encoded}&page=1&limit=${LOOKUP_LIMIT}`),
    safeGet(`products?search=${encoded}&page=1&limit=${LOOKUP_LIMIT}`),
    safeGet(`customers/search?q=${encoded}`),
    safeGet(`facebook-ads/campaigns?search=${encoded}&limit=${LOOKUP_LIMIT}`),
  ]);

  const results: TeamLookupItem[] = [...agentMatches];

  const orders = Array.isArray(ordersRes?.data) ? ordersRes.data : [];
  for (const o of orders.slice(0, LOOKUP_LIMIT)) {
    if (!o?.orderNumber) continue;
    results.push({
      kind: "order",
      id: String(o.orderNumber),
      title: String(o.orderNumber),
      detail: [o.customerName, o.customerPhone].filter(Boolean).join(" · "),
      text: `الأوردر ${o.orderNumber}`,
    });
  }

  const products = Array.isArray(productsRes?.data) ? productsRes.data : [];
  for (const p of products.slice(0, LOOKUP_LIMIT)) {
    if (!p?.name) continue;
    results.push({
      kind: "product",
      id: String(p.id),
      title: String(p.name),
      detail: p.sku ? String(p.sku) : "",
      text: `المنتج «${p.name}»${p.sku ? ` (${p.sku})` : ""}`,
    });
  }

  const customers = Array.isArray(customersRes?.data) ? customersRes.data : [];
  for (const c of customers.slice(0, LOOKUP_LIMIT)) {
    const fullName = [c?.firstName, c?.lastName].filter(Boolean).join(" ").trim();
    if (!fullName && !c?.phone) continue;
    results.push({
      kind: "customer",
      id: String(c.id),
      title: fullName || String(c.phone),
      detail: fullName && c.phone ? String(c.phone) : "",
      text: `العميل ${[fullName, c.phone ? `(${c.phone})` : ""].filter(Boolean).join(" ")}`,
    });
  }

  const campaigns = Array.isArray(campaignsRes?.campaigns)
    ? campaignsRes.campaigns
    : Array.isArray(campaignsRes?.data)
      ? campaignsRes.data
      : [];
  for (const cmp of campaigns.slice(0, LOOKUP_LIMIT)) {
    const name = cmp?.name || cmp?.campaignName;
    if (!name) continue;
    results.push({
      kind: "campaign",
      id: String(cmp.id || cmp.campaignId || name),
      title: String(name),
      detail: String(cmp.status || ""),
      text: `الحملة «${name}»`,
    });
  }

  return results;
}
