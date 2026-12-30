// @vitest-environment jsdom
import React from "react";
import { beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { UnifiedApprovalCard } from "./UnifiedApprovalCard";

describe("UnifiedApprovalCard", () => {
  it("renders surgical patch deletion diff, rationale, and conflict warnings", () => {
    const onDecide = vi.fn();
    render(
      <UnifiedApprovalCard
        busy={false}
        onDecide={onDecide}
        approval={{
          id: "draft_patch_1",
          tool: "update_agent_instructions",
          args: {
            target: "SOUL",
            mode: "patch",
            old_snippet: "السعر الثابت 500 جنيه.",
            new_snippet: "",
            rationale: "حذف السعر الثابت المتعارض مع الأداة الحية",
            conflict_warnings: [
              { message: "تنبيه: توجد قيمة شحن متعارضة في الملف." },
            ],
          },
        }}
      />,
    );

    expect(screen.getByText(/حذف سطور من الهوية والأسلوب/)).toBeTruthy();
    expect(screen.getByText(/السبب: حذف السعر الثابت المتعارض/)).toBeTruthy();
    expect(screen.getByText(/− حذف \/ قبل التعديل/)).toBeTruthy();
    expect(screen.getByText("السعر الثابت 500 جنيه.")).toBeTruthy();
    expect(screen.getByText(/سيتم حذف هذا المقطع بالكامل من الملف/)).toBeTruthy();
    expect(screen.getByText(/تنبيه: توجد قيمة شحن متعارضة/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /اعتماد وتنفيذ/ }));
    expect(onDecide).toHaveBeenCalledTimes(1);
    expect(onDecide.mock.calls[0][1]).toBe(true);
  });

  it("renders surgical patch replacement with both old and new snippets", () => {
    render(
      <UnifiedApprovalCard
        busy={false}
        onDecide={vi.fn()}
        approval={{
          id: "draft_patch_2",
          tool: "update_agent_instructions",
          args: {
            target: "SOUL",
            mode: "patch",
            old_snippet: "السعر 500",
            new_snippet: "الأسعار تُجلب حصراً من الأداة الحية.",
          },
        }}
      />,
    );

    expect(screen.getByText(/تعديل جزئي في الهوية والأسلوب/)).toBeTruthy();
    expect(screen.getByText("السعر 500")).toBeTruthy();
    expect(screen.getByText(/\+ البديل الجديد/)).toBeTruthy();
    expect(screen.getByText("الأسعار تُجلب حصراً من الأداة الحية.")).toBeTruthy();
  });

  it("renders revert mode description and restored snapshot preview", () => {
    render(
      <UnifiedApprovalCard
        busy={false}
        onDecide={vi.fn()}
        approval={{
          id: "draft_revert_1",
          tool: "update_agent_instructions",
          args: {
            target: "SOUL",
            mode: "revert",
            content: "النص السابق المستعاد بالكامل.",
          },
        }}
      />,
    );

    expect(screen.getByText(/استرجاع النسخة السابقة من الهوية والأسلوب/)).toBeTruthy();
    expect(screen.getByText(/النسخة التي سيتم استرجاعها/)).toBeTruthy();
    expect(screen.getByText("النص السابق المستعاد بالكامل.")).toBeTruthy();
  });

  it("renders report_platform_request title and summary preview", () => {
    render(
      <UnifiedApprovalCard
        busy={false}
        onDecide={vi.fn()}
        approval={{
          id: "draft_platform_1",
          tool: "report_platform_request",
          args: {
            title: "ربط شركة شحن جديدة",
            category: "missing_feature",
            summary: "التاجر يطلب ربط مباشر ببوالص شركة شحن إضافية.",
          },
        }}
      />,
    );

    expect(screen.getByText(/رفع طلب لفريق منصة MaxP: «ربط شركة شحن جديدة»/)).toBeTruthy();
    expect(screen.getByText("التاجر يطلب ربط مباشر ببوالص شركة شحن إضافية.")).toBeTruthy();
  });

  it("lists every product and ad a competitor save will write", () => {
    render(
      <UnifiedApprovalCard
        busy={false}
        onDecide={vi.fn()}
        approval={{
          id: "draft_competitor_1",
          tool: "competitor_save",
          args: {
            name: "نون",
            products: [
              { name: "شنطة", price: 300 },
              { name: "Watch", price: 90, currency: "USD", billing: "monthly" },
            ],
            ads: [{ text: "خصم 20%" }],
          },
        }}
      />,
    );

    expect(
      screen.getByText("حفظ بيانات منافس «نون» شنطة (300) Watch (90 USD، شهري) إعلان: خصم 20%"),
    ).toBeTruthy();
  });
});

