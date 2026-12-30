// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { GlazierTrialBookingSection } from "../glazier/GlazierTrialBookingSection";
import { placeChoices, splitOffers, type DemoDayOption } from "../glazier/trialBookingOffers";

vi.mock("../../engine/ThemeProvider", () => ({
  useStorefrontTheme: () => ({ theme: { id: "academy-stage-3d" } }),
}));
vi.mock("../../hooks/useStorefrontSettings", () => ({
  useStorefrontSettings: () => ({
    settings: { company: { id: "cmp_1", name: "أكاديمية", currency: "EGP" } },
  }),
}));

const camp: DemoDayOption = {
  id: "camp_1", title: "Winter Camp", scheduledAt: "2027-01-16T10:00:00.000Z",
  eventType: "CAMP", price: 1500, branchName: "فرع فؤاد", capacity: 100, spotsLeft: 79,
};
const assessment: DemoDayOption = {
  id: "demo_1", title: "تقييم الجمعة", scheduledAt: "2027-01-08T10:00:00.000Z",
  eventType: "DEMO", price: null, branchName: "فرع فؤاد", capacity: 20, spotsLeft: 5,
};

let days: DemoDayOption[] = [];
const posts: { url: string; body: Record<string, unknown> }[] = [];

const open = async (path = "/registration") => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <GlazierTrialBookingSection
        settings={{ branches: ["فرع فؤاد (وسط البلد) — 68 ش فؤاد", "أونلاين — Zoom"] }}
      />
    </MemoryRouter>,
  );
  await waitFor(() => expect(screen.queryByText(/جارٍ تحميل/)).toBeNull());
  fireEvent.change(screen.getByLabelText("اسم ولي الأمر"), { target: { value: "منى" } });
  fireEvent.change(screen.getByLabelText("رقم الواتساب للتواصل"), { target: { value: "01000000000" } });
  fireEvent.change(screen.getByLabelText("اسم الطالب"), { target: { value: "عمر" } });
};

beforeEach(() => {
  posts.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      posts.push({ url, body: JSON.parse(String(init.body)) });
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    }
    return { ok: true, json: async () => ({ success: true, data: days }) };
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("free assessment booking", () => {
  it("never books a paid camp when no assessment date is open", async () => {
    days = [camp];
    await open();
    expect(screen.queryByLabelText("موعد جلسة التقييم")).toBeNull();
    fireEvent.change(screen.getByLabelText("مكان التقييم"), { target: { value: "أونلاين" } });
    fireEvent.click(screen.getByRole("button", { name: "اطلب التقييم المجاني" }));
    await screen.findByText("وصلنا طلب التقييم");
    expect(posts).toHaveLength(1);
    expect(posts[0]!.url).toContain("/education/demo-day/public/request?companyId=cmp_1");
    expect(posts[0]!.body).toMatchObject({ studentName: "عمر", locationPreference: "ONLINE" });
  });

  it("books the assessment date when there is one", async () => {
    days = [camp, assessment];
    await open();
    expect(screen.queryByText(/Winter Camp/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "تأكيد حجز التقييم المجاني" }));
    await screen.findByText("تم تأكيد حجز التقييم بنجاح");
    expect(posts[0]!.url).toContain("/public/demo_1/register");
  });

  it("books the camp only on request, with its price on the button and the receipt", async () => {
    days = [camp, assessment];
    await open();
    fireEvent.click(screen.getByRole("button", { name: /المعسكر/ }));
    const submit = screen.getByRole("button", { name: /تسجيل في المعسكر/ });
    expect(submit.textContent).toMatch(/1,?500/);
    fireEvent.click(submit);
    await screen.findByText("تم تسجيل مكانك في المعسكر");
    expect(screen.getByText(/الاشتراك 1,?500/)).toBeTruthy();
    expect(posts[0]!.url).toContain("/public/camp_1/register");
  });

  it("opens on the camp from a camp link, and shows no camp choice when there is none", async () => {
    days = [camp];
    await open("/registration?type=camp");
    expect(screen.getByRole("button", { name: /تسجيل في المعسكر/ })).toBeTruthy();
    cleanup();
    days = [assessment];
    await open("/registration?type=camp");
    expect(screen.queryByRole("button", { name: /المعسكر/ })).toBeNull();
    expect(screen.getByRole("button", { name: "تأكيد حجز التقييم المجاني" })).toBeTruthy();
  });
});

describe("booking offers", () => {
  it("keeps full events and webinars out of the assessment dates", () => {
    const split = splitOffers([
      { ...assessment, id: "full", spotsLeft: 0 },
      { ...assessment, id: "talk", eventType: "WEBINAR" },
      { ...assessment, id: "old", eventType: undefined as unknown as string },
      camp,
    ]);
    expect(split.assessments.map((d) => d.id)).toEqual(["old"]);
    expect(split.camps.map((d) => d.id)).toEqual(["camp_1"]);
  });

  it("reads branch names from the store setting and falls back without it", () => {
    expect(placeChoices(["فرع جليم — جليم ترام", "أونلاين — Zoom", 5])).toEqual([
      { label: "فرع جليم", online: false },
      { label: "أونلاين", online: true },
    ]);
    expect(placeChoices(undefined)).toHaveLength(2);
  });
});
