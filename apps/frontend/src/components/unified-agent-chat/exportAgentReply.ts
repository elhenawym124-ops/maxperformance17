import {
  A4,
  readReplyPalette,
  renderReplyExport,
  replyExportFilename,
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
    // Fall back to the system Arabic face when the web font cannot be loaded.
  }
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Builds and downloads one agent reply as a PNG image or an A4 PDF. */
export async function exportAgentReply(
  input: AgentReplyExportInput,
  format: ReplyExportFormat,
): Promise<AgentReplyExportResult> {
  if (!input.text.trim()) throw new Error("لا يوجد رد لتصديره");
  await waitForReplyFonts(`${input.agentName} ${input.text}`);
  const rendered = renderReplyExport({
    text: input.text,
    meta: { agentName: input.agentName, at: input.at },
    palette: readReplyPalette("polaris-track"),
  });

  if (format === "png") {
    const blob = await new Promise<Blob | null>((resolve) => rendered.canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("تعذر تجهيز الصورة");
    downloadBlob(blob, replyExportFilename(input.agentName, "png"));
    return "saved";
  }

  const { jsPDF } = await import("jspdf");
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
  downloadBlob(pdf.output("blob"), replyExportFilename(input.agentName, "pdf"));
  return "saved";
}
