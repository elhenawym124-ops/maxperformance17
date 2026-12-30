/* @vitest-environment jsdom */

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { toast } from "sonner";
import TasksPage from "../Tasks";
import { getTaskWorkspaceSettingsStorageKey } from "../taskWorkspaceSettings";
import { compareTasks, mergeCompanyTaskPages, sumTaskStats } from "../tasks-page/companyTasks";
import type { Task } from "../types";

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

vi.mock("../../../services/companyFeed", () => ({
  openCompanyFeed: () => ({ on: vi.fn(), off: vi.fn(), close: vi.fn() }),
}));

let currentUser: any;
let lastAnyCompany: boolean | undefined;

vi.mock("../../../hooks/useAuthSimple", () => ({
  useAuth: () => ({ user: currentUser }),
}));

vi.mock("../../../hooks/useCurrency", () => ({
  useCurrency: () => ({ formatPrice: (n: number) => `${n} ج.م` }),
}));

vi.mock("../../../hooks/useDateFormat", () => ({
  useDateFormat: () => ({
    formatDate: (d: string) => (d ? String(d).slice(0, 10) : "-"),
  }),
}));

vi.mock("../../../components/protection/AppAccessRoute", () => ({
  AppAccessRoute: ({
    children,
    anyCompany,
  }: {
    children: React.ReactNode;
    anyCompany?: boolean;
  }) => {
    lastAnyCompany = anyCompany;
    return <>{children}</>;
  },
}));

