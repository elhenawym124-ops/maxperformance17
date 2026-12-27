// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const user = { role: "SUPER_ADMIN", companyId: "maxp", company: { name: "Max P" } };
vi.mock("../../../hooks/useAuthSimple", () => ({ useAuth: () => ({ user }) }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const { get, page } = vi.hoisted(() => ({
  get: vi.fn(),
  page: (name: string) => ({ default: ({ companyId }: { companyId?: string }) => `${name}:${companyId ?? "-"}` }),
}));
vi.mock("../../../services/apiClient", () => ({ apiClient: { get } }));

vi.mock("../../admin/AgentToolsPage", () => page("tools"));
vi.mock("../../admin/AgentSkillsPage", () => page("skills"));
vi.mock("../../admin/AgenticRAGLab", () => page("rag"));
vi.mock("../../admin/CapabilityCoveragePage", () => page("review"));
vi.mock("../../admin/ChannelRoutingPage", () => page("routing"));
vi.mock("../../admin/AIIgnoreListPage", () => page("ignoreList"));
vi.mock("../AgentTestTab", () => page("test"));
vi.mock("../platform-escalations/SuperAdminPlatformEscalationsPage", () => page("requests"));

import SuperAdminAIHubLayout from "../SuperAdminAIHubLayout";
import AIHubLayout from "../../admin/AIHubLayout";

const Where = () => {
  const { pathname, search } = useLocation();
  return <output>{pathname + search}</output>;
};
const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Where />
      <Routes>
        <Route path="/super-admin/ai-hub" element={<SuperAdminAIHubLayout />} />
        <Route path="/admin/ai-hub" element={<AIHubLayout />} />
        <Route path="*" element={null} />
      </Routes>
    </MemoryRouter>,
  );

describe("platform AI hub", () => {
  afterEach(cleanup);
  beforeEach(() => {
    user.role = "SUPER_ADMIN";
    get.mockReset().mockResolvedValue({ data: { success: true, companies: [{ id: "maxp", name: "Max P" }, { id: "sofy", name: "Sofy" }] } });
  });

  it("works on the company the picker shows, before and after choosing", async () => {
    open("/super-admin/ai-hub?tab=tools");
    expect(await screen.findByText("tools:maxp")).toBeTruthy();
    await screen.findByText("Sofy");
    const picker = screen.getByLabelText("الشركة") as HTMLSelectElement;
    expect(picker.value).toBe("maxp");
    fireEvent.change(picker, { target: { value: "sofy" } });
    expect(await screen.findByText("tools:sofy")).toBeTruthy();
  });

  it("shows no picker where the page covers every company", async () => {
    open("/super-admin/ai-hub?tab=review");
    expect(await screen.findByText("review:-")).toBeTruthy();
    expect(screen.queryByLabelText("الشركة")).toBeNull();
  });

  it("says so when the companies cannot be loaded, and tries again", async () => {
    get.mockRejectedValueOnce(new Error("down"));
    open("/super-admin/ai-hub?tab=skills");
    fireEvent.click(await screen.findByText(/تعذر تحميل الشركات/));
    expect(await screen.findByText("Sofy")).toBeTruthy();
  });

  it.each([
    ["tools", "/super-admin/ai-hub?tab=tools"],
    ["rag", "/super-admin/ai-hub?tab=rag"],
    ["incidents", "/super-admin/ai-incidents"],
  ])("sends the platform team from the company hub to its own: %s", async (tab, target) => {
    open(`/admin/ai-hub?tab=${tab}`);
    expect((await screen.findByRole("status")).textContent).toBe(target);
  });

  it("keeps a company, and the company's own channel routing, where they were", async () => {
    open("/admin/ai-hub?tab=routing");
    expect(await screen.findByText("routing:-")).toBeTruthy();
    expect(screen.queryByRole("combobox")).toBeNull();
    cleanup();
    user.role = "OWNER";
    open("/admin/ai-hub?tab=skills");
    expect(await screen.findByText("skills:-")).toBeTruthy();
  });
});
