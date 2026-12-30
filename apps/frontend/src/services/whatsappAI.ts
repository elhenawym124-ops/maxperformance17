import { companyApi, type CompanyApi } from "../contexts/RecordCompany";
import { apiClient } from "./apiClient";

export interface WhatsAppAIIgnoreEntry {
  id: string;
  companyId: string;
  phoneNumber: string;
  label: string | null;
  notes: string | null;
  addedByUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WhatsAppAIIgnoreStats {
  total: number;
  skippedToday: number;
  skippedThisWeek: number;
  skippedAllTime: number;
}

export interface BulkAddItem {
  companyId: string;
  phoneNumber: string;
  label?: string;
  notes?: string;
}

export interface WhatsAppAiReplyPolicy {
  mode: "LIVE" | "SHADOW";
  groupPolicy: "IGNORE_ALL" | "MENTION_ONLY" | "REPLY_ALL";
  autoPauseOnHumanMinutes: number;
  stopKeywords: string[];
  stopKeywordAction: "ESCALATE_HUMAN" | "SKIP";
  categoryFilterMode: "ALL" | "ALLOW_LIST" | "BLOCK_LIST";
  allowedCategoryIds: string[];
  blockedCategoryIds: string[];
  outsideHoursAutoMessage: string;
  outsideHoursCooldownHours: number;
  proactiveRateCapPerHour: number;
  proactiveCooldownHours: number;
}

export interface WhatsAppAiReplyDecision {
  allow: boolean;
  shouldSend: boolean;
  mode: "LIVE" | "SHADOW";
  action: "REPLY" | "SKIP" | "ESCALATE_HUMAN" | "SHADOW_SUGGEST";
  reasonCode: string;
  reasonLabelAr: string;
  matchedKeyword?: string | null;
  evaluatedAt: string;
}

export interface BulkAddResult {
  inserted: number;
  skipped: number;
  entries: WhatsAppAIIgnoreEntry[];
}

const BASE = "/admin/whatsapp-ai-ignore-list";

export const whatsappAIService = {
  getReplyPolicy: async (api: CompanyApi = companyApi()): Promise<WhatsAppAiReplyPolicy> => {
    const response = await api.get<{ success: boolean; policy: WhatsAppAiReplyPolicy }>(
      "/whatsapp/settings/ai-reply-policy",
    );
    return response.data.policy;
  },

  updateReplyPolicy: async (
    patch: Partial<WhatsAppAiReplyPolicy>,
    api: CompanyApi = companyApi(),
  ): Promise<WhatsAppAiReplyPolicy> => {
    const response = await api.put<{ success: boolean; policy: WhatsAppAiReplyPolicy }>(
      "/whatsapp/settings/ai-reply-policy",
      patch,
    );
    return response.data.policy;
  },

  simulateReplyPolicy: async (
    payload: {
      messageText?: string;
      phone?: string;
      isGroup?: boolean;
      isMentioned?: boolean;
      leadCategoryId?: string | null;
      policyOverride?: Partial<WhatsAppAiReplyPolicy>;
    },
    api: CompanyApi = companyApi(),
  ): Promise<WhatsAppAiReplyDecision> => {
    const response = await api.post<{ success: boolean; decision: WhatsAppAiReplyDecision }>(
      "/whatsapp/settings/ai-reply-policy/simulate",
      payload,
    );
    return response.data.decision;
  },

  sendShadowReply: async (
    conversationId: string,
    editedText?: string,
    api: CompanyApi = companyApi(),
  ): Promise<{ success: boolean; sentText: string }> => {
    const response = await api.post<{ success: boolean; sentText: string }>(
      `/whatsapp/conversations/${conversationId}/send-shadow-reply`,
      { editedText },
    );
    return response.data;
  },
  list: async (companyId: string): Promise<WhatsAppAIIgnoreEntry[]> => {
    const response = await apiClient.get<WhatsAppAIIgnoreEntry[]>(BASE, {
      params: { company_id: companyId },
    });
    return response.data;
  },

  add: async (
    companyId: string,
    phoneNumber: string,
    label?: string,
    notes?: string,
  ): Promise<WhatsAppAIIgnoreEntry> => {
    const response = await apiClient.post<WhatsAppAIIgnoreEntry>(BASE, {
      companyId,
      phoneNumber,
      label,
      notes,
    });
    return response.data;
  },

  update: async (
    id: string,
    companyId: string,
    patch: { label?: string; notes?: string },
  ): Promise<WhatsAppAIIgnoreEntry> => {
    const response = await apiClient.patch<WhatsAppAIIgnoreEntry>(
      `${BASE}/${id}`,
      patch,
      { params: { company_id: companyId } },
    );
    return response.data;
  },

  remove: async (id: string, companyId: string): Promise<void> => {
    await apiClient.delete(`${BASE}/${id}`, { params: { company_id: companyId } });
  },

  bulkAdd: async (items: BulkAddItem[]): Promise<BulkAddResult> => {
    const companyId = items[0]?.companyId;
    const response = await apiClient.post<BulkAddResult>(`${BASE}/bulk`, {
      companyId,
      items,
    });
    return response.data;
  },

  stats: async (companyId: string): Promise<WhatsAppAIIgnoreStats> => {
    const response = await apiClient.get<WhatsAppAIIgnoreStats>(
      `${BASE}/stats`,
      { params: { company_id: companyId } },
    );
    return response.data;
  },
};
