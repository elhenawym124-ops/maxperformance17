import { apiClient } from "./apiClient";

export type MatchType = "any" | "contains" | "word" | "exact";

export interface SocialAutomationRule {
  id: string;
  name: string;
  platform: "FACEBOOK";
  pageId: string | null;
  matchType: MatchType;
  keywords: string[];
  excludeKeywords: string[];
  replyTemplate: string | null;
  dmTemplate: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SocialAutomationRuleInput {
  name: string;
  pageId?: string | null;
  matchType: MatchType;
  keywords: string[] | string;
  excludeKeywords?: string[] | string;
  replyTemplate?: string | null;
  dmTemplate?: string | null;
  isActive?: boolean;
}

export interface SocialAutomationRun {
  id: string;
  automationId: string;
  commentId: string;
  senderId: string;
  matchedKeyword: string | null;
  action: "reply" | "dm" | "both";
  status: "SENT" | "SKIPPED" | "FAILED";
  reason: string | null;
  replyId: string | null;
  messageId: string | null;
  createdAt: string;
  automation?: { name: string };
}

export interface SocialAutomationOptOut {
  id: string;
  senderId: string;
  reason: string | null;
  createdAt: string;
}

interface Envelope<T> {
  success: boolean;
  data: T;
  error?: string;
}

const BASE = "/social-automations";

export const listRules = async (): Promise<SocialAutomationRule[]> => {
  const res = await apiClient.get<Envelope<SocialAutomationRule[]>>(BASE);
  return res.data.data || [];
};

export const createRule = async (
  input: SocialAutomationRuleInput,
): Promise<SocialAutomationRule> => {
  const res = await apiClient.post<Envelope<SocialAutomationRule>>(BASE, input);
  return res.data.data;
};

export const updateRule = async (
  id: string,
  input: Partial<SocialAutomationRuleInput>,
): Promise<SocialAutomationRule> => {
  const res = await apiClient.put<Envelope<SocialAutomationRule>>(
    `${BASE}/${id}`,
    input,
  );
  return res.data.data;
};

export const deleteRule = async (id: string): Promise<void> => {
  await apiClient.delete(`${BASE}/${id}`);
};

export const listRuns = async (limit = 50): Promise<SocialAutomationRun[]> => {
  const res = await apiClient.get<Envelope<SocialAutomationRun[]>>(
    `${BASE}/runs`,
    { params: { limit } },
  );
  return res.data.data || [];
};

export const listOptOuts = async (
  limit = 100,
): Promise<SocialAutomationOptOut[]> => {
  const res = await apiClient.get<Envelope<SocialAutomationOptOut[]>>(
    `${BASE}/opt-outs`,
    { params: { limit } },
  );
  return res.data.data || [];
};
