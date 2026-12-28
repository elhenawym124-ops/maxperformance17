import React, { useState } from "react";
import { Check, Copy, FileSpreadsheet } from "lucide-react";
import { BARE_LINK, bareLinkHref } from "../../../lib/agentLinks";

/**
 * Minimal renderer for agent replies: Arabic prose with the occasional `**bold**`,
 * `` `code` ``, bullet or numbered list, or pipe table. Enough to keep raw markdown
 * marks off a merchant screen without pulling a markdown parser into the admin bundle.
 */
const INLINE = new RegExp(
  String.raw`(!\[[^\]\n]*\]\([^)\n]+\)|\[[^\]\n]+\]\([^)\n]+\)|\*\*[^*\n]+\*\*|\x60[^\x60\n]+\x60|${BARE_LINK})`,
  "g",
);

const SAFE_URL = /^(?:\/(?!\/)|https?:\/\/|data:image\/)/i;

/**
 * Latin/digit runs inside Arabic prose. A phone number or `WhatsApp Business API`
 * left un-isolated gets re-ordered by the RTL paragraph ("+20 10 93806676" used to
 * render as "10 20+ 93806676"), which makes the value uncopyable. The run must hold
 * the whole value: split at the comma, `80,000` renders as "000,80".
 */
const LTR_WORD = String.raw`[A-Za-z0-9+](?:[A-Za-z0-9+._:/@#%&?=()[\]-]|,(?=\d))*`;
const LTR_RUN = String.raw`${LTR_WORD}(?:[ \u00A0]+${LTR_WORD})*`;

/** Pure figure/punctuation runs are telemetry: mono + tabular, never Arabic-lettered. */
const TELEMETRY = /^[\d+().,:\-−#$\s%]+$/;

/** `-5%`, `#1234`, `$50`: the sign belongs to the figure, or RTL flips it to the far side. */
const FIGURE_PREFIX = /(?:^|[\s(:])[-−#$]$/;

/**
 * Where an LTR run really ends. A closing bracket opened outside the run, or
 * sentence punctuation after it, belongs to the Arabic text: isolating `3)` out of
 * "(3)" renders "((3", and `66.67%.` throws the full stop to the wrong side.
 */
function ltrLength(raw: string): number {
  let depth = 0;
  let end = raw.length;
  for (let i = 0; i < raw.length; i += 1) {
    if (raw[i] === "(" || raw[i] === "[") depth += 1;
    else if ((raw[i] === ")" || raw[i] === "]") && --depth < 0) {
      end = i;
      break;
    }
  }
  return raw.slice(0, end).replace(/[\s.:?=([-]+$/, "").length;
}

function Bidi({ text }: { text: string }) {
  if (!text) return null;
  const nodes: React.ReactNode[] = [];
  const pattern = new RegExp(LTR_RUN, "g");
  let cursor = 0;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    const end = match.index + ltrLength(match[0]);
    const before = text.slice(Math.max(0, match.index - 2), match.index);
    const signed = /^\d/.test(match[0]) && FIGURE_PREFIX.test(before);
    const start = signed ? match.index - 1 : match.index;
    const core = text.slice(start, end);
    if (start > cursor) nodes.push(text.slice(cursor, start));
    nodes.push(
      <bdi
        key={`bdi-${start}`}
        dir="ltr"
        className={TELEMETRY.test(core) ? "font-mono tabular-nums" : undefined}
      >
        {core}
      </bdi>,
    );
    cursor = end;
    pattern.lastIndex = end;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return <>{nodes}</>;
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {text
        .split(INLINE)
        .filter(Boolean)
        .map((part, index) => {
          if (part.startsWith("![") && part.endsWith(")")) {
            const imgMatch = /^!\[([^\]\n]*)\]\(([^)\n]+)\)$/.exec(part);
            if (imgMatch && SAFE_URL.test(imgMatch[2].trim())) {
              const imgUrl = imgMatch[2].trim();
              return (
                <a
                  key={index}
                  href={imgUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="my-1.5 block max-w-[360px] overflow-hidden rounded-lg border border-border/70 bg-card"
                >
                  <img
                    src={imgUrl}
                    alt={imgMatch[1] || "تقرير"}
                    className="max-h-72 w-full object-contain"
                    loading="lazy"
                  />
                </a>
              );
            }
          }
          if (part.startsWith("[") && part.endsWith(")")) {
            const linkMatch = /^\[([^\]\n]+)\]\(([^)\n]+)\)$/.exec(part);
            if (linkMatch && SAFE_URL.test(linkMatch[2].trim())) {
              const href = linkMatch[2].trim();
              return (
                <a
                  key={index}
                  href={href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
                >
                  <Bidi text={linkMatch[1]} />
                </a>
              );
            }
          }
          if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
            return (
              <strong key={index} className="font-semibold">
                <Inline text={part.slice(2, -2)} />
              </strong>
            );
          }
          const href = bareLinkHref(part.replace(/^`|`$/g, ""));
          if (href) {
            return (
              <a
                key={index}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all font-medium text-primary underline underline-offset-2 hover:text-primary/80"
              >
                <bdi dir="ltr">{part.replace(/^`|`$/g, "")}</bdi>
              </a>
            );
          }
          if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
            return (
              <code
                key={index}
                dir="ltr"
                className="rounded bg-muted/70 px-1 py-px font-mono text-[11.5px]"
              >
                {part.slice(1, -1)}
              </code>
            );
          }
          return <Bidi key={index} text={part} />;
        })}
    </>
  );
}

/** The `|---|:--:|` line that turns the row above it into a table header. */
const TABLE_RULE = /^\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?$/;

