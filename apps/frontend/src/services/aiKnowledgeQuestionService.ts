import apiClient from "./api";

export interface KnowledgeQuestion {
  id: string;
  company_id: string;
  companyName?: string;
  conversation_id: string | null;
  channel: string | null;
  customer_question: string;
  context: Record<string, unknown> | null;
  status: "pending" | "answered" | "rejected";
  merchant_answer: string | null;
  answered_by: string | null;
  answered_at: string | null;
  knowledge_embedding_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface ListResponse {
  success: boolean;
  questions: KnowledgeQuestion[];
  count: number;
}

export interface CountResponse {
  success: boolean;
  count: number;
}

export interface AnswerResponse {
  success: boolean;
  question: { id: string; status: string; message: string };
}

export const aiKnowledgeQuestionService = {
  async list({ status = "pending", companyId }: { status?: string; companyId?: string } = {}) {
    const response = await apiClient.get<ListResponse>(
      "/ai/knowledge-questions",
      {
        params: { status },
        ...(companyId ? { _companyId: companyId } : {}),
        _skipErrorToast: true,
      } as any,
    );
    return response.data;
  },

  async count(companyId?: string) {
    const response = await apiClient.get<CountResponse>(
      "/ai/knowledge-questions/count",
      {
        ...(companyId ? { _companyId: companyId } : {}),
        _skipErrorToast: true,
      } as any,
    );
    return response.data;
  },

  async answer(questionId: string, answer: string, companyId?: string) {
    const response = await apiClient.post<AnswerResponse>(
      `/ai/knowledge-questions/${questionId}/answer`,
      { answer },
      (companyId ? { _companyId: companyId } : undefined) as any,
    );
    return response.data;
  },

  async reject(questionId: string, companyId?: string) {
    const response = await apiClient.post<AnswerResponse>(
      `/ai/knowledge-questions/${questionId}/reject`,
      undefined,
      (companyId ? { _companyId: companyId } : undefined) as any,
    );
    return response.data;
  },
};

export default aiKnowledgeQuestionService;
