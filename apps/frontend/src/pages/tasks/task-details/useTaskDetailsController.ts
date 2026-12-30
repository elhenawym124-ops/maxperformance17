import { useEffect, useRef, useState, useCallback } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "../../../hooks/useAuthSimple";
import tokenManager from "../../../utils/tokenManager";
import { companyHeaders, useRecordCompanyId } from "../../../services/companyApi";
import { buildApiUrl } from "../../../utils/urlHelper";
import { uploadTaskAttachment } from "../uploadTaskAttachment";
import { useTaskGateModals } from "../components/task-table/useTaskGateModals";
import { toMentionText } from "../../../components/tasks/mentionUtils";
import {
  TaskTabKey,
  TaskDetails,
  TaskRunningTimer,
  TaskPerson,
  toRunningTimer,
  toTaskPerson,
  normalizeTaskDetails,
  getArray,
} from "./types";

export const useTaskDetailsController = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const activeCompanyId = user?.companyId ?? null;
  const isApprover = ["SUPER_ADMIN", "COMPANY_ADMIN", "OWNER", "MANAGER"].includes(user?.role || "");

  const [task, setTask] = useState<TaskDetails | null>(null);
  // منشئ المهمة يقدر يعتمد مهمته هو كمان (زي تطبيق الديسكتوب)
  const currentUserId = user?.id ? String(user.id) : "";
  const isTaskCreator = Boolean(
    currentUserId &&
      (task?.createdBy === currentUserId || task?.createdByUser?.id === currentUserId)
  );
  const canApprove = isApprover || isTaskCreator;
  const recordCompanyId = useRecordCompanyId();
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TaskTabKey>("subtasks");
  const [newComment, setNewComment] = useState("");
  const [newSubtask, setNewSubtask] = useState({ title: "", description: "" });
  const [showSubtaskForm, setShowSubtaskForm] = useState(false);
  const [runningTimer, setRunningTimer] = useState<TaskRunningTimer | null>(null);
  const [users, setUsers] = useState<TaskPerson[]>([]);
  const [editingComment, setEditingComment] = useState<string | null>(null);
  const [editCommentContent, setEditCommentContent] = useState("");
  const [showManualTimeForm, setShowManualTimeForm] = useState(false);
  const [manualTimeEntry, setManualTimeEntry] = useState({
    hours: 0,
    minutes: 0,
    description: "",
  });
  const [uploading, setUploading] = useState(false);
  const [showFullDescription, setShowFullDescription] = useState(false);

  const getAccessToken = (): string | null => tokenManager.getAccessToken();

  // Runs one request; a refusal is shown to the user instead of being ignored.
  const send = async (
    path: string,
    method: "POST" | "PUT" | "DELETE",
    body?: unknown,
  ): Promise<{ success: boolean; data?: unknown; message?: string; missingFields?: string[] }> => {
    try {
      const response = await fetch(buildApiUrl(path), {
        method,
        headers: {
          Authorization: `Bearer ${getAccessToken()}`, ...companyHeaders(recordCompanyId),
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await response.json();
      // Missing delivery details open their form instead of an error.
      if (!data.success && !data.missingFields?.length) {
        toast.error(data.error || data.message || "تعذر تنفيذ الطلب");
      }
      return data;
    } catch (error) {
      console.error("Task request failed:", error);
      toast.error("تعذر الاتصال بالخادم");
      return { success: false };
    }
  };

  const loadedTaskIdRef = useRef<string | null>(null);

  const fetchTaskDetails = useCallback(async () => {
    if (!id) return;
    try {
      // Only the first load hides the page; a refresh keeps the open tab and what is being typed.
      if (loadedTaskIdRef.current !== id) setLoading(true);
      const token = getAccessToken();
      const response = await fetch(buildApiUrl(`tasks/${id}/details`), {
        headers: { Authorization: `Bearer ${token}`, ...companyHeaders(recordCompanyId) },
      });
      const data = await response.json();

      if (response.ok && data.success && data.data) {
        loadedTaskIdRef.current = id;
        setTask(normalizeTaskDetails(data.data));
        return;
      }

      // A refresh that fails keeps the page; only a missing task empties it.
      if (response.status === 404 || loadedTaskIdRef.current !== id) setTask(null);
    } catch (error) {
      console.error("Error fetching task details:", error);
      if (loadedTaskIdRef.current !== id) setTask(null);
    } finally {
      setLoading(false);
    }
  }, [id, recordCompanyId]);

  const fetchRunningTimer = useCallback(async () => {
    try {
      const token = getAccessToken();
      const response = await fetch(buildApiUrl("tasks/running-timer"), {
        headers: { Authorization: `Bearer ${token}`, ...companyHeaders(recordCompanyId) },
      });
      const data = await response.json();
      setRunningTimer(toRunningTimer(data?.success ? data.data : null));
    } catch (error) {
      console.error("Error fetching running timer:", error);
      setRunningTimer(null);
    }
  }, [recordCompanyId]);

  const fetchUsers = useCallback(async () => {
    try {
      const token = getAccessToken();
      const response = await fetch(buildApiUrl("tasks/company-users"), {
        headers: { Authorization: `Bearer ${token}`, ...companyHeaders(recordCompanyId) },
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        console.error("Error fetching users:", {
          status: response.status,
          code: errData?.code,
          message: errData?.message || response.statusText,
        });
        return;
      }
      const data = await response.json();

      if (data.success) {
        setUsers(
          getArray(data.data)
            .map((u) => toTaskPerson(u))
            .filter((u): u is TaskPerson => Boolean(u)),
        );
      }
    } catch (error) {
      console.error("Error fetching users:", error);
    }
  }, [recordCompanyId]);

  useEffect(() => {
    if (!id || !activeCompanyId) {
      return;
    }

    void fetchTaskDetails();
    void fetchRunningTimer();
    void fetchUsers();
  }, [id, activeCompanyId, fetchTaskDetails, fetchRunningTimer, fetchUsers]);

  const startTimer = async () => {
    if (!id) return;
    const result = await send(`tasks/${id}/time-tracking/start`, "POST", {});
    if (result.success) {
      setRunningTimer(toRunningTimer(result.data));
      fetchTaskDetails();
    }
  };

  const stopTimer = async () => {
    if (!runningTimer) return;
    const result = await send(`tasks/time-tracking/${runningTimer.id}/stop`, "PUT", {});
    if (result.success) {
      setRunningTimer(null);
      fetchTaskDetails();
      fetchRunningTimer();
    }
  };

  const addComment = async () => {
    if (!id || !newComment.trim()) return;
    const result = await send(`tasks/${id}/comments`, "POST", {
      content: newComment,
      mentions: users
        .filter((person) => newComment.includes(toMentionText(person)))
        .map((person) => person.id),
    });
    if (result.success) {
      setNewComment("");
      fetchTaskDetails();
    }
  };

  const createSubtask = async () => {
    if (!id || !newSubtask.title.trim()) return;
    const result = await send(`tasks/${id}/subtasks`, "POST", newSubtask);
    if (result.success) {
      setNewSubtask({ title: "", description: "" });
      setShowSubtaskForm(false);
      fetchTaskDetails();
    }
  };

  const updateComment = async (commentId: string) => {
    if (!editCommentContent.trim()) return;
    const result = await send(`tasks/comments/${commentId}`, "PUT", {
      content: editCommentContent,
    });
    if (result.success) {
      setEditingComment(null);
      setEditCommentContent("");
      fetchTaskDetails();
    }
  };

  const deleteComment = async (commentId: string) => {
    if (!window.confirm("هل أنت متأكد من حذف هذا التعليق؟")) return;
    const result = await send(`tasks/comments/${commentId}`, "DELETE");
    if (result.success) fetchTaskDetails();
  };

  const addManualTime = async () => {
    if (!id) return;
    const totalMinutes = manualTimeEntry.hours * 60 + manualTimeEntry.minutes;
    if (totalMinutes <= 0) return;

    const now = new Date();
    const result = await send(`tasks/${id}/time-entries`, "POST", {
      startTime: new Date(now.getTime() - totalMinutes * 60000).toISOString(),
      endTime: now.toISOString(),
      duration: totalMinutes,
      description: manualTimeEntry.description,
    });
    if (result.success) {
      setManualTimeEntry({ hours: 0, minutes: 0, description: "" });
      setShowManualTimeForm(false);
      fetchTaskDetails();
    }
  };

  const taskGate = useTaskGateModals({ onReloadTasks: fetchTaskDetails });

  const openDeliveryForm = (taskId: string) => {
    if (!task) return;
    const subtask = task.subtasks.find((item) => item.id === taskId);
    taskGate.setDeliveryGateTask(
      subtask
        ? { id: subtask.id, title: subtask.title }
        : {
            id: task.id,
            title: task.title,
            priority: task.priority,
            attachments: task.attachments.map((file) => ({ ...file, fileName: file.originalName })),
          },
    );
  };

  const updateStatus = async (taskId: string, status: string) => {
    const body: Record<string, unknown> = { status };
    if (taskId === id && task?.status === "IN_REVIEW" && status === "IN_PROGRESS") {
      const reason = window.prompt("ما التعديلات المطلوبة؟")?.trim();
      if (!reason) return;
      body.revisionReason = reason;
    }
    const result = await send(`tasks/${taskId}/status`, "PUT", body);
    if (result.missingFields?.length) {
      openDeliveryForm(taskId);
      return;
    }
    if (result.success) toast.success(result.message || "تم تحديث الحالة");
    fetchTaskDetails();
  };

  const updateSubtaskStatus = (subtaskId: string, status: string) =>
    updateStatus(subtaskId, status);

  const toggleWatcher = async () => {
    if (!id || !task || !currentUserId) return;
    const isWatching = task.watchersList.some(
      (watcher) => watcher.id === currentUserId,
    );
    const result = isWatching
      ? await send(`tasks/${id}/watchers/${currentUserId}`, "DELETE")
      : await send(`tasks/${id}/watchers`, "POST", { userId: currentUserId });
    if (result.success) fetchTaskDetails();
  };

  // The status has its own address with its own rules; the general one ignores it.
  const updateTask = async ({ status, ...updates }: Record<string, unknown>) => {
    if (!id) return;
    if (Object.keys(updates).length > 0) {
      const result = await send(`tasks/${id}`, "PUT", updates);
      if (!result.success) return;
    }
    if (typeof status === "string" && status !== task?.status) {
      await updateStatus(id, status);
      return;
    }
    await fetchTaskDetails();
  };

  const deleteTask = async () => {
    if (!id) return;
    const result = await send(`tasks/${id}`, "DELETE");
    if (result.success) navigate("/tasks");
  };

  const uploadAttachment = async (file: File) => {
    if (!id) return;
    try {
      setUploading(true);
      await uploadTaskAttachment(id, file, recordCompanyId);
      fetchTaskDetails();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "تعذر رفع الملف");
    } finally {
      setUploading(false);
    }
  };

  const deleteAttachment = async (attachmentId: string) => {
    if (!window.confirm("هل أنت متأكد من حذف هذا المرفق؟")) return;
    const result = await send(`tasks/attachments/${attachmentId}`, "DELETE");
    if (result.success) fetchTaskDetails();
  };

  return {
    id,
    navigate,
    currentUserId,
    isApprover,
    canApprove,
    task,
    loading,
    activeTab,
    setActiveTab,
    newComment,
    setNewComment,
    newSubtask,
    setNewSubtask,
    showSubtaskForm,
    setShowSubtaskForm,
    runningTimer,
    users,
    editingComment,
    setEditingComment,
    editCommentContent,
    setEditCommentContent,
    showManualTimeForm,
    setShowManualTimeForm,
    manualTimeEntry,
    setManualTimeEntry,
    uploading,
    showFullDescription,
    setShowFullDescription,
    fetchTaskDetails,
    startTimer,
    stopTimer,
    addComment,
    createSubtask,
    updateComment,
    deleteComment,
    addManualTime,
    updateSubtaskStatus,
    toggleWatcher,
    updateTask,
    deleteTask,
    uploadAttachment,
    deleteAttachment,
    taskGate,
  };
};
