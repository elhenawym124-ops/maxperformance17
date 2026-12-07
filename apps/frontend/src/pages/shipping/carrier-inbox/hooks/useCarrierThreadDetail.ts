import { useCallback, useRef, useState } from 'react';
import { toast } from 'sonner';
import { CarrierInboxError, carrierInboxApi } from '../api';
import type { ThreadCapabilities, ThreadDetail } from '../types';

function messageOf(error: unknown, fallback: string): string {
  if (error instanceof CarrierInboxError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export function useCarrierThreadDetail() {
  const [threadId, setThreadId] = useState<string | null>(null);
  const [thread, setThread] = useState<ThreadDetail | null>(null);
  const [capabilities, setCapabilities] = useState<ThreadCapabilities | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [closing, setClosing] = useState(false);

  const requestRef = useRef(0);

  const fetchDetail = useCallback(async (id: string, silent = false) => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;

    if (!silent) {
      setLoading(true);
      setError(null);
    }

    try {
      const response = await carrierInboxApi.getThread(id);
      if (requestRef.current !== requestId) return;
      setThread(response.thread);
      setCapabilities(response.capabilities);
      setError(null);
    } catch (fetchError) {
      if (requestRef.current !== requestId) return;
      setError(messageOf(fetchError, 'فشل تحميل المحادثة'));
      if (!silent) setThread(null);
    } finally {
      if (requestRef.current === requestId) setLoading(false);
    }
  }, []);

  const open = useCallback(
    (id: string) => {
      // Never show the previous conversation while the new one loads
      setThread(null);
      setCapabilities(null);
      setError(null);
      setThreadId(id);
      void fetchDetail(id);
    },
    [fetchDetail],
  );

  const close = useCallback(() => {
    requestRef.current += 1;
    setThreadId(null);
    setThread(null);
    setCapabilities(null);
    setError(null);
    setLoading(false);
  }, []);

  const refresh = useCallback(() => {
    if (threadId) return fetchDetail(threadId, true);
    return Promise.resolve();
  }, [threadId, fetchDetail]);

  const retry = useCallback(() => {
    if (threadId) void fetchDetail(threadId);
  }, [threadId, fetchDetail]);

  const sendReply = useCallback(
    async (text: string): Promise<boolean> => {
      if (!threadId) return false;
      const body = text.trim();
      if (!body) return false;

      setSending(true);
      try {
        await carrierInboxApi.reply(threadId, body);
        // Optimistic update: the carrier already accepted the message, so show it
        // immediately instead of waiting for the silent refetch to land.
        const now = new Date().toISOString();
        setThread((previous) =>
          previous && previous.id === threadId
            ? {
                ...previous,
                status: 'RESOLVED',
                unreadCount: 0,
                lastMessageAt: now,
                messages: [
                  ...previous.messages,
                  {
                    id: `local-${now}`,
                    ticketId: threadId,
                    direction: 'OUTBOUND',
                    externalId: `local-${now}`,
                    body,
                    authorName: 'المتجر',
                    sentAt: now,
                    createdAt: now,
                  },
                ],
              }
            : previous,
        );
        setCapabilities((previous) => (previous ? { ...previous, canClose: true } : previous));
        toast.success('تم إرسال الرد إلى شركة الشحن');
        await fetchDetail(threadId, true);
        return true;
      } catch (sendError) {
        toast.error(messageOf(sendError, 'فشل إرسال الرد'));
        return false;
      } finally {
        setSending(false);
      }
    },
    [threadId, fetchDetail],
  );

  const closeThread = useCallback(async (): Promise<boolean> => {
    if (!threadId) return false;
    setClosing(true);
    try {
      await carrierInboxApi.close(threadId);
      setThread((previous) =>
        previous && previous.id === threadId ? { ...previous, status: 'CLOSED' } : previous,
      );
      setCapabilities((previous) =>
        previous ? { ...previous, canClose: false, canReply: false } : previous,
      );
      toast.success('تم إغلاق المحادثة');
      await fetchDetail(threadId, true);
      return true;
    } catch (closeError) {
      toast.error(messageOf(closeError, 'فشل إغلاق المحادثة'));
      return false;
    } finally {
      setClosing(false);
    }
  }, [threadId, fetchDetail]);

  return {
    threadId,
    thread,
    capabilities,
    loading,
    error,
    sending,
    closing,
    open,
    close,
    refresh,
    retry,
    sendReply,
    closeThread,
  };
}
