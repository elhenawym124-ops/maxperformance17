// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { EducationDemoDayLeadModal } from "../components/EducationDemoDayLeadModal";
import type { InboxConversation } from "@/types/inbox.types";
import type { DemoDayEvent } from "@/pages/admin/education-demo-day/types";

const mockFetchDemoDays = vi.fn();
const mockRegisterAttendee = vi.fn();
const mockCreateDemoDayRequest = vi.fn();
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

vi.mock("@/pages/admin/education-demo-day/api", () => ({
  fetchDemoDays: (...args: unknown[]) => mockFetchDemoDays(...args),
  registerAttendee: (...args: unknown[]) => mockRegisterAttendee(...args),
  createDemoDayRequest: (...args: unknown[]) => mockCreateDemoDayRequest(...args),
}));

vi.mock("sonner", () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  },
}));

const makeConversation = (overrides: Partial<InboxConversation> = {}): InboxConversation => ({
  id: "conv_1",
  customerId: "cust_1",
  customerName: "أحمد علي",
  customerPhone: "",
  lastMessage: "مرحبا",
  lastMessageTime: new Date(),
  unreadCount: 0,
  platform: "whatsapp",
  tab: "all",
  status: "open",
  assignedTo: null,
  tags: [],
  priority: false,
  snoozedUntil: null,
  archived: false,
  muted: false,
  lastStatusChange: new Date(),
  firstResponseTime: null,
  avgResponseTime: null,
  ...overrides,
});

const futureIso = (hoursAhead: number) => new Date(Date.now() + hoursAhead * 3_600_000).toISOString();
const pastIso = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3_600_000).toISOString();

const endedEvent: DemoDayEvent = {
  id: "ev_ended",
  companyId: "c1",
  title: "فعالية منتهية",
  scheduledAt: pastIso(10),
  durationMinutes: 60,
  locationType: "OFFLINE",
  capacity: 20,
  status: "SCHEDULED",
};

const upcomingCamp: DemoDayEvent = {
  id: "ev_camp",
  companyId: "c1",
  title: "كامب البرمجة",
  scheduledAt: futureIso(24),
  durationMinutes: 120,
  locationType: "OFFLINE",
  eventType: "CAMP",
  price: 750,
  capacity: 15,
  status: "SCHEDULED",
};

const upcomingWebinar: DemoDayEvent = {
  id: "ev_webinar",
  companyId: "c1",
  title: "ويبنار الذكاء الاصطناعي",
  scheduledAt: futureIso(48),
  durationMinutes: 60,
  locationType: "ONLINE",
  eventType: "WEBINAR",
  capacity: 50,
  status: "SCHEDULED",
};

