// @vitest-environment jsdom
import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { FileDrop } from "./FileDrop";
import { UnifiedChatComposer } from "./UnifiedChatComposer";
import type { UnifiedAttachment } from "./types";

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), info: vi.fn(), success: vi.fn() },
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const onSend = vi.fn();

function Harness() {
  const [input, setInput] = useState("");
  const [attachments, setAttachments] = useState<UnifiedAttachment[]>([]);
  return (
    <div>
      <UnifiedChatComposer
        agentName="نور"
        mode="manager"
        onModeChange={() => {}}
        input={input}
        setInput={setInput}
        attachments={attachments}
        setAttachments={setAttachments}
        sending={false}
        onSend={onSend}
        onStop={() => {}}
      />
      <pre data-testid="attachments">
        {JSON.stringify(attachments.map(({ type, mimeType, name }) => ({ type, mimeType, name })))}
      </pre>
    </div>
  );
}

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

describe("UnifiedChatComposer Excel/Word attachments", () => {
  it("accepts xlsx and docx uploads and exposes their classified types", async () => {
    const { container } = render(<Harness />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput.accept).toContain(".xlsx");
    expect(fileInput.accept).toContain(".docx");
    expect(fileInput.accept).toContain("application/pdf");

    const xlsx = new File(["fake-xlsx"], "students.xlsx", { type: XLSX_MIME });
    const docx = new File(["fake-docx"], "report.docx", { type: DOCX_MIME });
    fireEvent.change(fileInput, { target: { files: [xlsx, docx] } });

    await waitFor(() => {
      expect(screen.getByTestId("attachments").textContent).toContain("report.docx");
    });
    const state = JSON.parse(screen.getByTestId("attachments").textContent || "[]");
    expect(state).toEqual([
      { type: "excel", mimeType: XLSX_MIME, name: "students.xlsx" },
      { type: "word", mimeType: DOCX_MIME, name: "report.docx" },
    ]);
  });

  it("does not attach legacy .xls and shows a re-save hint", async () => {
    const { container } = render(<Harness />);
    const fileInput = container.querySelector('input[type="file"]') as HTMLInputElement;
    const legacy = new File(["legacy"], "old.xls", { type: "application/vnd.ms-excel" });

    fireEvent.change(fileInput, { target: { files: [legacy] } });

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith(expect.stringContaining(".xlsx"));
    });
    expect(screen.getByTestId("attachments").textContent).toBe("[]");
  });
});

describe("quick commands and long text", () => {
  const field = () => screen.getByRole("textbox") as HTMLTextAreaElement;
  const write = (value: string) => fireEvent.change(field(), { target: { value } });

  it("Enter picks the highlighted command instead of sending the slash", () => {
    render(<Harness />);
    write("/");
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
    expect(field().value).toContain("راجع محادثاتك");
  });

  it("a command keeps what was already written", async () => {
    render(<Harness />);
    write("ركز على القاهرة");
    await userEvent.click(screen.getByLabelText("إضافة"));
    await userEvent.click(await screen.findByRole("menuitem", { name: "أوامر سريعة" }));
    fireEvent.click(screen.getByText("/تقرير"));
    expect(field().value).toMatch(/^ركز على القاهرة\n.+/);
  });

  it("keeps text over the limit whole, and says so instead of sending it", () => {
    render(<Harness />);
    write("ا".repeat(12_500));
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(field().value).toHaveLength(12_500);
    expect(screen.getByRole("alert")).toHaveTextContent("500");
    expect(onSend).not.toHaveBeenCalled();
  });
});

