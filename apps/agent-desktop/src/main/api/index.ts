import { ApiClient, toApiError } from './client';
import { brandingCache, companiesCache, session } from '../store';
import { describeDevice } from '../device';
import { loadOfflineSnapshot, saveOfflineSnapshot } from '../offlineCache';
import type {
  AgentCatalogEntry,
  AgentCatalogOverview,
  AgentChatSession,
  AgentConflictItem,
  AgentGuardrailRule,
  AgentInstructions,
  AgentModelOption,
  AgentPauseState,
  AgentProfileMeta,
  AgentRecord,
  AgentRuntimeConfig,
  AgentSaveFilesPayload,
  AgentTemplate,
  AgentToolCatalogItem,
  AiCreditsSummary,
  ApprovalDecision,
  ApprovalDecisionRequest,
  ApprovalRecord,
  ApprovalsOverview,
  AuditFindingItem,
  AuthState,
  ChannelReplyMap,
  ChatAttachment,
  ChatFeedback,
  ChatSendResult,
  ChatMode,
  ChatStreamEvent,
  CompanyBranding,
  CompanyConnectionItem,
  CompanyOption,
  ConnectionProvider,
  CopyAgentPreview,
  CreateAgentInput,
  CreateScheduleInput,
  CreateTrustPolicyInput,
  InboundEmailRecord,
  KnowledgeOverview,
  KnowledgeQuestionItem,
  LearnedRuleItem,
  LookupItem,
  LoginPayload,
  LoginResult,
  MemoryFactItem,
  MemoryFactScope,
  MemoryListOverview,
  RecentChat,
  ReportItem,
  ScheduleChanges,
  ScheduleItem,
  ScheduleSource,
  SkillCatalogItem,
  SkillImportReport,
  TeamRoomDetail,
  TeamRoomSchedule,
  TeamRoomSummary,
  TeamScheduleCreateInput,
  TeamStreamEvent,
  TeamStreamRequest,
  AutomaticOverview,
  StandingRuleItem,
  TrustPolicyItem,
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

  async listAgents(): Promise<{ success: boolean; agents: AgentRecord[]; error?: string }> {
    const user = session.user;
    try {
      const data = await client.request<Json>('GET', '/api/v1/ai-sandbox/agents');
      const agents = Array.isArray(data?.agents) ? (data.agents as AgentRecord[]) : [];
      if (data?.success && user && agents.length > 0) saveOfflineSnapshot(user.id, user.companyId, 'agents', agents);
      return { success: Boolean(data?.success), agents, error: data?.error };
    } catch (err) {
      if (user) {
        const cached = loadOfflineSnapshot<AgentRecord[]>(user.id, user.companyId, 'agents');
        if (cached?.length) return { success: true, agents: cached };
      }
      throw err;
    }
  },

  listSessions(agentId: string, pinnedSessionId?: string | null): Promise<AgentChatSession[]> {
    return client
      .request<Json>('GET', `${agentPath(agentId)}/chat/sessions`, { query: { sessionId: pinnedSessionId || undefined } })
      .then((data) => (Array.isArray(data?.sessions) ? data.sessions : []));
  },

  async listRecentChats(): Promise<RecentChat[]> {
    const user = session.user;
    try {
      const data = await client.request<Json>('GET', '/api/v1/ai-sandbox/chat/recent');
      const chats = Array.isArray(data?.chats) ? (data.chats as RecentChat[]) : [];
      if (user) saveOfflineSnapshot(user.id, user.companyId, 'recent', chats.slice(0, 20));
      return chats;
    } catch (err) {
      if (user) {
        const cached = loadOfflineSnapshot<RecentChat[]>(user.id, user.companyId, 'recent');
        if (cached) return cached;
      }
      throw err;
    }
  },

  searchChats(query: string): Promise<RecentChat[]> {
    if (query.trim().length < 2) return Promise.resolve([]);
    return client
      .request<Json>('GET', '/api/v1/ai-sandbox/chat/search', { query: { q: query.trim(), limit: 20 }, timeout: 15_000 })
      .then((data) => (Array.isArray(data?.chats) ? data.chats : []));
  },

  saveAgentFiles(agentId: string, payload: AgentSaveFilesPayload): Promise<unknown> {
    return client.request('PUT', `/api/v1/agent/agents/${encodeURIComponent(agentId)}/files`, { body: payload });
  },

  async getAgentProfileMeta(agentId: string): Promise<AgentProfileMeta> {
    const profile = await client.request<Json>('GET', `${agentPath(agentId)}/profile`);
    const agent = (profile?.agent && typeof profile.agent === 'object' ? profile.agent : {}) as Json;
    const config = agent.config && typeof agent.config === 'object' ? (agent.config as Record<string, unknown>) : {};
    return {
      model: agent.model ? String(agent.model) : null,
      config,
      allowedTools: Array.isArray(profile?.allowedTools) ? profile.allowedTools.map(String) : [],
      runtimeTools: Array.isArray(profile?.runtimeTools) ? profile.runtimeTools.map(String) : [],
    };
  },

  async listModels(): Promise<AgentModelOption[]> {
    const data = await client.request<Json>('GET', '/api/v1/ai-sandbox/models', { timeout: 15_000 });
    const providers = Array.isArray(data?.providers) ? (data.providers as Json[]) : [];
    const seen = new Set<string>();
    const models: AgentModelOption[] = [];
    for (const provider of providers) {
      const pName = String(provider?.name || '').trim();
      const pLabel = String(provider?.label || pName || '').trim();
      const list = Array.isArray(provider?.models) ? (provider.models as Json[]) : [];
      for (const m of list) {
        if (m?.isSelectable === false || m?.isEnabled === false) continue;
        const id = String(m?.id || m?.modelName || '').trim();
        if (!id || seen.has(id)) continue;
        seen.add(id);
        models.push({
          id,
          label: String(m?.label || id),
          provider: pName,
          providerLabel: pLabel,
          isPreferred: Boolean(m?.isPreferred),
        });
      }
    }
    return models;
  },

  async listToolsCatalog(): Promise<AgentToolCatalogItem[]> {
    const data = await client.request<Json>('GET', '/api/v1/ai-sandbox/tools', { timeout: 20_000 });
    const rows = Array.isArray(data?.tools) ? (data.tools as Json[]) : Array.isArray(data) ? (data as Json[]) : [];
    return rows
      .filter((row) => row?.name)
      .map((row): AgentToolCatalogItem => ({
        name: String(row.name),
        description: String(row.description || ''),
        group: String(row.group || 'general'),
      }));
  },

  async listAgentGuardrails(agentId: string): Promise<AgentGuardrailRule[]> {
    const data = await client.request<Json>('GET', `/api/v1/agent/agents/${encodeURIComponent(agentId)}/guardrails`);
    const rows = Array.isArray(data) ? data : Array.isArray(data?.rules) ? data.rules : Array.isArray(data?.data) ? data.data : [];
    return (rows as Json[]).map((row) => ({
      id: String(row.id ?? ''),
      title: row.title ? String(row.title) : row.rule_title ? String(row.rule_title) : undefined,
      rule: row.rule ? String(row.rule) : row.instruction ? String(row.instruction) : row.content ? String(row.content) : '',
      instruction: row.instruction ? String(row.instruction) : undefined,
      category: row.category ? String(row.category) : undefined,
      enabled: row.enabled !== false && row.is_active !== false,
    })).filter((row) => row.id);
  },

  toggleAgentGuardrail(agentId: string, ruleId: string, enabled: boolean): Promise<unknown> {
    return client.request('PUT', `/api/v1/agent/agents/${encodeURIComponent(agentId)}/guardrails/${encodeURIComponent(ruleId)}`, {
      body: { enabled, is_active: enabled },
    });
  },

  deleteAgentGuardrail(agentId: string, ruleId: string): Promise<unknown> {
    return client.request('DELETE', `/api/v1/agent/agents/${encodeURIComponent(agentId)}/guardrails/${encodeURIComponent(ruleId)}`);
  },

  async previewCopyAgent(agentId: string, targetCompanyId: string): Promise<CopyAgentPreview> {
    const data = await client.request<Json>('GET', `/api/v1/agent/agents/${encodeURIComponent(agentId)}/copy/${encodeURIComponent(targetCompanyId)}`);
    const raw = data?.data || data || {};
    return {
      agentName: raw.suggestedName || raw.agentName || raw.name,
      targetCompanyName: raw.targetCompany?.name || raw.targetCompanyName,
      monthlyPrice: typeof raw.monthlyPrice === 'number' ? raw.monthlyPrice : null,
      warnings: Array.isArray(raw.warnings) ? raw.warnings.map(String) : [],
      alreadyExists: Boolean(raw.alreadyExists),
    };
  },

  async copyAgentToCompany(agentId: string, targetCompanyId: string, name?: string): Promise<{ agentId?: string }> {
    const data = await client.request<Json>('POST', `/api/v1/agent/agents/${encodeURIComponent(agentId)}/copy/${encodeURIComponent(targetCompanyId)}`, {
      body: name?.trim() ? { name: name.trim() } : {},
      timeout: 45_000,
    });
    const raw = data?.data || data || {};
    return { agentId: raw.id || raw.agentId ? String(raw.id || raw.agentId) : undefined };
  },

  async listAgentTemplates(): Promise<AgentTemplate[]> {
    const data = await client.request<Json>('GET', '/api/v1/agent-manager/profiles');
    const rows = Array.isArray(data?.profiles) ? (data.profiles as Json[]) : [];
    return rows.flatMap((row): AgentTemplate[] => {
      const slug = String(row.slug ?? '').trim();
      const name = String(row.name ?? '').trim();
      if (!slug || !name) return [];
      return [{ slug, name, role: String(row.role ?? ''), description: row.description ? String(row.description) : null }];
    });
  },

  async getAgentCatalog(): Promise<AgentCatalogOverview> {
    const data = await client.request<Json>('GET', '/api/v1/agent-manager/catalog', { timeout: 20_000 });
    const rows = Array.isArray(data?.agents) ? (data.agents as Json[]) : [];
    const agents: AgentCatalogEntry[] = rows.flatMap((row): AgentCatalogEntry[] => {
      const slug = String(row?.slug ?? '').trim();
      const name = String(row?.name ?? '').trim();
      if (!slug || !name) return [];
      return [
        {
          slug,
          name,
          role: String(row.role ?? 'CUSTOM'),
          category: String(row.category ?? 'executive'),
          position: row.position ? String(row.position) : null,
          summary: row.summary ? String(row.summary) : null,
          description: row.description ? String(row.description) : null,
          capabilities: Array.isArray(row.capabilities) ? row.capabilities.map(String).filter(Boolean) : [],
          tier: row.tier === 'pro' ? 'pro' : 'free',
          priceMonthly: Number(row.priceMonthly || 0) || 0,
          isHired: Boolean(row.isHired),
          featured: Boolean(row.featured),
        },
      ];
    });
    const categories = Array.isArray(data?.categories)
      ? (data.categories as Json[])
          .filter((c) => c?.id && c?.label)
          .map((c) => ({ id: String(c.id), label: String(c.label) }))
      : [];
    const walletBalance = typeof data?.walletBalance === 'number' && Number.isFinite(data.walletBalance) ? data.walletBalance : null;
    return { agents, categories, walletBalance };
  },

  async createAgent(input: CreateAgentInput): Promise<AgentRecord> {
    const body: Record<string, unknown> = {
      name: input.name.trim(),
      role: input.role || 'CUSTOM',
      templateSlug: input.templateSlug || null,
      icon: 'agent',
      description: input.description?.trim() || null,
    };
    if (input.model) body.model = input.model;
    if (input.config && Object.keys(input.config).length > 0) body.config = input.config;
    if (Array.isArray(input.allowedTools) && input.allowedTools.length > 0) body.allowedTools = input.allowedTools;
    const data = await client.request<Json>('POST', '/api/v1/agent/agents', {
      body,
      timeout: 45_000,
    });
    const raw = (data?.data?.agent || data?.agent || data?.data || data || {}) as Json;
    return {
      ...(raw as unknown as AgentRecord),
      id: String(raw.id ?? ''),
      name: String(raw.name ?? input.name.trim()),
      role: String(raw.role ?? (input.role || 'CUSTOM')),
    };
  },

  async getPause(): Promise<AgentPauseState> {
    const data = await client.request<Json>('GET', '/api/v1/agent-manager/pause');
    return { paused: data?.paused === true, pauseReason: data?.pauseReason ? String(data.pauseReason) : null };
  },

  async setPause(paused: boolean, reason?: string): Promise<AgentPauseState> {
    const data = await client.request<Json>('PUT', '/api/v1/agent-manager/pause', {
      body: { paused, reason: reason?.trim() || undefined },
    });
    return { paused: data?.paused === true, pauseReason: data?.pauseReason ? String(data.pauseReason) : null };
  },

  async getChannels(): Promise<ChannelReplyMap> {
    const data = await client.request<Json>('GET', '/api/v1/agent-manager/channel-reply');
    const raw = data?.channels && typeof data.channels === 'object' ? data.channels : {};
    const out: ChannelReplyMap = {};
    for (const [key, val] of Object.entries(raw)) {
      if (typeof val === 'boolean') out[key] = val;
      else if (val && typeof val === 'object' && 'enabled' in (val as Json)) out[key] = Boolean((val as Json).enabled);
    }
    return out;
  },

  async setChannels(channels: ChannelReplyMap): Promise<ChannelReplyMap> {
    const data = await client.request<Json>('PUT', '/api/v1/agent-manager/channel-reply', { body: { channels } });
    return (data?.channels && typeof data.channels === 'object' ? data.channels : channels) as ChannelReplyMap;
  },

  async getCreditsSummary(): Promise<AiCreditsSummary> {
    const data = await client.request<Json>('GET', '/api/v1/ai-credits/summary');
    const raw = data?.data || data || {};
    const balance = Number(raw.balance ?? raw.creditsBalance ?? raw.remainingCredits ?? raw.wallet?.balance ?? 0) || 0;
    const dailyLimitRaw = raw.dailyLimit ?? raw.dailyCreditLimit ?? raw.wallet?.dailyCreditLimit;
    const dailyLimit = typeof dailyLimitRaw === 'number' ? dailyLimitRaw : null;
    const usedToday = Number(raw.usedToday ?? raw.todayUsage ?? raw.todaySpent ?? 0) || 0;
    const lowBalance = Boolean(raw.lowBalance ?? raw.isLowBalance ?? balance <= 10);
    return { balance, dailyLimit, usedToday, lowBalance, currency: String(raw.currency || 'نقطة') };
  },

  async listSkills(): Promise<SkillCatalogItem[]> {
    const [platformRes, companyRes] = await Promise.allSettled([
      client.request<Json>('GET', '/api/v1/agent/skills'),
      client.request<Json>('GET', '/api/v1/agent/skills/company'),
    ]);
    const items: SkillCatalogItem[] = [];
    const seen = new Set<string>();
    if (platformRes.status === 'fulfilled') {
      const list = Array.isArray(platformRes.value?.skills) ? platformRes.value.skills : [];
      for (const row of list as Json[]) {
        const id = String(row.id || row.slug || row.name || '');
        if (!id || seen.has(id)) continue;
        seen.add(id);
        items.push({
          id,
          name: String(row.name || id),
          displayName: row.displayName ? String(row.displayName) : row.title ? String(row.title) : undefined,
          description: row.description ? String(row.description) : undefined,
          vertical: row.vertical || row.category ? String(row.vertical || row.category) : undefined,
          allowedTools: Array.isArray(row.allowedTools || row.tools) ? (row.allowedTools || row.tools).map(String) : [],
          source: 'platform',
          enabled: row.enabled !== false,
          appSlug: row.appSlug ? String(row.appSlug) : null,
        });
      }
    }
    if (companyRes.status === 'fulfilled') {
      const list = Array.isArray(companyRes.value?.skills) ? companyRes.value.skills : [];
      for (const row of list as Json[]) {
        const id = String(row.id || row.name || '');
        if (!id || seen.has(id)) continue;
        seen.add(id);
        items.push({
          id,
          name: String(row.name || id),
          displayName: row.displayName ? String(row.displayName) : undefined,
          description: row.description ? String(row.description) : undefined,
          allowedTools: Array.isArray(row.tools) ? row.tools.map(String) : [],
          source: 'company',
          enabled: row.enabled !== false,
        });
      }
    }
    return items;
  },

  async listKnowledgeQuestions(status = 'pending', companyId?: string): Promise<KnowledgeQuestionItem[]> {
    const data = await client.request<Json>('GET', '/api/v1/ai/knowledge-questions', { query: { status }, companyId });
    return Array.isArray(data?.questions) ? (data.questions as KnowledgeQuestionItem[]) : [];
  },

  async listAllKnowledgeQuestions(status = 'pending'): Promise<KnowledgeOverview> {
    const openId = session.user?.companyId;
    const companies = companiesCache.get();
    const others = companies.filter((company) => company.id !== openId);
    const missing: string[] = [];
    const [open, ...rest] = await Promise.all([
      api.listKnowledgeQuestions(status),
      ...others.map(async ({ id, name }) => {
        try {
          return (await api.listKnowledgeQuestions(status, id)).map((row) => ({ ...row, company_id: id, companyName: name, elsewhere: true }));
        } catch (err) {
          if (toApiError(err).status !== 403) missing.push(name);
          return [];
        }
      }),
    ]);
    const companyName = others.length ? companies.find((company) => company.id === openId)?.name || session.user?.companyName : undefined;
    return {
      questions: [...open.map((row) => ({ ...row, company_id: row.company_id || openId || '', companyName })), ...rest.flat()],
      missing,
    };
  },

  answerKnowledgeQuestion(questionId: string, answer: string, companyId?: string): Promise<unknown> {
    return client.request('POST', `/api/v1/ai/knowledge-questions/${encodeURIComponent(questionId)}/answer`, {
      body: { answer },
      companyId,
    });
  },

  rejectKnowledgeQuestion(questionId: string, companyId?: string): Promise<unknown> {
    return client.request('POST', `/api/v1/ai/knowledge-questions/${encodeURIComponent(questionId)}/reject`, {
      companyId,
    });
  },

  async listLearnedRules(): Promise<LearnedRuleItem[]> {
    const data = await client.request<Json>('GET', '/api/v1/tenant-skills/learned');
    const rows = Array.isArray(data?.data) ? data.data : Array.isArray(data?.rules) ? data.rules : [];
    return (rows as Json[]).map((row) => ({
      id: String(row.id ?? ''),
      category: row.category || row.skillType ? String(row.category || row.skillType) : undefined,
      ruleTitle: String(row.ruleTitle || row.title || row.name || 'قاعدة مقترحة'),
      ruleInstructions: String(row.ruleInstructions || row.instructions || row.content || ''),
      enabled: row.enabled !== false,
      status: row.status ? String(row.status) : undefined,
      createdAt: row.createdAt ? String(row.createdAt) : null,
    })).filter((row) => row.id);
  },

  decideLearnedRule(ruleId: string, approved: boolean): Promise<unknown> {
    return client.request('POST', `/api/v1/tenant-skills/learned/${encodeURIComponent(ruleId)}/${approved ? 'approve' : 'reject'}`);
  },

  toggleLearnedRule(ruleId: string, enabled: boolean, companyId?: string): Promise<unknown> {
    return client.request('PATCH', `/api/v1/agent/learned-rules/${encodeURIComponent(ruleId)}`, { body: { enabled }, companyId });
  },

  async listConflicts(): Promise<AgentConflictItem[]> {
    const data = await client.request<Json>('GET', '/api/v1/agent/conflicts');
    const rows = Array.isArray(data?.conflicts) ? data.conflicts : Array.isArray(data?.data) ? data.data : [];
    const KEY_LABELS: Record<string, string> = {
      product_price: 'سعر المنتج',
      shipping_cost: 'تكلفة الشحن',
      return_window_days: 'مهلة الاسترجاع',
      discount_pct: 'نسبة الخصم',
      min_order: 'الحد الأدنى للطلب',
      stock_qty: 'كمية المخزون',
    };
    return (rows as Json[]).map((row) => {
      const key = String(row.conflictKey || row.conflict_key || row.field || '').trim();
      const keyLabel = KEY_LABELS[key] || key;
      const written = String(row.writtenValue || row.written_value || '').trim();
      const live = String(row.liveValue || row.live_value || '').trim();
      const source = String(row.liveSource || row.live_source || row.surface || '').trim();
      const computedTitle = row.title
        ? String(row.title)
        : keyLabel
          ? `تعارض في ${keyLabel}`
          : 'تعارض بيانات';
      const computedDesc =
        row.description || row.message
          ? String(row.description || row.message)
          : [
              written ? `المكتوب في التعليمات: «${written}»` : '',
              live ? `الفعلي في النظام: «${live}»` : '',
              source ? `(${source})` : '',
            ]
              .filter(Boolean)
              .join(' — ');
      return {
        id: String(row.id ?? ''),
        title: computedTitle,
        description: computedDesc,
        severity: row.severity ? String(row.severity) : undefined,
        status: row.status ? String(row.status) : 'open',
        createdAt: row.createdAt || row.created_at ? String(row.createdAt || row.created_at) : null,
      };
    }).filter((row) => row.id);
  },

  resolveConflict(conflictId: string, resolution?: string): Promise<unknown> {
    const decision = resolution === 'CORRECT_WRITTEN' || resolution === 'IGNORE' ? resolution : 'DATA_IS_RIGHT';
    return client.request('POST', `/api/v1/agent/conflicts/${encodeURIComponent(conflictId)}/resolve`, {
      body: { decision, notes: resolution || 'resolved_from_desktop' },
    });
  },

  /** Reads quality audit findings across the company's active agents (gracefully ignores agents without audits). */
  async listAuditFindings(): Promise<AuditFindingItem[]> {
    const listRes = await api.listAgents().catch(() => ({ success: false, agents: [] as AgentRecord[] }));
    const targets = (listRes.agents || []).slice(0, 6);
    if (!targets.length) return [];
    const results = await Promise.all(
      targets.map(async (agent) => {
        try {
          const data = await client.request<Json>('GET', `${agentPath(agent.id)}/audit/findings`, { timeout: 10_000 });
          const rows = Array.isArray(data?.findings) ? data.findings : Array.isArray(data?.data) ? data.data : [];
          return (rows as Json[])
            .filter((r) => String(r.status || 'open').toLowerCase() !== 'resolved')
            .slice(0, 5)
            .map((r): AuditFindingItem => ({
              id: String(r.id || `${agent.id}:${Math.random().toString(36).slice(2, 7)}`),
              agentId: agent.id,
              agentName: agent.name,
              title: String(r.title || r.category || r.issue || 'ملاحظة تدقيق جودة'),
              description: String(r.description || r.summary || r.recommendation || ''),
              severity: r.severity ? String(r.severity) : undefined,
              status: r.status ? String(r.status) : 'open',
              createdAt: r.createdAt || r.created_at ? String(r.createdAt || r.created_at) : null,
            }));
        } catch {
          return [] as AuditFindingItem[];
        }
      }),
    );
    return results.flat().slice(0, 25);
  },

  renameSession(agentId: string, sessionId: string, title: string): Promise<unknown> {
    return client.request('PATCH', `${agentPath(agentId)}/chat/sessions/${encodeURIComponent(sessionId)}`, { body: { title } });
  },

  deleteSession(agentId: string, sessionId: string): Promise<unknown> {
    return client.request('DELETE', `${agentPath(agentId)}/chat/sessions/${encodeURIComponent(sessionId)}`);
  },

  /** The instruction files as they are now, so an edit can be read against what it replaces. */
  async getInstructions(agentId: string): Promise<AgentInstructions> {
    const profile = await client.request<Json>('GET', `${agentPath(agentId)}/profile`);
    const files = profile?.files;
    // Without the live files the server answers with the template's: saving those would replace the agent's own.
    if (!files || profile.filesLive === false) throw new Error('تعذر تحميل تعليمات الوكيل الحالية');
    const text = (name: string) => String(files[`${name}.md`] ?? '');
    return {
      SOUL: text('SOUL'),
      AGENTS: text('AGENTS'),
      TOOLS: text('TOOLS'),
      PERSONA: text('PERSONA'),
      MERCHANT_RULES: text('MERCHANT_RULES'),
    };
  },

  /** Live agent config + template modelPolicy for runtime settings dialog. */
  async getAgentRuntimeConfig(agentId: string): Promise<AgentRuntimeConfig> {
    const profile = await client.request<Json>('GET', `${agentPath(agentId)}/profile`);
    const agent = (profile?.agent && typeof profile.agent === 'object' ? profile.agent : {}) as Json;
    const config = agent.config && typeof agent.config === 'object' ? (agent.config as Record<string, unknown>) : {};
    const modelPolicy =
      profile?.modelPolicy && typeof profile.modelPolicy === 'object'
        ? (profile.modelPolicy as Record<string, unknown>)
        : null;
    return {
      model: typeof agent.model === 'string' ? agent.model : null,
      config,
      modelPolicy,
    };
  },

  streamChat(
    request: { agentId: string; sessionId?: string | null; message: string; mode: ChatMode; attachments?: ChatAttachment[] },
    onEvent: (event: ChatStreamEvent) => void,
    signal: AbortSignal,
  ): Promise<void> {
    // Detached server-side runs: a dropped connection resumes where it stopped.
    return client.streamResumable(`${agentPath(request.agentId)}/chat/stream`, chatBody(request), onEvent, signal);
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
      // Saving a correction waits for a model to write the rule.
      .request<Json>('POST', `${agentPath(agentId)}/chat/feedback`, { body, timeout: 60_000 })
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
      // v3.0.0: @agent, @campaign, @shipment mentions (best-effort)
      client.request<Json>('GET', '/api/v1/ai-sandbox/agents', { timeout: 10_000 }).then((res) => {
        const q = query.toLowerCase();
        const rows = (Array.isArray(res?.agents) ? res.agents : []) as Json[];
        return rows
          .filter((a) => `${a.name || ''} ${a.role || ''}`.toLowerCase().includes(q))
          .slice(0, LOOKUP_LIMIT)
          .map((a): LookupItem => ({
            kind: 'agent',
            id: String(a.id),
            title: String(a.name || a.id),
            detail: String(a.role || ''),
            text: `الوكيل «${a.name}»`,
          }));
      }),
      client.request<Json>('GET', '/api/v1/facebook-ads/campaigns', { query: { search: query, limit: String(LOOKUP_LIMIT) }, timeout: 10_000 }).then((res) => {
        const rows = (Array.isArray(res?.campaigns)
          ? res.campaigns
          : Array.isArray(res?.data)
            ? res.data.filter((c: Json) => c && (c.campaignId || c.objective || c.adAccountId || c.dailyBudget !== undefined))
            : []) as Json[];
        return rows.slice(0, LOOKUP_LIMIT).map((c): LookupItem => ({
          kind: 'campaign',
          id: String(c.id || c.campaignId || ''),
          title: String(c.name || c.campaignName || 'حملة إعلانية'),
          detail: String(c.status || ''),
          text: `الحملة «${c.name || c.campaignName}»`,
        }));
      }),
      client.request<Json>('GET', '/api/v1/orders-new/simple', { query: { search: query, page: '1', limit: String(LOOKUP_LIMIT) }, timeout: 10_000 }).then((res) => {
        const rows = (Array.isArray(res?.data) ? res.data : []) as Json[];
        return rows
          .filter((o) => o.trackingNumber || o.shipmentId || o.shippingTrackingNumber)
          .slice(0, LOOKUP_LIMIT)
          .map((o): LookupItem => {
            const trk = String(o.trackingNumber || o.shippingTrackingNumber || o.shipmentId);
            return {
              kind: 'shipment',
              id: trk,
              title: trk,
              detail: String(o.orderNumber || o.customerName || ''),
              text: `الشحنة ${trk}`,
            };
          });
      }),
    ]);
  },

  /** Streams a Multi-Agent Team Room orchestration over SSE with automatic 401 refresh. */
  streamTeamOrchestrate(
    request: TeamStreamRequest,
    onEvent: (event: TeamStreamEvent) => void,
    signal: AbortSignal,
  ): Promise<void> {
    return client.streamJson<TeamStreamEvent>('/api/v1/agent/agents/orchestrate/stream', request, onEvent, signal);
  },

  /** Reconnects to an active or persisted Team Room run SSE stream (with optional Last-Event-ID replay). */
  streamTeamRunReconnect(
    runId: string,
    onEvent: (event: TeamStreamEvent) => void,
    signal: AbortSignal,
    lastEventId?: string | number,
  ): Promise<void> {
    const hasCursor =
      typeof lastEventId === 'string'
        ? lastEventId.trim().length > 0 && lastEventId.trim() !== '0'
        : typeof lastEventId === 'number' && Number.isFinite(lastEventId) && lastEventId > 0;
    const cursorStr = hasCursor ? String(lastEventId).trim() : '';
    const qs = cursorStr ? `?lastEventId=${encodeURIComponent(cursorStr)}` : '';
    return client.streamJson<TeamStreamEvent>(
      `/api/v1/agent/team-rooms/runs/${encodeURIComponent(runId)}/stream${qs}`,
      undefined,
      onEvent,
      signal,
      'GET',
    );
  },

  stopTeamRun(runId: string): Promise<boolean> {
    return client
      .request<Json>('POST', `/api/v1/agent/team-rooms/runs/${encodeURIComponent(runId)}/stop`, { retry: true })
      .then((data) => Boolean(data?.stopped));
  },

  cancelPlannedTeamRun(runId: string): Promise<boolean> {
    return client
      .request<Json>('DELETE', `/api/v1/agent/team-rooms/runs/${encodeURIComponent(runId)}`)
      .then((data) => Boolean(data?.cancelled));
  },

  listTeamRooms(): Promise<TeamRoomSummary[]> {
    return client
      .request<Json>('GET', '/api/v1/agent/team-rooms', { query: { limit: '40' } })
      .then((data) => (Array.isArray(data?.rooms) ? (data.rooms as TeamRoomSummary[]) : []));
  },

  getTeamRoom(roomId: string): Promise<TeamRoomDetail> {
    return client
      .request<Json>('GET', `/api/v1/agent/team-rooms/${encodeURIComponent(roomId)}`)
      .then((data) => data?.room as TeamRoomDetail);
  },

  renameTeamRoom(roomId: string, title: string): Promise<TeamRoomSummary> {
    return client
      .request<Json>('PATCH', `/api/v1/agent/team-rooms/${encodeURIComponent(roomId)}`, { body: { title } })
      .then((data) => data?.room as TeamRoomSummary);
  },

  deleteTeamRoom(roomId: string): Promise<void> {
    return client
      .request<Json>('DELETE', `/api/v1/agent/team-rooms/${encodeURIComponent(roomId)}`)
      .then(() => undefined);
  },

  syncTeamDraftDecision(
    runId: string,
    draftId: string,
    status: 'approved' | 'rejected' | 'failed',
    note?: string,
  ): Promise<void> {
    return client
      .request<Json>(
        'PATCH',
        `/api/v1/agent/team-rooms/runs/${encodeURIComponent(runId)}/drafts/${encodeURIComponent(draftId)}`,
        { body: { status, note } },
      )
      .then(() => undefined);
  },

  listTeamSchedules(): Promise<TeamRoomSchedule[]> {
    return client
      .request<Json>('GET', '/api/v1/agent/team-rooms/schedules')
      .then((data) => (Array.isArray(data?.schedules) ? (data.schedules as TeamRoomSchedule[]) : []));
  },

  createTeamSchedule(input: TeamScheduleCreateInput): Promise<TeamRoomSchedule> {
    return client
      .request<Json>('POST', '/api/v1/agent/team-rooms/schedules', { body: input })
      .then((data) => data?.schedule as TeamRoomSchedule);
  },

  updateTeamSchedule(scheduleId: string, patch: Partial<TeamScheduleCreateInput>): Promise<TeamRoomSchedule> {
    return client
      .request<Json>('PATCH', `/api/v1/agent/team-rooms/schedules/${encodeURIComponent(scheduleId)}`, { body: patch })
      .then((data) => data?.schedule as TeamRoomSchedule);
  },

  deleteTeamSchedule(scheduleId: string): Promise<void> {
    return client
      .request<Json>('DELETE', `/api/v1/agent/team-rooms/schedules/${encodeURIComponent(scheduleId)}`)
      .then(() => undefined);
  },

  runTeamScheduleNow(scheduleId: string): Promise<{ started: boolean; roomId?: string | null; alreadyRunning?: boolean }> {
    return client
      .request<Json>('POST', `/api/v1/agent/team-rooms/schedules/${encodeURIComponent(scheduleId)}/run-now`)
      .then((data) => ({
        started: Boolean(data?.started),
        roomId: (data?.roomId as string) || null,
        alreadyRunning: Boolean(data?.alreadyRunning),
      }));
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

  async createSchedule(input: CreateScheduleInput): Promise<ScheduleItem> {
    const data = await client.request<Json>('POST', '/api/v1/agent/schedules', { body: input });
    return data?.schedule as ScheduleItem;
  },

  async previewSkillImport(input: { markdown?: string; url?: string }): Promise<SkillImportReport> {
    const data = await client.request<Json>('POST', '/api/v1/agent/skills/import-preview', { body: input });
    return data?.report as SkillImportReport;
  },

  async commitSkillImport(input: { markdown?: string; url?: string; name?: string }): Promise<SkillImportReport> {
    const data = await client.request<Json>('POST', '/api/v1/agent/skills/import', { body: input });
    return data?.report as SkillImportReport;
  },

  async listAutomatic(): Promise<AutomaticOverview> {
    const openId = session.user?.companyId || '';
    const others = companiesCache.get().filter((company) => company.id !== openId);
    const openName = companiesCache.get().find((company) => company.id === openId)?.name || session.user?.companyName || '';
    const missing = new Set<string>();
    const read = async (path: string, field: string, name: string, companyId?: string): Promise<Json[]> => {
      try {
        const data = await client.request<Json>('GET', path, { companyId });
        return Array.isArray(data?.[field]) ? (data[field] as Json[]) : [];
      } catch (err) {
        // A company whose agents this person may not see has nothing to list.
        if (toApiError(err).status !== 403) missing.add(name);
        return [];
      }
    };
    const companies = [{ id: openId, name: openName, elsewhere: false }, ...others.map(({ id, name }) => ({ id, name, elsewhere: true }))];
    const all = await Promise.all(
      companies.map(async ({ id, name, elsewhere }) => {
        const from = elsewhere ? id : undefined;
        const [policies, rules] = await Promise.all([
          read('/api/v1/agent/trust-policies', 'policies', name, from),
          read('/api/v1/agent/learned-rules', 'rules', name, from),
        ]);
        const company = { companyId: id, companyName: others.length ? name : undefined, elsewhere };
        return {
          policies: policies.map((row) => ({ ...row, ...company }) as unknown as TrustPolicyItem),
          rules: rules.map((row) => ({ ...row, ...company }) as unknown as StandingRuleItem),
        };
      }),
    );
    return { policies: all.flatMap((item) => item.policies), rules: all.flatMap((item) => item.rules), missing: [...missing] };
  },

  async createTrustPolicy(input: CreateTrustPolicyInput, companyId?: string): Promise<TrustPolicyItem> {
    const data = await client.request<Json>('POST', '/api/v1/agent/trust-policies', { body: input, companyId });
    return data?.policy as TrustPolicyItem;
  },

  toggleTrustPolicy(id: string, enabled: boolean, companyId?: string): Promise<unknown> {
    return client.request('PATCH', `/api/v1/agent/trust-policies/${encodeURIComponent(id)}`, { body: { enabled }, companyId });
  },

  deleteTrustPolicy(id: string, companyId?: string): Promise<unknown> {
    return client.request('DELETE', `/api/v1/agent/trust-policies/${encodeURIComponent(id)}`, { companyId });
  },

  async listConnections(): Promise<CompanyConnectionItem[]> {
    const data = await client.request<Json>('GET', '/api/v1/agent/connections');
    return Array.isArray(data?.connections) ? (data.connections as CompanyConnectionItem[]) : [];
  },

  async saveConnection(input: { id?: string; provider: ConnectionProvider; label: string; config: Record<string, unknown>; enabled?: boolean }): Promise<CompanyConnectionItem> {
    const data = await client.request<Json>('POST', '/api/v1/agent/connections', { body: input });
    return data?.connection as CompanyConnectionItem;
  },

  deleteConnection(id: string): Promise<unknown> {
    return client.request('DELETE', `/api/v1/agent/connections/${encodeURIComponent(id)}`);
  },

  async getInboundEmails(): Promise<{ forwardingAddress: string; emails: InboundEmailRecord[] }> {
    const data = await client.request<Json>('GET', '/api/v1/agent/inbound-emails?limit=10');
    return {
      forwardingAddress: String(data?.forwardingAddress || ''),
      emails: Array.isArray(data?.emails) ? (data.emails as InboundEmailRecord[]) : [],
    };
  },

  async pingRemoteMcp(url: string): Promise<{ status: number; latencyMs: number }> {
    const data = await client.request<Json>('POST', '/api/v1/agent/mcp/ping', { body: { url } });
    return { status: Number(data?.status || 200), latencyMs: Number(data?.latencyMs || 0) };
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

  /** A broadcast is managed from its own page, not from the list of schedules. */
  updateSchedule(source: ScheduleSource, id: string, changes: ScheduleChanges): Promise<unknown> {
    if (source === 'broadcast') return Promise.reject(new Error('الرسائل الجماعية تُدار من صفحتها'));
    return client.request('PATCH', schedulePath(source, id), { body: changes });
  },

  /** A broadcast is managed from its own page, not from the list of schedules. */
  deleteSchedule(source: ScheduleSource, id: string): Promise<unknown> {
    if (source === 'broadcast') return Promise.reject(new Error('الرسائل الجماعية تُدار من صفحتها'));
    return client.request('DELETE', schedulePath(source, id));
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
    const user = session.user;
    try {
      const sorted = (await fromAny([pages(), results()])).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      if (user) saveOfflineSnapshot(user.id, user.companyId, 'reports', sorted.slice(0, 20));
      return sorted;
    } catch (err) {
      if (user) {
        const cached = loadOfflineSnapshot<ReportItem[]>(user.id, user.companyId, 'reports');
        if (cached) return cached;
      }
      throw err;
    }
  },

  async getReportPage(id: string): Promise<string> {
    const data = await client.request<Json>('GET', `/api/v1/agent-reports/reports/${encodeURIComponent(id)}`);
    return String(data?.data?.html ?? '');
  },

  async transcribe(audio: string, vocabularyPrompt?: string): Promise<string> {
    const cleanVocab = typeof vocabularyPrompt === 'string' ? vocabularyPrompt.trim().slice(0, 400) : '';
    const data = await client.request<Json>('POST', '/api/v1/ai-sandbox/transcribe', {
      body: { audio, ...(cleanVocab ? { vocabularyPrompt: cleanVocab } : {}) },
      timeout: 60_000,
    });
    return String(data?.text ?? '');
  },

  async listMemoryFacts(opts?: { q?: string; scope?: string; limit?: number }): Promise<MemoryListOverview> {
    const data = await client.request<Json>('GET', '/api/v1/agent/memory', {
      query: {
        q: opts?.q || undefined,
        scope: opts?.scope || undefined,
        limit: opts?.limit ?? 80,
      },
    });
    return {
      facts: Array.isArray(data?.facts) ? (data.facts as MemoryFactItem[]) : [],
      capacity: data?.capacity && typeof data.capacity === 'object' ? data.capacity : null,
    };
  },

  async createMemoryFact(input: {
    content: string;
    scope?: MemoryFactScope;
    agentId?: string | null;
    importance?: number;
  }): Promise<MemoryFactItem | null> {
    const data = await client.request<Json>('POST', '/api/v1/agent/memory', { body: input });
    return (data?.fact as MemoryFactItem) ?? null;
  },

  async updateMemoryFact(
    id: string,
    input: { content: string; oldText?: string | null },
  ): Promise<{ id: string; before?: string; content: string } | null> {
    const data = await client.request<Json>('PATCH', `/api/v1/agent/memory/${encodeURIComponent(id)}`, { body: input });
    return (data?.fact as { id: string; before?: string; content: string }) ?? null;
  },

  async deleteMemoryFact(id: string): Promise<void> {
    await client.request<Json>('DELETE', `/api/v1/agent/memory/${encodeURIComponent(id)}`);
  },

  async pingHealth(): Promise<{ ok: boolean; latencyMs: number; gitSha?: string }> {
    const start = Date.now();
    try {
      const data = await client.request<Json>('GET', '/api/health', { timeout: 8_000, token: null });
      return {
        ok: true,
        latencyMs: Date.now() - start,
        gitSha: typeof data?.build?.gitSha === 'string' ? data.build.gitSha.slice(0, 10) : undefined,
      };
    } catch {
      return { ok: false, latencyMs: Date.now() - start };
    }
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
