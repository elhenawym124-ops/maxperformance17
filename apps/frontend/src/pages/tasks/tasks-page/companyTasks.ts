import { companyHeaders } from "../../../services/companyApi";
import { buildApiUrl } from "../../../utils/urlHelper";
import type { Project, Task, TaskSortBy } from "../types";
import type { ServerTaskStatsPayload } from "./helpers";
import { ensureArray, normalizeProject, normalizeTask, normalizeTaskStatus } from "./types";

export interface TargetCompany {
  id?: string;
  name?: string;
}

export interface UserWithCompanies {
  role?: string | null;
  companyId?: string | null;
  companies?: Array<{ id: string; role?: string | null }> | null;
}

export const MANAGER_ROLES = [
  "SUPER_ADMIN",
  "COMPANY_ADMIN",
  "OWNER",
  "MANAGER",
];

/** The role held in the given company; never mixes rights across companies. */
export const roleInCompany = (
  user: UserWithCompanies | null | undefined,
  companyId?: string | null,
): string => {
  if (!user) return "";
  if (!companyId || companyId === user.companyId) return user.role || "";
  return user.companies?.find((c) => c.id === companyId)?.role || "";
};

export const isManagerRole = (role?: string | null): boolean =>
  MANAGER_ROLES.includes(String(role || "").toUpperCase());

export const tagTask = (
  task: Task & { taskAttachments?: Task["attachments"] },
  companyId?: string,
  companyName?: string,
): Task => ({ ...normalizeTask(task), companyId, companyName });

export const tagProject = (
  project: Project,
  companyId?: string,
  companyName?: string,
): Project => ({ ...normalizeProject(project), companyId, companyName });

const PRIORITY_ORDER: Record<string, number> = {
  low: 0,
  medium: 1,
  high: 2,
  urgent: 3,
};

// Matches enum TasksStatus in apps/backend/prisma/schema/enums.prisma.
const STATUS_ORDER: Record<string, number> = {
  pending: 0,
  in_progress: 1,
  completed: 2,
  cancelled: 3,
  on_hold: 4,
  in_review: 5,
};

const toTime = (value?: string | null): number | null => {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
};

const compareTie = (a: Task, b: Task): number => {
  const diff = (toTime(b.createdAt) ?? 0) - (toTime(a.createdAt) ?? 0);
  if (diff !== 0) return diff;
  return String(a.id || "").localeCompare(String(b.id || ""));
};

export const compareTasks = (
  a: Task,
  b: Task,
  sortBy: TaskSortBy,
  sortOrder: "asc" | "desc",
): number => {
  const dir = sortOrder === "asc" ? 1 : -1;
  let diff = 0;

  if (sortBy === "dueDate") {
    const da = toTime(a.dueDate);
    const db = toTime(b.dueDate);
    if (da === null && db === null) return compareTie(a, b);
    if (da === null) return 1;
    if (db === null) return -1;
    if (da !== db) return (da - db) * dir;
    return compareTie(a, b);
  }

  if (sortBy === "priority") {
    diff =
      ((PRIORITY_ORDER[normalizeTaskStatus(a.priority)] ?? 99) -
        (PRIORITY_ORDER[normalizeTaskStatus(b.priority)] ?? 99)) *
      dir;
  } else if (sortBy === "status") {
    diff =
      ((STATUS_ORDER[normalizeTaskStatus(a.status)] ?? 99) -
        (STATUS_ORDER[normalizeTaskStatus(b.status)] ?? 99)) *
      dir;
  } else if (sortBy === "title") {
    diff = String(a.title || "").localeCompare(String(b.title || "")) * dir;
  } else {
    diff = ((toTime(a.createdAt) ?? 0) - (toTime(b.createdAt) ?? 0)) * dir;
  }

  return diff !== 0 ? diff : compareTie(a, b);
};

export const mergeCompanyTaskPages = (
  results: Array<{ tasks: Task[]; total: number }>,
  opts: { page: number; limit: number; sortBy: TaskSortBy; sortOrder: "asc" | "desc" },
): { tasks: Task[]; total: number; totalPages: number } => {
  const merged = results
    .flatMap((r) => r.tasks)
    .sort((a, b) => compareTasks(a, b, opts.sortBy, opts.sortOrder));
  const total = results.reduce((sum, r) => sum + r.total, 0);
  const safeLimit = Math.max(1, opts.limit);
  const totalPages = Math.max(1, Math.ceil(total / safeLimit));
  const start = Math.max(0, opts.page - 1) * safeLimit;
  return {
    tasks: merged.slice(start, start + safeLimit),
    total,
    totalPages,
  };
};

