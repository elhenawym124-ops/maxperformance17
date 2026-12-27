/**
 * Composer/draft state for the unified inbox thread.
 * Split out of useUnifiedInboxMessages.ts to keep each hook under the LOC cap;
 * the parent hook re-exports every key so consumers see one API.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { apiClient } from '@/services/apiClient';
import { useAiReplyAssist } from '@/components/ai-reply/useAiReplyAssist';
import type {
  UnifiedConversation,
  UnifiedMessage,
} from '../types/unifiedInboxTypes';
import { inCompany } from '../utils/companyInbox';
import {
  buildMessagePayloads,
  resolveUploadMediaType,
} from '../utils/unifiedInboxParams';

interface ApiResponse<T = unknown> {
  success?: boolean;
  data?: T;
  message?: string;
}

interface UploadResponse {
  success?: boolean;
  filePath?: string;
  fullUrl?: string;
}

const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

export const useUnifiedInboxComposer = (
  selectedConversation: UnifiedConversation | null,
  setConversations: React.Dispatch<
    React.SetStateAction<UnifiedConversation[]>
  >,
  setSelectedConversation: React.Dispatch<
    React.SetStateAction<UnifiedConversation | null>
  >,
  scrollToBottom: () => void,
  onSent?: (sent: UnifiedMessage[]) => void,
) => {
  const { t } = useTranslation();
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [newMessage, setNewMessage] = useState('');
  const [attachments, setAttachments] = useState<
    Array<{ url: string; name: string; type: string }>
  >([]);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [replyToMsg, setReplyToMsg] = useState<UnifiedMessage | null>(null);
  const [quickReplies, setQuickReplies] = useState<any[]>([]);
  const [showQuickReplies, setShowQuickReplies] = useState(false);
  const conversationId = selectedConversation?.id ?? null;
  const companyId = selectedConversation?.companyId;
  /** The conversation on screen now. A slow upload, draft or send may end after the user moved on. */
  const openIdRef = useRef(conversationId);
  openIdRef.current = conversationId;
  const previousConversationIdRef = useRef<string | null>(conversationId);

  // Fix cross-conversation draft leak: drafts/replies never cross threads.
  useEffect(() => {
    if (previousConversationIdRef.current === conversationId) return;
    previousConversationIdRef.current = conversationId;
    setNewMessage('');
    setAttachments([]);
    setReplyToMsg(null);
    setSendError(null);
  }, [conversationId]);

  const quickRepliesOfRef = useRef(companyId);
  quickRepliesOfRef.current = companyId;
  const loadQuickReplies = useCallback(async () => {
    try {
      const [quickRepliesResponse, textsResponse] = await Promise.all([
        apiClient
          .get<ApiResponse<any[]>>('/api/v1/unified-inbox/quick-replies', inCompany(companyId))
          .catch(() => null),
        apiClient.get<{ texts: any[] }>('/user/text-gallery', inCompany(companyId)).catch(() => null),
      ]);
      // Another company's conversation was opened meanwhile: these are not its texts.
      if (quickRepliesOfRef.current !== companyId) return;
      let combined: any[] = [];
      if (quickRepliesResponse?.data?.success) {
        combined = [...(quickRepliesResponse.data.data ?? [])];
      }
      const texts = textsResponse?.data?.texts;
      if (texts) {
        const formatted = [...texts]
          .sort((first: any, second: any) => {
            if (!!first.isPinned === !!second.isPinned) {
              return (
                new Date(second.createdAt).getTime() -
                new Date(first.createdAt).getTime()
              );
            }
            return first.isPinned ? -1 : 1;
          })
          .map((textItem: any) => ({
            id: `saved-text-${textItem.id}`,
            title: textItem.title || t('unifiedInbox.untitled'),
            content: textItem.content,
            imageUrls: textItem.imageUrls,
          }));
        combined = [...combined, ...formatted];
      }
      setQuickReplies(combined);
    } catch (error) {
      console.error('Error loading quick replies:', error);
    }
  }, [companyId, t]);

  /** Appends sent messages and clears the draft after a successful send. */
  const applySendSuccess = useCallback(
    (conversation: UnifiedConversation, text: string) => {
      const stillOpen = openIdRef.current === conversation.id;
      if (stillOpen) {
        setNewMessage('');
        setAttachments([]);
        setReplyToMsg(null);
      }
      const preview = text || attachments[0]?.name || '';
      setConversations((previous) =>
        previous.map((row) =>
          row.id === conversation.id
            ? {
                ...row,
                lastMessage: preview,
                lastMessageTime: new Date().toISOString(),
                lastMessageIsFromCustomer: false,
                aiEnabled: false,
              }
            : row,
        ),
      );
      setSelectedConversation((previous) =>
        previous?.id === conversation.id ? { ...previous, aiEnabled: false } : previous,
      );
    },
    [attachments, setConversations, setSelectedConversation],
  );

  const handleSendMessage = useCallback(async () => {
    if (!selectedConversation) return;
    const text = newMessage.trim();
    if (!text && attachments.length === 0) return;
    setSending(true);
    setSendError(null);
    try {
      const payloads = buildMessagePayloads(
        text,
        attachments,
        selectedConversation.platform,
        replyToMsg,
      );
      const sessionId = selectedConversation.metadata?.['sessionId'];
      const jid = selectedConversation.metadata?.['jid'];
      payloads.forEach((payload) => {
        if (sessionId) payload['sessionId'] = sessionId;
        if (jid) payload['jid'] = jid;
      });
      const sentMessages: UnifiedMessage[] = [];
      for (let index = 0; index < payloads.length; index += 1) {
        const response = await apiClient.post<ApiResponse<UnifiedMessage>>(
          `/api/v1/unified-inbox/conversations/${selectedConversation.id}/messages`,
          payloads[index],
          inCompany(selectedConversation),
        );
        if (response.data?.success && response.data.data) {
          sentMessages.push(response.data.data);
        }
        if (index < payloads.length - 1) {
          await new Promise((resolve) => setTimeout(resolve, 1200));
        }
      }
      if (sentMessages.length > 0) {
        applySendSuccess(selectedConversation, text);
        if (onSent && openIdRef.current === selectedConversation.id) onSent(sentMessages);
        setTimeout(() => scrollToBottom(), 100);
      }
    } catch (error: any) {
      console.error('Error sending message:', error);
      const problem = error?.response?.data?.message || t('unifiedInbox.sendFailed');
      if (openIdRef.current !== selectedConversation.id) {
        toast.error(`${selectedConversation.contactName}: ${problem}`);
        return;
      }
      setSendError(problem);
      setTimeout(() => setSendError(null), 5000);
    } finally {
      setSending(false);
    }
  }, [
    applySendSuccess,
    attachments,
    newMessage,
    onSent,
    replyToMsg,
    scrollToBottom,
    selectedConversation,
    t,
  ]);

  /**
   * Agent reply assist: draft fills the composer, one-click send goes out
   * through the inbox outbound path and lands in the thread immediately.
   */
  const aiReply = useAiReplyAssist({
    threadId: conversationId,
    companyId,
    onDraft: (text) => {
      if (openIdRef.current !== conversationId) return;
      setNewMessage(text);
      setTimeout(() => scrollToBottom(), 60);
    },
    onSent: (message) => {
      if (openIdRef.current !== conversationId) return;
      setNewMessage('');
      setAttachments([]);
      setReplyToMsg(null);
      if (message && onSent) onSent([message]);
      setSelectedConversation((previous) =>
        previous
          ? {
              ...previous,
              lastMessage: message?.content || previous.lastMessage,
              lastMessageTime: new Date().toISOString(),
              lastMessageIsFromCustomer: false,
            }
          : previous,
      );
      setTimeout(() => scrollToBottom(), 60);
    },
  });

  const uploadFile = useCallback(
    async (file: File) => {
      if (file.size > MAX_UPLOAD_BYTES) {
        setSendError(t('unifiedInbox.fileTooLarge'));
        setTimeout(() => setSendError(null), 5000);
        return;
      }
      setUploadingFile(true);
      try {
        const formData = new FormData();
        formData.append('file', file);
        const response = await apiClient.post<UploadResponse>(
          '/api/v1/upload/chat-file',
          formData,
          { headers: { 'Content-Type': 'multipart/form-data' }, ...inCompany(companyId) },
        );
        if (openIdRef.current !== conversationId) return;
        const filePath = response.data?.filePath;
        if (!response.data?.success && !filePath) {
          setSendError(t('unifiedInbox.uploadFailed'));
          setTimeout(() => setSendError(null), 5000);
          return;
        }
        const fullUrl =
          response.data?.fullUrl || `${window.location.origin}${filePath ?? ''}`;
        setAttachments((previous) => [
          ...previous,
          { url: fullUrl, name: file.name, type: resolveUploadMediaType(file.type) },
        ]);
      } catch (error) {
        console.error('Error uploading file:', error);
        setSendError(t('unifiedInbox.uploadFailed'));
        setTimeout(() => setSendError(null), 5000);
      } finally {
        setUploadingFile(false);
      }
    },
    [companyId, conversationId, t],
  );

  const handleFileSelect = useCallback(
    async (input: File | React.ChangeEvent<HTMLInputElement>) => {
      if (input instanceof File) {
        await uploadFile(input);
        return;
      }
      const files = input.target?.files;
      if (files && files.length > 0) {
        for (const file of Array.from(files)) await uploadFile(file);
      }
      if (input.target) input.target.value = '';
    },
    [uploadFile],
  );

  const handleMsgReply = useCallback((message: UnifiedMessage) => {
    setReplyToMsg(message);
  }, []);

  const handleCancelReply = useCallback(() => setReplyToMsg(null), []);

  const handleQuickReplySelect = useCallback((reply: any) => {
    setNewMessage((previous) =>
      previous ? `${previous}\n${reply.content || ''}` : reply.content || '',
    );
    if (Array.isArray(reply.imageUrls) && reply.imageUrls.length > 0) {
      setAttachments((previous) => [
        ...previous,
        ...reply.imageUrls.map((url: string) => ({
          url,
          name: url.split('/').pop() || 'image',
          type: 'image',
        })),
      ]);
    }
    setShowQuickReplies(false);
  }, []);

  useEffect(() => {
    void loadQuickReplies();
  }, [loadQuickReplies]);

  return {
    sending,
    aiReply,
    sendError,
    setSendError,
    newMessage,
    setNewMessage,
    attachments,
    setAttachments,
    uploadingFile,
    replyToMsg,
    setReplyToMsg,
    quickReplies,
    showQuickReplies,
    setShowQuickReplies,
    loadQuickReplies,
    handleSendMessage,
    handleFileSelect,
    handleMsgReply,
    handleCancelReply,
    handleQuickReplySelect,
  };
};
