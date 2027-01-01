// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { OrderConfirmationVoiceCard } from "./OrderConfirmationVoiceCard";

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock("../../../services/api", () => ({ default: api }));
vi.mock("sonner", () => ({ toast }));

const answer = (data: object) => ({ data: { data: { enabled: false, startHour: 10, endHour: 22, realCallsReady: true, ...data } } });
const theSwitch = () => screen.getByRole("switch");

// jsdom has no PointerEvent, and the shared switch makes one on each press.
vi.stubGlobal("PointerEvent", MouseEvent);
beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

test("not available yet: off, cannot be switched, and nothing else to set", async () => {
  api.get.mockResolvedValue(answer({ realCallsReady: false }));
  render(<OrderConfirmationVoiceCard />);
  await screen.findByText("لسه مش متاحة");
  expect(theSwitch().getAttribute("aria-checked")).toBe("false");
  fireEvent.click(theSwitch());
  expect(api.put).not.toHaveBeenCalled();
  expect(screen.queryByRole("combobox")).toBeNull();
});

test("switching on is saved at once and shows the hours", async () => {
  api.get.mockResolvedValue(answer({}));
  api.put.mockResolvedValue(answer({ enabled: true }));
  render(<OrderConfirmationVoiceCard />);
  await screen.findByText("مقفولة");
  fireEvent.click(theSwitch());
  await screen.findByText("شغالة على كل أوردر جديد من المتجر");
  expect(api.put).toHaveBeenCalledWith("/voice/settings", { enabled: true });
  expect(screen.getAllByRole("combobox")).toHaveLength(2);
});

test("a refused change leaves the switch as it was", async () => {
  api.get.mockResolvedValue(answer({}));
  api.put.mockRejectedValue({ response: { data: { message: "المكالمات لسه مش متاحة" } } });
  render(<OrderConfirmationVoiceCard />);
  await screen.findByText("مقفولة");
  fireEvent.click(theSwitch());
  await waitFor(() => expect(toast.error).toHaveBeenCalledWith("المكالمات لسه مش متاحة"));
  expect(theSwitch().getAttribute("aria-checked")).toBe("false");
});
