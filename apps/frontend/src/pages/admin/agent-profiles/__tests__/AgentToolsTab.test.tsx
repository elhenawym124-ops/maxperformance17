// Jest flavour (npm test): this checkout's vitest 4 cannot start against vite 5.
import React from "react";
import { MemoryRouter } from "react-router-dom";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string, fallback?: string) => fallback || key }),
}));

import AgentToolsTab from "../AgentToolsTab";

const registryTools = [
  { name: "facebook_ad_accounts", sideEffects: "read", group: "facebook" },
  { name: "facebook_publish_ad", sideEffects: "write", group: "facebook" },
  { name: "order_lookup", sideEffects: "read", group: "order" },
  { name: "record_learned_rule", sideEffects: "write", group: "governance" },
];

const stubRegistry = (tools: unknown) => {
  globalThis.fetch = jest.fn().mockResolvedValue({
    json: async () => ({ success: true, tools }),
  }) as unknown as typeof fetch;
};

const rowOf = (tool: string) => screen.getByTitle(tool).closest("li") as HTMLElement;
const groupHeader = (name: RegExp) => screen.getByRole("button", { name });
const stateOf = (tool: string) =>
  within(rowOf(tool)).getByText(/^(قراءة واستعلام|بموافقة|تنفيذ فوري)$/).textContent ?? "";

describe("AgentToolsTab", () => {
  afterEach(cleanup);

  const renderTab = async (props: Partial<React.ComponentProps<typeof AgentToolsTab>> = {}) => {
    stubRegistry(registryTools);
    render(
      <MemoryRouter>
        <AgentToolsTab
          allowedTools={registryTools.map((tool) => tool.name)}
          agentId="a1"
          agentName="كريم"
          companyId="c1"
          {...props}
        />
      </MemoryRouter>,
    );
    // Registry metadata (side effects + groups) lands after the first paint.
    await waitFor(() => expect(screen.getByRole("button", { name: "تنفيذ 2" })).toBeInTheDocument());
  };

  test("gives full domains a section, keeps lone tools flat, and counts on the filters", async () => {
    await renderTab();

    expect(screen.getByRole("heading", { name: "الأدوات" })).toBeInTheDocument();
    expect(screen.queryByText("إجمالي الأدوات")).not.toBeInTheDocument();

    // Only Facebook has two tools; the lone ones name their domain on the row instead.
    const headers = screen.getAllByRole("button", { expanded: true }).map((node) => node.textContent);
    expect(headers).toEqual(["فيسبوك وانستجرام2"]);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(within(rowOf("order_lookup")).getByText("طلبات ومبيعات")).toBeInTheDocument();
    expect(within(rowOf("record_learned_rule")).getByText("الحوكمة والرقابة")).toBeInTheDocument();
    expect(within(rowOf("facebook_ad_accounts")).queryByText(/طلبات|فيسبوك|الحوكمة/)).not.toBeInTheDocument();

    expect(screen.getByRole("button", { name: "الكل 4" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "قراءة 2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "تنفيذ 2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "بموافقة 2" })).toBeInTheDocument();

    // Read tools stay quiet; only writes that wait for the merchant carry the warning.
    expect(stateOf("order_lookup")).toBe("قراءة واستعلام");
    expect(stateOf("facebook_publish_ad")).toBe("بموافقة");
  });

  test("a filter narrows the list to the matching tools and drops empty sections", async () => {
    await renderTab();

    fireEvent.click(screen.getByRole("button", { name: "تنفيذ 2" }));

    expect(screen.queryByTitle("order_lookup")).not.toBeInTheDocument();
    expect(screen.getByTitle("facebook_publish_ad")).toBeInTheDocument();
    expect(screen.queryByRole("button", { expanded: true })).not.toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  test("folds a group away and opens it again", async () => {
    await renderTab();

    fireEvent.click(groupHeader(/فيسبوك وانستجرام/));
    expect(groupHeader(/فيسبوك وانستجرام/)).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByTitle("facebook_ad_accounts")).not.toBeInTheDocument();
    expect(screen.getByTitle("order_lookup")).toBeInTheDocument();

    fireEvent.click(groupHeader(/فيسبوك وانستجرام/));
    expect(screen.getByTitle("facebook_ad_accounts")).toBeInTheDocument();
  });

  test("a search shows every match even when its group was folded", async () => {
    await renderTab();
    fireEvent.click(groupHeader(/فيسبوك وانستجرام/));

    fireEvent.change(screen.getByRole("textbox", { name: "بحث" }), {
      target: { value: "facebook" },
    });

    expect(screen.getByTitle("facebook_ad_accounts")).toBeInTheDocument();
    expect(groupHeader(/فيسبوك وانستجرام/)).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByTitle("order_lookup")).not.toBeInTheDocument();
  });

  test("open mode runs ordinary writes at once and keeps the gated ones behind approval", async () => {
    await renderTab({ approvalMode: "open" });

    expect(stateOf("facebook_publish_ad")).toBe("تنفيذ فوري");
    expect(stateOf("record_learned_rule")).toBe("بموافقة");
    expect(screen.getByRole("button", { name: "بموافقة 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "مفتوح" })).toHaveAttribute("aria-pressed", "true");
  });

  test("tools without a group share one unlabelled bucket", async () => {
    stubRegistry([]);
    render(
      <MemoryRouter>
        <AgentToolsTab allowedTools={["product_search", "category_list"]} agentId="a1" agentName="كريم" />
      </MemoryRouter>,
    );

    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByText("أدوات أخرى")).not.toBeInTheDocument();
  });

  test("a verb reported as a group is no group; dotted groups fold into their domain", async () => {
    stubRegistry([
      { name: "product_search", group: "product" },
      { name: "get_current_lesson_script", group: "get" },
      { name: "agent.assign_task", group: "agent.assign" },
    ]);
    render(
      <MemoryRouter>
        <AgentToolsTab
          allowedTools={["product_search", "get_current_lesson_script", "agent.assign_task"]}
          agentId="a1"
          agentName="كريم"
        />
      </MemoryRouter>,
    );

    // Only the registry knows "product_search" belongs to the catalogue.
    await waitFor(() =>
      expect(within(rowOf("product_search")).getByText("كتالوج المنتجات")).toBeInTheDocument(),
    );
    expect(within(rowOf("agent.assign_task")).getByText("إدارة الوكلاء")).toBeInTheDocument();
    expect(within(rowOf("get_current_lesson_script")).getByText("أدوات أخرى")).toBeInTheDocument();
    expect(screen.queryByRole("button", { expanded: true })).not.toBeInTheDocument();
  });
});
