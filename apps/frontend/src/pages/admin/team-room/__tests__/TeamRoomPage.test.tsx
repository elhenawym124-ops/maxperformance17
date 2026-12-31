// @vitest-environment jsdom
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TeamRoomPage from "../TeamRoomPage";
import { TeamRoomTelemetryPanel } from "../TeamRoomTelemetryPanel";
import type { TeamStreamEvent } from "../types";

const mockApi = vi.hoisted(() => ({
  fetchActiveTeamAgents: vi.fn(),
  listTeamRooms: vi.fn(),
  getTeamRoom: vi.fn(),
  renameTeamRoom: vi.fn(),
  deleteTeamRoom: vi.fn(),
  stopTeamRun: vi.fn(),
  cancelPlannedTeamRun: vi.fn(),
  decideTeamDraft: vi.fn(),
  streamTeamOrchestration: vi.fn(),
  reconnectTeamRunStream: vi.fn(),
  lookupTeamMentions: vi.fn(),
  fetchTeamOrgMap: vi.fn(),
  fetchTeamTelemetry: vi.fn(),
  listTeamSchedules: vi.fn(),
  createTeamSchedule: vi.fn(),
  updateTeamSchedule: vi.fn(),
  deleteTeamSchedule: vi.fn(),
  runTeamScheduleNow: vi.fn(),
}));

vi.mock("../teamRoomApi", () => mockApi);
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const AGENTS = [
  { id: "inv", name: "خبير المخزون", role: "INVENTORY", status: "ACTIVE" },
  { id: "ads", name: "عباس الميديا باير", role: "MEDIA_BUYER", status: "ACTIVE" },
];

