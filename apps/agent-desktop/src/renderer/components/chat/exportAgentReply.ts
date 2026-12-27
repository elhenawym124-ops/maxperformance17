import { jsPDF } from "jspdf";
import { bridge } from "@/lib/desktopTransport";
import {
  A4,
  readReplyPalette,
  renderReplyExport,
  replyExportStem,
  sliceReplyPdfPages,
  type ReplyExportFormat,
} from "./replyExportCore";

export interface AgentReplyExportInput {
  agentName: string;
  text: string;
  at?: string | null;
}

export type AgentReplyExportResult = "saved" | "cancelled";

async function waitForReplyFonts(sample: string): Promise<void> {
  if (typeof document === "undefined" || !("fonts" in document) || !document.fonts) return;
  try {
    await Promise.all([
      document.fonts.load('400 20px "IBM Plex Sans Arabic"', sample),
      document.fonts.load('600 20px "IBM Plex Sans Arabic"', sample),
      document.fonts.load('700 26px "IBM Plex Sans Arabic"', sample),
    ]);
    await document.fonts.ready;
  } catch {
    // Fall back to the system Arabic face when the bundled font cannot be loaded.
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

/** Renders one agent reply and saves it as PNG or PDF through the native save dialog. */
export async function exportAgentReply(
  input: AgentReplyExportInput,
  format: ReplyExportFormat,
): Promise<AgentReplyExportResult> {
  if (!input.text.trim()) throw new Error("لا يوجد رد لتصديره");
  await waitForReplyFonts(`${input.agentName} ${input.text}`);
  const rendered = renderReplyExport({
    text: input.text,
    meta: { agentName: input.agentName, at: input.at },
    palette: readReplyPalette(),
  });
  const stem = replyExportStem(input.agentName);

  if (format === "png") {
    const result = await bridge().os.saveExport(stem, "png", rendered.canvas.toDataURL("image/png"));
    if (!result.success) throw new Error(result.error);
    return result.saved ? "saved" : "cancelled";
  }

  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4", compress: true });
  sliceReplyPdfPages(rendered).forEach((page, index) => {
    if (index > 0) pdf.addPage();
    pdf.addImage(
      page.dataUrl,
      "JPEG",
      A4.marginMm,
      A4.marginMm,
      page.widthMm,
      page.heightMm,
      undefined,
      "FAST",
    );
  });
  const bytes = new Uint8Array(pdf.output("arraybuffer") as ArrayBuffer);
  const result = await bridge().os.saveExport(stem, "pdf", `data:application/pdf;base64,${bytesToBase64(bytes)}`);
  if (!result.success) throw new Error(result.error);
  return result.saved ? "saved" : "cancelled";
}
