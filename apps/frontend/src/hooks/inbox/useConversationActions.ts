import { useCallback, useState } from "react";
import {
  companyApi,
  useCompanyApi,
  type CompanyApi,
} from "../../contexts/RecordCompany";
import { ConversationStatus } from "../../types/inbox.types";

const getActionErrorMessage = (error: unknown, fallback: string) => {
  if (error instanceof Error && error.message) {
    return error.message;
  }

  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message) {
      return message;
    }
  }

  return fallback;
};

export const useConversationActions = () => {
  const apiClient = useCompanyApi();
  const [updating, setUpdating] = useState(false);

  // Update conversation status
  const updateStatus = useCallback(
    async (
      conversationId: string,
      status: ConversationStatus,
      companyId: string,
      targetCompanyId?: string,
    ) => {
      const api = targetCompanyId ? companyApi(targetCompanyId) : apiClient;
      try {
        setUpdating(true);

        await api.put(`/conversations/${conversationId}`, {
          status,
          ...(targetCompanyId ? {} : { companyId }),
        });

        return true;
      } catch (error: unknown) {
        console.error("❌ Error updating status:", error);
        throw new Error(getActionErrorMessage(error, "فشل في تحديث الحالة"));
      } finally {
        setUpdating(false);
      }
    },
    [apiClient],
  );

  // Assign conversation to user
  const assignConversation = useCallback(
    async (
      conversationId: string,
      userId: string | null,
      companyId: string,
      targetCompanyId?: string,
    ) => {
      const api = targetCompanyId ? companyApi(targetCompanyId) : apiClient;
      try {
        setUpdating(true);

        await api.put(`/conversations/${conversationId}`, {
          assignedTo: userId,
          ...(targetCompanyId ? {} : { companyId }),
        });

        return true;
      } catch (error: unknown) {
        console.error("❌ Error assigning conversation:", error);
        throw new Error(getActionErrorMessage(error, "فشل في تعيين المحادثة"));
      } finally {
        setUpdating(false);
      }
    },
    [apiClient],
  );

  // Mark conversation as done
  const markAsDone = useCallback(
    async (
      conversationId: string,
      companyId: string,
      targetCompanyId?: string,
    ) => {
      const api = targetCompanyId ? companyApi(targetCompanyId) : apiClient;
      try {
        setUpdating(true);

        await api.put(`/conversations/${conversationId}`, {
          status: "done",
          tab: "done",
          ...(targetCompanyId ? {} : { companyId }),
        });

        return true;
      } catch (error: unknown) {
        console.error("❌ Error marking as done:", error);
        throw new Error(getActionErrorMessage(error, "فشل في تحديث المحادثة"));
      } finally {
        setUpdating(false);
      }
    },
    [apiClient],
  );

  // Toggle priority/star
  const togglePriority = useCallback(
    async (
      conversationId: string,
      priority: boolean,
      companyId: string,
      targetCompanyId?: string,
    ) => {
      const api = targetCompanyId ? companyApi(targetCompanyId) : apiClient;
      try {
        setUpdating(true);

        await api.put(`/conversations/${conversationId}`, {
          priority,
          ...(targetCompanyId ? {} : { companyId }),
        });

        return true;
      } catch (error: unknown) {
        console.error("❌ Error toggling priority:", error);
        throw new Error(getActionErrorMessage(error, "فشل في تحديث الأولوية"));
      } finally {
        setUpdating(false);
      }
    },
    [apiClient],
  );

  // Bulk update
  const bulkUpdate = useCallback(
    async (
      conversationIds: string[],
      action: string,
      value: unknown,
      _companyId?: string,
      apiOverride?: CompanyApi,
    ) => {
      const api = apiOverride ?? apiClient;
      try {
        setUpdating(true);

        // Build updates object based on action
        const updates: Record<string, unknown> = {};
        updates[action] = value;

        const response = await api.put("/conversations/bulk-update", {
          conversationIds,
          updates,
        });

        return response.data;
      } catch (error: unknown) {
        console.error("❌ Error in bulk update:", error);
        throw new Error(getActionErrorMessage(error, "فشل في تحديث المحادثات"));
      } finally {
        setUpdating(false);
      }
    },
    [apiClient],
  );

  // Delete conversation
  const deleteConversation = useCallback(
    async (
      conversationId: string,
      companyId: string,
      targetCompanyId?: string,
    ) => {
      const api = targetCompanyId ? companyApi(targetCompanyId) : apiClient;
      try {
        setUpdating(true);

        await api.delete(`/conversations/${conversationId}`, {
          params: targetCompanyId ? undefined : { companyId },
        });

        return true;
      } catch (error: unknown) {
        console.error("❌ Error deleting conversation:", error);
        throw new Error(getActionErrorMessage(error, "فشل في حذف المحادثة"));
      } finally {
        setUpdating(false);
      }
    },
    [apiClient],
  );

  // Delete message
  const deleteMessage = useCallback(
    async (
      conversationId: string,
      messageId: string,
      targetCompanyId?: string,
    ) => {
      const api = targetCompanyId ? companyApi(targetCompanyId) : apiClient;
      try {
        setUpdating(true);
        await api.delete(
          `/conversations/${conversationId}/messages/${messageId}`,
        );
        return true;
      } catch (error: unknown) {
        console.error("❌ Error deleting message:", error);
        throw new Error(getActionErrorMessage(error, "فشل في حذف الرسالة"));
      } finally {
        setUpdating(false);
      }
    },
    [apiClient],
  );

  // Forward message
  const forwardMessage = useCallback(
    async (
      targetConversationId: string,
      message: {
        content: string;
        type: string;
        fileUrl?: string;
        fileName?: string;
      },
      companyId: string,
      targetCompanyId?: string,
    ) => {
      const api = targetCompanyId ? companyApi(targetCompanyId) : apiClient;
      try {
        setUpdating(true);

        if (
          (message.type === "image" || message.type === "IMAGE") &&
          message.fileUrl
        ) {
          // Forward image using send-existing-image
          await api.post(
            `/conversations/${targetConversationId}/send-existing-image`,
            {
              imageUrl: message.fileUrl,
              filename: message.fileName || "forwarded_image.jpg",
              ...(targetCompanyId ? {} : { companyId }),
            },
          );
        } else {
          // Forward text
          // Check if it has content, if not (e.g. file without specific handler), send placeholder
          const contentToSend =
            message.content ||
            (message.fileUrl
              ? `File: ${message.fileUrl}`
              : "Forwarded message");

          await api.post(
            `/conversations/${targetConversationId}/messages`,
            {
              message: contentToSend,
              ...(targetCompanyId ? {} : { companyId }),
            },
          );
        }
        return true;
      } catch (error: unknown) {
        console.error("❌ Error forwarding message:", error);
        throw new Error(
          getActionErrorMessage(error, "فشل في إعادة توجيه الرسالة"),
        );
      } finally {
        setUpdating(false);
      }
    },
    [apiClient],
  );

  // Toggle message star
  const toggleMessageStar = useCallback(
    async (
      conversationId: string,
      messageId: string,
      targetCompanyId?: string,
    ) => {
      const api = targetCompanyId ? companyApi(targetCompanyId) : apiClient;
      try {
        // Note: Optimistic update should be handled in the UI
        const response = await api.put(
          `/conversations/${conversationId}/messages/${messageId}/star`,
        );
        return response.data.data.isStarred;
      } catch (error: unknown) {
        console.error("❌ Error starring message:", error);
        throw new Error(getActionErrorMessage(error, "فشل في تمييز الرسالة"));
      }
    },
    [apiClient],
  );

  // Toggle message reaction
  const toggleMessageReaction = useCallback(
    async (
      conversationId: string,
      messageId: string,
      reaction: string,
      targetCompanyId?: string,
    ) => {
      const api = targetCompanyId ? companyApi(targetCompanyId) : apiClient;
      try {
        const response = await api.put(
          `/conversations/${conversationId}/messages/${messageId}/reaction`,
          { reaction },
        );
        return response.data;
      } catch (error: unknown) {
        console.error("❌ Error updating reaction:", error);
        throw new Error(getActionErrorMessage(error, "فشل في تحديث التفاعل"));
      }
    },
    [apiClient],
  );

  const snoozeConversation = useCallback(
    async (
      conversationId: string,
      until: Date,
      companyId: string,
      targetCompanyId?: string,
    ) => {
      const api = targetCompanyId ? companyApi(targetCompanyId) : apiClient;
      setUpdating(true);
      try {
        await api.post(`/conversations/${conversationId}/snooze`, {
          snoozeUntil: until.toISOString(),
          ...(targetCompanyId ? {} : { companyId }),
        });
      } catch (error) {
        console.error("Error snoozing conversation:", error);
        throw error;
      } finally {
        setUpdating(false);
      }
    },
    [apiClient],
  );

  // Toggle AI agent auto-reply for conversation
  const toggleAi = useCallback(
    async (
      conversationId: string,
      aiEnabled: boolean,
      companyId: string,
      targetCompanyId?: string,
    ) => {
      const api = targetCompanyId ? companyApi(targetCompanyId) : apiClient;
      setUpdating(true);
      try {
        await api.put(`/conversations/${conversationId}`, {
          aiEnabled,
          ...(targetCompanyId ? {} : { companyId }),
        });
        return true;
      } catch (error: unknown) {
        console.error("❌ Error toggling AI status:", error);
        throw new Error(getActionErrorMessage(error, "فشل في تحديث حالة الرد الآلي"));
      } finally {
        setUpdating(false);
      }
    },
    [apiClient],
  );

  return {
    updateStatus,
    assignConversation,
    markAsDone,
    togglePriority,
    bulkUpdate,
    deleteConversation,
    deleteMessage,
    forwardMessage,
    toggleMessageStar,
    toggleMessageReaction,
    toggleAi,

    snoozeConversation,
    updating,
  };
};
