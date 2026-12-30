// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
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
    expect(screen.getByText(/حذف السعر الثابت المتعارض/)).toBeTruthy();
    expect(screen.getByText("النص الحالي")).toBeTruthy();
    expect(screen.getByText("السعر الثابت 500 جنيه.")).toBeTruthy();
    expect(screen.getByText(/سيُحذف هذا المقطع بالكامل من الملف/)).toBeTruthy();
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
    expect(screen.getByText("النص الجديد")).toBeTruthy();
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
    expect(screen.getByText("النسخة التي ستُسترجع")).toBeTruthy();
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
});

/** Approving sends real messages and changes real orders: nothing in the request may stay out of sight. */
describe("what the card says before approval", () => {
  const show = (tool: string, args: Record<string, unknown>) =>
    render(<UnifiedApprovalCard busy={false} onDecide={vi.fn()} approval={{ id: "d", tool, args }} />).container;
  const routing = { company_id: "company-x", user_id: "user-x", conversation_id: "conversation-x" };
  const broadcast = {
    ...routing,
    action: "CREATE_AND_SEND_24H",
    message: "أهلًا {firstName}، عرض النهارده",
    campaign_name: "عرض المساء",
    max_recipients: 163,
  };

  it("shows a repeating broadcast's text, audience and that it keeps repeating", () => {
    const card = show("facebook_broadcast_24h_manage", {
      ...broadcast, recurrence: "daily", recurrence_interval: 1, send_hour: 20, send_minute: 0,
    });
    expect(card.textContent).toContain("أهلًا سارة، عرض النهارده");
    expect(card.textContent).toContain("والاسم يتغير لكل عميل");
    expect(card.textContent).toContain("يستمر كل يوم حتى توقفه");
    expect(card.textContent).toContain("كل من راسل الصفحة خلال آخر 24 ساعة، بحد أقصى 163 في كل مرة");
    expect(card.textContent).toContain("يتكرر تلقائيًا كل يوم الساعة 20:00 بتوقيت القاهرة، إلى أن توقفه");
    expect(card.textContent).toContain("عرض المساء");
    expect(card.textContent).not.toMatch(/company-x|user-x|conversation-x|CREATE_AND_SEND/);
  });

  it("shows when a one-time broadcast goes out, on Cairo time", () => {
    const later = show("facebook_broadcast_24h_manage", { ...broadcast, scheduled_at: "2026-12-24T18:00:00Z" });
    expect(later.textContent).toMatch(/24 ديسمبر.*8:00.*بتوقيت القاهرة/);
    const now = show("facebook_broadcast_24h_manage", { action: "CREATE_AND_SEND_24H", message: "أهلًا" });
    expect(now.textContent).toContain("فور الاعتماد");
    expect(now.textContent).toContain("بحد أقصى 500");
  });

  it("does not call a WhatsApp broadcast Messenger", () => {
    const card = show("facebook_broadcast_24h_manage", { ...broadcast, channel: "whatsapp", wa_template_name: "offer_1" });
    expect(card.textContent).toContain("رسائل واتساب الجماعية");
    expect(card.textContent).toContain("offer_1");
    expect(card.textContent).toContain("لم تُحدَّد قائمة عملاء");
    expect(card.textContent).not.toContain("ماسنجر");
  });

  it("shows every field of an order request, including ones it has no name for", () => {
    const card = show("order_cancel", {
      ...routing, reason: "العميل طلب الإلغاء", order_number: "ORD-1", customer_phone: "01000000000",
      brand_new_field: "قيمة جديدة", notify: false, items: [{ name: "كريم", quantity: 2 }],
    });
    for (const shown of ["العميل طلب الإلغاء", "ORD-1", "01000000000", "brand_new_field", "قيمة جديدة", "notify", "لا", "الاسم: كريم · الكمية: 2"]) {
      expect(card.textContent).toContain(shown);
    }
    expect(card.textContent).not.toMatch(/company-x|user-x/);
  });

  it("shows a learned rule's text and the whole of a long edit", () => {
    expect(show("record_learned_rule", { rule_title: "الشحن", rule_instructions: "الشحن مجاني فوق 500" }).textContent).toContain("الشحن مجاني فوق 500");
    const long = `${"س".repeat(3000)} النهاية`;
    expect(show("update_agent_instructions", { target: "SOUL", mode: "append", content: long }).textContent).toContain("النهاية");
    expect(show("update_agent_instructions", { target: "SOUL", mode: "patch", new_snippet: "نص بلا أصل" }).textContent).toContain("نص بلا أصل");
  });

  it("never prints a password or key", () => {
    const card = show("shipping_connect", { username: "store", password: "p@ss-1", api_key: "key-1", nested: { access_token: "tok-1" } });
    expect(card.textContent).toContain("store");
    expect(card.textContent).toContain("كلمة المرور");
    expect(card.textContent).not.toMatch(/p@ss-1|key-1|tok-1/);
  });
});

describe("automatic approval link", () => {
  it("shows for discount_create when onAlways is given, calls it, and respects busy", () => {
    const onAlways = vi.fn();
    const approval = { id: "draft_disc_1", tool: "discount_create", args: { amount: 10 } };
    const { rerender } = render(
      <UnifiedApprovalCard busy={false} onDecide={vi.fn()} onAlways={onAlways} approval={approval} />,
    );

    const link = screen.getByRole("button", { name: "اعتمد هذا النوع تلقائيًا ضمن حد…" });
    fireEvent.click(link);
    expect(onAlways).toHaveBeenCalledTimes(1);
    expect(onAlways).toHaveBeenCalledWith(approval);

    rerender(<UnifiedApprovalCard busy={true} onDecide={vi.fn()} onAlways={onAlways} approval={approval} />);
    expect((screen.getByRole("button", { name: "اعتمد هذا النوع تلقائيًا ضمن حد…" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("is absent for update_agent_instructions even when onAlways is given", () => {
    render(
      <UnifiedApprovalCard
        busy={false}
        onDecide={vi.fn()}
        onAlways={vi.fn()}
        approval={{ id: "draft_inst_1", tool: "update_agent_instructions", args: { target: "SOUL", content: "نص" } }}
      />,
    );
    expect(screen.queryByRole("button", { name: "اعتمد هذا النوع تلقائيًا ضمن حد…" })).toBeNull();
  });

  it("is absent for discount_create when onAlways is missing", () => {
    render(
      <UnifiedApprovalCard
        busy={false}
        onDecide={vi.fn()}
        approval={{ id: "draft_disc_2", tool: "discount_create", args: { amount: 10 } }}
      />,
    );
    expect(screen.queryByRole("button", { name: "اعتمد هذا النوع تلقائيًا ضمن حد…" })).toBeNull();
  });
});
