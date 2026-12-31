// @vitest-environment jsdom
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TeamRoomPage from "../TeamRoomPage";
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
});