describe("EducationDemoDayLeadModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRegisterAttendee.mockResolvedValue({});
    mockCreateDemoDayRequest.mockResolvedValue({ success: true });
  });

  afterEach(() => {
    cleanup();
  });

  it("never offers finished events and switches to lead-only when none are ahead", async () => {
    mockFetchDemoDays.mockResolvedValue([endedEvent]);

    render(
      <EducationDemoDayLeadModal
        isOpen
        onClose={vi.fn()}
        conversation={makeConversation()}
      />,
    );

    await waitFor(() => {
      expect(mockFetchDemoDays).toHaveBeenCalledWith({}, null);
    });

    const bookBtn = await screen.findByRole("button", { name: "حجز موعد" });
    expect(bookBtn).toBeDisabled();
    expect(screen.queryByText(/فعالية منتهية/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "حفظ طلب المتابعة" })).toBeInTheDocument();
  });

  it("calls createDemoDayRequest and never registerAttendee in lead-only mode with normalized Arabic digits and real age", async () => {
    mockFetchDemoDays.mockResolvedValue([endedEvent]);
    const onInsertConfirmation = vi.fn();

    render(
      <EducationDemoDayLeadModal
        isOpen
        onClose={vi.fn()}
        conversation={makeConversation({ platform: "whatsapp", id: "conv_wa" })}
        onInsertConfirmation={onInsertConfirmation}
      />,
    );

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "حجز موعد" })).toBeDisabled();
    });

    fireEvent.change(screen.getByPlaceholderText("مثال: يوسف أحمد"), {
      target: { value: "سليم أحمد" },
    });
    const phoneInput = screen.getByPlaceholderText("010XXXXXXXX") as HTMLInputElement;
    fireEvent.change(phoneInput, { target: { value: "٠١٠۱۲۳۴۵۶۷۸" } });
    expect(phoneInput.value).toBe("01012345678");

    const ageInput = screen.getByLabelText("سن الطالب") as HTMLInputElement;
    fireEvent.change(ageInput, { target: { value: "١٢" } });
    expect(ageInput.value).toBe("12");

    fireEvent.click(screen.getByRole("button", { name: "حفظ طلب المتابعة" }));

    await waitFor(() => {
      expect(mockCreateDemoDayRequest).toHaveBeenCalledTimes(1);
    });
    expect(mockRegisterAttendee).not.toHaveBeenCalled();
    expect(mockCreateDemoDayRequest).toHaveBeenCalledWith({
      studentName: "سليم أحمد",
      guardianName: "أحمد علي",
      phone: "01012345678",
      age: 12,
      notes: undefined,
      sourceChannel: "WHATSAPP",
      conversationId: "conv_wa",
    }, null);
    expect(onInsertConfirmation).toHaveBeenCalledTimes(1);
    expect(onInsertConfirmation.mock.calls[0]?.[0]).not.toContain("الجمعة القادم");
  });

  it("blocks submit with a toast when phone has fewer than 10 digits", async () => {
    mockFetchDemoDays.mockResolvedValue([upcomingCamp]);

    render(
      <EducationDemoDayLeadModal
        isOpen
        onClose={vi.fn()}
        conversation={makeConversation()}
      />,
    );

    await screen.findByRole("combobox", { name: "اختر الفعالية المتاحة" });

    fireEvent.change(screen.getByPlaceholderText("مثال: يوسف أحمد"), {
      target: { value: "يوسف" },
    });
    fireEvent.change(screen.getByPlaceholderText("010XXXXXXXX"), {
      target: { value: "٠١٠١٢" },
    });
    fireEvent.change(screen.getByLabelText("سن الطالب"), {
      target: { value: "10" },
    });

    fireEvent.click(screen.getByRole("button", { name: "تأكيد تسجيل الحجز" }));

    expect(mockToastError).toHaveBeenCalledWith("رقم الهاتف يجب أن يحتوي على 10 أرقام على الأقل");
    expect(mockRegisterAttendee).not.toHaveBeenCalled();
    expect(mockCreateDemoDayRequest).not.toHaveBeenCalled();
  });

  it("states the price of the child's age when the camp is priced by age", async () => {
    mockFetchDemoDays.mockResolvedValue([
      { ...upcomingCamp, agePrices: [{ ageFrom: 6, ageTo: 11, price: 750 }, { ageFrom: 12, ageTo: 14, price: 850 }] },
    ]);
    const onInsertConfirmation = vi.fn();
    render(
      <EducationDemoDayLeadModal
        isOpen
        onClose={vi.fn()}
        conversation={makeConversation()}
        onInsertConfirmation={onInsertConfirmation}
      />,
    );
    await screen.findByRole("option", { name: /750 إلى 850 ج.م/ });
    fireEvent.change(screen.getByPlaceholderText("مثال: يوسف أحمد"), { target: { value: "عمر" } });
    fireEvent.change(screen.getByPlaceholderText("010XXXXXXXX"), { target: { value: "01012345678" } });
    fireEvent.change(screen.getByLabelText("سن الطالب"), { target: { value: "13" } });
    fireEvent.click(screen.getByRole("button", { name: "تأكيد تسجيل الحجز" }));
    await waitFor(() => expect(onInsertConfirmation).toHaveBeenCalledTimes(1));
    expect(String(onInsertConfirmation.mock.calls[0]?.[0])).toContain("برسوم 850 ج.م");
  });

  it("shows event type and price in options and includes camp price in confirmation text", async () => {
    mockFetchDemoDays.mockResolvedValue([endedEvent, upcomingCamp, upcomingWebinar]);
    const onInsertConfirmation = vi.fn();

    render(
      <EducationDemoDayLeadModal
        isOpen
        onClose={vi.fn()}
        conversation={makeConversation({ platform: "whatsapp", id: "conv_camp" })}
        onInsertConfirmation={onInsertConfirmation}
      />,
    );

    const select = (await screen.findByRole("combobox", {
      name: "اختر الفعالية المتاحة",
    })) as HTMLSelectElement;
    const optionTexts = Array.from(select.options).map((o) => o.textContent || "");
    expect(optionTexts.some((t) => t.includes("فعالية منتهية"))).toBe(false);
    expect(optionTexts.some((t) => t.includes("كامب مدفوع · 750 ج.م"))).toBe(true);
    expect(optionTexts.some((t) => t.includes("ويبنار"))).toBe(true);

    fireEvent.change(screen.getByPlaceholderText("مثال: يوسف أحمد"), {
      target: { value: "عمر" },
    });
    fireEvent.change(screen.getByPlaceholderText("010XXXXXXXX"), {
      target: { value: "01012345678" },
    });
    fireEvent.change(screen.getByLabelText("سن الطالب"), {
      target: { value: "9" },
    });

    fireEvent.click(screen.getByRole("button", { name: "تأكيد تسجيل الحجز" }));

    await waitFor(() => {
      expect(mockRegisterAttendee).toHaveBeenCalledWith(
        "ev_camp",
        expect.objectContaining({
          age: 9,
          phone: "01012345678",
          sourceChannel: "WHATSAPP",
          leadSource: "WHATSAPP",
          conversationId: "conv_camp",
        }),
        null,
      );
    });
    expect(onInsertConfirmation).toHaveBeenCalledTimes(1);
    const confirmationText = String(onInsertConfirmation.mock.calls[0]?.[0] || "");
    expect(confirmationText).toContain("750");
    expect(confirmationText).not.toContain("الجمعة القادم");
  });
});
