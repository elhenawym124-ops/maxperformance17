import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { isSidebarPathActive } from "../../components/layout/sidebar/matchSidebarPath";
import { AI_SECTIONS, aiHubPaths, findAiSection } from "../superAdminAiSections";
import { getSidebarConfig } from "../sidebar";

const t = (key: string) => key;
const platformAi = () =>
  getSidebarConfig(t, { role: "SUPER_ADMIN", company: { isCurrent: true, activeApps: ["ai-chat-basic"], aiToolsEnabled: true } } as any);

describe("platform AI menu", () => {
  it("shows six entries, all inside the platform panel", () => {
    const items = platformAi().find((s) => s.id === "platform-ai")!.items;
    expect(items.map((i) => i.label)).toEqual(AI_SECTIONS.map((s) => s.label));
    expect(items).toHaveLength(6);
    expect(items.every((i) => i.to.startsWith("/super-admin/"))).toBe(true);
  });

  it("every tab opens a page that exists", () => {
    const routes = readFileSync(resolve(__dirname, "../../App.tsx"), "utf8");
    for (const { path } of AI_SECTIONS.flatMap((s) => s.tabs)) {
      expect(routes).toContain(`path="${path.split("?")[0]}"`);
    }
  });

  it("lights up only its own entry on every page of a section", () => {
    for (const section of AI_SECTIONS) {
      for (const { path } of section.tabs) {
        const lit = AI_SECTIONS.filter((s) => isSidebarPathActive(path, s.tabs[0].path));
        expect(lit.map((s) => s.label)).toEqual([section.label]);
      }
    }
  });

  it("knows the pages under a tab, and the hub without a tab", () => {
    expect(findAiSection("/super-admin/ai-templates/store-manager")?.tab.label).toBe("القوالب");
    expect(findAiSection("/super-admin/ai-hub/skills/s1")?.tab.label).toBe("المهارات");
    expect(findAiSection("/super-admin/ai-hub")?.tab.label).toBe("الأدوات");
    expect(findAiSection("/super-admin/ai-hub/", "?tab=rag")?.section.label).toBe("المعرفة");
    expect(findAiSection("/super-admin/companies-v2")).toBeNull();
    expect(findAiSection("/admin/ai-hub", "?tab=tools")).toBeNull();
  });

  it("is found in the menu search by the name of a page", () => {
    const agents = platformAi().find((s) => s.id === "platform-ai")!.items.find((i) => i.label === "الوكلاء والأدوات")!;
    expect(agents.keywords).toContain("القوالب");
  });

  it("moves the developer pages to the development group", () => {
    const paths = (id: string) => platformAi().find((s) => s.id === id)!.items.map((i) => i.to);
    expect(paths("platform-dev")).toEqual(expect.arrayContaining(["/super-admin/external-api", "/super-admin/developer-hub"]));
    expect(paths("platform-ai")).not.toContain("/super-admin/developer-hub");
  });

  it("leaves the company's own agent menu as it was", () => {
    const hub = (role: string) =>
      getSidebarConfig(t, { role, company: { isCurrent: true, activeApps: ["ai-chat-basic"], aiToolsEnabled: true } } as any)
        .find((s) => s.id === "ai-operator")!
        .items.filter((i) => !i.hidden && i.to.startsWith("/admin/ai-hub"))
        .map((i) => i.to.split("=")[1]);
    expect(hub("OWNER")).toEqual(["coverage", "handover", "routing", "ignoreList", "skills", "tools", "incidents"]);
    expect(hub("SUPER_ADMIN")).toEqual(["handover", "routing", "ignoreList"]);
    expect(aiHubPaths("/admin/ai-hub").hub).toBe("/admin/ai-hub");
  });
});
