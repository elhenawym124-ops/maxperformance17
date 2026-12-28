import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { RegistrationsTrackingView } from "../RegistrationsTrackingView";
import type { UnifiedRegistrationsResponse } from "../types";

const sampleData: UnifiedRegistrationsResponse = {
  items: [
    {
      id: "dreq_1",
      rowKey: "DEMO_REQUEST:dreq_1",
      kind: "DEMO_REQUEST",
      studentName: "عمر خالد",
      guardianName: "خالد علي",
      phone: "01099887766",
      age: 11,
      programName: "طلب ديمو داي (قائمة انتظار)",
      programGroup: "طلب ديمو داي (قائمة انتظار)",
      locationType: "OFFLINE",
      branchName: "فرع المعادي",
      followUpStatus: "NEW",
      createdAt: "2026-12-26T08:00:00.000Z",
    },
    {
      id: "enr_1",
      rowKey: "ENROLLMENT:enr_1",
      kind: "ENROLLMENT",
      studentName: "يوسف كريم",
      guardianName: "كريم محمد",
      phone: "01033334444",
      age: 10,
      programName: "Winter Camp — فئة 9-11 سنة",
      programGroup: "Winter Camp — إجازة نصف السنة",
      subjectName: "Winter Camp — إجازة نصف السنة",
      packageName: "Winter Camp — فئة 9-11 سنة",
      locationType: "OFFLINE",
      branchName: "فرع المعادي",
      followUpStatus: "PHONE_CONFIRMED",
      amountPaid: 1500,
      finalAmount: 1500,
      createdAt: "2026-12-26T08:15:00.000Z",
    },
  ],
  totalFiltered: 2,
  counts: {
    total: 2,
    allRecords: 2,
    demoRequests: 1,
    demoBookings: 0,
    enrollments: 1,
    byStatus: { NEW: 1, PHONE_CONFIRMED: 1, ATTENDED: 0, NO_SHOW: 0, CANCELLED: 0 },
    upcomingDemoDaysCount: 0,
    assignedRequestsCount: 0,
  },
  programs: [
    { name: "طلب ديمو داي (قائمة انتظار)", kind: "DEMO_REQUEST", count: 1 },
    { name: "Winter Camp — إجازة نصف السنة", kind: "ENROLLMENT", count: 1 },
  ],
};

