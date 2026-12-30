import React from "react";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { OrderCallTimeline } from "../OrderCallTimeline";

const calls = vi.hoisted(() => ["reached", "unreached", "callback", null].map((result, id) => ({ id: String(id), userId: "u", durationSeconds: 0, result, createdAt: "2026-12-27T10:00:00Z" })));
vi.mock("../../../services/apiClient", () => ({ apiClient: { get: () => Promise.resolve({ data: { success: true, data: calls } }) } }));

it("names each result without calling a staff call an AI call or an answered order confirmed", async () => {
  const { container } = render(<OrderCallTimeline orderId="o" />);
  expect(await screen.findByText("سجل المكالمات")).toBeTruthy();
  for (const name of ["تم الرد", "لم يتم الرد", "طلب معاودة الاتصال", "النتيجة غير مسجلة"]) expect(screen.getByText(name)).toBeTruthy();
  expect(container.textContent).not.toMatch(/unreached|AI Voice|التأكيد/);
});
