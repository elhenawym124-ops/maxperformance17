import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSendMessage } from "../useSendMessage";

const upload = vi.hoisted(() => vi.fn());
vi.mock("../../../services/uploadService", () => ({ uploadService: { uploadConversationFile: upload } }));
vi.mock("../../../services/apiClient", () => ({ apiClient: { post: vi.fn() } }));

const send = async (file: File) => {
  const { result } = renderHook(() => useSendMessage());
  let outcome: unknown;
  await act(async () => {
    outcome = await result.current.sendFileMessage("chat-1", file, "company-1").catch((error: Error) => error);
  });
  return outcome;
};

describe("sending files in the Messenger inbox", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    upload.mockReset().mockResolvedValue({ success: true, data: [{ messageId: "m1", fullUrl: "u", originalName: "n", size: 1 }] });
  });

  it.each([
    ["voice-1.webm", "audio/webm"],
    ["offer.pdf", "application/pdf"],
    ["photo.png", "image/png"],
  ])("sends %s", async (name, type) => {
    const file = new File(["data"], name, { type });
    expect(await send(file)).toMatchObject({ id: "m1", status: "sent" });
    expect(upload).toHaveBeenCalledWith("chat-1", file);
  });

  it("refuses a file above Messenger's limit", async () => {
    const file = new File(["data"], "film.mp4", { type: "video/mp4" });
    Object.defineProperty(file, "size", { value: 26 * 1024 * 1024 });
    expect(await send(file)).toEqual(new Error("حجم الملف أكبر من 25 ميجابايت"));
    expect(upload).not.toHaveBeenCalled();
  });

  it("shows the server's reason, such as a closed reply window", async () => {
    upload.mockResolvedValue({ success: false, error: "WINDOW_EXPIRED", message: "انتهت نافذة الـ 24 ساعة" });
    expect(await send(new File(["data"], "a.png", { type: "image/png" }))).toEqual(new Error("انتهت نافذة الـ 24 ساعة"));
  });
});
