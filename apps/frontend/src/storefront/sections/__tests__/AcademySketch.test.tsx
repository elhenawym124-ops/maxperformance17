// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AcademySketch from "../AcademySketch";
import { videoEmbedUrl } from "../academy-sketch/SketchStage";

let companyId = "";
vi.mock("../../hooks/useStorefrontSettings", () => ({
  useStorefrontSettings: () => ({ settings: { company: { id: companyId, name: "أكاديمية", currency: "EGP" } } }),
}));

const level = (n: number, ageFrom: number, ageTo: number, price: number) => ({
  level: n, name: `Level ${n} - Topic ${n}`, price, ageFrom, ageTo, hours: 8, months: 3,
});
const academy = {
  levels: [level(1, 6, 9, 1200), level(2, 6, 9, 1200), level(3, 12, 15, 1400)],
  branches: [{ name: "فرع فؤاد", city: null, address: "68 شارع فؤاد", phone: "0100", hours: null, mapUrl: "javascript:alert(1)" }],
};
const camp = {
  id: "camp_1", title: "Winter Camp", scheduledAt: "2099-01-16T10:00:00.000Z", eventType: "CAMP", price: 1500,
  branchName: "فرع فؤاد", capacity: 20, spotsLeft: 7, description: "18 ساعة. المعاد الأول.",
  agePrices: [{ ageFrom: 6, ageTo: 11, price: 1500 }, { ageFrom: 12, ageTo: 14, price: 1600 }],
};

let info: unknown = academy;
let events: unknown[] = [camp];
const posts: string[] = [];
let run = 0;

const show = (variant: string, settings: Record<string, unknown> = {}, path = "/") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AcademySketch section={{ variant }} settings={settings} />
    </MemoryRouter>,
  );

beforeEach(() => {
  companyId = `cmp_${(run += 1)}`; // the answers are kept per company
  info = academy;
  events = [camp];
  posts.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      posts.push(url);
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    }
    return { ok: true, json: async () => ({ success: true, data: url.includes("/public/academy") ? info : events }) };
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("project videos", () => {
  it("plays Facebook and YouTube inside the page and nothing else", () => {
    expect(videoEmbedUrl("https://www.youtube.com/watch?v=abc_1")).toBe("https://www.youtube-nocookie.com/embed/abc_1?autoplay=1");
    expect(videoEmbedUrl("https://youtu.be/abc-1")).toContain("/embed/abc-1");
    expect(videoEmbedUrl("https://www.facebook.com/codetreps")).toBeNull();
    expect(videoEmbedUrl("https://facebook.com.evil.test/reel/1")).toBeNull();
    expect(videoEmbedUrl("javascript:alert(1)")).toBeNull();
    expect(videoEmbedUrl("")).toBeNull();
  });
});

describe("academy pencil sections", () => {
  it("answers an age with the level, the price and a booking link that carries the age", async () => {
    show("age-hero", { items: "6-9 | هيبدأ من الألعاب" }, "/?utm_source=fb");
    await screen.findByText("المستويات من 1 إلى 2");
    expect(screen.getByText("هيبدأ من الألعاب")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("13 سنة"));
    expect(screen.getByText("هيبدأ من المستوى 3")).toBeTruthy();
    expect(screen.getByText(/1,?400/)).toBeTruthy();
    const link = screen.getByRole("link", { name: "احجز تقييم مجاني" }).getAttribute("href") ?? "";
    expect(link).toContain("/registration");
    expect(link).toContain("age=13");
    expect(link).toContain("utm_source=fb");
    fireEvent.click(screen.getByLabelText("10 سنة"));
    expect(screen.getByText("هنا التقييم هو اللي بيحدد")).toBeTruthy();
  });

  it("links every camp place to its own booking and hides the section without a camp", async () => {
    events = [camp, { ...camp, id: "camp_2", scheduledAt: "2099-01-16T13:00:00.000Z", description: "18 ساعة. المعاد الثاني." }];
    const { container } = show("camp");
    const cells = await screen.findAllByRole("link");
    expect(cells.map((cell) => new URLSearchParams(cell.getAttribute("href")!.split("?")[1]).get("event"))).toEqual(["camp_1", "camp_2"]);
    expect(container.textContent).toContain("18 ساعة.");
    expect(container.textContent).not.toContain("المعاد الأول");
    cleanup();
    companyId = "cmp_none";
    events = [];
    const empty = show("camp");
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(empty.container.querySelector("section")).toBeNull();
  });

  it("shows any number of levels, and nothing when the academy has none", async () => {
    show("levels", { items: "2 | تصميم الألعاب" });
    expect(await screen.findAllByRole("radio")).toHaveLength(3);
    fireEvent.click(screen.getByLabelText("المستوى 2: تصميم الألعاب"));
    expect(screen.getByRole("heading", { name: "تصميم الألعاب" })).toBeTruthy();
    cleanup();
    companyId = "cmp_empty";
    info = { levels: [], branches: [] };
    const empty = show("levels");
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(empty.container.querySelector("section")).toBeNull();
  });

  it("keeps the empty projects stage out of the real store and never opens an unsafe link", async () => {
    expect(show("stage").container.querySelector("section")).toBeNull();
    cleanup();
    expect(show("stage", {}, "/?previewTheme=x").container.querySelector("section")).not.toBeNull();
    cleanup();
    show("stage", { items: "لعبة | عمر، 9 سنين | javascript:alert(1)" });
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();
    show("stage", { items: "لعبة | | https://www.facebook.com/reel/123 | /a.jpg" });
    expect(document.querySelector("iframe")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "شغّل الفيديو: لعبة" }));
    expect(document.querySelector("iframe")?.getAttribute("src")).toContain("plugins/video.php?href=https%3A%2F%2Fwww.facebook.com%2Freel%2F123");
    cleanup();
    show("branches");
    await screen.findByText("فرع فؤاد");
    expect(screen.queryByText("الطريق على الخريطة")).toBeNull();
  });

  it("books the linked camp for the linked age, and books nothing from a theme preview", async () => {
    show("booking", {}, "/registration?type=camp&event=camp_1&age=13");
    const button = await screen.findByRole("button", { name: /سجّل في المعسكر.*1,?600/ });
    const fill = () => {
      fireEvent.change(screen.getByLabelText("اسم ولي الأمر"), { target: { value: "منى" } });
      fireEvent.change(screen.getByLabelText("رقم الواتساب"), { target: { value: "٠١٠٠٠٠٠٠٠٠٠" } });
      fireEvent.change(screen.getByLabelText("اسم الطفل"), { target: { value: "عمر" } });
    };
    fill();
    fireEvent.click(button);
    await screen.findByText("مكانه اتسجل في المعسكر");
    expect(posts).toHaveLength(1);
    expect(posts[0]).toContain("/public/camp_1/register");
    cleanup();
    posts.length = 0;
    show("booking", {}, "/registration?previewTheme=academy-sketchbook&age=9");
    fill();
    await waitFor(() => expect((screen.getByRole("button", { name: /التقييم المجاني/ }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: /التقييم المجاني/ }));
    expect(screen.getByRole("alert").textContent).toContain("معاينة");
    expect(posts).toHaveLength(0);
  });
});
