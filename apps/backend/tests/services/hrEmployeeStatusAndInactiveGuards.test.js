const mockPrisma = {
  user: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  userCompany: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    count: jest.fn(),
  },
  employee: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  browserPushSubscription: {
    updateMany: jest.fn(),
  },
  task: {
    findMany: jest.fn(),
    create: jest.fn(),
  },
  taskNotification: {
    create: jest.fn(),
  },
  taskActivity: {
    create: jest.fn(),
  },
  notification: {
    create: jest.fn(),
    createMany: jest.fn(),
  },
  department: {
    findMany: jest.fn(),
  },
  hRSettings: {
    findUnique: jest.fn(),
  },
  whatsAppNotificationSettings: {
    findUnique: jest.fn(),
  },
  customer: {
    findMany: jest.fn(),
    update: jest.fn(),
  },
};

jest.mock("../../services/sharedDatabase", () => ({
  getSharedPrismaClient: jest.fn(() => mockPrisma),
  executeWithRetry: jest.fn((fn) => fn()),
  safeQuery: jest.fn((fn) => fn()),
}));

jest.mock("../../services/socketService", () => ({
  sendToUser: jest.fn(),
  emitToCompany: jest.fn(),
}));

jest.mock("../../services/browserPushService", () => ({
  sendBrowserPushToUser: jest.fn().mockResolvedValue({ sent: 1 }),
}));

const mockWhatsAppSendNotification = jest.fn().mockResolvedValue({ success: true });
let actualWhatsAppSendNotification;

jest.mock("../../services/whatsapp/WhatsAppNotificationService", () => {
  const actual = jest.requireActual(
    "../../services/whatsapp/WhatsAppNotificationService"
  );
  actualWhatsAppSendNotification = actual.sendNotification;
  return {
    ...actual,
    sendNotification: (...args) => mockWhatsAppSendNotification(...args),
  };
});

const activeStaffFilter = require("../../utils/activeStaffFilter");
const employeeService = require("../../services/hr/employeeService");
const hrController = require("../../controller/hrController");
const taskNotificationService = require("../../services/taskNotificationService");
const recurringTaskService = require("../../services/recurringTaskService");
const taskEscalationService = require("../../services/taskEscalationService");
const hrNotificationService = require("../../services/hr/hrNotificationService");
const WhatsAppNotificationService = require("../../services/whatsapp/WhatsAppNotificationService");
const browserPushService = require("../../services/browserPushService");
const { processDueLeadFollowUps } = require("../../cron/leadFollowUpReminderCron");
const { processSlaEscalations } = require("../../cron/leadSlaEscalationCron");
const attendanceReports = require("../../services/hr/attendanceReports");