describe("TeamRoomPage (Web Platform)", () => {
  it("runs a multi-agent goal, displays live waves, executive synthesis, conflicts, and approves/rejects drafts with Arabic details", async () => {
    mockApi.fetchActiveTeamAgents.mockResolvedValue(AGENTS);
    mockApi.listTeamRooms.mockResolvedValue([]);
    mockApi.decideTeamDraft.mockResolvedValue({ status: "approved", note: "تم التنفيذ" });
    mockApi.streamTeamOrchestration.mockImplementation(
      async (_payload: unknown, onEvent: (e: TeamStreamEvent) => void) => {
        onEvent({ type: "room_created", roomId: "room_1", runId: "run_1", bundleId: "run_1", title: "عرض نهاية الأسبوع" });
        onEvent({
          type: "plan_updated",
          bundleId: "run_1",
          runId: "run_1",
          rationale: "المخزون أولاً ثم الإعلان",
          plan: [
            { id: "analyze", title: "تحليل", status: "done" },
            { id: "agent_inv", agentId: "inv", agentName: "خبير المخزون", role: "INVENTORY", title: "فحص الراكد", subtask: "افحص المخزون", wave: 1, status: "done" },
            { id: "agent_ads", agentId: "ads", agentName: "عباس الميديا باير", role: "MEDIA_BUYER", title: "حملة", subtask: "جهّز الحملة", wave: 2, dependsOn: ["inv"], status: "done" },
            { id: "synthesize", title: "تجميع", status: "done" },
          ],
        });
        onEvent({
          type: "agent_step_result",
          bundleId: "run_1",
          runId: "run_1",
          agentId: "inv",
          agentName: "خبير المخزون",
          role: "INVENTORY",
          summary: "كوتشي Dash متاح 40 قطعة.",
          toolsUsed: ["inventory_check"],
        });
        onEvent({
          type: "synthesis_result",
          bundleId: "run_1",
          runId: "run_1",
          summary: "خطة القرار الموحّدة: خصم 15% على كوتشي Dash مع حملة 3 أيام.",
          conflicts: ["المخزون يكفي 3 أيام فقط وليس أسبوعًا"],
          nextSteps: ["اعتماد مسودة الخصم"],
        });
        onEvent({
          type: "approval_bundle_created",
          bundleId: "run_1",
          runId: "run_1",
          drafts: [
            {
              id: "draft_1",
              tool: "discount_create",
              action_type: "discount_create",
              action_args: { product_name: "كوتشي Dash", discount_value: 15 },
              agentId: "ads",
              agentName: "عباس الميديا باير",
              status: "pending",
            },
          ],
        });
        onEvent({
          type: "team_finished",
          bundleId: "run_1",
          runId: "run_1",
          summaries: [
            { agentId: "inv", agentName: "خبير المخزون", role: "INVENTORY", summary: "كوتشي Dash متاح 40 قطعة." },
          ],
          synthesis: "خطة القرار الموحّدة: خصم 15% على كوتشي Dash مع حملة 3 أيام.",
          conflicts: ["المخزون يكفي 3 أيام فقط وليس أسبوعًا"],
          nextSteps: ["اعتماد مسودة الخصم"],
          drafts: [
            {
              id: "draft_1",
              tool: "discount_create",
              action_type: "discount_create",
              action_args: { product_name: "كوتشي Dash", discount_value: 15 },
              agentId: "ads",
              agentName: "عباس الميديا باير",
              status: "pending",
            },
          ],
          stopped: false,
        });
      },
    );

    render(
      <MemoryRouter initialEntries={["/admin/team-room"]}>
        <TeamRoomPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText("خبير المخزون")).toBeTruthy());

    const textarea = screen.getByPlaceholderText(/اكتب هدفًا تجاريًا مركّبًا/);
    fireEvent.change(textarea, { target: { value: "جهّز عرض للأصناف الراكدة" } });
    fireEvent.click(screen.getByRole("button", { name: /توجيه الفريق/ }));

    await waitFor(() => expect(screen.getByText(/خطة القرار الموحّدة/)).toBeTruthy());
    expect(screen.getByText(/المخزون يكفي 3 أيام فقط/)).toBeTruthy();
    expect(screen.getByText(/حزمة اعتمادات الخطة/)).toBeTruthy();
    expect(screen.getAllByText(/كوتشي Dash/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "اعتماد" }));
    await waitFor(() => expect(mockApi.decideTeamDraft).toHaveBeenCalledWith("run_1", expect.objectContaining({ id: "draft_1" }), true));
    await waitFor(() => expect(screen.getByText("تم الاعتماد")).toBeTruthy());
  });

  it("supports Plan Review mode: pauses for edits, then launches approvedPlan", async () => {
    mockApi.fetchActiveTeamAgents.mockResolvedValue(AGENTS);
    mockApi.listTeamRooms.mockResolvedValue([]);

    let callNum = 0;
    mockApi.streamTeamOrchestration.mockImplementation(
      async (payload: any, onEvent: (e: TeamStreamEvent) => void) => {
        callNum += 1;
        if (callNum === 1) {
          expect(payload.mode).toBe("plan");
          onEvent({ type: "room_created", roomId: "room_2", runId: "run_2", bundleId: "run_2", title: "خطة صيف" });
          onEvent({
            type: "plan_ready",
            bundleId: "run_2",
            runId: "run_2",
            roomId: "room_2",
            rationale: "تقسيم مقترح",
            plan: [
              { id: "analyze", title: "تحليل", status: "done" },
              { id: "agent_inv", agentId: "inv", agentName: "خبير المخزون", title: "فحص", subtask: "افحص كل الأصناف", wave: 1, status: "pending" },
              { id: "synthesize", title: "تجميع", status: "pending" },
            ],
            tasks: [],
          });
        } else {
          expect(payload.resumeRunId).toBe("run_2");
          expect(payload.approvedPlan[0].subtask).toBe("افحص الصيفي فقط");
          onEvent({
            type: "team_finished",
            bundleId: "run_2",
            runId: "run_2",
            summaries: [{ agentId: "inv", agentName: "خبير المخزون", summary: "تم فحص الصيفي." }],
            synthesis: "الخلاصة الصيفية جاهزة",
            drafts: [],
            stopped: false,
          });
        }
      },
    );

    render(
      <MemoryRouter initialEntries={["/admin/team-room"]}>
        <TeamRoomPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText("خبير المخزون")).toBeTruthy());
    fireEvent.click(screen.getByLabelText(/مراجعة الخطة قبل التنفيذ/));
    fireEvent.change(screen.getByPlaceholderText(/اكتب هدفًا تجاريًا مركّبًا/), { target: { value: "خطة صيف" } });
    fireEvent.click(screen.getByRole("button", { name: /تجهيز الخطة/ }));

    await waitFor(() => expect(screen.getByText("راجع وعدّل خطة الفريق قبل التنفيذ")).toBeTruthy());
    const subtaskBox = screen.getByDisplayValue("افحص كل الأصناف");
    fireEvent.change(subtaskBox, { target: { value: "افحص الصيفي فقط" } });
    fireEvent.click(screen.getByRole("button", { name: /اعتماد الخطة وبدء التنفيذ/ }));

    await waitFor(() => expect(screen.getByText("الخلاصة الصيفية جاهزة")).toBeTruthy());
  });

  it("v3: allows adding an agent and wiring dependencies in Plan Review with live wave updates", async () => {
    mockApi.fetchActiveTeamAgents.mockResolvedValue(AGENTS);
    mockApi.listTeamRooms.mockResolvedValue([]);

    let callNum = 0;
    mockApi.streamTeamOrchestration.mockImplementation(
      async (payload: any, onEvent: (e: TeamStreamEvent) => void) => {
        callNum += 1;
        if (callNum === 1) {
          onEvent({ type: "room_created", roomId: "room_3", runId: "run_3", bundleId: "run_3", title: "خطة موسعة" });
          onEvent({
            type: "plan_ready",
            bundleId: "run_3",
            runId: "run_3",
            roomId: "room_3",
            rationale: "مبدئي",
            plan: [
              { id: "analyze", title: "تحليل", status: "done" },
              { id: "agent_inv", agentId: "inv", agentName: "خبير المخزون", title: "فحص", subtask: "افحص المخزون", wave: 1, status: "pending" },
              { id: "synthesize", title: "تجميع", status: "pending" },
            ],
            tasks: [],
          });
        } else {
          expect(payload.approvedPlan).toHaveLength(2);
          const adsStep = payload.approvedPlan.find((s: any) => s.agentId === "ads");
          expect(adsStep.dependsOn).toEqual(["inv"]);
          expect(adsStep.wave).toBe(2);
          onEvent({ type: "synthesis_delta", bundleId: "run_3", runId: "run_3", delta: "ملخص متدفق..." });
          onEvent({
            type: "team_finished",
            bundleId: "run_3",
            runId: "run_3",
            summaries: [],
            synthesis: "اكتملت الخطة المعدّلة بموجتين",
            drafts: [],
            stopped: false,
          });
        }
      },
    );

    render(
      <MemoryRouter initialEntries={["/admin/team-room"]}>
        <TeamRoomPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText("خبير المخزون")).toBeTruthy());
    fireEvent.click(screen.getByLabelText(/مراجعة الخطة قبل التنفيذ/));
    fireEvent.change(screen.getByPlaceholderText(/اكتب هدفًا تجاريًا مركّبًا/), { target: { value: "خطة موسعة" } });
    fireEvent.click(screen.getByRole("button", { name: /تجهيز الخطة/ }));

    await waitFor(() => expect(screen.getByLabelText("إضافة وكيل للخطة")).toBeTruthy());
    fireEvent.change(screen.getByLabelText("إضافة وكيل للخطة"), { target: { value: "ads" } });
    fireEvent.click(screen.getByRole("button", { name: /إضافة للخطة/ }));

    // Wire ads to depend on inv (moving ads to Wave 2 dynamically)
    const planSection = screen.getByLabelText("خطة عمل الفريق");
    fireEvent.click(within(planSection).getByRole("button", { name: "خبير المخزون" }));
    await waitFor(() => expect(screen.getByText("الموجة 2")).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: /اعتماد الخطة وبدء التنفيذ \(2\)/ }));
    await waitFor(() => expect(screen.getByText("اكتملت الخطة المعدّلة بموجتين")).toBeTruthy());
  });

  it("v4: renders telemetry, wave decisions, Blackboard, mutually-exclusive conflicting drafts, and mid-run checkpoint resume", async () => {
    mockApi.fetchActiveTeamAgents.mockResolvedValue(AGENTS);
    mockApi.listTeamRooms.mockResolvedValue([]);
    mockApi.decideTeamDraft.mockResolvedValue({ status: "approved", note: "معتمد" });

    let callNum = 0;
    mockApi.streamTeamOrchestration.mockImplementation(
      async (payload: any, onEvent: (e: TeamStreamEvent) => void) => {
        callNum += 1;
        if (callNum === 1) {
          expect(payload.effort).toBe("deep");
          expect(payload.pauseForApprovals).toBe(true);
          onEvent({ type: "room_created", roomId: "room_v4", runId: "run_v4", bundleId: "run_v4", title: "جولة v4", traceId: "tr_team_abcd1234" });
          onEvent({
            type: "budget_updated",
            bundleId: "run_v4",
            runId: "run_v4",
            telemetry: {
              traceId: "tr_team_abcd1234",
              effort: "deep",
              budgetTokens: 120000,
              totalTokens: 2400,
              estimatedCostUsd: 0.0012,
            },
          });
          onEvent({
            type: "blackboard_updated",
            bundleId: "run_v4",
            runId: "run_v4",
            blackboard: {
              version: 1,
              signals: { zeroStockDetected: true, blockers: ["SKU-900 نفد"] },
              entities: ["SKU-900"],
              entries: [{ agentId: "inv", agentName: "خبير المخزون", wave: 1, metrics: { "الكمية": "0" } }],
            },
          });
          onEvent({
            type: "wave_decision",
            bundleId: "run_v4",
            runId: "run_v4",
            action: "adjust",
            reason: "تم تعديل مهمة الموجة الثانية للتركيز على البدائل.",
          });
          onEvent({
            type: "checkpoint_paused",
            bundleId: "run_v4",
            runId: "run_v4",
            roomId: "room_v4",
            pendingDraftCount: 2,
            remainingTasksCount: 1,
            plan: [
              { id: "analyze", title: "تحليل", status: "done" },
              { id: "agent_inv", agentId: "inv", agentName: "خبير المخزون", title: "فحص", wave: 1, status: "done" },
              { id: "agent_ads", agentId: "ads", agentName: "عباس الميديا باير", title: "إعلان", wave: 2, status: "pending" },
              { id: "synthesize", title: "تجميع", status: "pending" },
            ],
            drafts: [
              {
                id: "d_15",
                tool: "discount_create",
                action_type: "discount_create",
                action_args: { product_name: "كوتشي X", discount_value: 15 },
                agentId: "inv",
                agentName: "خبير المخزون",
                status: "pending",
                conflictGroupId: "cg_1",
                conflictWarning: "تعارض",
              },
              {
                id: "d_25",
                tool: "discount_create",
                action_type: "discount_create",
                action_args: { product_name: "كوتشي X", discount_value: 25 },
                agentId: "ads",
                agentName: "عباس الميديا باير",
                status: "pending",
                conflictGroupId: "cg_1",
                conflictWarning: "تعارض",
              },
            ],
          });
        } else {
          expect(payload.resumeCheckpointRunId).toBe("run_v4");
          onEvent({
            type: "team_finished",
            bundleId: "run_v4",
            runId: "run_v4",
            summaries: [],
            synthesis: "اكتملت الموجة الثانية بنجاح بعد الاعتماد.",
            drafts: [],
            stopped: false,
          });
        }
      },
    );

    render(
      <MemoryRouter initialEntries={["/admin/team-room"]}>
        <TeamRoomPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText("خبير المخزون")).toBeTruthy());

    // Select deep effort and enable pause between waves
    fireEvent.click(screen.getByRole("button", { name: "عميق" }));
    fireEvent.click(screen.getByLabelText(/إيقاف للاعتماد بين الموجات/));
    fireEvent.change(screen.getByPlaceholderText(/اكتب هدفًا تجاريًا مركّبًا/), { target: { value: "خطة متقدمة" } });
    fireEvent.click(screen.getByRole("button", { name: /توجيه الفريق/ }));

    // Telemetry, wave decision, checkpoint banner, and mutually-exclusive radio conflict drafts
    await waitFor(() => expect(screen.getByText(/2,400 \/ 120,000/)).toBeTruthy());
    expect(screen.getByText(/tr_team_abcd1234/)).toBeTruthy();
    expect(screen.getByText(/تم تعديل مهمة الموجة الثانية/)).toBeTruthy();
    expect(screen.getByText(/توقّف التنفيذ مؤقتًا لاعتماد مسودات الموجة الحالية/)).toBeTruthy();

    // Conflicting drafts render as mutually exclusive toggleable checkboxes -> only 1 selected by default
    const approvalSection = screen.getByLabelText("حزمة اعتمادات الخطة");
    const checkboxes = within(approvalSection).getAllByRole("checkbox");
    expect(checkboxes).toHaveLength(2);
    expect((checkboxes[0] as HTMLInputElement).checked).toBe(true);
    expect((checkboxes[1] as HTMLInputElement).checked).toBe(false);
    expect(screen.getByRole("button", { name: /اعتماد الحزمة المحددة \(1\)/ })).toBeTruthy();
    expect(within(approvalSection).getAllByText("تعارض").length).toBeGreaterThan(0);

    // Switching checkbox deselects sibling automatically
    fireEvent.click(checkboxes[1]);
    expect((checkboxes[0] as HTMLInputElement).checked).toBe(false);
    expect((checkboxes[1] as HTMLInputElement).checked).toBe(true);

    // Clicking the selected conflicting checkbox again deselects it cleanly (0 selected)
    fireEvent.click(checkboxes[1]);
    expect((checkboxes[0] as HTMLInputElement).checked).toBe(false);
    expect((checkboxes[1] as HTMLInputElement).checked).toBe(false);
    expect(screen.getByRole("button", { name: /اعتماد الحزمة المحددة \(0\)/ })).toBeTruthy();

    // Open Shared Blackboard panel and verify structured SKU entity & blockers
    fireEvent.click(screen.getByRole("button", { name: /البيانات المشتركة \(Blackboard\)/ }));
    await waitFor(() => expect(screen.getByText("SKU-900")).toBeTruthy());
    expect(screen.getByText("SKU-900 نفد")).toBeTruthy();

    // Resume checkpoint
    fireEvent.click(screen.getByRole("button", { name: /استكمال الموجات المتبقية/ }));
    await waitFor(() => expect(screen.getByText("اكتملت الموجة الثانية بنجاح بعد الاعتماد.")).toBeTruthy());
  });

  it("H7 regression: isolates lastEventId per runId so switching rooms never poisons Run B reconnect", async () => {
    mockApi.fetchActiveTeamAgents.mockResolvedValue(AGENTS);
    mockApi.listTeamRooms.mockResolvedValue([
      {
        id: "room_b",
        title: "غرفة ب الجارية",
        selectedAgentIds: [],
        runCount: 1,
        pendingDraftsCount: 0,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ]);
    mockApi.streamTeamOrchestration.mockImplementation(
      async (_payload: unknown, onEvent: (e: TeamStreamEvent) => void) => {
        onEvent({ type: "room_created", roomId: "room_a", runId: "run_a", bundleId: "run_a", title: "غرفة أ", eventId: 40 });
        onEvent({
          type: "team_finished",
          bundleId: "run_a",
          runId: "run_a",
          summaries: [],
          synthesis: "اكتملت غرفة أ",
          drafts: [],
          stopped: false,
          eventId: 50,
        });
      },
    );
    mockApi.getTeamRoom.mockResolvedValue({
      id: "room_b",
      title: "غرفة ب الجارية",
      selectedAgentIds: [],
      runs: [
        {
          id: "run_b",
          roomId: "room_b",
          goal: "هدف ب",
          mode: "execute",
          status: "running",
          plan: [],
          contributions: [],
          synthesis: "",
          conflicts: [],
          nextSteps: [],
          drafts: [],
          createdAt: new Date().toISOString(),
        },
      ],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    mockApi.reconnectTeamRunStream.mockImplementation(
      async (_runId: string, onEvent: (e: TeamStreamEvent) => void) => {
        onEvent({
          type: "team_finished",
          bundleId: "run_b",
          runId: "run_b",
          summaries: [],
          synthesis: "اكتملت غرفة ب بعد إعادة الاتصال",
          drafts: [],
          stopped: false,
          eventId: 3,
        });
      },
    );

    render(
      <MemoryRouter initialEntries={["/admin/team-room"]}>
        <TeamRoomPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText("غرفة ب الجارية")).toBeTruthy());
    fireEvent.change(screen.getByPlaceholderText(/اكتب هدفًا تجاريًا مركّبًا/), { target: { value: "هدف أ" } });
    fireEvent.click(screen.getByRole("button", { name: /توجيه الفريق/ }));
    await waitFor(() => expect(screen.getByText("اكتملت غرفة أ")).toBeTruthy());

    // Switch to Room B (running run_b) — reconnect MUST pass lastEventId = 0, never Run A's 50
    fireEvent.click(screen.getByText("غرفة ب الجارية"));
    await waitFor(() => expect(mockApi.reconnectTeamRunStream).toHaveBeenCalled());
    const reconnectArgs = mockApi.reconnectTeamRunStream.mock.calls[0];
    expect(reconnectArgs[0]).toBe("run_b");
    expect(reconnectArgs[4]).toBe(0);
    await waitFor(() => expect(screen.getByText("اكتملت غرفة ب بعد إعادة الاتصال")).toBeTruthy());
  });

  it("H8 & v4 localization regressions: shows live peer_verify activity, deduplicates replay wave_decision & verification contributions, and localizes v4 panels", async () => {
    mockApi.fetchActiveTeamAgents.mockResolvedValue(AGENTS);
    mockApi.listTeamRooms.mockResolvedValue([]);

    let emitEvent: ((e: TeamStreamEvent) => void) | null = null;
    let finishStreamPromise!: () => void;
    mockApi.streamTeamOrchestration.mockImplementation(
      (_payload: unknown, onEvent: (e: TeamStreamEvent) => void) => {
        emitEvent = onEvent;
        return new Promise<void>((resolve) => {
          finishStreamPromise = resolve;
        });
      },
    );

    render(
      <MemoryRouter initialEntries={["/admin/team-room"]}>
        <TeamRoomPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText("خبير المخزون")).toBeTruthy());
    fireEvent.change(screen.getByPlaceholderText(/اكتب هدفًا تجاريًا مركّبًا/), { target: { value: "تحقق من تعارض السعر" } });
    fireEvent.click(screen.getByRole("button", { name: /توجيه الفريق/ }));

    await waitFor(() => expect(emitEvent).toBeTruthy());

    // Wave 1 completes for agent "inv"
    emitEvent!({ type: "room_created", roomId: "room_pv", runId: "run_pv", bundleId: "run_pv", title: "جولة تحقق" });
    emitEvent!({
      type: "plan_updated",
      bundleId: "run_pv",
      runId: "run_pv",
      plan: [
        { id: "agent_inv", agentId: "inv", agentName: "خبير المخزون", title: "فحص", wave: 1, status: "done" },
      ],
    });
    emitEvent!({
      type: "agent_activity",
      bundleId: "run_pv",
      runId: "run_pv",
      agentId: "inv",
      agentName: "خبير المخزون",
      kind: "text_delta",
      delta: "نص الموجة الأولى المؤقت",
    });
    emitEvent!({
      type: "agent_step_result",
      bundleId: "run_pv",
      runId: "run_pv",
      agentId: "inv",
      agentName: "خبير المخزون",
      summary: "تقرير الموجة الأولى النهائي",
    });

    // Now peer_verify runs for the SAME agentId ("inv") while plan step is still "done"
    emitEvent!({
      type: "agent_activity",
      bundleId: "run_pv",
      runId: "run_pv",
      agentId: "inv",
      agentName: "خبير المخزون",
      kind: "text_delta",
      delta: "جاري التحقق المتبادل المباشر...",
    });

    // Live peer_verify card MUST be visible and MUST NOT contain stale Wave 1 live text
    const liveRegion = await screen.findByLabelText("النشاط الحي للوكلاء");
    expect(within(liveRegion).getByText(/جاري التحقق المتبادل المباشر/)).toBeTruthy();
    expect(within(liveRegion).queryByText(/نص الموجة الأولى المؤقت/)).toBeNull();

    // Emit duplicate wave_decision (with action="continue") and duplicate verification agent_step_result (replay)
    emitEvent!({
      type: "wave_decision",
      bundleId: "run_pv",
      runId: "run_pv",
      waveIndex: 1,
      action: "continue",
      reason: "تم التحقق واستكمال التنفيذ",
    });
    emitEvent!({
      type: "wave_decision",
      bundleId: "run_pv",
      runId: "run_pv",
      waveIndex: 1,
      action: "continue",
      reason: "تم التحقق واستكمال التنفيذ",
    });
    emitEvent!({
      type: "agent_step_result",
      bundleId: "run_pv",
      runId: "run_pv",
      agentId: "inv",
      agentName: "خبير المخزون",
      summary: "قرار التحقق من التعارض",
      isVerification: true,
    });
    emitEvent!({
      type: "agent_step_result",
      bundleId: "run_pv",
      runId: "run_pv",
      agentId: "inv",
      agentName: "خبير المخزون",
      summary: "قرار التحقق من التعارض",
      isVerification: true,
    });
    emitEvent!({
      type: "blackboard_updated",
      bundleId: "run_pv",
      runId: "run_pv",
      blackboard: {
        version: 2,
        signals: { blockers: ["المخزون منخفض جدًا"] },
        entities: ["SKU-101"],
        entries: [{ agentId: "inv", agentName: "خبير المخزون", wave: 1, keyFacts: ["متبقي 3 قطع فقط"] }],
        approvedDecisions: [{ draftId: "d_9", actionType: "discount_create", status: "approved" }],
      },
    });
    emitEvent!({
      type: "team_finished",
      bundleId: "run_pv",
      runId: "run_pv",
      summaries: [],
      synthesis: "اكتملت جولة التحقق",
      drafts: [],
      stopped: false,
    });
    finishStreamPromise();

    await waitFor(() => expect(screen.getByText("اكتملت جولة التحقق")).toBeTruthy());

    // Wave decision deduplicated & localized ("استكمال", never raw "continue")
    const waveSection = screen.getByLabelText("قرارات التخطيط التكيّفي");
    expect(within(waveSection).getAllByText("تم التحقق واستكمال التنفيذ")).toHaveLength(1);
    expect(within(waveSection).getByText("استكمال")).toBeTruthy();
    expect(within(waveSection).queryByText("continue")).toBeNull();

    // Verification contribution not duplicated AND Wave 1 contribution preserved (2 total contributions)
    expect(screen.getByText("مساهمات الوكلاء التفصيلية (2)")).toBeTruthy();

    // Blackboard panel localizes actionType & status and renders blockers + keyFacts
    fireEvent.click(screen.getByRole("button", { name: /البيانات المشتركة \(Blackboard\)/ }));
    await waitFor(() => expect(screen.getByText("متبقي 3 قطع فقط")).toBeTruthy());
    expect(screen.getByText("المخزون منخفض جدًا")).toBeTruthy();
    expect(screen.getByText(/إنشاء كوبون خصم.*تم الاعتماد/)).toBeTruthy();
    expect(screen.queryByText(/discount_create/)).toBeNull();
    expect(screen.queryByText(/\bapproved\b/)).toBeNull();
  });

  it("v4.1: supports Scheduled Team Runs tab (create, toggle, run-now) and Telemetry Dashboard KPIs", async () => {
    mockApi.fetchActiveTeamAgents.mockResolvedValue(AGENTS);
    mockApi.listTeamRooms.mockResolvedValue([]);
    mockApi.listTeamSchedules.mockResolvedValue([]);
    mockApi.createTeamSchedule.mockResolvedValue({
      id: "tsched_ui_1",
      companyId: "c1",
      title: "مراجعة الخميس",
      goal: "افحص الراكد كل خميس",
      cadence: "weekly",
      dayOfWeek: 4,
      timeOfDay: "09:00",
      agentIds: [],
      effort: "standard",
      peerReview: true,
      pauseForApprovals: false,
      enabled: true,
      nextRunAt: "2027-01-07T07:00:00.000Z",
    });
    mockApi.runTeamScheduleNow.mockResolvedValue({ started: true, roomId: "room_from_sched" });
    mockApi.getTeamRoom.mockResolvedValue({
      id: "room_from_sched",
      title: "⏱ مراجعة الخميس",
      selectedAgentIds: [],
      runs: [],
      createdAt: "2026-12-31T08:00:00Z",
      updatedAt: "2026-12-31T08:00:00Z",
    });

    render(
      <MemoryRouter initialEntries={["/admin/team-room"]}>
        <TeamRoomPage />
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByRole("button", { name: /الجولات المجدولة/ })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /الجولات المجدولة/ }));
    await waitFor(() => expect(screen.getByPlaceholderText(/هدف الجولة المجدولة/)).toBeTruthy());

    fireEvent.change(screen.getByPlaceholderText(/عنوان مختصر/), { target: { value: "مراجعة الخميس" } });
    fireEvent.change(screen.getByPlaceholderText(/هدف الجولة المجدولة/), { target: { value: "افحص الراكد كل خميس" } });
    fireEvent.click(screen.getByRole("button", { name: /إضافة جدولة/ }));

    await waitFor(() => expect(screen.getByText("مراجعة الخميس")).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /تشغيل الآن/ }));
    await waitFor(() => expect(mockApi.runTeamScheduleNow).toHaveBeenCalledWith("tsched_ui_1", null));

    // Telemetry panel test (Super Admin platform + company scope)
    cleanup();
    mockApi.fetchTeamTelemetry.mockResolvedValue({
      days: 30,
      scope: "all",
      totals: {
        totalRuns: 12,
        completed: 10,
        stopped: 1,
        failed: 1,
        awaitingApproval: 0,
        running: 0,
        totalTokens: 48200,
        promptTokens: 35000,
        completionTokens: 13200,
        estimatedCostUsd: 0.0185,
        avgTokensPerRun: 4017,
        budgetExceededCount: 1,
        totalDrafts: 8,
        pendingDrafts: 2,
        approvedDrafts: 5,
        rejectedDrafts: 1,
        verificationRounds: 3,
        replanCount: 4,
      },
      byEffort: { fast: 3, standard: 6, deep: 3 },
      byWaveAction: { halt_early: 2, adjust: 2, spawn_agent: 1, peer_verify: 3, checkpoint_pause: 1 },
      recentRuns: [
        {
          id: "run_tel_1",
          roomId: "room_tel_1",
          companyId: "c1",
          goal: "حملة الصيف الشاملة",
          status: "completed",
          traceId: "tr_team_tel9999",
          effort: "deep",
          totalTokens: 6400,
          budgetTokens: 120000,
          estimatedCostUsd: 0.0032,
          budgetExceeded: false,
          draftsCount: 2,
          waveDecisionsCount: 1,
          createdAt: "2026-12-31T08:00:00Z",
        },
      ],
    });

    render(<TeamRoomTelemetryPanel allowPlatformScope={true} companyIdOverride="c1" />);
    await waitFor(() => expect(screen.getByText("48,200")).toBeTruthy());
    expect(screen.getByText("$0.0185")).toBeTruthy();
    expect(screen.getByText("حملة الصيف الشاملة")).toBeTruthy();
    expect(screen.getByText("tr_team_tel9999")).toBeTruthy();
  });
});
