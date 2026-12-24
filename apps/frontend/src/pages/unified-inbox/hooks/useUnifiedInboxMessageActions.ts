/**
 * Message-level actions for the unified inbox thread.
 * Split out of useUnifiedInboxMessages.ts to keep each hook under the LOC cap;
 * the parent hook re-exports every key so consumers see one API.
 */
import { useCallback, useState } from 'react';
import { apiClient } from '@/services/apiClient';
import type {
  UnifiedConversation,
  UnifiedMessage,
} from '../types/unifiedInboxTypes';
import { inCompany } from '../utils/companyInbox';

interface ApiResponse {
  success?: boolean;
}

export const useUnifiedInboxMessageActions = (
  selectedConversation: UnifiedConversation | null,
  messages: UnifiedMessage[],
  setMessages: React.Dispatch<React.SetStateAction<UnifiedMessage[]>>,
  reloadMessages: (conversation: UnifiedConversation) => Promise<void>,
) => {
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [correctionText, setCorrectionText] = useState('');
  const [savingCorrection, setSavingCorrection] = useState(false);

  const submitCorrection = useCallback(
    async (msgId: string, sendReply = false) => {
      if (!correctionText.trim() || !selectedConversation) return;
      setSavingCorrection(true);
      try {
        await apiClient.post<ApiResponse>(
          `/api/v1/unified-inbox/conversations/${selectedConversation.id}/messages/${msgId}/correct`,
          { correction: correctionText.trim(), sendReply: sendReply === true },
          inCompany(selectedConversation),
        );
        setEditingMessageId(null);
        setCorrectionText('');
        await reloadMessages(selectedConversation);
      } catch (error: unknown) {
        console.error('Error submitting correction:', error);
        const err = error as { response?: { data?: { error?: string } }; message?: string };
        alert(err.response?.data?.error || err.message || 'فشل حفظ التصحيح');
      } finally {
        setSavingCorrection(false);
      }
    },
    [correctionText, reloadMessages, selectedConversation],
  );

  const handleMsgStar = useCallback(
    async (msgId: string) => {
      if (!selectedConversation) return;
      const current = messages.find((message) => message.id === msgId);
      const nextStarred = !current?.isStarred;
      setMessages((previous) =>
        previous.map((message) =>
          message.id === msgId
            ? { ...message, isStarred: nextStarred }
            : message,
        ),
      );
      try {
        await apiClient.put(
          `/api/v1/unified-inbox/conversations/${selectedConversation.id}/messages/${msgId}/star`,
          { isStarred: nextStarred },
          inCompany(selectedConversation),
        );
      } catch (error) {
        console.error('Error starring message:', error);
        setMessages((previous) =>
          previous.map((message) =>
            message.id === msgId
              ? { ...message, isStarred: !nextStarred }
              : message,
          ),
        );
      }
    },
    [messages, selectedConversation, setMessages],
  );

  const handleMsgReact = useCallback(
    async (msgId: string, reaction: string) => {
      if (!selectedConversation) return;
      try {
        await apiClient.put(
          `/api/v1/unified-inbox/conversations/${selectedConversation.id}/messages/${msgId}/reaction`,
          { reaction },
          inCompany(selectedConversation),
        );
      } catch (error) {
        console.error('Error reacting to message:', error);
      }
    },
    [selectedConversation],
  );

  const handleMsgDelete = useCallback(
    async (msgId: string) => {
      if (!selectedConversation) return;
      try {
        await apiClient.delete(
          `/api/v1/unified-inbox/conversations/${selectedConversation.id}/messages/${msgId}`,
          inCompany(selectedConversation),
        );
        setMessages((previous) =>
          previous.filter((message) => message.id !== msgId),
        );
      } catch (error) {
        console.error('Error deleting message:', error);
      }
    },
    [selectedConversation, setMessages],
  );

  return {
    editingMessageId,
    setEditingMessageId,
    correctionText,
    setCorrectionText,
    savingCorrection,
    submitCorrection,
    handleMsgStar,
    handleMsgReact,
    handleMsgDelete,
  };
};
