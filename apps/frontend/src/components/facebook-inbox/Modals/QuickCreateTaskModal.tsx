import React, { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import i18n from "../../../i18n";
import { tToast } from "../../../utils/i18n-toast";
import { useCompanyApi } from "../../../contexts/RecordCompany";
import { CreateTaskModal } from "../../../pages/tasks/components/CreateTaskModal";
import type {
  GoalOption,
  Project,
  RecurringTaskConfig,
  TaskCategory,
  TaskDraft,
  TaskTemplate,
  TaskUser,
} from "../../../pages/tasks/types";

interface QuickCreateTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: () => void;
}

const createInitialTaskDraft = (userId: string, userName: string): TaskDraft => ({
  projectId: "",
  categoryId: "",
  goalId: "",
  title: "",
  description: "",
  priority: "medium",
  type: "manual",
  assignedTo: userId,
  assignedToName: userName,
  createdBy: userId,
  createdByName: userName,
  dueDate: "",
  startDate: "",
  estimatedHours: 0,
  measurementType: "TIME",
  metricUnit: "",
  metricTargetValue: null,
  metricCurrentValue: 0,
  tags: [],
});

const ensureArray = <T,>(value: unknown): T[] =>
  Array.isArray(value) ? (value as T[]) : [];

const QuickCreateTaskModal: React.FC<QuickCreateTaskModalProps> = ({ isOpen, onClose, onCreated }) => {
  const apiClient = useCompanyApi();
  const [newTask, setNewTask] = useState<TaskDraft>(() =>
    createInitialTaskDraft(
      localStorage.getItem("userId") || "",
      localStorage.getItem("userName") || "",
    ),
  );
  const [projects, setProjects] = useState<Project[]>([]);
  const [goals, setGoals] = useState<GoalOption[]>([]);
  const [categories, setCategories] = useState<TaskCategory[]>([]);
  const [users, setUsers] = useState<TaskUser[]>([]);
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [showTemplateSelector, setShowTemplateSelector] = useState(false);
  const [recurringConfig, setRecurringConfig] = useState<RecurringTaskConfig>({
    enabled: false,
    frequency: "weekly" as "daily" | "weekly" | "monthly" | "yearly",
    interval: 1,
    daysOfWeek: [] as number[],
    dayOfMonth: 1,
    endType: "never" as "never" | "date" | "count",
    endDate: "",
    endCount: 10,
  });
  const [dataLoaded, setDataLoaded] = useState(false);

  const fetchProjects = useCallback(async () => {
    try {
      const response = await apiClient.get("projects", { _skipErrorToast: true });
      const data = response.data || {};
      if (data.success) {
        setProjects(ensureArray<Project>(data.data?.projects || data.data || data.projects));
      }
    } catch {
      // Silent fail
    }
  }, [apiClient]);

  const fetchGoals = useCallback(async () => {
    try {
      const response = await apiClient.get("tasks/goals?includeDaily=false", {
        _skipErrorToast: true,
      });
      const data = response.data || {};
      if (data.success) {
        setGoals(ensureArray<GoalOption>(data.goals || data.data || data.tasks));
      }
    } catch {
      // Silent fail
    }
  }, [apiClient]);

  const fetchCategories = useCallback(async () => {
    try {
      const response = await apiClient.get("tasks/categories/list", {
        _skipErrorToast: true,
      });
      const data = response.data || {};
      if (data.success) {
        setCategories(data.data || []);
      }
    } catch {
      // Silent fail
    }
  }, [apiClient]);

  const fetchUsers = useCallback(async () => {
    try {
      const response = await apiClient.get("tasks/company-users", {
        _skipErrorToast: true,
      });
      const data = response.data || {};
      if (data.success) {
        setUsers(data.data || []);
        const firstCompanyUser = data.data?.[0];
        if (firstCompanyUser) {
          setNewTask((prev) =>
            prev.assignedTo
              ? prev
              : {
                  ...prev,
                  assignedTo: firstCompanyUser.id,
                  assignedToName:
                    firstCompanyUser.name ||
                    `${firstCompanyUser.firstName || ""} ${firstCompanyUser.lastName || ""}`.trim(),
                },
          );
        }
      }
    } catch (error: any) {
      console.error("Error fetching company users:", {
        status: error?.response?.status,
        code: error?.response?.data?.code,
        message: error?.response?.data?.message || error?.message,
      });
    }
  }, [apiClient]);

  const fetchTemplates = useCallback(async () => {
    try {
      const response = await apiClient.get("tasks/templates", {
        _skipErrorToast: true,
      });
      const data = (response.data || {}) as {
        success?: boolean;
        data?: TaskTemplate[];
      };
      if (data.success) {
        setTemplates(data.data || []);
      }
    } catch {
      // Silent fail
    }
  }, [apiClient]);

  useEffect(() => {
    if (isOpen && !dataLoaded) {
      fetchProjects();
      fetchGoals();
      fetchUsers();
      fetchCategories();
      fetchTemplates();
      setDataLoaded(true);
    }
    if (!isOpen) {
      setDataLoaded(false);
    }
  }, [isOpen, dataLoaded, fetchProjects, fetchGoals, fetchUsers, fetchCategories, fetchTemplates]);

  const applyTemplate = useCallback(
    (template: TaskTemplate) => {
      setNewTask((prev) => ({
        ...prev,
        title: template.title,
        description: template.description || "",
        priority: template.priority || "medium",
        estimatedHours: template.estimatedHours || 0,
        tags: template.tags || [],
      }));
      setShowTemplateSelector(false);
    },
    [],
  );

  const createTask = useCallback(async () => {
    try {
      const response = await apiClient.post("tasks", newTask);
      const data = response.data || {};
      if (data.success) {
        setNewTask(
          createInitialTaskDraft(
            localStorage.getItem("userId") || "",
            localStorage.getItem("userName") || "",
          ),
        );
        tToast.success("QuickCreateTaskModal.success_create_7fd6");
        onCreated?.();
        onClose();
      } else {
        toast.error(data.error || i18n.t("QuickCreateTaskModal.failed_create_9b04"));
      }
    } catch (error: any) {
      const errData = error?.response?.data;
      if (errData?.message || errData?.error) {
        toast.error(errData.message || errData.error);
      } else {
        tToast.error("QuickCreateTaskModal.failed_create_9b04");
      }
    }
  }, [apiClient, newTask, onClose, onCreated]);

  if (!isOpen) return null;

  return (
    <CreateTaskModal
      showCreateTaskModal={isOpen}
      setShowCreateTaskModal={(show) => { if (!show) onClose(); }}
      newTask={newTask}
      setNewTask={setNewTask}
      createTask={createTask}
      showTemplateSelector={showTemplateSelector}
      setShowTemplateSelector={setShowTemplateSelector}
      templates={templates}
      applyTemplate={applyTemplate}
      projects={projects}
      goals={goals}
      categories={categories}
      users={users}
      recurringConfig={recurringConfig}
      setRecurringConfig={setRecurringConfig}
    />
  );
};

export default QuickCreateTaskModal;