describe("pasted files, mentions and dictation", () => {
  const field = () => screen.getByRole("textbox") as HTMLTextAreaElement;
  const write = (value: string) => fireEvent.change(field(), { target: { value } });
  const names = () => JSON.parse(screen.getByTestId("attachments").textContent || "[]").map((item: { name: string }) => item.name);
  const picture = new File(["png"], "image.png", { type: "image/png" });
  const paste = (files: File[], text: string) => fireEvent.paste(field(), { clipboardData: { files, getData: () => text } });
  const lookup = vi.fn();
  const transcribe = vi.fn();
  beforeEach(() => {
    lookup.mockReset();
    transcribe.mockReset();
    Object.assign(window, { electronAPI: { search: { lookup }, voice: { transcribe } } });
  });

  it("attaches a pasted picture, but leaves copied cells to paste as text", async () => {
    render(<Harness />);
    expect(paste([picture], "الاسم\tالسعر")).toBe(true);
    expect(paste([picture], "")).toBe(false);
    await waitFor(() => expect(names()).toEqual(["image.png"]));
  });

  it("takes dropped files, and ignores dragged text", async () => {
    const onFiles = vi.fn();
    render(<FileDrop onFiles={onFiles}>المحادثة</FileDrop>);
    const area = screen.getByText("المحادثة");
    fireEvent.dragOver(area, { dataTransfer: { types: ["text/plain"] } });
    expect(screen.queryByText("أفلت الملفات هنا")).toBeNull();
    fireEvent.dragOver(area, { dataTransfer: { types: ["Files"] } });
    expect(screen.getByText("أفلت الملفات هنا")).toBeInTheDocument();
    fireEvent.drop(area, { dataTransfer: { types: ["Files"], files: [picture] } });
    expect(onFiles).toHaveBeenCalledWith([picture]);
    expect(screen.queryByText("أفلت الملفات هنا")).toBeNull();
  });

  it("puts the picked order in place of what followed the @, without sending", async () => {
    lookup.mockResolvedValue({
      success: true,
      items: [
        { kind: "order", id: "1", title: "ORD-104", detail: "سارة", text: "الأوردر ORD-104" },
        { kind: "customer", id: "2", title: "سارة", detail: "555-0100", text: "العميل سارة (555-0100)" },
      ],
    });
    render(<Harness />);
    write("راجع @104");
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
    await screen.findByRole("option", { name: /ORD-104/ });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(field().value).toBe("راجع الأوردر ORD-104 ");
    expect(onSend).not.toHaveBeenCalled();
    expect(lookup).toHaveBeenCalledWith("104");
  });

  it("lets a message with an unmatched @ or an address be sent", async () => {
    lookup.mockResolvedValue({ success: true, items: [] });
    render(<Harness />);
    write("ابعت على a@b.com");
    expect(screen.queryByRole("listbox")).toBeNull();
    write("كلم @فلان النهارده");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it("writes what was said after what was typed, and lets go of the microphone", async () => {
    const release = vi.fn();
    const recorder = { mimeType: "audio/webm", start: vi.fn(), stop() { (this as never as MediaRecorder).ondataavailable?.({ data: new Blob(["x"]) } as BlobEvent); (this as never as MediaRecorder).onstop?.({} as Event); } };
    vi.stubGlobal("MediaRecorder", vi.fn(() => recorder));
    Object.assign(navigator, { mediaDevices: { getUserMedia: vi.fn(async () => ({ getTracks: () => [{ stop: release }] })) } });
    transcribe.mockResolvedValue({ success: true, text: "كام أوردر النهارده" });
    render(<Harness />);
    write("سؤال:");
    fireEvent.click(screen.getByRole("button", { name: "إملاء بالصوت" }));
    fireEvent.click(await screen.findByRole("button", { name: "إنهاء التسجيل" }));
    await waitFor(() => expect(field().value).toBe("سؤال: كام أوردر النهارده"));
    expect(transcribe.mock.calls[0][0]).toMatch(/^data:audio\/webm/);
    expect(release).toHaveBeenCalled();
    expect(onSend).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "إملاء بالصوت" }));
    fireEvent.click(await screen.findByRole("button", { name: "إلغاء التسجيل" }));
    expect(transcribe).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
