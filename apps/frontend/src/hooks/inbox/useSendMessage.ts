import { useState, useCallback, useRef } from "react";
import {
  companyApi,
  useCompanyApi,
  useRecordCompanyId,
} from "../../contexts/RecordCompany";
import { uploadService } from "../../services/uploadService";

interface Message {
  id: string;
  content: string;
  senderId: string;
  senderName: string;
  timestamp: Date;
  type: "text" | "image" | "file" | "IMAGE" | "FILE";
  isFromCustomer: boolean;
  status: "sending" | "sent" | "delivered" | "read" | "error";
  conversationId: string;
  fileUrl?: string;
  fileName?: string;
  fileSize?: number;
}

export const useSendMessage = () => {
  const apiClient = useCompanyApi();
  const recordCompanyId = useRecordCompanyId();
  const [sending, setSending] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);

  // 🆕 Track pending messages count for optimistic UI
  const pendingMessagesRef = useRef(0);

  // 🆕 Send text message with Optimistic UI support
  const sendTextMessage = useCallback(
    async (
      conversationId: string,
      content: string,
      companyId: string,
      replyTo?: any,
      onOptimisticMessage?: (message: Message) => void,
      onMessageSent?: (tempId: string, realMessage: Message) => void,
      onMessageError?: (tempId: string, error: string) => void,
      targetCompanyId?: string,
    ): Promise<Message | null> => {
      if (!content.trim()) return null;

      const effectiveCo = targetCompanyId ?? recordCompanyId;
      const api = effectiveCo ? companyApi(effectiveCo) : apiClient;

      // 🆕 Create optimistic message with temporary ID
      const tempId = `temp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      const optimisticMessage: Message = {
        id: tempId,
        content: content.trim(),
        senderId: "currentUser",
        senderName: "أنت",
        timestamp: new Date(),
        type: "text",
        isFromCustomer: false,
        status: "sending",
        conversationId,
      };

      // 🆕 Immediately show optimistic message
      if (onOptimisticMessage) {
        onOptimisticMessage(optimisticMessage);
      }

      pendingMessagesRef.current++;
      setSending(pendingMessagesRef.current > 0);

      try {
        const response = await api.post(
          `/conversations/${conversationId}/messages`,
          {
            message: content.trim(),
            type: "text",
            ...(effectiveCo ? {} : { companyId }),
            replyTo,
          },
        );

        const resData = response.data;
        if (resData && resData.success === false) {
          const errMsg = resData.message || resData.error || "فشل في إرسال الرسالة إلى فيسبوك";
          throw new Error(errMsg);
        }

        const data = resData?.data || resData;
        if (data?.deliveryStatus === 'FAILED' || resData?.deliveryStatus === 'FAILED') {
          const errMsg = resData?.failureReason || data?.failureReason || resData?.message || "فشل في إرسال الرسالة إلى فيسبوك";
          throw new Error(errMsg);
        }

        // Format response as Message
        const message: Message = {
          id: data.id,
          content: data.content,
          senderId: data.senderId,
          senderName: data.senderName || "أنت",
          timestamp: new Date(data.timestamp || data.createdAt),
          type: "text",
          isFromCustomer: false,
          status: "sent",
          conversationId: data.conversationId,
        };

        // 🆕 Update optimistic message with real data
        if (onMessageSent) {
          onMessageSent(tempId, message);
        }

        return message;
      } catch (error: any) {
        console.error("❌ Error sending message:", error);
        const errMsg = error.response?.data?.message || error.message || "فشل في إرسال الرسالة";
        // 🆕 Mark optimistic message as error
        if (onMessageError) {
          onMessageError(tempId, errMsg);
        }
        throw new Error(errMsg);
      } finally {
        pendingMessagesRef.current--;
        setSending(pendingMessagesRef.current > 0);
      }
    },
    [apiClient, recordCompanyId],
  );

  // Send file/image message
  const sendFileMessage = useCallback(
    async (
      conversationId: string,
      file: File,
      _companyId: string,
      targetCompanyId?: string,
    ): Promise<Message | null> => {
      const effectiveCo = targetCompanyId ?? recordCompanyId;
      const api = effectiveCo ? companyApi(effectiveCo) : apiClient;
      try {
        setUploadingFile(true);

        // Messenger's limit. The type is not checked: the server takes everything the picker and the recorder offer.
        if (file.size > 25 * 1024 * 1024) {
          throw new Error("حجم الملف أكبر من 25 ميجابايت");
        }

        // Upload file
        const uploadResult = effectiveCo
          ? await uploadService.uploadConversationFile(conversationId, file, api)
          : await uploadService.uploadConversationFile(conversationId, file);

        if (
          !uploadResult.success ||
          !uploadResult.data ||
          !Array.isArray(uploadResult.data) ||
          uploadResult.data.length === 0
        ) {
          throw new Error(uploadResult.message || "فشل في رفع الملف");
        }

        const uploadedFile = uploadResult.data[0];
        const isImage = file.type.startsWith("image/");

        // Return constructed message object from upload result
        // Backend already created the message and emitted socket event
        return {
          id: uploadedFile.messageId || Date.now().toString(),
          content: isImage ? "صورة" : file.name,
          senderId: "currentUser", // Placeholder
          senderName: "Me", // Placeholder
          timestamp: new Date(),
          type: isImage ? "image" : "file",
          isFromCustomer: false,
          status: "sent",
          conversationId,
          fileUrl: uploadedFile.fullUrl,
          fileName: uploadedFile.originalName,
          fileSize: uploadedFile.size,
        };
      } catch (error: any) {
        console.error("❌ Error sending file:", error);
        throw new Error(error.message || "فشل في إرسال الملف");
      } finally {
        setUploadingFile(false);
      }
    },
    [apiClient, recordCompanyId],
  );

  return {
    sendTextMessage,
    sendFileMessage,
    sending,
    uploadingFile,
  };
};
