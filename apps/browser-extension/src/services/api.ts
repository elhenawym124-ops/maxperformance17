import axios from 'axios';
import {
  ChatSession,
  ExtensionAgent,
  PairedNodeState,
  RemoteBrowserNode,
  UserSession,
} from '../types/extension';
import { chromeStorage } from './chrome';

/** Fallback squad shown when the company has no live agents yet (or the server is unreachable). */
export const BUILTIN_AGENTS: ExtensionAgent[] = [
  {
    id: 'executive-assistant-agent',
    slug: 'executive-assistant-agent',
    name: 'ماكس — المساعد التنفيذي',
    role: 'EXECUTIVE_ASSISTANT',
    badge: 'المساعد التنفيذي',
    description: 'المتابعة التنفيذية الشاملة، مؤشرات الأداء، الأوردرات والمخزون، وتفويض المهام.',
    suggestedPrompts: [
      'أعطني ملخصاً تنفيذياً لحالة البيزنس والمبيعات اليوم',
      'ما هي أهم النواقص أو العمليات المعلقة التي تحتاج تدخلاً فوري؟',
      'فحص إعدادات المتجر وأدوات التحويل وطرق الدفع والشحن',
    ],
  },
  {
    id: 'support-agent',
    slug: 'support-agent',
    name: 'مساعد الدعم والاستفسارات',
    role: 'SUPPORT',
    badge: 'خدمة ودعم',
    description: 'الإجابة على استفسارات المنصة، حل المشاكل، وشرح الخطوات.',
    suggestedPrompts: [
      'كيف أضيف منتجاً جديداً بمتغيرات ومقاسات؟',
      'كيف أربط صفحة فيسبوك أو بيكسل الإعلانات؟',
      'ما هي خطوات إعداد بوليصة شحن بوسطة أو تيربو؟',
    ],
  },
  {
    id: 'order-confirmation-agent',
    slug: 'order-confirmation-agent',
    name: 'منى — تأكيد ومتابعة الطلبات',
    role: 'ORDER_CONFIRMATION',
    badge: 'الطلبات والشحن',
    description: 'متابعة أوردرات الدفع عند الاستلام COD ورفع نسب التسليم.',
    suggestedPrompts: [
      'عرض الأوردرات التي تحتاج لتأكيد فوري',
      'ما هو معدل تسليم الشحنات هذا الأسبوع؟',
      'افحص أرقام التتبع المعلقة مع شركة الشحن',
    ],
  },
  {
    id: 'inventory-pricing-agent',
    slug: 'inventory-pricing-agent',
    name: 'مساعد المخزون والتسعير',
    role: 'INVENTORY_PRICING',
    badge: 'المخزون والتسعير',
    description: 'مراقبة المستودعات، حساب هوامش الربح ونقاط التعادل.',
    suggestedPrompts: [
      'المنتجات التي تجاوزت حد إعادة الطلب',
      'حساب هامش الربح لمنتجات الفئة الرئيسية',
      'قائمة المنتجات الأكثر مبيعاً هذا الشهر',
    ],
  },
];

/** Live tenant agents (ai.agents rows) — any agent of the company can serve the extension. */
export const fetchCompanyAgents = async (serverUrl?: string): Promise<ExtensionAgent[]> => {
  const settings = await chromeStorage.getSettings();
  const session = await chromeStorage.getSession();
  const base = (serverUrl || settings.serverUrl).replace(/\/+$/, '');
  if (!session?.token) return [];
  try {
    const res = await axios.get(`${base}/api/v1/agent-manager/agents`, {
      headers: { Authorization: `Bearer ${session.token}` },
      timeout: 15000,
    });
    const raw = Array.isArray(res.data?.agents) ? res.data.agents : [];
    const mapped = raw
      .filter((a: any) => a && (a.status === undefined || a.status === null || a.status === 'ACTIVE'))
      .map((a: any) => {
        const id = String(a.id || '').trim();
        const role = String(a.role || 'AGENT');
        const slug = id || String(a.slug || a.template_slug || role.toLowerCase() || '').trim();
        if (!slug) return null;
        return {
          id: id || slug,
          slug,
          name: String(a.name || a.template_slug || 'وكيل MaxP'),
          role,
          badge: String(a.departmentName || a.department_name || role),
          description: String(a.description || ''),
          suggestedPrompts: [],
          live: true,
        } as ExtensionAgent;
      })
      .filter((a: ExtensionAgent | null): a is ExtensionAgent => Boolean(a));
    return mapped;
  } catch {
    return [];
  }
};

export const sendAgentMessage = async (
  outboundMessage: string,
  options: {
    agentSlug?: string;
    sessionId?: string | null;
    images?: string[];
  } = {}
): Promise<string> => {
  const settings = await chromeStorage.getSettings();
  const session = await chromeStorage.getSession();

  let serverUrl = settings.serverUrl.replace(/\/+$/, '');
  const agentSlug = options.agentSlug || settings.selectedAgentSlug;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (session?.token) {
    headers['Authorization'] = `Bearer ${session.token}`;
  }

  const body: Record<string, any> = {
    message: outboundMessage,
    agentSlug,
  };
  if (options.sessionId) body.sessionId = options.sessionId;
  if (options.images?.length) body.images = options.images;

  try {
    const response = await axios.post(`${serverUrl}/api/v1/ai/chat/message`, body, {
      headers,
      timeout: 120000,
    });

    const data = response.data;
    if (data?.reply) return data.reply;
    if (data?.message) return data.message;
    if (typeof data === 'string') return data;
    return JSON.stringify(data, null, 2);
  } catch (error: any) {
    if (error.response?.status === 401) {
      throw new Error('UNAUTHORIZED');
    }
    const serverMessage = error.response?.data?.message || error.response?.data?.error || error.message;
    throw new Error(serverMessage || 'تعذر الاتصال بسيرفر MaxP');
  }
};

