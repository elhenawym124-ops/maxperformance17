// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import {
  LegacyOrderSuggestionCard,
  LegacyOrderSuggestion,
} from "../customer-profile/LegacyOrderSuggestionCard";

const sampleSuggestion: LegacyOrderSuggestion = {
  customerName: "سلمى طارق",
  customerPhone: "01012345678",
  productName: "كوتشي سوان",
  productColor: "أبيض",
  productSize: "39",
  productPrice: 480,
  quantity: 1,
  city: "القاهرة",
  customerAddress: "المعادي شارع النصر عمارة 14",
  confidence: 0.9,
  hasPreConnectionHistory: true,
  evidenceSnippets: [
    {
      sender: "customer",
      text: "عايزة احجز كوتشي سوان أبيض مقاس 39 رقمي 01012345678",
    },
  ],
};

describe("LegacyOrderSuggestionCard", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders extracted order details and approves on 1-click", () => {
    const onApprove = vi.fn();
    const onDismiss = vi.fn();

    render(
      <LegacyOrderSuggestionCard
        suggestion={sampleSuggestion}
        approving={false}
        dismissing={false}
        onApprove={onApprove}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByText("أوردر مقترح من المحادثة")).toBeDefined();
    expect(screen.getByText("قبل ربط الصفحة")).toBeDefined();
    expect(screen.getByText("كوتشي سوان")).toBeDefined();
    expect(screen.getByText("01012345678")).toBeDefined();

    fireEvent.click(screen.getByText("اعتماد وتسجيل الأوردر"));
    expect(onApprove).toHaveBeenCalledTimes(1);
    expect(onApprove).toHaveBeenCalledWith(
      expect.objectContaining({
        productName: "كوتشي سوان",
        productPrice: 480,
        customerPhone: "01012345678",
        city: "القاهرة",
      }),
    );
  });

  it("allows inline edits before approval and supports dismiss", () => {
    const onApprove = vi.fn();
    const onDismiss = vi.fn();

    render(
      <LegacyOrderSuggestionCard
        suggestion={sampleSuggestion}
        approving={false}
        dismissing={false}
        onApprove={onApprove}
        onDismiss={onDismiss}
      />,
    );

    fireEvent.click(screen.getByText("تعديل"));
    const priceInput = screen.getByPlaceholderText("السعر");
    fireEvent.change(priceInput, { target: { value: "520" } });

    fireEvent.click(screen.getByText("اعتماد وتسجيل الأوردر"));
    expect(onApprove).toHaveBeenCalledWith(
      expect.objectContaining({
        productPrice: 520,
      }),
    );

    fireEvent.click(screen.getByText("تجاهل"));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("displays AI vision image badge and multi-piece total when quantity > 1", () => {
    const onApprove = vi.fn();
    const onDismiss = vi.fn();

    render(
      <LegacyOrderSuggestionCard
        suggestion={{
          ...sampleSuggestion,
          productName: "سوت ريب شتوي قطعتين",
          productPrice: 745,
          shippingCost: 70,
          quantity: 2,
          extractionSource: "ai",
          imagesAnalyzed: 2,
        }}
        approving={false}
        dismissing={false}
        onApprove={onApprove}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByText("AI + 2 صور")).toBeDefined();
    expect(screen.getByText(/الإجمالي.*1,560/)).toBeDefined();
  });

  it("displays waitlist badge, multi-item breakdown, and audio indicator cleanly", () => {
    const onApprove = vi.fn();
    const onDismiss = vi.fn();

    render(
      <LegacyOrderSuggestionCard
        suggestion={{
          ...sampleSuggestion,
          orderStatus: "waitlist_or_preorder",
          statusNote: "المنتج غير متوفر حالياً — حجز انتظار",
          shippingCost: 70,
          extractionSource: "ai",
          imagesAnalyzed: 1,
          audiosAnalyzed: 1,
          items: [
            { productName: "سوت شتوي", productColor: "نبيتي", productSize: "3XL", productPrice: 550, quantity: 1 },
            { productName: "بنطلون جوخ", productColor: "أسود", productSize: "XL", productPrice: 385, quantity: 1 },
          ],
        }}
        approving={false}
        dismissing={false}
        onApprove={onApprove}
        onDismiss={onDismiss}
      />,
    );

    expect(screen.getByText("انتظار توفر المخزون")).toBeDefined();
    expect(screen.getByText("AI + 1 صور + 1 صوت")).toBeDefined();
    expect(screen.getByText("تسجيل كطلب انتظار")).toBeDefined();
    expect(screen.getByText("سوت شتوي")).toBeDefined();
    expect(screen.getByText("بنطلون جوخ")).toBeDefined();
    expect(screen.getByText("1,005 ج.م")).toBeDefined();
  });
});