const TOP_LEVEL_STAT_KEYS = [
  "totalTasks",
  "total",
  "myTasks",
  "totalMyTasks",
  "overdueTasks",
  "myOverdueTasks",
  "overdue",
  "myOverdue",
] as const;

const sumNumberMap = (
  maps: Array<Record<string, number | undefined> | undefined>,
): Record<string, number> | undefined => {
  const valid = maps.filter((m): m is Record<string, number | undefined> => Boolean(m));
  if (valid.length === 0) return undefined;
  const out: Record<string, number> = {};
  for (const map of valid) {
    for (const [key, val] of Object.entries(map)) {
      if (typeof val === "number") {
        out[key] = (out[key] ?? 0) + val;
      }
    }
  }
  return out;
};

export const sumTaskStats = (
  payloads: ServerTaskStatsPayload[],
): ServerTaskStatsPayload | null => {
  if (payloads.length === 0) return null;
  if (payloads.length === 1) return payloads[0] ?? null;

  const out: ServerTaskStatsPayload = {};
  for (const key of TOP_LEVEL_STAT_KEYS) {
    const hasKey = payloads.some((p) => typeof p[key] === "number");
    if (hasKey) {
      out[key] = payloads.reduce((sum, p) => sum + (p[key] ?? 0), 0);
    }
  }

  const tasksByStatus = sumNumberMap(payloads.map((p) => p.tasksByStatus));
  if (tasksByStatus) out.tasksByStatus = tasksByStatus;

  const myTasksByStatus = sumNumberMap(payloads.map((p) => p.myTasksByStatus));
  if (myTasksByStatus) out.myTasksByStatus = myTasksByStatus;

  const tasksByPriority = sumNumberMap(payloads.map((p) => p.tasksByPriority));
  if (tasksByPriority) out.tasksByPriority = tasksByPriority;

  return out;
};

export interface FetchCompanyTasksResult {
  tasks: Task[];
  total: number;
  totalPages: number;
  companyTotals: Record<string, number>;
  failedNames: string[];
  allFailed: boolean;
  unauthorized: boolean;
  ignoredUnsuccessful?: boolean;
  status?: number;
}

export const fetchCompanyTasks = async ({
  targets,
  buildPath,
  page,
  limit,
  sortBy,
  sortOrder,
  token,
}: {
  targets: TargetCompany[];
  buildPath: (page: number, limit: number) => string;
  page: number;
  limit: number;
  sortBy: TaskSortBy;
  sortOrder: "asc" | "desc";
  token: string;
}): Promise<FetchCompanyTasksResult> => {
  if (targets.length === 1 && targets[0]) {
    const target = targets[0];
    const response = await fetch(buildApiUrl(buildPath(page, limit)), {
      headers: {
        Authorization: `Bearer ${token}`,
        ...companyHeaders(target.id),
      },
    });
    if (!response.ok) {
      if (target.id && response.status === 403) {
        return {
          tasks: [],
          total: 0,
          totalPages: 1,
          companyTotals: {},
          failedNames: [],
          allFailed: false,
          unauthorized: false,
          status: 403,
        };
      }
      return {
        tasks: [],
        total: 0,
        totalPages: 1,
        companyTotals: {},
        failedNames: target.name ? [target.name] : [],
        allFailed: true,
        unauthorized: response.status === 401,
        status: response.status,
      };
    }

    const data = await response.json();
    if (!data?.success) {
      if (!target.id) {
        return {
          tasks: [],
          total: 0,
          totalPages: 1,
          companyTotals: {},
          failedNames: [],
          allFailed: false,
          unauthorized: false,
          ignoredUnsuccessful: true,
          status: response.status,
        };
      }
      return {
        tasks: [],
        total: 0,
        totalPages: 1,
        companyTotals: {},
        failedNames: target.name ? [target.name] : [],
        allFailed: true,
        unauthorized: false,
        status: response.status,
      };
    }

    const tasks = ensureArray<Task>(data.data).map((t) =>
      tagTask(t, target.id, target.name),
    );
    const total = data.pagination?.total ?? tasks.length;
    const totalPages = Math.max(1, data.pagination?.totalPages || 1);
    return {
      tasks,
      total,
      totalPages,
      companyTotals: { [target.id ?? ""]: total },
      failedNames: [],
      allFailed: false,
      unauthorized: false,
      status: 200,
    };
  }

  const okResults: Array<{ tasks: Task[]; total: number }> = [];
  const companyTotals: Record<string, number> = {};
  const failedNames: string[] = [];
  const statuses: number[] = [];
  let anyOkOr403 = false;

  await Promise.all(
    targets.map(async (target) => {
      try {
        const response = await fetch(buildApiUrl(buildPath(1, page * limit)), {
          headers: {
            Authorization: `Bearer ${token}`,
            ...companyHeaders(target.id),
          },
        });
        if (response.status === 403) {
          anyOkOr403 = true;
          return;
        }
        if (!response.ok) {
          statuses.push(response.status);
          failedNames.push(target.name || target.id || "");
          return;
        }
        const data = await response.json();
        if (!data?.success) {
          statuses.push(response.status);
          failedNames.push(target.name || target.id || "");
          return;
        }
        anyOkOr403 = true;
        const tasks = ensureArray<Task>(data.data).map((t) =>
          tagTask(t, target.id, target.name),
        );
        const total = data.pagination?.total ?? tasks.length;
        if (target.id) companyTotals[target.id] = total;
        okResults.push({ tasks, total });
      } catch {
        statuses.push(0);
        failedNames.push(target.name || target.id || "");
      }
    }),
  );

  const allFailed = failedNames.length > 0 && !anyOkOr403;
  const unauthorized = allFailed && statuses.length > 0 && statuses.every((s) => s === 401);
  const merged = mergeCompanyTaskPages(okResults, { page, limit, sortBy, sortOrder });

  return {
    ...merged,
    companyTotals,
    failedNames: failedNames.filter(Boolean),
    allFailed,
    unauthorized,
  };
};