export const fetchSessions = async (): Promise<ChatSession[]> => {
  const { baseUrl, headers } = await getAuthContext();
  const res = await axios.get(`${baseUrl}/api/v1/ai/sessions`, { headers, timeout: 15000 });
  return Array.isArray(res.data?.sessions) ? res.data.sessions : [];
};

export interface HistoryEntry {
  id?: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  createdAt?: string | number;
}

export const fetchSessionHistory = async (sessionId: string): Promise<HistoryEntry[]> => {
  const { baseUrl, headers } = await getAuthContext();
  const res = await axios.get(`${baseUrl}/api/v1/ai/history`, {
    headers,
    params: { sessionId },
    timeout: 15000,
  });
  const raw = Array.isArray(res.data?.messages) ? res.data.messages : [];
  return raw
    .filter((m: any) => m && !m.isDeleted)
    .map((m: any) => ({
      id: m.id ? String(m.id) : undefined,
      role: m.role === 'user' || m.sender === 'user' ? 'user' : m.role === 'system' ? 'system' : 'assistant',
      content: String(m.content || m.text || ''),
      createdAt: m.createdAt || m.timestamp || m.updatedAt,
    }))
    .filter((m: HistoryEntry) => m.content.trim().length > 0);
};

export const loginToMaxP = async (
  email: string,
  pass: string,
  serverUrl: string
): Promise<UserSession> => {
  const cleanUrl = serverUrl.replace(/\/+$/, '');
  let response;
  try {
    response = await axios.post(
      `${cleanUrl}/api/v1/auth/login`,
      {
        email,
        password: pass,
      },
      { timeout: 15000 }
    );
  } catch (error: any) {
    const data = error.response?.data;
    const serverMessage = data?.message || data?.error || error.message;
    const err = new Error(serverMessage || 'فشل تسجيل الدخول');
    (err as any).status = error.response?.status;
    throw err;
  }

  const data = response.data;
  if (!data?.token) {
    throw new Error('بيانات الدخول غير صحيحة أو لم يتم إرجاع رمز التوثيق');
  }

  const session: UserSession = {
    token: data.token,
    user: {
      id: data.user?.id || 'user_1',
      name: data.user?.name || email.split('@')[0],
      email: data.user?.email || email,
      role: data.user?.role || 'MERCHANT',
      companyId: data.user?.companyId,
    },
  };

  await chromeStorage.saveSession(session);
  return session;
};

async function getAuthContext() {
  const settings = await chromeStorage.getSettings();
  const session = await chromeStorage.getSession();
  if (!session?.token) throw new Error('UNAUTHORIZED');
  return {
    baseUrl: settings.serverUrl.replace(/\/+$/, ''),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.token}`,
    },
  };
}

export const pairCurrentBrowser = async (payload: {
  label: string;
  browserType: string;
  allowedDomains: string[];
}): Promise<PairedNodeState> => {
  const { baseUrl, headers } = await getAuthContext();
  const res = await axios.post(
    `${baseUrl}/api/v1/browser-nodes/pair`,
    {
      label: payload.label,
      browserType: payload.browserType,
      extensionVersion: chrome.runtime.getManifest().version,
      allowedDomains: payload.allowedDomains,
    },
    { headers, timeout: 15000 }
  );
  const { node, nodeToken } = res.data;
  return {
    nodeId: node.id,
    nodeToken,
    label: node.label,
    browserType: node.browserType,
    allowedDomains: node.allowedDomains || [],
    capabilities: node.capabilities || [],
    serverUrl: baseUrl,
    pairedAt: new Date().toISOString(),
  };
};

export const listRemoteBrowserNodes = async (): Promise<RemoteBrowserNode[]> => {
  const { baseUrl, headers } = await getAuthContext();
  const res = await axios.get(`${baseUrl}/api/v1/browser-nodes`, { headers, timeout: 10000 });
  return res.data?.nodes || [];
};

export const updateRemoteBrowserNode = async (
  nodeId: string,
  updates: { label?: string; allowedDomains?: string[] }
): Promise<RemoteBrowserNode> => {
  const { baseUrl, headers } = await getAuthContext();
  const res = await axios.patch(`${baseUrl}/api/v1/browser-nodes/${nodeId}`, updates, {
    headers,
    timeout: 10000,
  });
  return res.data.node;
};

export const revokeRemoteBrowserNode = async (nodeId: string): Promise<void> => {
  const { baseUrl, headers } = await getAuthContext();
  await axios.post(`${baseUrl}/api/v1/browser-nodes/${nodeId}/revoke`, {}, { headers, timeout: 10000 });
};