it("shows the saved price next to the new one on a competitor price change", () => {
  render(
    <UnifiedApprovalCard
      busy={false}
      onDecide={vi.fn()}
      approval={{
        id: "draft_competitor_2",
        tool: "competitor_save",
        args: {
          competitor_id: "c1",
          name: "Paradox",
          products: [{ name: "Scratch", price: 1200, currency: "EGP", old_price: 1000, page_name: "Scratch" }],
        },
      }}
    />,
  );
  expect(screen.getByText("حفظ بيانات منافس «Paradox» Scratch (كان 1000، بقى 1200 EGP)")).toBeTruthy();
});

describe("what the card says before approval", () => {
  const show = (tool: string, args: Record<string, unknown>, extra = {}) =>
    render(<UnifiedApprovalCard busy={false} onDecide={vi.fn()} approval={{ id: "d", tool, args, ...extra }} />);

  it("shows a repeating broadcast's whole text, its audience and that it keeps repeating", () => {
    show(
      "facebook_broadcast_24h_manage",
      { action: "CREATE_AND_SEND_24H", channel: "facebook", message: "تشكيلة الشتا وصلت", recurrence: "daily", send_hour: 20, max_recipients: 240 },
      { reason: "ماطلبوش من 30 يوم" },
    );
    expect(screen.getByText("تشكيلة الشتا وصلت")).toBeTruthy();
    expect(screen.getByText(/بحد أقصى 240 في كل مرة/)).toBeTruthy();
    expect(screen.getByText(/يتكرر تلقائيًا كل يوم الساعة 20:00/)).toBeTruthy();
    expect(screen.getByText(/ماطلبوش من 30 يوم/)).toBeTruthy();
  });

  it("names the employees of a lead distribution instead of their ids", () => {
    show("education_demo_lead_assign", {
      plan_summary: "توزيع 5 ليدز على منى (3) وعلي (2)",
      to_employees: ["usr_mona", "usr_ali"],
      lead_ids: ["DEMO_REQUEST:r1"],
      user_id: "usr_boss",
    });
    expect(screen.getByText("توزيع 5 ليدز على منى (3) وعلي (2)")).toBeTruthy();
    expect(screen.queryByText(/usr_|DEMO_REQUEST/)).toBeNull();
  });

  it("shows paid workspace app renewal cost and wallet balance before and after without raw cap fields", () => {
    show("workspace_app_manage", {
      action: "renew",
      app_slug: "marketing-agency-pro",
      app_name: "إدارة وكالات التسويق",
      billing_cycle: "monthly",
      approved_max_cost: 149,
      subscription_cost: "149 ج.م/شهر",
      wallet_balance_before: "500 ج.م",
      wallet_balance_after: "351 ج.م",
      plan_summary: "تجديد تطبيق «إدارة وكالات التسويق» (اشتراك شهري) — خصم 149 ج.م من المحفظة (الرصيد: 500 ج.م ← 351 ج.م)",
    });
    expect(screen.getByText(/خصم 149 ج\.م من المحفظة/)).toBeTruthy();
    expect(screen.getByText("149 ج.م/شهر")).toBeTruthy();
    expect(screen.getByText("500 ج.م")).toBeTruthy();
    expect(screen.getByText("351 ج.م")).toBeTruthy();
    expect(screen.queryByText(/approved_max_cost/)).toBeNull();
  });

  it("shows fields it has no name for, and never a password", () => {
    show("order_cancel", { order_number: "10482", customer_phone: "555-0100", odd_field: "قيمة", password: "s3cret" });
    for (const text of ["10482", "555-0100", "odd_field", "قيمة"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText("s3cret")).toBeNull();
  });
});

describe("tool request approval card", () => {
  beforeEach(cleanup);
  const baseArgs = {
    action: "add",
    tools: ["order_lookup", "shipping_rates"],
    reason: "محتاج أراجع حالة الطلب وسعر الشحن",
    note: "هستخدمها للطلب الحالي",
    duration: "task",
    thread_id: "sess_1",
    agent_id: "a1",
    company_id: "c1",
  };

  it("renders Arabic title, two duration buttons, hides action/tools/duration, and shows reason/note once", () => {
    const onDecide = vi.fn();
    const approval = {
      id: "draft_tool_1",
      tool: "update_agent_capabilities",
      args: baseArgs,
      reason: baseArgs.reason,
    };
    render(<UnifiedApprovalCard busy={false} onDecide={onDecide} approval={approval} />);

    expect(screen.getByText("محتاج أداة «البحث عن طلب، أسعار الشحن»")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /اعتماد وتنفيذ/ })).toBeNull();

    // action, tools, duration must not be listed in details
    expect(screen.queryByText("الإجراء")).toBeNull();
    expect(screen.queryByText("الأدوات")).toBeNull();
    expect(screen.queryByText("المدة")).toBeNull();

    // note shown once, reason shown once despite matching approval.reason
    expect(screen.getAllByText(new RegExp(baseArgs.note))).toHaveLength(1);
    expect(screen.getAllByText(new RegExp(baseArgs.reason))).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "للمهمة دي بس" }));
    expect(onDecide).toHaveBeenLastCalledWith(approval, true, undefined, "task");

    fireEvent.click(screen.getByRole("button", { name: "ضيفها دايمًا" }));
    expect(onDecide).toHaveBeenLastCalledWith(approval, true, undefined, "always");
  });

  it("keeps reject and its reason input working on a tool request", () => {
    const onDecide = vi.fn();
    const approval = { id: "draft_tool_2", tool: "update_agent_capabilities", args: baseArgs };
    render(<UnifiedApprovalCard busy={false} onDecide={onDecide} approval={approval} />);

    fireEvent.click(screen.getByRole("button", { name: "رفض" }));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "مش محتاجينها" } });
    fireEvent.click(screen.getByRole("button", { name: "تأكيد الرفض" }));
    expect(onDecide).toHaveBeenCalledExactlyOnceWith(approval, false, "مش محتاجينها");
  });

  it("names the tool in Arabic when the agent drops one", () => {
    render(
      <UnifiedApprovalCard
        busy={false}
        onDecide={vi.fn()}
        approval={{ id: "d3", tool: "update_agent_capabilities", args: { action: "remove", tools: ["shipping_rates"], skills: [] } }}
      />,
    );
    expect(screen.getByText("إزالة أداة «أسعار الشحن»")).toBeTruthy();
    expect(screen.queryByText("shipping_rates")).toBeNull();
    expect(screen.queryByText("remove")).toBeNull();
    expect(screen.getByRole("button", { name: /اعتماد وتنفيذ/ })).toBeTruthy();
  });

  it("keeps the single approve button and all details for the old form without duration", () => {
    const onDecide = vi.fn();
    const approval = {
      id: "draft_old_1",
      tool: "update_agent_capabilities",
      args: { action: "add", tools: ["order_lookup"], skills: ["sales_helper"], reason: "توسيع الصلاحية" },
    };
    render(<UnifiedApprovalCard busy={false} onDecide={onDecide} approval={approval} />);

    expect(screen.getByText("الأدوات")).toBeTruthy();
    expect(screen.getByText("المهارات")).toBeTruthy();
    expect(screen.getByText("الإجراء")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "للمهمة دي بس" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /اعتماد وتنفيذ/ }));
    expect(onDecide).toHaveBeenCalledExactlyOnceWith(approval, true);
  });
});
