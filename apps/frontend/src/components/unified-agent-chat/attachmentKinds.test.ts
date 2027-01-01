// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { classifyAttachmentFile, SUPPORTED_ATTACHMENT_ACCEPT } from "./attachmentKinds";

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
    expect(classifyAttachmentFile({ name: "reel.mp4", type: "video/mp4" })).toEqual({
      ok: true,
      type: "video",
      mimeType: "video/mp4",
    });
    expect(classifyAttachmentFile({ name: "clip.mov", type: "" })).toEqual({
      ok: true,
      type: "video",
      mimeType: "video/quicktime",
    });
  });

  it("accepts Office, media and video extensions in the file picker", () => {
    for (const token of [".xlsx", ".xlsm", ".csv", ".docx", ".xls", ".doc", ".pdf", "image/*", "video/*", ".mp4", ".mov", ".webm", "audio/*"]) {
      expect(SUPPORTED_ATTACHMENT_ACCEPT).toContain(token);
    }
  });
});
