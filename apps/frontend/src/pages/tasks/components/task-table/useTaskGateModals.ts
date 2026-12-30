import { useState } from "react";
import { toast } from "sonner";
import { companyHeaders, useRecordCompanyId } from "../../../../services/companyApi";
import { buildApiUrl } from "../../../../utils/urlHelper";
import { tokenManager } from "../../../../utils/tokenManager";
import type { Task } from "../../types";
import type { DeliveryEvidencePayload, DeliveryGateFiles, DeliveryGateTask } from "../DeliveryGateModal";
import { uploadTaskAttachment } from "../../uploadTaskAttachment";

interface UseTaskGateModalsOptions {
  onReloadTasks?: () => void;
  updateTaskStatus?: (taskId: string, status: Task["status"]) => void;
}

export function useTaskGateModals({ onReloadTasks, updateTaskStatus }: UseTaskGateModalsOptions) {
  const recordCompanyId = useRecordCompanyId();
  const [deliveryGateTask, setDeliveryGateTask] = useState<DeliveryGateTask | null>(null);
  const [approvalGateTask, setApprovalGateTask] = useState<Task | null>(null);
  const [isSubmittingGate, setIsSubmittingGate] = useState(false);

  const handleDeliverySubmit = async (
    payload: DeliveryEvidencePayload,
    files?: DeliveryGateFiles | File | null
  ) => {
    if (!deliveryGateTask) return;
    try {
      setIsSubmittingGate(true);
      const token = tokenManager.getAccessToken();

      let beforeAttachmentId = payload.beforeAttachmentId;
      let afterAttachmentId = payload.afterAttachmentId;
      let beforeAttachmentUrl = payload.beforeAttachmentUrl;
      let afterAttachmentUrl = payload.afterAttachmentUrl;

      let beforeFileToUpload: File | null = null;
      let afterFileToUpload: File | null = null;

      if (files instanceof File) {
        afterFileToUpload = files;
      } else if (files && typeof files === "object") {
        beforeFileToUpload = files.beforeFile || null;
        afterFileToUpload = files.afterFile || null;
      }

      if (beforeFileToUpload) {
        const attachment = await uploadTaskAttachment(deliveryGateTask.id, beforeFileToUpload, deliveryGateTask.companyId ?? recordCompanyId);
        beforeAttachmentId = attachment.id;
        beforeAttachmentUrl = attachment.filePath;
      }

      if (afterFileToUpload) {
        const attachment = await uploadTaskAttachment(deliveryGateTask.id, afterFileToUpload, deliveryGateTask.companyId ?? recordCompanyId);
        afterAttachmentId = attachment.id;
        afterAttachmentUrl = attachment.filePath;
      }

      const proofAttachmentId = afterAttachmentId || beforeAttachmentId || payload.proofAttachmentId;
      const proofAttachmentUrl = afterAttachmentUrl || beforeAttachmentUrl || payload.proofAttachmentUrl;

      const res = await fetch(buildApiUrl(`tasks/${deliveryGateTask.id}/submit-review`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...companyHeaders(deliveryGateTask.companyId ?? recordCompanyId),
        },
        body: JSON.stringify({
          ...payload,
          beforeAttachmentId,
          beforeAttachmentUrl,
          afterAttachmentId,
          afterAttachmentUrl,
          proofAttachmentId,
          proofAttachmentUrl,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success("تم تسليم المهمة للمراجعة بنجاح");
        setDeliveryGateTask(null);
        if (onReloadTasks) await onReloadTasks();
        else updateTaskStatus?.(deliveryGateTask.id, "in_review");
      } else {
        const errMsg = data.error || data.message || "فشل تسليم المهمة للمراجعة";
        toast.error(errMsg);
        const gateErr: any = new Error(errMsg);
        gateErr.missingFields = data.missingFields;
        throw gateErr;
      }
    } catch (err: any) {
      if (!err?.missingFields) {
        toast.error(err?.message || "حدث خطأ أثناء تسليم المهمة");
      }
      throw err;
    } finally {
      setIsSubmittingGate(false);
    }
  };

  const handleApprove = async (options: {
    ownerOverride?: boolean;
    ownerOverrideReason?: string;
    criteriaChecked?: boolean;
  }) => {
    if (!approvalGateTask) return;
    try {
      setIsSubmittingGate(true);
      const token = tokenManager.getAccessToken();
      const res = await fetch(buildApiUrl(`tasks/${approvalGateTask.id}/approve`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...companyHeaders(approvalGateTask.companyId ?? recordCompanyId),
        },
        body: JSON.stringify(options),
      });
      const data = await res.json();
      if (data.success) {
        toast.success("تم اعتماد المهمة بنجاح");
        setApprovalGateTask(null);
        if (onReloadTasks) await onReloadTasks();
        else updateTaskStatus?.(approvalGateTask.id, "completed");
      } else {
        toast.error(data.error || "فشل اعتماد المهمة");
      }
    } catch {
      toast.error("حدث خطأ أثناء اعتماد المهمة");
    } finally {
      setIsSubmittingGate(false);
    }
  };

  const handleDirectApprove = async (taskToApprove: Task) => {
    try {
      setIsSubmittingGate(true);
      const token = tokenManager.getAccessToken();
      const res = await fetch(buildApiUrl(`tasks/${taskToApprove.id}/approve`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...companyHeaders(taskToApprove.companyId ?? recordCompanyId),
        },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (data.success) {
        toast.success("تم اعتماد المهمة بنجاح");
        if (onReloadTasks) await onReloadTasks();
        else updateTaskStatus?.(taskToApprove.id, "completed");
      } else {
        toast.error(data.error || "فشل اعتماد المهمة");
      }
    } catch {
      toast.error("حدث خطأ أثناء اعتماد المهمة");
    } finally {
      setIsSubmittingGate(false);
    }
  };

  const handleReturn = async (
    reason: string,
    options?: { returnReasonType?: string; returnSeverity?: number }
  ) => {
    if (!approvalGateTask) return;
    try {
      setIsSubmittingGate(true);
      const token = tokenManager.getAccessToken();
      const res = await fetch(buildApiUrl(`tasks/${approvalGateTask.id}/return-revision`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...companyHeaders(approvalGateTask.companyId ?? recordCompanyId),
        },
        body: JSON.stringify({
          reason,
          revisionReason: reason,
          returnReasonType: options?.returnReasonType,
          returnSeverity: options?.returnSeverity,
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.warning("تم إرجاع المهمة للتعديل بنجاح");
        setApprovalGateTask(null);
        if (onReloadTasks) await onReloadTasks();
        else updateTaskStatus?.(approvalGateTask.id, "in_progress");
      } else {
        toast.error(data.error || "فشل طلب التعديلات");
      }
    } catch {
      toast.error("حدث خطأ أثناء إرجاع المهمة");
    } finally {
      setIsSubmittingGate(false);
    }
  };

  return {
    deliveryGateTask,
    setDeliveryGateTask,
    approvalGateTask,
    setApprovalGateTask,
    isSubmittingGate,
    handleDeliverySubmit,
    handleApprove,
    handleDirectApprove,
    handleReturn,
  };
}
