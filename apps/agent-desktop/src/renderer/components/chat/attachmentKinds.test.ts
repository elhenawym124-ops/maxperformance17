// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { classifyAttachmentFile, screenshotAttachment, SUPPORTED_ATTACHMENT_ACCEPT } from "./attachmentKinds";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

describe("classifyAttachmentFile", () => {
  it("classifies modern Excel, CSV and Word files with MIME fallbacks", () => {
    expect(classifyAttachmentFile({ name: "students.xlsx", type: XLSX_MIME })).toEqual({
      ok: true,
      type: "excel",
      mimeType: XLSX_MIME,
    });
    expect(classifyAttachmentFile({ name: "students.xlsx", type: "" })).toEqual({
      ok: true,
      type: "excel",
      mimeType: XLSX_MIME,
    });
    expect(classifyAttachmentFile({ name: "attendance.csv", type: "" })).toEqual({
      ok: true,
      type: "excel",
      mimeType: "text/csv",
    });
    // Windows sometimes reports CSV as the legacy Excel MIME — extension wins.
    expect(classifyAttachmentFile({ name: "attendance.csv", type: "application/vnd.ms-excel" })).toEqual({
      ok: true,
      type: "excel",
      mimeType: "text/csv",
    });
    expect(classifyAttachmentFile({ name: "report.docx", type: "" })).toEqual({
      ok: true,
      type: "word",
      mimeType: DOCX_MIME,
    });
    expect(classifyAttachmentFile({ name: "report.docx", type: "application/octet-stream" })).toEqual({
      ok: true,
      type: "word",
      mimeType: DOCX_MIME,
    });
  });

  it("rejects legacy binary .xls/.doc with a precise reason instead of sending them", () => {
    expect(classifyAttachmentFile({ name: "old.xls", type: "application/vnd.ms-excel" })).toEqual({
      ok: false,
      reason: "legacy_excel",
    });
    expect(classifyAttachmentFile({ name: "old.xls", type: "" })).toEqual({
      ok: false,
      reason: "legacy_excel",
    });
    expect(classifyAttachmentFile({ name: "old.doc", type: "application/msword" })).toEqual({
      ok: false,
      reason: "legacy_word",
    });
    expect(classifyAttachmentFile({ name: "old.doc", type: "" })).toEqual({
      ok: false,
      reason: "legacy_word",
    });
    expect(classifyAttachmentFile({ name: "archive.zip", type: "application/zip" })).toEqual({
      ok: false,
      reason: "unsupported",
    });
  });

  it("keeps existing image/audio/PDF classification intact", () => {
    expect(classifyAttachmentFile({ name: "photo.jpg", type: "image/jpeg" })).toEqual({
      ok: true,
      type: "image",
      mimeType: "image/jpeg",
    });
    expect(classifyAttachmentFile({ name: "photo.png", type: "" })).toEqual({
      ok: true,
      type: "image",
      mimeType: "image/png",
    });
    expect(classifyAttachmentFile({ name: "voice.ogg", type: "audio/ogg" })).toEqual({
      ok: true,
      type: "audio",
      mimeType: "audio/ogg",
    });
    expect(classifyAttachmentFile({ name: "invoice.pdf", type: "application/pdf" })).toEqual({
      ok: true,
      type: "pdf",
      mimeType: "application/pdf",
    });
  });

  it("accepts Office extensions in the file picker", () => {
    for (const token of [".xlsx", ".xlsm", ".csv", ".docx", ".xls", ".doc", ".pdf", "image/*", "audio/*"]) {
      expect(SUPPORTED_ATTACHMENT_ACCEPT).toContain(token);
    }
  });

  it("turns a captured screen into an image attachment and rejects non-image payloads", () => {
    const png = "data:image/png;base64,AAAA";
    expect(screenshotAttachment(png, 42)).toMatchObject({
      id: "att_screen_42",
      type: "image",
      mimeType: "image/png",
      name: "لقطة شاشة",
      dataUrl: png,
    });
    expect(screenshotAttachment("data:text/html;base64,AAAA")).toBeNull();
    expect(screenshotAttachment("")).toBeNull();
  });
});
