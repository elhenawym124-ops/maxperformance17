import { useCallback, useMemo, useRef, useState } from "react";
import { companyHeaders } from "../../../services/companyApi";
import { tToast } from "../../../utils/i18n-toast";
import { buildApiUrl } from "../../../utils/urlHelper";
import type {
  GoalOption,
  Project,
  TaskCategory,
  TaskTemplate,
  TaskUser,
} from "../types";
import { tagProject, type TargetCompany } from "./companyTasks";
import { ensureArray } from "./types";

const OPEN_KEY = "__open__";
const keyOf = (companyId?: string | null) => companyId || OPEN_KEY;

export interface CompanyLookups {
  projects: Project[];
  goals: GoalOption[];
  categories: TaskCategory[];
  users: TaskUser[];
  templates: TaskTemplate[];
}

export interface UseTaskLookupsOptions {
  targets: TargetCompany[];
  isMultiCompany: boolean;
  activeUserId: string | null;
  getAccessToken: () => string | null;
  onSingleCompanyDefaultAssignee?: (user: TaskUser) => void;
  companyNameOf?: (companyId: string) => string | undefined;
}

export function useTaskLookups({
  targets,
  isMultiCompany,
  activeUserId,
  getAccessToken,
  onSingleCompanyDefaultAssignee,
  companyNameOf,
}: UseTaskLookupsOptions) {
  const [projectsByCompany, setProjectsByCompany] = useState<Record<string, Project[]>>({});
  const [goalsByCompany, setGoalsByCompany] = useState<Record<string, GoalOption[]>>({});
  const [usersByCompany, setUsersByCompany] = useState<Record<string, TaskUser[]>>({});
  const [categoriesByCompany, setCategoriesByCompany] = useState<Record<string, TaskCategory[]>>({});
  const [templatesByCompany, setTemplatesByCompany] = useState<Record<string, TaskTemplate[]>>({});
  const [openCategories, setOpenCategories] = useState<TaskCategory[]>([]);
  const [openUsers, setOpenUsers] = useState<TaskUser[]>([]);
  const [projectsPartialError, setProjectsPartialError] = useState<string | null>(null);

  const projectsSeqRef = useRef(0);
  const goalsSeqRef = useRef(0);
  const usersSeqRef = useRef(0);
  const categoriesSeqRef = useRef(0);
  const templatesSeqRef = useRef(0);

  const fetchProjectsFor = useCallback(
    async (list: TargetCompany[], seq?: number, merge = false) => {
      const token = getAccessToken();
      if (!token) return;
      const next: Record<string, Project[]> = {};
      const failedNames: string[] = [];

      await Promise.all(
        list.map(async (target) => {
          try {
            const response = await fetch(buildApiUrl("projects"), {
              headers: { Authorization: `Bearer ${token}`, ...companyHeaders(target.id) },
            });
            if (!response.ok) {
              if (isMultiCompany) {
                if (response.status === 403) {
                  next[keyOf(target.id)] = [];
                } else {
                  failedNames.push(target.name || target.id || "");
                }
              } else if (response.status === 401 || response.status === 403) {
                tToast.error("tasks.expired_session_please_5957");
              }
              return;
            }
            const data = await response.json();
            if (data?.success) {
              next[keyOf(target.id)] = ensureArray<Project>(data.data).map((p) =>
                tagProject(p, target.id, target.name),
              );
            } else if (isMultiCompany) {
              failedNames.push(target.name || target.id || "");
            }
          } catch {
            if (isMultiCompany) {
              failedNames.push(target.name || target.id || "");
            } else {
              tToast.error("tasks.unable_load_436e");
            }
          }
        }),
      );

      if (seq !== undefined && seq !== projectsSeqRef.current) return;
      setProjectsByCompany((prev) => ({ ...prev, ...next }));
      if (!merge && isMultiCompany) {
        const named = failedNames.filter(Boolean);
        setProjectsPartialError(
          named.length > 0 ? `تعذر التحميل من: ${named.join("، ")}` : null,
        );
      } else if (!merge) {
        setProjectsPartialError(null);
      }
    },
    [getAccessToken, isMultiCompany],
  );

  const fetchGoalsFor = useCallback(
    async (list: TargetCompany[], seq?: number, merge = false) => {
      const token = getAccessToken();
      if (!token) return;
      const next: Record<string, GoalOption[]> = {};
      await Promise.all(
        list.map(async (target) => {
          try {
            const response = await fetch(buildApiUrl("tasks/goals"), {
              headers: { Authorization: `Bearer ${token}`, ...companyHeaders(target.id) },
            });
            if (!response.ok) return;
            const data = await response.json();
            if (data?.success) {
              next[keyOf(target.id)] = ensureArray<GoalOption>(
                data.goals || data.data || data.tasks,
              );
            }
          } catch {
            // Silent fail
          }
        }),
      );
      if (seq !== undefined && seq !== goalsSeqRef.current) return;
      setGoalsByCompany((prev) => ({ ...prev, ...next }));
    },
    [getAccessToken],
  );

  const fetchUsersFor = useCallback(
    async (list: TargetCompany[], seq?: number, merge = false) => {
      const token = getAccessToken();
      if (!token) return;
      const next: Record<string, TaskUser[]> = {};
      await Promise.all(
        list.map(async (target) => {
          try {
            const response = await fetch(buildApiUrl("tasks/company-users"), {
              headers: { Authorization: `Bearer ${token}`, ...companyHeaders(target.id) },
            });
            if (!response.ok) {
              if (!isMultiCompany || response.status !== 403) {
                const errData = await response.json().catch(() => ({}));
                console.error("Error fetching company users:", {
                  status: response.status,
                  code: errData?.code,
                  message: errData?.message || response.statusText,
                });
              }
              return;
            }
            const data = await response.json();
            if (data?.success) {
              const found = ensureArray<TaskUser>(data.data);
              next[keyOf(target.id)] = found;
              if (!isMultiCompany && !merge && onSingleCompanyDefaultAssignee) {
                const firstCompanyUser =
                  found.find((u) => u.id === activeUserId) || found[0];
                if (firstCompanyUser) {
                  onSingleCompanyDefaultAssignee(firstCompanyUser);
                }
              }
            }
          } catch {
            // Silent fail
          }
        }),
      );
      if (seq !== undefined && seq !== usersSeqRef.current) return;
      setUsersByCompany((prev) => ({ ...prev, ...next }));
      if (!merge && !isMultiCompany && next[OPEN_KEY]) {
        setOpenUsers(next[OPEN_KEY]);
      }
    },
    [activeUserId, getAccessToken, isMultiCompany, onSingleCompanyDefaultAssignee],
  );

  const fetchCategoriesFor = useCallback(
    async (list: TargetCompany[], seq?: number, merge = false) => {
      const token = getAccessToken();
      if (!token) return;
      const next: Record<string, TaskCategory[]> = {};
      await Promise.all(
        list.map(async (target) => {
          try {
            const response = await fetch(buildApiUrl("tasks/categories/list"), {
              headers: { Authorization: `Bearer ${token}`, ...companyHeaders(target.id) },
            });
            if (!response.ok) return;
            const data = await response.json();
            if (data?.success) {
              next[keyOf(target.id)] = ensureArray<TaskCategory>(data.data);
            }
          } catch {
            // Silent fail
          }
        }),
      );
      if (seq !== undefined && seq !== categoriesSeqRef.current) return;
      setCategoriesByCompany((prev) => ({ ...prev, ...next }));
      if (!merge && !isMultiCompany && next[OPEN_KEY]) {
        setOpenCategories(next[OPEN_KEY]);
      }
    },
    [getAccessToken, isMultiCompany],
  );

  const fetchTemplatesFor = useCallback(
    async (list: TargetCompany[], seq?: number, merge = false) => {
      const token = getAccessToken();
      if (!token) return;
      const next: Record<string, TaskTemplate[]> = {};
      await Promise.all(
        list.map(async (target) => {
          try {
            const response = await fetch(buildApiUrl("tasks/templates"), {
              headers: { Authorization: `Bearer ${token}`, ...companyHeaders(target.id) },
            });
            if (!response.ok) return;
            const data = (await response.json()) as {
              success?: boolean;
              data?: TaskTemplate[];
            };
            if (data?.success) {
              next[keyOf(target.id)] = ensureArray<TaskTemplate>(data.data);
            }
          } catch {
            // Silent fail
          }
        }),
      );
      if (seq !== undefined && seq !== templatesSeqRef.current) return;
      setTemplatesByCompany((prev) => ({ ...prev, ...next }));
    },
    [getAccessToken],
  );

  const fetchProjects = useCallback(
    () => fetchProjectsFor(targets, ++projectsSeqRef.current, false),
    [fetchProjectsFor, targets],
  );
  const fetchGoals = useCallback(
    () => fetchGoalsFor(targets, ++goalsSeqRef.current, false),
    [fetchGoalsFor, targets],
  );
  const fetchUsers = useCallback(
    () => fetchUsersFor(targets, ++usersSeqRef.current, false),
    [fetchUsersFor, targets],
  );
  const fetchCategories = useCallback(
    () => fetchCategoriesFor(targets, ++categoriesSeqRef.current, false),
    [fetchCategoriesFor, targets],
  );
  const fetchTemplates = useCallback(
    () => fetchTemplatesFor(targets, ++templatesSeqRef.current, false),
    [fetchTemplatesFor, targets],
  );

  const fetchOpenCategories = useCallback(async () => {
    try {
      const token = getAccessToken();
      if (!token) return;
      const response = await fetch(buildApiUrl("tasks/categories/list"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        const data = await response.json();
        if (data?.success) {
          setOpenCategories(ensureArray<TaskCategory>(data.data));
        }
      }
    } catch {
      // Silent fail
    }
  }, [getAccessToken]);

  const fetchOpenUsers = useCallback(async () => {
    try {
      const token = getAccessToken();
      if (!token) return;
      const response = await fetch(buildApiUrl("tasks/company-users"), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.ok) {
        const data = await response.json();
        if (data?.success) {
          setOpenUsers(ensureArray<TaskUser>(data.data));
        }
      }
    } catch {
      // Silent fail
    }
  }, [getAccessToken]);

  const ensureCompanyLookups = useCallback(
    async (companyId: string) => {
      if (!isMultiCompany || !companyId) return;
      const missing =
        !(companyId in projectsByCompany) ||
        !(companyId in goalsByCompany) ||
        !(companyId in usersByCompany) ||
        !(companyId in categoriesByCompany) ||
        !(companyId in templatesByCompany);
      if (!missing) return;
      const single: TargetCompany[] = [
        { id: companyId, name: companyNameOf?.(companyId) },
      ];
      await Promise.all([
        !(companyId in projectsByCompany) ? fetchProjectsFor(single, undefined, true) : undefined,
        !(companyId in goalsByCompany) ? fetchGoalsFor(single, undefined, true) : undefined,
        !(companyId in usersByCompany) ? fetchUsersFor(single, undefined, true) : undefined,
        !(companyId in categoriesByCompany) ? fetchCategoriesFor(single, undefined, true) : undefined,
        !(companyId in templatesByCompany) ? fetchTemplatesFor(single, undefined, true) : undefined,
      ]);
    },
    [
      categoriesByCompany,
      companyNameOf,
      fetchCategoriesFor,
      fetchGoalsFor,
      fetchProjectsFor,
      fetchTemplatesFor,
      fetchUsersFor,
      goalsByCompany,
      isMultiCompany,
      projectsByCompany,
      templatesByCompany,
      usersByCompany,
    ],
  );

  const projects = useMemo(
    () => targets.flatMap((t) => projectsByCompany[keyOf(t.id)] || []),
    [projectsByCompany, targets],
  );
  const goals = useMemo(
    () => targets.flatMap((t) => goalsByCompany[keyOf(t.id)] || []),
    [goalsByCompany, targets],
  );
  const categories = useMemo(
    () => targets.flatMap((t) => categoriesByCompany[keyOf(t.id)] || []),
    [categoriesByCompany, targets],
  );
  const templates = useMemo(
    () => targets.flatMap((t) => templatesByCompany[keyOf(t.id)] || []),
    [targets, templatesByCompany],
  );
  const users = useMemo(() => {
    const seen = new Set<string>();
    const merged: TaskUser[] = [];
    for (const target of targets) {
      for (const u of usersByCompany[keyOf(target.id)] || []) {
        if (seen.has(u.id)) continue;
        seen.add(u.id);
        merged.push(u);
      }
    }
    return merged;
  }, [targets, usersByCompany]);

  const filterProjects = useMemo(
    () =>
      targets.length > 1
        ? projects.map((p) =>
            p.companyName ? { ...p, name: `${p.name} (${p.companyName})` } : p,
          )
        : projects,
    [projects, targets.length],
  );

  const filterCategories = useMemo(
    () =>
      targets.length > 1
        ? targets.flatMap((t) =>
            (categoriesByCompany[keyOf(t.id)] || []).map((c) =>
              t.name ? { ...c, name: `${c.name} (${t.name})` } : c,
            ),
          )
        : categories,
    [categories, categoriesByCompany, targets],
  );

  const lookupsFor = useCallback(
    (companyId?: string | null): CompanyLookups => {
      if (!isMultiCompany) {
        return { projects, goals, categories, users, templates };
      }
      if (!companyId) {
        return { projects: [], goals: [], categories: [], users: [], templates: [] };
      }
      return {
        projects: projectsByCompany[companyId] ?? [],
        goals: goalsByCompany[companyId] ?? [],
        categories: categoriesByCompany[companyId] ?? [],
        users: usersByCompany[companyId] ?? [],
        templates: templatesByCompany[companyId] ?? [],
      };
    },
    [
      categories,
      categoriesByCompany,
      goals,
      goalsByCompany,
      isMultiCompany,
      projects,
      projectsByCompany,
      templates,
      templatesByCompany,
      users,
      usersByCompany,
    ],
  );

  return {
    projects,
    goals,
    users,
    categories,
    templates,
    openCategories,
    openUsers,
    filterProjects,
    filterCategories,
    projectsPartialError,
    lookupsFor,
    fetchProjects,
    fetchGoals,
    fetchUsers,
    fetchCategories,
    fetchTemplates,
    fetchOpenCategories,
    fetchOpenUsers,
    ensureCompanyLookups,
  };
}