describe("RegistrationsTrackingView", () => {
  it("renders unified counts, filters Winter Camp enrollments, updates follow-up status, and triggers quick Demo Day creation", () => {
    const onUpdateFollowUp = jest.fn().mockResolvedValue(undefined);
    const onDeleteRequest = jest.fn().mockResolvedValue(undefined);
    const onCreateRequest = jest.fn().mockResolvedValue(undefined);
    const onQuickCreateDemoDay = jest.fn();

    render(
      <RegistrationsTrackingView
        data={sampleData}
        loading={false}
        demoDays={[]}
        branches={[{ id: "br_1", name: "فرع المعادي" }]}
        onUpdateFollowUp={onUpdateFollowUp}
        onPlaced={jest.fn()}
        onDeleteRequest={onDeleteRequest}
        onCreateRequest={onCreateRequest}
        onQuickCreateDemoDay={onQuickCreateDemoDay}
      />
    );

    expect(screen.getByText("عمر خالد")).toBeTruthy();
    expect(screen.getByText("يوسف كريم")).toBeTruthy();

    // Nothing converts the whole waiting list: only the ticked request goes to a new event
    expect(screen.queryByText(/تحويل \(/)).toBeNull();
    fireEvent.click(screen.getByLabelText("تحديد عمر خالد"));
    fireEvent.click(screen.getByText("فعالية جديدة ليهم"));
    expect(onQuickCreateDemoDay).toHaveBeenCalledWith(["dreq_1"]);

    // Deleting a request asks first
    fireEvent.click(screen.getByLabelText("حذف الطلب"));
    expect(onDeleteRequest).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "حذف" }));
    expect(onDeleteRequest).toHaveBeenCalledWith("dreq_1");

    // Updating inline follow-up status calls handler with exact kind/id/status
    const statusSelect = screen.getByLabelText("حالة متابعة عمر خالد") as HTMLSelectElement;
    fireEvent.change(statusSelect, { target: { value: "PHONE_CONFIRMED" } });
    expect(onUpdateFollowUp).toHaveBeenCalledWith("DEMO_REQUEST", "dreq_1", "PHONE_CONFIRMED");

    // Filtering by Winter Camp shows only the Winter Camp enrollment
    const programSelect = screen.getByLabelText("تصفية حسب البرنامج أو المعسكر") as HTMLSelectElement;
    fireEvent.change(programSelect, { target: { value: "Winter Camp — إجازة نصف السنة" } });
    expect(screen.getByText("يوسف كريم")).toBeTruthy();
    expect(screen.queryByText("عمر خالد")).toBeNull();
  });

  it("supports inline assignee updates", async () => {
    const onAssignAssignee = jest.fn().mockResolvedValue(undefined);

    render(
      <RegistrationsTrackingView
        data={sampleData}
        loading={false}
        demoDays={[]}
        branches={[{ id: "br_1", name: "فرع المعادي" }]}
        distributionData={{
          config: {
            enabled: false,
            strategy: "ROUND_ROBIN",
            assigneeUserIds: ["u_1"],
            branchAssignees: {},
            notifyAssignee: true,
            syncCustomerOwner: true,
          },
          staff: [
            { id: "u_1", name: "سارة محمود", role: "AGENT", activeLoad: 2 },
            { id: "u_2", name: "أحمد سالم", role: "AGENT", activeLoad: 0 },
          ],
          strategies: ["ROUND_ROBIN", "LEAST_LOAD", "BRANCH_ROUND_ROBIN"],
          unassignedCount: 1,
        }}
        onUpdateFollowUp={jest.fn().mockResolvedValue(undefined)}
        onPlaced={jest.fn()}
        onDeleteRequest={jest.fn().mockResolvedValue(undefined)}
        onCreateRequest={jest.fn().mockResolvedValue(undefined)}
        onAssignAssignee={onAssignAssignee}
        onQuickCreateDemoDay={jest.fn()}
      />
    );

    const assigneeSelect = screen.getByLabelText("مسؤول متابعة عمر خالد") as HTMLSelectElement;
    fireEvent.change(assigneeSelect, { target: { value: "u_2" } });
    expect(onAssignAssignee).toHaveBeenCalledWith("DEMO_REQUEST", "dreq_1", "u_2");
  });

  it("keeps finished and cancelled bookings out of the first tab, and a search still finds them", () => {
    const booking = (id: string, studentName: string, demoDayId: string, followUpStatus: "NEW" | "CANCELLED") => ({
      ...sampleData.items[0]!, id, rowKey: `DEMO_BOOKING:${id}`, kind: "DEMO_BOOKING" as const, studentName, demoDayId, followUpStatus,
    });
    const event = (id: string, days: number) => ({
      id, title: id, status: "SCHEDULED", durationMinutes: 60, scheduledAt: new Date(Date.now() + days * 864e5).toISOString(),
    });
    render(
      <RegistrationsTrackingView
        data={{ ...sampleData, items: [
          ...sampleData.items,
          booking("b1", "جاي", "next", "NEW"),
          booking("b2", "خلص", "past", "NEW"),
          booking("b3", "اعتذر", "next", "CANCELLED"),
        ] }}
        loading={false}
        demoDays={[event("next", 5), event("past", -5)] as any}
        branches={[]}
        onUpdateFollowUp={jest.fn()}
        onPlaced={jest.fn()}
        onDeleteRequest={jest.fn()}
        onCreateRequest={jest.fn()}
        onQuickCreateDemoDay={jest.fn()}
      />
    );
    expect(screen.getByText("جاي")).toBeTruthy();
    expect(screen.queryByText("خلص")).toBeNull();
    expect(screen.queryByText("اعتذر")).toBeNull();
    fireEvent.click(screen.getByText("خلصت"));
    expect(screen.getByText("خلص")).toBeTruthy();
    expect(screen.queryByText("جاي")).toBeNull();
    fireEvent.click(screen.getAllByText("الكل")[0]!);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "اعتذر" } });
    expect(screen.getByText("اعتذر")).toBeTruthy();
  });
});
