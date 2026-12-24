// @vitest-environment jsdom
import React, { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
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