describe("esc_93a750ef69ad: employee status update & inactive staff guards", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockPrisma.user.findUnique.mockResolvedValue({ id: "u1", isActive: true, phone: "01000000000" });
    mockPrisma.user.findFirst.mockResolvedValue({ id: "u1", isActive: true });
    mockPrisma.user.findMany.mockResolvedValue([{ id: "u1", isActive: true }]);
    mockPrisma.userCompany.findFirst.mockResolvedValue({ isActive: true });
    mockPrisma.userCompany.findMany.mockResolvedValue([{ userId: "u1", isActive: true }]);
    mockPrisma.userCompany.count.mockResolvedValue(0);
    mockPrisma.employee.findFirst.mockResolvedValue({ id: "emp1", userId: "u1", status: "ACTIVE" });
    mockPrisma.employee.findMany.mockResolvedValue([]);
    mockPrisma.browserPushSubscription.updateMany.mockResolvedValue({ count: 1 });
  });

  test("activeStaffFilter blocks inactive user, inactive membership, and TERMINATED/RESIGNED/SUSPENDED/CANCELLED", async () => {
    expect(await activeStaffFilter.isUserActiveInCompany(mockPrisma, "c1", "u1")).toBe(true);

    mockPrisma.user.findUnique.mockResolvedValueOnce({ id: "u1", isActive: false });
    expect(await activeStaffFilter.isUserActiveInCompany(mockPrisma, "c1", "u1")).toBe(false);

    mockPrisma.userCompany.findFirst.mockResolvedValueOnce({ isActive: false });
    expect(await activeStaffFilter.isUserActiveInCompany(mockPrisma, "c1", "u1")).toBe(false);

    for (const status of ["TERMINATED", "RESIGNED", "SUSPENDED", "CANCELLED"]) {
      mockPrisma.employee.findFirst.mockResolvedValueOnce({ status });
      expect(await activeStaffFilter.isUserActiveInCompany(mockPrisma, "c1", "u1")).toBe(false);
    }

    mockPrisma.user.findMany.mockResolvedValueOnce([
      { id: "u_ok", isActive: true },
      { id: "u_dead", isActive: false },
      { id: "u_term", isActive: true },
    ]);
    mockPrisma.userCompany.findMany.mockResolvedValueOnce([]);
    mockPrisma.employee.findMany.mockResolvedValueOnce([
      { userId: "u_term", status: "TERMINATED" },
    ]);
    const activeSet = await activeStaffFilter.filterActiveUsersInCompany(mockPrisma, "c1", [
      "u_ok",
      "u_dead",
      "u_term",
    ]);
    expect([...activeSet]).toEqual(["u_ok"]);
  });

  test("terminateEmployee resolves targetUserId from Employee.id, deactivates user/membership, and cleans push", async () => {
    mockPrisma.employee.findFirst.mockResolvedValue({
      id: "emp_row_8",
      userId: "user_row_8",
      status: "ACTIVE",
    });
    mockPrisma.userCompany.count.mockResolvedValue(0);
    jest.spyOn(employeeService, "getEmployeeById").mockResolvedValue({
      id: "emp_row_8",
      userId: "user_row_8",
      status: "TERMINATED",
    });

    const res = await employeeService.terminateEmployee("c1", "emp_row_8", {
      reason: "ترك العمل",
    });

    expect(res.status).toBe("TERMINATED");
    expect(mockPrisma.employee.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "emp_row_8" },
        data: expect.objectContaining({ status: "TERMINATED", terminationReason: "ترك العمل" }),
      })
    );
    expect(mockPrisma.userCompany.updateMany).toHaveBeenCalledWith({
      where: { userId: "user_row_8", companyId: "c1" },
      data: { isActive: false, isDefault: false },
    });
    expect(mockPrisma.user.update).toHaveBeenCalledWith({
      where: { id: "user_row_8" },
      data: expect.objectContaining({ isActive: false }),
    });
    expect(mockPrisma.browserPushSubscription.updateMany).toHaveBeenCalledWith({
      where: { companyId: "c1", userId: "user_row_8", isActive: true },
      data: { isActive: false },
    });
  });

  test("updateEmployeeStatus handles SUSPENDED and preserves global user when active in another company", async () => {
    mockPrisma.employee.findFirst.mockResolvedValue({
      id: "emp_row_12",
      userId: "user_row_12",
      status: "ACTIVE",
    });
    mockPrisma.userCompany.count.mockResolvedValue(1);
    jest.spyOn(employeeService, "getEmployeeById").mockResolvedValue({
      id: "emp_row_12",
      status: "SUSPENDED",
    });

    await employeeService.updateEmployeeStatus("c1", "emp_row_12", {
      status: "SUSPENDED",
      reason: "إيقاف مؤقت",
    });

    expect(mockPrisma.employee.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "emp_row_12" },
        data: expect.objectContaining({ status: "SUSPENDED" }),
      })
    );
    expect(mockPrisma.userCompany.updateMany).toHaveBeenCalledWith({
      where: { userId: "user_row_12", companyId: "c1" },
      data: { isActive: false },
    });
    expect(mockPrisma.user.update).not.toHaveBeenCalled();
    expect(mockPrisma.browserPushSubscription.updateMany).toHaveBeenCalled();
  });

  test("hrController.updateEmployeeStatus delegates to employeeService and returns JSON", async () => {
    const spy = jest
      .spyOn(employeeService, "updateEmployeeStatus")
      .mockResolvedValue({ id: "emp_1", status: "TERMINATED" });
    const req = { user: { companyId: "c1" }, params: { id: "emp_1" }, body: { status: "TERMINATED" } };
    const res = { json: jest.fn(), status: jest.fn().mockReturnThis() };

    await hrController.updateEmployeeStatus(req, res);

    expect(spy).toHaveBeenCalledWith("c1", "emp_1", { status: "TERMINATED" });
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      employee: { id: "emp_1", status: "TERMINATED" },
    });
  });

  test("taskNotificationService.notify suppresses notifications, WhatsApp, and push for inactive users", async () => {
    mockPrisma.employee.findFirst.mockResolvedValueOnce({ status: "TERMINATED" });

    const out = await taskNotificationService.notify({
      companyId: "c1",
      taskId: "t1",
      userId: "u1",
      type: "deadline_approaching",
      title: "تذكير",
      message: "مهمة يومية",
      whatsappData: { templateName: "TASK_OVERDUE" },
    });

    expect(out).toBeNull();
    expect(mockPrisma.taskNotification.create).not.toHaveBeenCalled();
    expect(mockWhatsAppSendNotification).not.toHaveBeenCalled();
    expect(browserPushService.sendBrowserPushToUser).not.toHaveBeenCalled();
  });

  test("recurringTaskService.handleTaskCompletion skips spawning next daily task when assignee is inactive", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce({ id: "u_left", isActive: false });

    const res = await recurringTaskService.handleTaskCompletion({
      id: "task_1",
      companyId: "c1",
      title: "مهمة يومية",
      assignedTo: "u_left",
      isRecurring: true,
      recurringRule: JSON.stringify({ enabled: true, frequency: "daily", interval: 1 }),
    });

    expect(res).toBeNull();
    expect(mockPrisma.task.create).not.toHaveBeenCalled();
  });

  test("taskEscalationService.resolveRecipients drops inactive assignee from L1 escalation", async () => {
    mockPrisma.user.findUnique.mockResolvedValueOnce({ id: "u_left", isActive: false });
    mockPrisma.user.findMany.mockResolvedValueOnce([{ id: "owner_1", role: "OWNER" }]);

    const recipients = await taskEscalationService.resolveRecipients(
      { companyId: "c1", assignedTo: "u_left", createdBy: "u1" },
      { notifyManager: true, notifyOwner: true },
      mockPrisma
    );

    expect(recipients.l1UserId).toBeNull();
    expect(recipients.l3UserId).toBe("owner_1");
  });

  test("hrNotificationService.buildRecipientIds excludes terminated/suspended employees", async () => {
    mockPrisma.userCompany.findMany.mockResolvedValue([]);
    mockPrisma.user.findMany
      .mockResolvedValueOnce([]) // getHrRecipientIds
      .mockResolvedValueOnce([{ id: "u_active" }, { id: "u_left" }]) // existingUsers
      .mockResolvedValueOnce([
        { id: "u_active", isActive: true },
        { id: "u_left", isActive: true },
      ]); // filterActiveUsersInCompany
    mockPrisma.employee.findMany.mockResolvedValueOnce([
      { userId: "u_left", status: "TERMINATED" },
    ]);

    const ids = await hrNotificationService.buildRecipientIds(
      { companyId: "c1", directUserIds: ["u_active", "u_left"] },
      mockPrisma
    );

    expect(ids).toEqual(["u_active"]);
  });

  test("WhatsAppNotificationService.sendNotification blocks EMPLOYEE alerts for terminated staff except RESIGNATION_STATUS_UPDATE", async () => {
    mockPrisma.employee.findFirst.mockResolvedValueOnce({
      id: "emp_8",
      userId: "u_8",
      status: "TERMINATED",
    });

    const blocked = await actualWhatsAppSendNotification({
      companyId: "c1",
      recipientPhone: "01000000000",
      recipientName: "mokh",
      recipientType: "EMPLOYEE",
      category: "HR",
      eventType: "ATTENDANCE_REMINDER",
      employeeId: "emp_8",
    });

    expect(blocked).toEqual({ success: false, reason: "inactive_employee" });
  });

  test("leadFollowUpReminderCron & leadSlaEscalationCron fall back to active admins when assignedToId is inactive", async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ id: "u_left", isActive: false });
    mockPrisma.userCompany.findMany.mockResolvedValue([{ userId: "admin_1" }]);
    mockPrisma.customer.findMany.mockResolvedValue([
      {
        id: "lead_1",
        companyId: "c1",
        assignedToId: "u_left",
        firstName: "عميل",
        lastName: "1",
        nextFollowUpDate: new Date("2026-12-30T10:00:00Z"),
        createdAt: new Date("2026-12-30T10:00:00Z"),
      },
    ]);
    mockPrisma.customer.update.mockResolvedValue({});
    mockPrisma.notification.createMany.mockResolvedValue({ count: 1 });

    await processDueLeadFollowUps();
    expect(mockPrisma.notification.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ userId: "admin_1" })],
    });

    jest.clearAllMocks();
    mockPrisma.user.findUnique.mockResolvedValue({ id: "u_left", isActive: false });
    mockPrisma.userCompany.findMany.mockResolvedValue([{ userId: "admin_1" }]);
    mockPrisma.customer.findMany.mockResolvedValue([
      {
        id: "lead_2",
        companyId: "c1",
        assignedToId: "u_left",
        firstName: "عميل",
        lastName: "2",
        createdAt: new Date("2026-12-31T08:00:00Z"),
      },
    ]);
    mockPrisma.customer.update.mockResolvedValue({});
    mockPrisma.notification.createMany.mockResolvedValue({ count: 1 });

    await processSlaEscalations();
    expect(mockPrisma.notification.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ userId: "admin_1" })],
    });
  });

  test("attendanceReports.loadMonth stops counting absences for SUSPENDED employees", async () => {
    const db = {
      hRSettings: {
        findUnique: async () => ({ workDays: "[0,1,2,3,4,6]", publicHolidays: "[]" }),
      },
      employee: {
        findMany: async () => [
          {
            userId: "u_susp",
            employeeNumber: "EMP00008",
            hireDate: new Date("2026-01-01T00:00:00Z"),
            status: "SUSPENDED",
            terminationDate: null,
          },
        ],
      },
      user: {
        findMany: async () => [
          {
            id: "u_susp",
            firstName: "mokh",
            lastName: "mokh",
            employeeNumber: "EMP00008",
            hireDate: new Date("2026-01-01T00:00:00Z"),
            isActive: false,
            departmentRelation: null,
            positionRelation: null,
            userCompanies: [{ isActive: false }],
          },
        ],
      },
      attendance: { findMany: async () => [] },
      leaveRequest: { findMany: async () => [] },
    };

    const res = await attendanceReports.loadMonth(db, {
      companyId: "c1",
      year: 2026,
      month: 12,
      timezone: "Africa/Cairo",
    });

    expect(res.employees).toEqual([]);
  });
});
