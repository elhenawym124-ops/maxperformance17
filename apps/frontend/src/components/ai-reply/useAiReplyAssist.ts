import { useCallback, useRef, useState } from 'react';
import { apiClient } from '@/services/apiClient';

export type AiReplyBusy = 'draft' | 'send' | null;

interface ApiEnvelope<T> {
  success?: boolean;
  data?: T;
  message?: string;
  code?: string;
}

export interface UseAiReplyAssistOptions {
  /** Inbox thread id: `wa_<contactId>` for WhatsApp, Conversation id otherwise. */
  threadId: string | null | undefined;
  /** The thread's company, when it may be another than the open one. */
  companyId?: string;
  /** Called with the generated text (fills the composer). */
  onDraft?: (text: string) => void;
  /** Called with the persisted message after a one-click send. */
  onSent?: (message: any) => void;
  /** Optional page-level error sink; falls back to the returned `error`. */
  onError?: (message: string) => void;
}

const GENERATE_TIMEOUT_MS = 45000;
const SEND_TIMEOUT_MS = 60000;

/**
 * One hook for every chat surface: compose a reply with the tenant's agent, or
 * compose + send it in one click. Both endpoints are merchant-initiated; the
 * draft endpoint never reaches a customer.
 */
export function useAiReplyAssist({ threadId, companyId, onDraft, onSent, onError }: UseAiReplyAssistOptions) {
  const [busy, setBusy] = useState<AiReplyBusy>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);

  const fail = useCallback(
    (message: string) => {
      setError(message);
      if (onError) onError(message);
    },
    [onError],
  );

  const run = useCallback(
    async (kind: Exclude<AiReplyBusy, null>) => {
      if (!threadId || inFlight.current) return;
      inFlight.current = true;
      setBusy(kind);
      setError(null);
      try {
        const path = `/api/v1/unified-inbox/conversations/${encodeURIComponent(threadId)}/${kind === 'draft' ? 'ai/draft' : 'ai/send'}`;
        const response = await apiClient.post<ApiEnvelope<any>>(path, {}, {
          timeout: kind === 'draft' ? GENERATE_TIMEOUT_MS : SEND_TIMEOUT_MS,
          ...(companyId ? { _companyId: companyId } : {}),
        });
        const payload = response.data;
        if (!payload?.success) {
          fail(payload?.message || 'تعذّر تنفيذ الطلب، حاول تاني');
          return;
        }
        if (kind === 'draft') {
          const text = payload.data?.text;
          if (text && onDraft) onDraft(text);
        } else if (onSent) {
          onSent(payload.data?.message || null);
        }
      } catch (requestError: any) {
        fail(requestError?.response?.data?.message || 'تعذّر الوصول للخدمة، حاول تاني');
      } finally {
        setBusy(null);
        inFlight.current = false;
      }
    },
    [companyId, fail, onDraft, onSent, threadId],
  );

  const generateDraft = useCallback(() => run('draft'), [run]);
  const generateAndSend = useCallback(() => run('send'), [run]);

  return { busy, error, dismissError: () => setError(null), generateDraft, generateAndSend };
}