export const fetchCompanyTaskStats = async ({
  targets,
  path,
  token,
}: {
  targets: TargetCompany[];
  path: string;
  token: string;
}): Promise<ServerTaskStatsPayload | null> => {
  const payloads: ServerTaskStatsPayload[] = [];
  await Promise.all(
    targets.map(async (target) => {
      try {
        const response = await fetch(buildApiUrl(path), {
          headers: {
            Authorization: `Bearer ${token}`,
            ...companyHeaders(target.id),
          },
        });
        if (!response.ok) return;
        const data = await response.json();
        if (data?.success && data.data?.tasks) {
          payloads.push(data.data.tasks);
        }
      } catch {
        // Ignore individual company failures for stats
      }
    }),
  );
  return sumTaskStats(payloads);
};

export const fetchCompanyTodayTasks = async ({
  targets,
  path,
  token,
}: {
  targets: TargetCompany[];
  path: string;
  token: string;
}): Promise<Task[] | null> => {
  const rows: Task[] = [];
  let anySuccess = false;
  await Promise.all(
    targets.map(async (target) => {
      try {
        const response = await fetch(buildApiUrl(path), {
          headers: {
            Authorization: `Bearer ${token}`,
            ...companyHeaders(target.id),
          },
        });
        if (!response.ok) return;
        const data = await response.json();
        if (data?.success) {
          anySuccess = true;
          rows.push(
            ...ensureArray<Task>(data.data).map((t) =>
              tagTask(t, target.id, target.name),
            ),
          );
        }
      } catch {
        // Ignore individual company failures for the today strip
      }
    }),
  );
  if (!anySuccess) return null;
  return targets.length > 1
    ? rows.sort((a, b) => compareTasks(a, b, "dueDate", "asc"))
    : rows;
};

export const fetchAllCompanyTasksForExport = async ({
  targets,
  buildPath,
  companyTotals,
  fallbackTotal,
  sortBy,
  sortOrder,
  token,
}: {
  targets: TargetCompany[];
  buildPath: (page: number, limit: number) => string;
  companyTotals: Record<string, number>;
  fallbackTotal: number;
  sortBy: TaskSortBy;
  sortOrder: "asc" | "desc";
  token: string;
}): Promise<Task[]> => {
  const rows: Task[] = [];
  let anyOkOr403 = false;

  await Promise.all(
    targets.map(async (target) => {
      const limit = Math.max(companyTotals[target.id ?? ""] || fallbackTotal || 500, 1);
      const response = await fetch(buildApiUrl(buildPath(1, limit)), {
        headers: {
          Authorization: `Bearer ${token}`,
          ...companyHeaders(target.id),
        },
      });
      if (response.status === 403 && target.id) {
        anyOkOr403 = true;
        return;
      }
      // A file that silently misses a company is worse than no file.
      if (!response.ok) throw new Error("export failed");
      const data = await response.json();
      if (!data?.success) throw new Error("export failed");
      anyOkOr403 = true;
      rows.push(
        ...ensureArray<Task>(data.data).map((t) =>
          tagTask(t, target.id, target.name),
        ),
      );
    }),
  );

  if (!anyOkOr403) {
    throw new Error("export failed");
  }

  return targets.length > 1
    ? rows.sort((a, b) => compareTasks(a, b, sortBy, sortOrder))
    : rows;
};
