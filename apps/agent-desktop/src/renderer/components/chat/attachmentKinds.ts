import type { UnifiedAttachment } from "./types";

export type UnifiedAttachmentType = UnifiedAttachment["type"];

/** MIME fallbacks for browsers/OSes that leave `file.type` empty or generic. */
const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  avif: "image/avif",
  heic: "image/heic",
  heif: "image/heif",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  opus: "audio/ogg",
  aac: "audio/aac",
  flac: "audio/flac",
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12",
  csv: "text/csv",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

const IMAGE_EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "gif", "bmp", "avif", "heic", "heif"]);
const AUDIO_EXTENSIONS = new Set(["ogg", "oga", "mp3", "m4a", "wav", "opus", "aac", "flac"]);
const EXCEL_MIMES = new Set([
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel.sheet.macroenabled.12",
]);
const WORD_MIMES = new Set([
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-word.document.macroenabled.12",
]);

/** `.xls` / `.doc` stay selectable so the user gets a precise re-save hint. */
export const SUPPORTED_ATTACHMENT_ACCEPT = [
  "image/*",
  "audio/*",
  ".pdf",
  ".xlsx",
  ".xlsm",
  ".csv",
  ".docx",
  ".xls",
  ".doc",
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel.sheet.macroEnabled.12",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
].join(",");

/** Turn a desktop screenshot data URL into a normal image attachment. */
export function screenshotAttachment(dataUrl: string, now = Date.now()): UnifiedAttachment | null {
  const value = String(dataUrl || "");
  if (!value.startsWith("data:image/")) return null;
  const mime = /^data:(image\/[a-z0-9.+-]+)[;,]/i.exec(value)?.[1];
  return {
    id: `att_screen_${now}`,
    type: "image",
    mimeType: mime || "image/png",
    name: "لقطة شاشة",
    dataUrl: value,
  };
}

export type AttachmentRejection = "legacy_excel" | "legacy_word" | "unsupported";

export type AttachmentClassification =
  | { ok: true; type: UnifiedAttachmentType; mimeType: string }
  | { ok: false; reason: AttachmentRejection };

function extensionOf(name: string): string {
  const clean = name.trim().toLowerCase();
  const dot = clean.lastIndexOf(".");
  return dot >= 0 ? clean.slice(dot + 1) : "";
}

/**
 * Decide how a picked file is presented and sent to the AI service.
 * Legacy binary Office formats cannot be parsed safely, so they are rejected
 * with a dedicated reason before upload instead of failing silently later.
 */
export function classifyAttachmentFile(file: {
  name?: string | null;
  type?: string | null;
}): AttachmentClassification {
  const name = String(file?.name || "").trim();
  const ext = extensionOf(name);
  const rawMime = String(file?.type || "").trim().toLowerCase();

  if (rawMime.startsWith("image/") || IMAGE_EXTENSIONS.has(ext)) {
    return { ok: true, type: "image", mimeType: rawMime.startsWith("image/") ? rawMime : MIME_BY_EXTENSION[ext] || "image/jpeg" };
  }
  if (rawMime.startsWith("audio/") || AUDIO_EXTENSIONS.has(ext)) {
    return { ok: true, type: "audio", mimeType: rawMime.startsWith("audio/") ? rawMime : MIME_BY_EXTENSION[ext] || "audio/ogg" };
  }
  if (ext === "pdf" || rawMime === "application/pdf") {
    return { ok: true, type: "pdf", mimeType: "application/pdf" };
  }

  // CSV first: Windows may report it as application/vnd.ms-excel.
  if (ext === "csv" || rawMime === "text/csv") {
    return { ok: true, type: "excel", mimeType: "text/csv" };
  }
  if (ext === "xls" || ext === "xlsb" || rawMime === "application/vnd.ms-excel") {
    return { ok: false, reason: "legacy_excel" };
  }
  if (ext === "doc" || rawMime === "application/msword") {
    return { ok: false, reason: "legacy_word" };
  }
  if (ext === "xlsx" || ext === "xlsm" || EXCEL_MIMES.has(rawMime)) {
    return {
      ok: true,
      type: "excel",
      mimeType: MIME_BY_EXTENSION[ext] || rawMime || MIME_BY_EXTENSION.xlsx,
    };
  }
  if (ext === "docx" || WORD_MIMES.has(rawMime)) {
    return {
      ok: true,
      type: "word",
      mimeType: WORD_MIMES.has(rawMime) ? rawMime : MIME_BY_EXTENSION.docx,
    };
  }
  return { ok: false, reason: "unsupported" };
}
