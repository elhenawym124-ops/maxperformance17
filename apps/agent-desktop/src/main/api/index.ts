import { ApiClient, toApiError } from './client';
import { brandingCache, companiesCache, session } from '../store';
import { describeDevice } from '../device';
import type {
  AgentChatSession,
  AgentInstructions,
  AgentRecord,
  ApprovalDecision,
  ApprovalDecisionRequest,
  ApprovalRecord,
  ApprovalsOverview,
  AuthState,
  ChatAttachment,
  ChatFeedback,
  ChatSendResult,
  ChatMode,
  ChatStreamEvent,
  CompanyBranding,
  CompanyOption,
  LookupItem,
  LoginPayload,
  LoginResult,
  RecentChat,
  ReportItem,
  ScheduleItem,
  ScheduleSource,
  AuthUser,
} from '../../shared/contract';

export { ApiError, toApiError } from './client';

export const client = new ApiClient();

type Json = Record<string, any>;

function toAuthUser(raw: Json | undefined): AuthUser {
  return {
    id: String(raw?.id ?? raw?.userId ?? ''),
    name: [raw?.firstName, raw?.lastName].filter(Boolean).join(' ') || String(raw?.name || raw?.email || ''),
    email: String(raw?.email ?? ''),
    role: String(raw?.role ?? ''),
    companyId: String(raw?.companyId ?? raw?.company?.id ?? raw?.effectiveCompanyId ?? ''),
    companyName: raw?.company?.name || raw?.companyName || undefined,
  };
}

const schedulePath = (source: ScheduleSource, id: string) => `/api/v1/agent/schedules/${source}/${encodeURIComponent(id)}`;
const twoDigits = (value: unknown) => String(value ?? 0).padStart(2, '0');

/** A broadcast that repeats, or one still to be sent. Its paused one-offs are left out: resuming one sends it at once. */
function toBroadcastSchedule(row: Json): ScheduleItem | null {
  const recurrence = String(row.recurrence || 'none').toUpperCase();
  const repeats = recurrence !== 'NONE';
  if (!repeats && row.status !== 'scheduled') return null;
  return {
    source: 'broadcast',
    id: String(row.id),
    agentId: null,
    taskType: row.channel === 'whatsapp' ? 'BROADCAST_WHATSAPP' : 'BROADCAST_MESSENGER',
    instruction: row.message ? String(row.message) : null,
    scheduleType: repeats ? (recurrence as ScheduleItem['scheduleType']) : 'ONCE',
    every: Number(row.recurrenceInterval) || 1,
    targetTime: repeats ? `${twoDigits(row.sendHour)}:${twoDigits(row.sendMinute)}` : null,
    enabled: row.status !== 'paused',
    nextRunAt: row.status === 'paused' ? null : (row.nextRunAt ?? row.scheduledAt ?? null),
    lastRunAt: row.lastRunAt ?? null,
    maxRecipients: Number(row.maxRecipientsPerRun) || undefined,
  };
}

/** What came back, unless nothing did. */
async function fromAny<T>(sources: Array<Promise<T[]>>): Promise<T[]> {
  const results = await Promise.allSettled(sources);
  const failed = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
  if (failed.length === results.length) throw failed[0].reason;
  return results.flatMap((result) => (result.status === 'fulfilled' ? result.value : []));
}

/** Keeps a phone number in reading order beside Arabic text. */
const isolated = (phone: unknown) => (phone ? `\u2066${phone}\u2069` : '');

/** Matches of each kind offered for an "@". */
const LOOKUP_LIMIT = 4;

const agentPath = (agentId: string) => `/api/v1/ai-sandbox/agents/${encodeURIComponent(agentId)}`;

function chatBody(request: { sessionId?: string | null; message: string; mode: ChatMode; attachments?: ChatAttachment[] }) {
  return {
    sessionId: request.sessionId || undefined,
    message: request.message,
    mode: request.mode,
    ...(request.attachments?.length ? { attachments: request.attachments } : {}),
  };
}