vi.mock("../../../utils/tokenManager", () => ({
  tokenManager: { getAccessToken: () => "mock-token" },
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => {
      if (key === "unifiedInbox.company") return "الشركة";
      if (key === "unifiedInbox.allCompanies") return "كل الشركات";
      return key;
    },
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

const twoCompanyUser = (roleA = "OWNER", roleB = "OWNER") => ({
  id: "user-1",
  firstName: "أحمد",
  lastName: "علي",
  name: "أحمد علي",
  email: "ahmed@example.com",
  role: roleA,
  companyId: "comp-a",
  company: { id: "comp-a", name: "شركة أ", isActive: true, activeApps: ["business-tools"] },
  companies: [
    { id: "comp-a", name: "شركة أ", role: roleA, isCurrent: true, isActive: true, activeApps: ["business-tools"] },
    { id: "comp-b", name: "شركة ب", role: roleB, isCurrent: false, isActive: true, activeApps: ["business-tools"] },
  ],
});

const singleCompanyUser = () => ({
  id: "user-1",
  firstName: "أحمد",
  lastName: "علي",
  name: "أحمد علي",
  email: "ahmed@example.com",
  role: "OWNER",
  companyId: "comp-a",
  company: { id: "comp-a", name: "شركة أ", isActive: true, activeApps: ["business-tools"] },
  companies: [
    { id: "comp-a", name: "شركة أ", role: "OWNER", isCurrent: true, isActive: true, activeApps: ["business-tools"] },
  ],
});

const makeTask = (overrides: Partial<Task> & { id: string; title: string }): Task => ({
  projectId: "",
  projectName: "",
  categoryId: null,
  categoryName: null,
  goalId: null,
  goalTitle: null,
  goalType: null,
  description: "وصف",
  status: "pending",
  priority: "medium",
  type: "manual",
  assignedTo: "user-1",
  assignedToName: "أحمد علي",
  createdBy: "other-user",
  createdByName: "مدير آخر",
  dueDate: "",
  startDate: null,
  estimatedHours: 0,
  actualHours: 0,
  progress: 0,
  measurementType: "TIME",
  metricUnit: null,
  metricTargetValue: null,
  metricCurrentValue: 0,
  tags: [],
  dependencies: [],
  createdAt: "2026-10-01T10:00:00Z",
  updatedAt: "2026-10-01T10:00:00Z",
  ...overrides,
});

const getCompanyHeader = (init?: RequestInit): string | undefined => {
  const headers = init?.headers as Record<string, string> | undefined;
  return headers?.["X-Company-Id"];
};

const jsonRes = (body: any, status = 200) =>
  Promise.resolve({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });

const seedFlatSettings = (
  extra: Record<string, unknown> = {},
  companyId = "comp-a",
  userId = "user-1",
) => {
  localStorage.setItem(
    getTaskWorkspaceSettingsStorageKey(companyId, userId),
    JSON.stringify({
      viewMode: "flat",
      pageSize: 10,
      defaultSortBy: "dueDate",
      defaultSortOrder: "asc",
      hideCompletedByDefault: false,
      ...extra,
    }),
  );
};

describe("companyTasks pure helpers", () => {
  it("keeps empty due dates last in both asc and desc order", () => {
    const tNull = makeTask({ id: "t0", title: "بدون", dueDate: "" });
    const tEarly = makeTask({ id: "t1", title: "مبكر", dueDate: "2026-01-05" });
    const tLate = makeTask({ id: "t2", title: "متأخر", dueDate: "2026-01-20" });

    const asc = [tNull, tLate, tEarly].sort((a, b) => compareTasks(a, b, "dueDate", "asc"));
    expect(asc.map((t) => t.id)).toEqual(["t1", "t2", "t0"]);

    const desc = [tNull, tEarly, tLate].sort((a, b) => compareTasks(a, b, "dueDate", "desc"));
    expect(desc.map((t) => t.id)).toEqual(["t2", "t1", "t0"]);
  });

  it("sorts by priority, status enum order, title, and ties by newest createdAt", () => {
    const low = makeTask({ id: "a", title: "ب", priority: "low", status: "pending", createdAt: "2026-01-01T00:00:00Z" });
    const urgent = makeTask({ id: "b", title: "أ", priority: "urgent", status: "in_review", createdAt: "2026-01-02T00:00:00Z" });
    const onHold = makeTask({ id: "c", title: "ج", priority: "low", status: "on_hold", createdAt: "2026-01-03T00:00:00Z" });

    expect([urgent, low].sort((a, b) => compareTasks(a, b, "priority", "asc")).map((t) => t.id)).toEqual(["a", "b"]);
    expect([urgent, onHold, low].sort((a, b) => compareTasks(a, b, "status", "asc")).map((t) => t.id)).toEqual(["a", "c", "b"]);
    expect([low, onHold].sort((a, b) => compareTasks(a, b, "priority", "asc")).map((t) => t.id)).toEqual(["c", "a"]);
    expect([low, urgent].sort((a, b) => compareTasks(a, b, "title", "asc")).map((t) => t.id)).toEqual(["b", "a"]);
  });

  it("merges pages, sums totals and slices the requested page", () => {
    const merged = mergeCompanyTaskPages(
      [
        { tasks: [makeTask({ id: "a1", title: "a1", dueDate: "2026-01-01" })], total: 1 },
        { tasks: [makeTask({ id: "b1", title: "b1", dueDate: "2026-01-02" }), makeTask({ id: "b2", title: "b2", dueDate: "" })], total: 2 },
      ],
      { page: 2, limit: 2, sortBy: "dueDate", sortOrder: "asc" },
    );
    expect(merged.total).toBe(3);
    expect(merged.totalPages).toBe(2);
    expect(merged.tasks.map((t) => t.id)).toEqual(["b2"]);
  });

  it("sums dashboard stats field by field", () => {
    const summed = sumTaskStats([
      { totalTasks: 3, overdueTasks: 1, tasksByStatus: { pending: 2, completed: 1 } },
      { totalTasks: 5, overdueTasks: 2, tasksByStatus: { pending: 1, inProgress: 4 } },
    ]);
    expect(summed).toEqual({
      totalTasks: 8,
      overdueTasks: 3,
      tasksByStatus: { pending: 3, completed: 1, inProgress: 4 },
    });
  });
});

describe("Tasks page multi-company", () => {
  beforeEach(() => {
    localStorage.clear();
    lastAnyCompany = undefined;
    currentUser = twoCompanyUser("OWNER", "OWNER");
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
  });

  it("merges two companies by dueDate with empty dates last, and fetches page 2 with limit=20", async () => {
    seedFlatSettings();

    const compATasks = [
      makeTask({ id: "a1", title: "مهمة أ-1", dueDate: "2026-01-01" }),
      makeTask({ id: "a2", title: "مهمة أ-2", dueDate: "2026-01-03" }),
      makeTask({ id: "a3", title: "مهمة أ-3", dueDate: "2026-01-05" }),
      makeTask({ id: "a4", title: "مهمة أ-4", dueDate: "2026-01-07" }),
      makeTask({ id: "a5", title: "مهمة أ-5", dueDate: "2026-01-09" }),
      makeTask({ id: "a-empty", title: "مهمة أ-فارغة", dueDate: "" }),
    ];
    const compBTasks = [
      makeTask({ id: "b1", title: "مهمة ب-1", dueDate: "2026-01-02" }),
      makeTask({ id: "b2", title: "مهمة ب-2", dueDate: "2026-01-04" }),
      makeTask({ id: "b3", title: "مهمة ب-3", dueDate: "2026-01-06" }),
      makeTask({ id: "b4", title: "مهمة ب-4", dueDate: "2026-01-08" }),
      makeTask({ id: "b5", title: "مهمة ب-5", dueDate: "2026-01-10" }),
      makeTask({ id: "b-empty", title: "مهمة ب-فارغة", dueDate: "" }),
    ];

    const listCalls: Array<{ url: string; co?: string }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        const u = String(url);
        const co = getCompanyHeader(init);
        if (u.includes("tasks/dashboard-stats")) return jsonRes({ success: true, data: { tasks: { totalTasks: 6, tasksByStatus: { pending: 6 } } } });
        if (u.includes("dueDateTo=")) return jsonRes({ success: true, data: [] });
        if (u.includes("projects") || u.includes("goals") || u.includes("categories") || u.includes("company-users") || u.includes("templates")) {
          return jsonRes({ success: true, data: [] });
        }
        if (u.includes("tasks?")) {
          listCalls.push({ url: u, co });
          const data = co === "comp-b" ? compBTasks : compATasks;
          return jsonRes({ success: true, data, pagination: { total: data.length, totalPages: 1 } });
        }
        return jsonRes({ success: true, data: [] });
      }),
    );

    render(
      <MemoryRouter initialEntries={["/tasks"]}>
        <TasksPage />
      </MemoryRouter>,
    );

    const table = await screen.findByRole("table");
    expect(within(table).getByText("مهمة أ-1")).toBeDefined();
    expect(within(table).getByText("مهمة ب-1")).toBeDefined();
    expect(within(table).getByText("مهمة ب-5")).toBeDefined();
    expect(within(table).queryByText("مهمة أ-فارغة")).toBeNull();
    expect(within(table).queryByText("مهمة ب-فارغة")).toBeNull();
    expect(within(table).getAllByText("شركة أ").length).toBeGreaterThan(0);
    expect(within(table).getAllByText("شركة ب").length).toBeGreaterThan(0);
    expect(lastAnyCompany).toBe(true);

    listCalls.length = 0;
    fireEvent.click(screen.getByTitle("الصفحة التالية"));

    await waitFor(() => {
      const nextTable = screen.getByRole("table");
      expect(within(nextTable).getByText("مهمة أ-فارغة")).toBeDefined();
      expect(within(nextTable).getByText("مهمة ب-فارغة")).toBeDefined();
      expect(within(nextTable).queryByText("مهمة أ-1")).toBeNull();
    });

    const page2A = listCalls.find((c) => c.co === "comp-a");
    const page2B = listCalls.find((c) => c.co === "comp-b");
    expect(page2A?.url).toContain("page=1");
    expect(page2A?.url).toContain("limit=20");
    expect(page2B?.url).toContain("page=1");
    expect(page2B?.url).toContain("limit=20");
  });

  it("sends X-Company-Id of company B when changing status of B's task while A is open", async () => {
    seedFlatSettings();
    const statusCalls: Array<{ url: string; co?: string }> = [];

    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        const u = String(url);
        const co = getCompanyHeader(init);
        if (u.includes("/status")) {
          statusCalls.push({ url: u, co });
          return jsonRes({ success: true, data: makeTask({ id: "tb-1", title: "مهمة ب", status: "in_progress" }) });
        }
        if (u.includes("tasks/dashboard-stats")) return jsonRes({ success: true, data: { tasks: { totalTasks: 1, tasksByStatus: { pending: 1 } } } });
        if (u.includes("dueDateTo=")) return jsonRes({ success: true, data: [] });
        if (u.includes("tasks?")) {
          const data = co === "comp-b" ? [makeTask({ id: "tb-1", title: "مهمة ب", status: "pending" })] : [];
          return jsonRes({ success: true, data, pagination: { total: data.length, totalPages: 1 } });
        }
        return jsonRes({ success: true, data: [] });
      }),
    );

    render(
      <MemoryRouter initialEntries={["/tasks"]}>
        <TasksPage />
      </MemoryRouter>,
    );

    const table = await screen.findByRole("table");
    const startBtn = within(table).getByTitle("بدء تنفيذ المهمة");
    fireEvent.click(startBtn);

    await waitFor(() => expect(statusCalls.length).toBe(1));
    expect(statusCalls[0].url).toContain("tasks/tb-1/status");
    expect(statusCalls[0].co).toBe("comp-b");
  });

  it("requires choosing a company for a new task when scope is all, and sends it there", async () => {
    seedFlatSettings();
    const postCalls: Array<{ url: string; co?: string; body: any }> = [];

    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        const u = String(url);
        const co = getCompanyHeader(init);
        if (init?.method === "POST" && u.endsWith("/tasks")) {
          postCalls.push({ url: u, co, body: JSON.parse(String(init.body || "{}")) });
          return jsonRes({ success: true, data: makeTask({ id: "new-1", title: "مهمة جديدة" }) });
        }
        if (u.includes("projects")) {
          const data =
            co === "comp-b"
              ? [{ id: "pb-1", name: "مشروع ب", status: "ACTIVE", priority: "HIGH" }]
              : co === "comp-a"
                ? [{ id: "pa-1", name: "مشروع أ", status: "ACTIVE", priority: "HIGH" }]
                : [];
          return jsonRes({ success: true, data });
        }
        if (u.includes("tasks/company-users")) {
          const data =
            co === "comp-b"
              ? [{ id: "ub-1", firstName: "موظف", lastName: "ب" }]
              : co === "comp-a"
                ? [{ id: "ua-1", firstName: "موظف", lastName: "أ" }]
                : [];
          return jsonRes({ success: true, data });
        }
        if (u.includes("tasks/dashboard-stats")) return jsonRes({ success: true, data: { tasks: { totalTasks: 1, tasksByStatus: { pending: 1 } } } });
        if (u.includes("dueDateTo=")) return jsonRes({ success: true, data: [] });
        if (u.includes("tasks?")) {
          const data = co === "comp-a" ? [makeTask({ id: "ta-1", title: "مهمة قائمة" })] : [];
          return jsonRes({ success: true, data, pagination: { total: data.length, totalPages: 1 } });
        }
        return jsonRes({ success: true, data: [] });
      }),
    );

    render(
      <MemoryRouter initialEntries={["/tasks"]}>
        <TasksPage />
      </MemoryRouter>,
    );

    const table = await screen.findByRole("table");
    expect(within(table).getByText("مهمة قائمة")).toBeDefined();
    fireEvent.click(screen.getByTestId("tasks-open-create-modal"));

    const titleInput = await screen.findByTestId("task-title-input");
    fireEvent.change(titleInput, { target: { value: "مهمة لشركة ب" } });
    fireEvent.change(screen.getByTestId("task-description-input"), { target: { value: "تفاصيل" } });

    fireEvent.click(screen.getByTestId("tasks-create-submit"));
    expect(postCalls.length).toBe(0);
    expect(toast.error).toHaveBeenCalledWith("يرجى اختيار الشركة");

    fireEvent.change(screen.getByTestId("task-company-select"), { target: { value: "comp-b" } });
    const projSelect = screen.getByTestId("task-project-select");
    expect(within(projSelect).getByText("مشروع ب")).toBeDefined();
    expect(within(projSelect).queryByText("مشروع أ")).toBeNull();

    fireEvent.click(screen.getByTestId("tasks-create-submit"));
    await waitFor(() => expect(postCalls.length).toBe(1));
    expect(postCalls[0].co).toBe("comp-b");
    expect(postCalls[0].body.title).toBe("مهمة لشركة ب");
  });

  it("treats 403 silently and names a company that returns 500", async () => {
    seedFlatSettings();

    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        const u = String(url);
        const co = getCompanyHeader(init);
        if (u.includes("tasks/dashboard-stats")) return jsonRes({ success: true, data: { tasks: { totalTasks: 1, tasksByStatus: { pending: 1 } } } });
        if (u.includes("dueDateTo=")) return jsonRes({ success: true, data: [] });
        if (u.includes("tasks?")) {
          if (co === "comp-b") return jsonRes({ success: false, error: "forbidden" }, 403);
          return jsonRes({ success: true, data: [makeTask({ id: "ta-1", title: "مهمة أ متاحة" })], pagination: { total: 1, totalPages: 1 } });
        }
        return jsonRes({ success: true, data: [] });
      }),
    );

    const { unmount } = render(
      <MemoryRouter initialEntries={["/tasks"]}>
        <TasksPage />
      </MemoryRouter>,
    );

    const table1 = await screen.findByRole("table");
    expect(within(table1).getByText("مهمة أ متاحة")).toBeDefined();
    expect(screen.queryByRole("alert")).toBeNull();
    unmount();

    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        const u = String(url);
        const co = getCompanyHeader(init);
        if (u.includes("tasks/dashboard-stats")) return jsonRes({ success: true, data: { tasks: { totalTasks: 1, tasksByStatus: { pending: 1 } } } });
        if (u.includes("dueDateTo=")) return jsonRes({ success: true, data: [] });
        if (u.includes("tasks?")) {
          if (co === "comp-b") return jsonRes({ success: false, error: "server error" }, 500);
          return jsonRes({ success: true, data: [makeTask({ id: "ta-1", title: "مهمة أ فقط" })], pagination: { total: 1, totalPages: 1 } });
        }
        return jsonRes({ success: true, data: [] });
      }),
    );

    render(
      <MemoryRouter initialEntries={["/tasks"]}>
        <TasksPage />
      </MemoryRouter>,
    );

    const table2 = await screen.findByRole("table");
    expect(within(table2).getByText("مهمة أ فقط")).toBeDefined();
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("تعذر التحميل من: شركة ب");
  });

  it("hides delete for a task of a company where the user is AGENT and did not create it", async () => {
    currentUser = twoCompanyUser("OWNER", "AGENT");
    seedFlatSettings();

    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        const u = String(url);
        const co = getCompanyHeader(init);
        if (u.includes("tasks/dashboard-stats")) return jsonRes({ success: true, data: { tasks: { totalTasks: 1, tasksByStatus: { pending: 1 } } } });
        if (u.includes("dueDateTo=")) return jsonRes({ success: true, data: [] });
        if (u.includes("tasks?")) {
          const data =
            co === "comp-a"
              ? [makeTask({ id: "ta-1", title: "مهمة شركة أ", createdBy: "other-user" })]
              : [makeTask({ id: "tb-1", title: "مهمة شركة ب", createdBy: "other-user" })];
          return jsonRes({ success: true, data, pagination: { total: 1, totalPages: 1 } });
        }
        return jsonRes({ success: true, data: [] });
      }),
    );

    render(
      <MemoryRouter initialEntries={["/tasks"]}>
        <TasksPage />
      </MemoryRouter>,
    );

    const table = await screen.findByRole("table");
    const taskATitle = within(table).getByText("مهمة شركة أ");
    const taskBTitle = within(table).getByText("مهمة شركة ب");

    const rowA = taskATitle.closest("tr")!;
    const rowB = taskBTitle.closest("tr")!;
    expect(within(rowA).getByTitle("حذف المهمة")).toBeDefined();
    expect(within(rowB).queryByTitle("حذف المهمة")).toBeNull();

    // Open TaskDetailsModal for B's task and verify delete button is absent.
    fireEvent.click(within(rowB).getByTitle("عرض التفاصيل"));
    expect(await screen.findByText("تحكم مباشر")).toBeDefined();
    expect(screen.queryByRole("button", { name: "حذف المهمة" })).toBeNull();
  });

  it("sends no X-Company-Id and hides company selector for a single-company user", async () => {
    currentUser = singleCompanyUser();
    seedFlatSettings();
    const seenHeaders: Array<string | undefined> = [];

    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        seenHeaders.push(getCompanyHeader(init));
        const u = String(url);
        if (u.includes("tasks/dashboard-stats")) return jsonRes({ success: true, data: { tasks: { totalTasks: 1, tasksByStatus: { pending: 1 } } } });
        if (u.includes("dueDateTo=")) return jsonRes({ success: true, data: [] });
        if (u.includes("tasks?")) {
          return jsonRes({
            success: true,
            data: [makeTask({ id: "t1", title: "مهمة واحدة" })],
            pagination: { total: 1, totalPages: 1 },
          });
        }
        return jsonRes({ success: true, data: [] });
      }),
    );

    render(
      <MemoryRouter initialEntries={["/tasks"]}>
        <TasksPage />
      </MemoryRouter>,
    );

    const table = await screen.findByRole("table");
    expect(within(table).getByText("مهمة واحدة")).toBeDefined();
    expect(seenHeaders.length).toBeGreaterThan(0);
    expect(seenHeaders.every((h) => h === undefined)).toBe(true);
    expect(screen.queryByLabelText("الشركة")).toBeNull();
    expect(lastAnyCompany).toBe(false);
  });
});