const tableCells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => cell.trim());

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  const [copied, setCopied] = useState(false);

  const exportCsv = () => {
    const esc = (cell: string) => (/[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell);
    const csv = `\uFEFF${[head, ...rows].map((r) => r.map((c) => esc(c ?? "")).join(",")).join("\r\n")}`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "table.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyTsv = async () => {
    try {
      await navigator.clipboard.writeText([head, ...rows].map((r) => r.join("\t")).join("\n"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="my-2 overflow-hidden rounded-lg border border-border/70">
      <div className="flex items-center justify-end gap-1 border-b border-border/60 bg-muted/30 px-2 py-1">
        <button
          type="button"
          onClick={() => void copyTsv()}
          className="inline-flex h-5 items-center gap-1 rounded px-1.5 text-[10.5px] text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
        >
          {copied ? <Check className="size-3 text-primary" /> : <Copy className="size-3" />}
          <span>{copied ? "تم النسخ" : "نسخ"}</span>
        </button>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex h-5 items-center gap-1 rounded px-1.5 text-[10.5px] text-muted-foreground hover:bg-muted hover:text-primary cursor-pointer"
        >
          <FileSpreadsheet className="size-3" />
          <span>تصدير Excel</span>
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-border">
              {head.map((cell, index) => (
                <th key={index} className="whitespace-nowrap px-2 py-1.5 text-start font-semibold">
                  <Inline text={cell} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-b border-border/60 last:border-b-0">
                {head.map((_, index) => (
                  <td
                    key={index}
                    className={`px-2 py-1.5 align-top ${(row[index]?.length ?? 0) > 40 ? "min-w-52" : "min-w-24"}`}
                  >
                    <Inline text={row[index] ?? ""} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AgentChatMessageBody({ text }: { text: string }) {
  const blocks: React.ReactNode[] = [];
  const lines = text.split("\n");
  let items: string[] = [];
  /** First number of the open numbered list; null while the open list is bulleted. */
  let listStart: number | null = null;

  const flushList = () => {
    if (!items.length) return;
    const children = items.map((item, index) => (
      <li key={index}>
        <Inline text={item} />
      </li>
    ));
    blocks.push(
      listStart === null ? (
        <ul key={`list-${blocks.length}`} className="my-1 list-disc space-y-0.5 ps-4">
          {children}
        </ul>
      ) : (
        <ol
          key={`list-${blocks.length}`}
          start={listStart}
          className="my-1 list-decimal space-y-0.5 ps-5"
        >
          {children}
        </ol>
      ),
    );
    items = [];
  };

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const trimmed = line.trim();
    const bullet = /^[-•*]\s+(.*)$/.exec(trimmed);
    const numbered = bullet ? null : /^(\d{1,3})[.)]\s+(.*)$/.exec(trimmed);
    if (bullet || numbered) {
      if ((listStart === null) !== Boolean(bullet)) flushList();
      if (!items.length) listStart = numbered ? Number(numbered[1]) : null;
      items.push((bullet ? bullet[1] : numbered?.[2]) ?? "");
      continue;
    }
    flushList();
    if (!trimmed) {
      blocks.push(<div key={index} className="h-2" />);
      continue;
    }
    if (trimmed.startsWith("```maxp-card") || trimmed.startsWith("```a2ui-card")) {
      const jsonLines: string[] = [];
      let next = index + 1;
      while (next < lines.length && !(lines[next] ?? "").trim().startsWith("```")) {
        jsonLines.push(lines[next] ?? "");
        next += 1;
      }
      try {
        const card = JSON.parse(jsonLines.join("\n")) as {
          title?: string;
          subtitle?: string;
          badge?: string;
          metrics?: Array<{ label: string; value: string }>;
        };
        blocks.push(
          <div key={index} className="my-2 rounded-xl border border-primary/25 bg-primary/5 p-3 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">{card.title || "بطاقة بيانات"}</p>
                {card.subtitle && <p className="text-xs text-muted-foreground">{card.subtitle}</p>}
              </div>
              {card.badge && (
                <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-medium text-primary">
                  {card.badge}
                </span>
              )}
            </div>
            {Array.isArray(card.metrics) && card.metrics.length > 0 && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {card.metrics.slice(0, 6).map((m, mi) => (
                  <div key={mi} className="rounded-lg border border-border/60 bg-card px-2.5 py-1.5">
                    <p className="text-[11px] text-muted-foreground">{m.label}</p>
                    <p className="font-mono text-xs font-semibold text-foreground">{m.value}</p>
                  </div>
                ))}
              </div>
            )}
          </div>,
        );
        index = next;
        continue;
      } catch {
        // fall through to normal paragraph rendering if malformed
      }
    }
    const rule = (lines[index + 1] ?? "").trim();
    if (trimmed.includes("|") && rule.includes("|") && TABLE_RULE.test(rule)) {
      const rows: string[][] = [];
      let next = index + 2;
      while ((lines[next] ?? "").includes("|")) {
        rows.push(tableCells(lines[next] ?? ""));
        next += 1;
      }
      blocks.push(<Table key={index} head={tableCells(line)} rows={rows} />);
      index = next - 1;
      continue;
    }
    const heading = /^#{1,4}\s+(.*)$/.exec(trimmed);
    if (heading) {
      blocks.push(
        <p key={index} className="mt-1 font-semibold">
          <Inline text={heading[1] ?? ""} />
        </p>,
      );
      continue;
    }
    blocks.push(
      <p key={index} className="whitespace-pre-wrap text-pretty">
        <Inline text={line} />
      </p>,
    );
  }
  flushList();

  return <div className="space-y-0.5">{blocks}</div>;
}

// A reply being written re-renders the chat many times a second: parse only the text that changed.
export default React.memo(AgentChatMessageBody);