export const api = {
  async login(input: LoginPayload): Promise<LoginResult> {
    const serverUrl = (input.serverUrl || 'https://maxp.online').trim().replace(/\/+$/, '');
    // Credentials and bearer tokens must never travel over cleartext to a remote host.
    let parsedUrl: URL;
    try {
      parsedUrl = new URL(serverUrl);
    } catch {
      return { success: false, reason: 'UNKNOWN', error: 'عنوان الخادم غير صالح' };
    }
    const localHost = ['localhost', '127.0.0.1', '[::1]'].includes(parsedUrl.hostname);
    if (parsedUrl.protocol !== 'https:' && !(parsedUrl.protocol === 'http:' && localHost)) {
      return { success: false, reason: 'UNKNOWN', error: 'يجب استخدام اتصال آمن (https) مع الخادم' };
    }
    try {
      const data = await client.request<Json>('POST', '/api/v1/auth/login', {
        baseUrl: serverUrl,
        token: null,
        timeout: 30_000,
        retry: true,
        body: { email: input.email.trim(), password: input.password },
      });
      const token = data?.token || data?.data?.token;
      if (!token) {
        return { success: false, reason: 'INVALID_CREDENTIALS', error: data?.message || data?.error || 'بيانات الدخول غير صحيحة' };
      }
      const user = toAuthUser(data.user || data?.data?.user);
      session.save({
        token,
        refreshToken: data.refreshToken || data?.data?.refreshToken || null,
        user,
        serverUrl,
      });
      // Best effort: lets the company see and classify this machine under its devices.
      void api.registerDevice();
      return { success: true, user };
    } catch (err) {
      const apiError = toApiError(err);
      const reason =
        apiError.status === 0
          ? 'NETWORK'
          : apiError.code === 'DEVICE_BLOCKED'
            ? 'DEVICE_BLOCKED'
            : apiError.status === 401
              ? 'INVALID_CREDENTIALS'
              : 'UNKNOWN';
      return { success: false, error: apiError.message, reason };
    }
  },

  logout(): void {
    session.clear();
  },

  getAuthState(): AuthState {
    return { isLoggedIn: session.isAuthenticated, user: session.user, serverUrl: session.serverUrl };
  },

  async listCompanies(): Promise<CompanyOption[]> {
    try {
      const rows = (await client.request<Json>('GET', '/api/v1/auth/companies'))?.data?.companies;
      const companies = ((Array.isArray(rows) ? rows : []) as Json[])
        .filter((row) => row.isActive !== false)
        .map((row): CompanyOption => ({ id: String(row.id), name: String(row.name ?? ''), logo: row.logo ? String(row.logo) : null }));
      companiesCache.set(companies);
      return companies;
    } catch (err) {
      console.warn('[Companies] using the last known list:', (err as Error).message);
      return companiesCache.get();
    }
  },

  /** Trades the session for one in another of the user's companies. A refusal leaves the current one as it was. */
  async switchCompany(companyId: string): Promise<AuthUser> {
    const data = (await client.request<Json>('POST', `/api/v1/auth/switch-company/${encodeURIComponent(companyId)}`))?.data;
    const current = session.user;
    if (!data?.token || !current) throw new Error('تعذر التبديل إلى هذه الشركة');
    // Devices are allowed per company: one this company blocked is refused here, not after the move.
    await client.request('GET', '/api/v1/auth/companies', { token: data.token });
    const user: AuthUser = { ...current, role: String(data.role ?? current.role), companyId, companyName: data.company?.name || undefined };
    session.save({ token: data.token, refreshToken: data.refreshToken || null, user, serverUrl: session.serverUrl });
    brandingCache.set(null);
    void api.registerDevice();
    return user;
  },

  async registerDevice(): Promise<void> {
    if (!session.isAuthenticated) return;
    try {
      await client.request('POST', '/api/v1/devices/register', { body: describeDevice(), timeout: 10_000 });
    } catch (err) {
      console.warn('[Device] registration skipped:', (err as Error).message);
    }
  },

  listAgents(): Promise<{ success: boolean; agents: AgentRecord[]; error?: string }> {
    return client.request<Json>('GET', '/api/v1/ai-sandbox/agents').then((data) => ({
      success: Boolean(data?.success),
      agents: Array.isArray(data?.agents) ? data.agents : [],
      error: data?.error,
    }));
  },

  listSessions(agentId: string, pinnedSessionId?: string | null): Promise<AgentChatSession[]> {
    return client
      .request<Json>('GET', `${agentPath(agentId)}/chat/sessions`, { query: { sessionId: pinnedSessionId || undefined } })
      .then((data) => (Array.isArray(data?.sessions) ? data.sessions : []));
  },

  listRecentChats(): Promise<RecentChat[]> {
    return client.request<Json>('GET', '/api/v1/ai-sandbox/chat/recent').then((data) => (Array.isArray(data?.chats) ? data.chats : []));
  },

  renameSession(agentId: string, sessionId: string, title: string): Promise<unknown> {
    return client.request('PATCH', `${agentPath(agentId)}/chat/sessions/${encodeURIComponent(sessionId)}`, { body: { title } });
  },

  deleteSession(agentId: string, sessionId: string): Promise<unknown> {
    return client.request('DELETE', `${agentPath(agentId)}/chat/sessions/${encodeURIComponent(sessionId)}`);
  },

  /** The instruction files as they are now, so an edit can be read against what it replaces. */
  async getInstructions(agentId: string): Promise<AgentInstructions> {
    const files = (await client.request<Json>('GET', `${agentPath(agentId)}/profile`))?.files ?? {};
    const text = (name: string) => String(files[`${name}.md`] ?? '');
    return { SOUL: text('SOUL'), AGENTS: text('AGENTS'), TOOLS: text('TOOLS'), PERSONA: text('PERSONA') };
  },

  streamChat(
    request: { agentId: string; sessionId?: string | null; message: string; mode: ChatMode; attachments?: ChatAttachment[] },
    onEvent: (event: ChatStreamEvent) => void,
    signal: AbortSignal,
  ): Promise<void> {
    return client.stream(`${agentPath(request.agentId)}/chat/stream`, chatBody(request), onEvent, signal);
  },

  sendChat(request: { agentId: string; sessionId?: string | null; message: string; mode: ChatMode; attachments?: ChatAttachment[] }): Promise<ChatSendResult> {
    return client
      .request<Json>('POST', `${agentPath(request.agentId)}/chat`, { body: chatBody(request), timeout: 120_000 })
      .then((data) => data as unknown as ChatSendResult);
  },

  /** Safe to repeat: the server ignores a second stop while the first one is finishing. */
  stopChat(agentId: string, sessionId: string): Promise<boolean> {
    return client
      .request<Json>('POST', `${agentPath(agentId)}/chat/stop`, { body: { sessionId }, retry: true })
      .then((data) => data?.stopped === true);
  },

  sendFeedback({ agentId, ...body }: ChatFeedback): Promise<boolean> {
    return client
      .request<Json>('POST', `${agentPath(agentId)}/chat/feedback`, { body })
      .then((data) => data?.guardrailSaved === true);
  },

  /** The same searches the website runs. One that this user may not run just adds nothing. */
  async lookup(query: string): Promise<LookupItem[]> {
    if (query.length < 2) return [];
    const search = async (path: string, params: Record<string, string>, toItem: (row: Json) => LookupItem | null) => {
      const rows = (await client.request<Json>('GET', path, { query: params, timeout: 15_000 }))?.data;
      return (Array.isArray(rows) ? rows : []).slice(0, LOOKUP_LIMIT).flatMap((row) => toItem(row) ?? []);
    };
    const page = { search: query, page: '1', limit: String(LOOKUP_LIMIT) };
    return fromAny([
      search('/api/v1/orders-new/simple', page, ({ orderNumber, customerName, customerPhone }) =>
        orderNumber
          ? {
              kind: 'order',
              id: String(orderNumber),
              title: String(orderNumber),
              detail: [customerName, isolated(customerPhone)].filter(Boolean).join('، '),
              text: `الأوردر ${orderNumber}`,
            }
          : null,
      ),
      search('/api/v1/products', page, ({ id, name, sku }) =>
        name ? { kind: 'product', id: String(id), title: String(name), detail: sku ? String(sku) : '', text: `المنتج «${name}»${sku ? ` (${sku})` : ''}` } : null,
      ),
      search('/api/v1/customers/search', { q: query }, ({ id, firstName, lastName, phone }) => {
        const name = [firstName, lastName].filter(Boolean).join(' ');
        return name || phone
          ? { kind: 'customer', id: String(id), title: name || String(phone), detail: name && isolated(phone), text: `العميل ${[name, phone && `(${phone})`].filter(Boolean).join(' ')}` }
          : null;
      }),
    ]);
  },

  /** What the agents and the company's broadcasts do on a timetable. */
  listSchedules(): Promise<ScheduleItem[]> {
    const broadcasts = async (status: string) => {
      const data = await client.request<Json>('GET', '/api/v1/broadcast/campaigns', { query: { status, limit: 50 } });
      return ((data?.campaigns ?? []) as Json[]).flatMap((row) => toBroadcastSchedule(row) ?? []);
    };
    return fromAny([
      client.request<Json>('GET', '/api/v1/agent/schedules').then((data) => (data?.schedules ?? []) as ScheduleItem[]),
      ...['active', 'scheduled', 'paused'].map(broadcasts),
    ]);
  },

  setScheduleEnabled(source: ScheduleSource, id: string, enabled: boolean): Promise<unknown> {
    if (source !== 'broadcast') return client.request('PATCH', schedulePath(source, id), { body: { enabled } });
    return client.request('POST', `/api/v1/broadcast/campaigns/${encodeURIComponent(id)}/${enabled ? 'resume' : 'pause'}`);
  },

  /** Never a broadcast: sending to customers again is not something to start from a list. */
  runSchedule(source: ScheduleSource, id: string): Promise<unknown> {
    if (source === 'broadcast') return Promise.reject(new Error('لا يمكن تشغيل الرسائل الجماعية من هنا'));
    return client.request('POST', `${schedulePath(source, id)}/run`);
  },

  async listReports(): Promise<ReportItem[]> {
    const pages = async () => {
      const data = await client.request<Json>('GET', '/api/v1/agent-reports/reports', { query: { limit: 50 } }).catch((err) => {
        // The company does not have the reports app: it has the scheduled results only.
        if (toApiError(err).status === 403) return null;
        throw err;
      });
      return ((data?.data?.items ?? []) as Json[]).map(
        ({ id, title, type, createdAt, summary }): ReportItem => ({
          id: String(id),
          title: String(title),
          kind: String(type?.name ?? ''),
          agentId: null,
          createdAt: String(createdAt),
          summary: summary ? String(summary) : null,
          text: null,
        }),
      );
    };
    const results = async () => {
      const data = await client.request<Json>('GET', '/api/v1/agent/schedules/results');
      return ((data?.results ?? []) as Json[]).map(
        ({ id, kind, agentId, createdAt, text }): ReportItem => ({
          id: String(id),
          title: null,
          kind: String(kind ?? ''),
          agentId: agentId ?? null,
          createdAt: String(createdAt),
          summary: null,
          text: String(text),
        }),
      );
    };
    return (await fromAny([pages(), results()])).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  },

  async getReportPage(id: string): Promise<string> {
    const data = await client.request<Json>('GET', `/api/v1/agent-reports/reports/${encodeURIComponent(id)}`);
    return String(data?.data?.html ?? '');
  },

  async transcribe(audio: string): Promise<string> {
    const data = await client.request<Json>('POST', '/api/v1/ai-sandbox/transcribe', { body: { audio }, timeout: 60_000 });
    return String(data?.text ?? '');
  },

  async listApprovals(status = 'pending', companyId?: string): Promise<ApprovalRecord[]> {
    const data = await client.request<Json>('GET', '/api/v1/agent-approvals', { query: { status }, companyId });
    return Array.isArray(data?.approvals) ? data.approvals : [];
  },

  /** Asks each company on its own, so the server applies the user's role there. */
  async listAllApprovals(status = 'pending'): Promise<ApprovalsOverview> {
    const openId = session.user?.companyId;
    const companies = companiesCache.get();
    const others = companies.filter((company) => company.id !== openId);
    const missing: string[] = [];
    const [open, ...rest] = await Promise.all([
      api.listApprovals(status),
      ...others.map(async ({ id, name }) => {
        try {
          return (await api.listApprovals(status, id)).map((row) => ({ ...row, company_id: id, companyName: name, elsewhere: true }));
        } catch (err) {
          // Refused there (no longer a member, or a blocked device): those requests are not theirs to decide.
          if (toApiError(err).status !== 403) missing.push(name);
          return [];
        }
      }),
    ]);
    const companyName = others.length ? companies.find((company) => company.id === openId)?.name || session.user?.companyName : undefined;
    return { approvals: [...open.map((row) => ({ ...row, company_id: openId, companyName })), ...rest.flat()], missing };
  },

  async decideApproval(request: ApprovalDecisionRequest): Promise<ApprovalDecision> {
    const action = request.approved ? 'approve' : 'reject';
    try {
      // The server runs the action before it answers, and gives it up to a minute.
      const data = await client.request<Json>('POST', `/api/v1/agent-approvals/${encodeURIComponent(request.id)}/${action}`, {
        body: {
          threadId: request.threadId || undefined,
          tool: request.tool,
          agentId: request.agentId,
          reason: request.reason?.trim() || (request.approved ? 'اعتماد من محادثة الوكيل' : 'رفض من محادثة الوكيل'),
        },
        timeout: 75_000,
        companyId: request.companyId,
      });
      if (data?.success === false) return { success: false, error: String(data.message || data.error || 'تعذر تسجيل القرار') };
      // An approved action that then failed to run still comes back as a success.
      const failed = request.approved && Boolean(data?.approvalStatus) && data.approvalStatus !== 'ok';
      return { success: true, failed, note: data?.note ? String(data.note) : undefined };
    } catch (err) {
      const { message, status } = toApiError(err);
      return { success: false, error: message, uncertain: status === 0 || status >= 500 };
    }
  },

  /** The company's public branding; falls back to what the login response carried. */
  async getBranding(): Promise<CompanyBranding> {
    const user = session.user;
    const fallback: CompanyBranding = {
      name: user?.companyName || 'MaxP',
      logo: null,
      primaryColor: null,
      secondaryColor: null,
      themeMode: 'light',
      companyId: user?.companyId || null,
    };
    try {
      const data = await client.request<Json>('GET', '/api/v1/public/portal/branding', { query: { companyId: user?.companyId } });
      const raw = data?.data || data?.branding || data;
      const branding: CompanyBranding = {
        name: String(raw?.name || fallback.name),
        logo: raw?.logo ? String(raw.logo) : null,
        primaryColor: raw?.primaryColor ? String(raw.primaryColor) : null,
        secondaryColor: raw?.secondaryColor ? String(raw.secondaryColor) : null,
        themeMode: raw?.themeMode ? String(raw.themeMode) : 'light',
        companyId: raw?.companyId || user?.companyId || null,
        slug: raw?.slug || null,
      };
      if (session.user?.companyId === user?.companyId) brandingCache.set(branding);
      return branding;
    } catch (err) {
      console.warn('[Branding] using login data only:', (err as Error).message);
      return brandingCache.get() || fallback;
    }
  },
};
