import React from "react";
import { Copy, FileSpreadsheet, Image as ImageIcon, Layers, X } from "lucide-react";
import { toast } from "sonner";
import type { UnifiedChatMessage } from "./types";

export interface ExtractedArtifact {
  id: string;
  kind: "table" | "card" | "image";
  title: string;
  csv?: string;
  previewText?: string;
  imageUrl?: string;
}

const TABLE_SEP = /^\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?$/;

function splitCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());
}

/** Extracts tables, A2UI cards, and images from a chat transcript into a previewable Artifacts list. */
export function extractArtifacts(messages: UnifiedChatMessage[]): ExtractedArtifact[] {
  const artifacts: ExtractedArtifact[] = [];
  for (const msg of messages) {
    if (Array.isArray(msg.attachments)) {
      for (const att of msg.attachments) {
        if (att.type === "image" && att.dataUrl) {
          artifacts.push({
            id: `img:${msg.id}:${att.id}`,
            kind: "image",
            title: att.name || "صورة مرفقة",
            imageUrl: att.dataUrl,
          });
        }
      }
    }
    if (msg.role !== "agent" || !msg.text) continue;
    const lines = msg.text.split("\n");
    for (let i = 0; i < lines.length; i += 1) {
      const trimmed = (lines[i] ?? "").trim();
      if (trimmed.startsWith("```maxp-card") || trimmed.startsWith("```a2ui-card")) {
        const buf: string[] = [];
        let j = i + 1;
        while (j < lines.length && !(lines[j] ?? "").trim().startsWith("```")) {
          buf.push(lines[j] ?? "");
          j += 1;
        }
        try {
          const parsed = JSON.parse(buf.join("\n")) as { title?: string; subtitle?: string };
          artifacts.push({
            id: `card:${msg.id}:${i}`,
            kind: "card",
            title: parsed.title || "بطاقة بيانات",
            previewText: parsed.subtitle || buf.join("\n").slice(0, 220),
          });
        } catch {
          // ignore malformed block
        }
        i = j;
        continue;
      }

      const next = (lines[i + 1] ?? "").trim();
      if (trimmed.includes("|") && next.includes("|") && TABLE_SEP.test(next)) {
        const head = splitCells(trimmed);
        const rows: string[][] = [];
        let j = i + 2;
        while (j < lines.length && (lines[j] ?? "").includes("|")) {
          rows.push(splitCells(lines[j] ?? ""));
          j += 1;
        }
        const esc = (cell: string) => (/[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell);
        const csv = `\uFEFF${[head, ...rows].map((r) => r.map((c) => esc(c ?? "")).join(",")).join("\r\n")}`;
        artifacts.push({
          id: `tbl:${msg.id}:${i}`,
          kind: "table",
          title: `جدول (${rows.length} صف × ${head.length} عمود)`,
          csv,
          previewText: head.join(" · "),
        });
        i = j - 1;
      }
    }
  }
  return artifacts.reverse();
}

export const ArtifactsPane: React.FC<{ artifacts: ExtractedArtifact[]; onClose: () => void }> = ({ artifacts, onClose }) => {
  const downloadCsv = (art: ExtractedArtifact) => {
    if (!art.csv) return;
    const blob = new Blob([art.csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `maxp-artifact-${Date.now()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.success("تم تنزيل ملف Excel (CSV)");
  };

  return (
    <aside
      aria-label="المخرجات والملفات"
      className="flex w-[320px] shrink-0 flex-col border-s border-border/70 bg-surface-subtle max-[1180px]:w-[280px]"
    >
      <div className="flex items-center justify-between border-b border-border/60 px-3.5 py-2.5">
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-foreground">
          <Layers className="size-4 text-petrol" />
          المخرجات ({artifacts.length})
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="إغلاق لوحة المخرجات"
          className="rounded-md p-1 text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3">
        {artifacts.map((art) => (
          <div key={art.id} className="rounded-xl border border-border/70 bg-card p-2.5 text-xs space-y-2">
            <div className="flex items-center gap-1.5 font-medium text-foreground">
              {art.kind === "table" ? (
                <FileSpreadsheet className="size-3.5 text-petrol" />
              ) : art.kind === "image" ? (
                <ImageIcon className="size-3.5 text-petrol" />
              ) : (
                <Layers className="size-3.5 text-petrol" />
              )}
              <span className="truncate">{art.title}</span>
            </div>
            {art.imageUrl && (
              <img src={art.imageUrl} alt={art.title} className="max-h-40 w-full rounded-lg border border-border/60 object-cover" />
            )}
            {art.previewText && <p className="line-clamp-3 text-[11px] text-muted-foreground">{art.previewText}</p>}
            {art.csv && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => downloadCsv(art)}
                  className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-surface px-2 py-1 text-[11px] font-medium text-foreground hover:bg-surface-hover cursor-pointer"
                >
                  <FileSpreadsheet className="size-3 text-petrol" />
                  تصدير Excel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(art.csv ?? "");
                    toast.success("تم نسخ الجدول");
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-surface px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <Copy className="size-3" />
                  نسخ
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </aside>
  );
};
