import React, { useMemo, useState } from "react";
import { BarChart3, Check, Copy, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { repairStreamingMarkdown, tokenizeCode } from "@/lib/codeHighlight";
import { bridge } from "@/lib/desktopTransport";
import { ChatChart, extractChartFromTable, type ChatChartSpec } from "./ChatChart";

/**
 * Minimal renderer for agent replies: Arabic prose with the occasional `**bold**`,
 * `` `code` ``, link, code block, bullet or numbered list, or pipe table. Enough to keep raw markdown
 * marks off a merchant screen without pulling a markdown parser into the admin bundle.
 */
const INLINE = /(!?\[[^\]\n]*\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>"'`،؛]+|\*\*[^*\n]+\*\*|`[^`\n]+`)/g;
const LINK = /^(!?)\[([^\]]*)\]\((.+)\)$/;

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

const isPlatformHost = (host: string) => host === "maxp.online" || host.endsWith(".maxp.online");

/**
 * Opens in the user's browser. A renamed link also names its site, and a picture is drawn only
 * from the platform: an agent repeats what customers write, and a picture's address can carry data out.
 */
function WebLink({ href, label, image }: { href: string; label: string; image?: boolean }) {
  let host = "";
  try {
    host = new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return <Bidi text={label || href} />;
  }
  const named = Boolean(label) && label !== href;
  return (
    <a href={href} target="_blank" rel="noreferrer" title={href} className="break-words text-primary underline underline-offset-2">
      {image && isPlatformHost(host) ? (
        <img src={href} alt={label} loading="lazy" className="my-1 max-h-72 max-w-full rounded-lg border border-border/70" />
      ) : (
        <>
          {named ? <Bidi text={label} /> : <bdi dir="ltr">{href}</bdi>}
          {named && !isPlatformHost(host) && !label.includes(host) && (
            <>
              {" "}
              <bdi dir="ltr">({host})</bdi>
            </>
          )}
        </>
      )}
    </a>
  );
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {text
        .split(INLINE)
        .filter(Boolean)
        .map((part, index) => {
          if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
            return (
              <strong key={index} className="font-semibold">
                <Inline text={part.slice(2, -2)} />
              </strong>
            );
          }
          if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
            return (
              <code
                key={index}
                dir="ltr"
                className="rounded bg-muted/70 px-1 py-px font-mono text-[13px]"
              >
                {part.slice(1, -1)}
              </code>
            );
          }
          const link = LINK.exec(part);
          if (link) return <WebLink key={index} href={link[3]} label={link[2].trim()} image={link[1] === "!"} />;
          if (/^https?:\/\//.test(part)) {
            const href = part.replace(/[.,:;!?)\]»]+$/, "");
            return (
              <React.Fragment key={index}>
                <WebLink href={href} label="" />
                {part.slice(href.length)}
              </React.Fragment>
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
  const [showChart, setShowChart] = useState(false);
  const chartSpec = useMemo(() => extractChartFromTable(head, rows), [head, rows]);

  const exportCsv = async () => {
    try {
      const api = typeof window !== "undefined" ? bridge() : null;
      if (api?.os?.saveCsv) {
        const res = await api.os.saveCsv("table", head, rows);
        if (!res.success) toast.error(res.error);
        else if (res.saved) toast.success("تم تصدير الجدول بصيغة Excel (CSV)");
        return;
      }
    } catch {
      // Fallback below when running outside desktop bridge (e.g. unit tests).
    }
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
      const tsv = [head, ...rows].map((r) => r.join("\t")).join("\n");
      await navigator.clipboard.writeText(tsv);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("تعذر نسخ الجدول");
    }
  };

  return (
    <div className="my-2 overflow-hidden rounded-lg border border-border/70">
      <div className="flex items-center justify-end gap-1 border-b border-border/60 bg-surface-subtle/70 px-2 py-1">
        {chartSpec && (
          <button
            type="button"
            onClick={() => setShowChart((v) => !v)}
            aria-pressed={showChart}
            className="instant-hover inline-flex h-6 items-center gap-1 rounded px-2 text-[12px] text-muted-foreground cursor-pointer hover:bg-surface-hover hover:text-petrol"
          >
            <BarChart3 className="size-3" />
            <span>{showChart ? "عرض الجدول" : "رسم بياني"}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => void copyTsv()}
          className="inline-flex h-6 items-center gap-1 rounded px-2 text-[12px] text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-foreground"
        >
          {copied ? <Check className="size-3 text-petrol" /> : <Copy className="size-3" />}
          <span>{copied ? "تم النسخ" : "نسخ"}</span>
        </button>
        <button
          type="button"
          onClick={() => void exportCsv()}
          className="inline-flex h-6 items-center gap-1 rounded px-2 text-[12px] text-muted-foreground transition-colors cursor-pointer hover:bg-surface-hover hover:text-petrol"
        >
          <FileSpreadsheet className="size-3" />
          <span>تصدير Excel</span>
        </button>
      </div>
      {showChart && chartSpec ? (
        <div className="p-2">
          <ChatChart spec={chartSpec} />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-border">
                {head.map((cell, index) => (
                  <th key={index} className="whitespace-nowrap px-2 py-2 text-start font-semibold">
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
                      className={`px-2 py-2 align-top ${(row[index]?.length ?? 0) > 40 ? "min-w-52" : "min-w-24"}`}
                    >
                      <Inline text={row[index] ?? ""} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function CodeBlock({ code, lang }: { code: string; lang: string }) {
  const [copied, setCopied] = useState(false);
  const tokens = useMemo(() => tokenizeCode(code, lang), [code, lang]);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error("تعذر نسخ الكود");
    }
  };

  return (
    <div className="my-2 overflow-hidden rounded-xl border border-border/70 bg-frame-sidebar/80">
      <div className="flex items-center justify-between border-b border-border/60 px-3 py-1 text-[11px] text-muted-foreground select-none">
        <span
          dir="ltr"
          data-lang={lang || "code"}
          className="font-mono uppercase tracking-wider before:content-[attr(data-lang)]"
        />
        <button
          type="button"
          onClick={() => void copyCode()}
          aria-label={copied ? "تم نسخ الكود" : "نسخ الكود"}
          className="instant-hover inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-surface-hover hover:text-foreground cursor-pointer"
        >
          {copied ? <Check className="size-3.5 text-petrol" /> : <Copy className="size-3.5" />}
        </button>
      </div>
      <pre dir="ltr" className="overflow-x-auto p-3 font-mono text-[13px] leading-relaxed text-foreground">
        <code>
          {tokens.map((tok, i) =>
            tok.kind === "plain" ? (
              <React.Fragment key={i}>{tok.text}</React.Fragment>
            ) : (
              <span key={i} className={`tok-${tok.kind}`}>
                {tok.text}
              </span>
            ),
          )}
        </code>
      </pre>
    </div>
  );
}

function AgentChatMessageBody({ text, streaming = false }: { text: string; streaming?: boolean }) {
  const blocks: React.ReactNode[] = [];
  const prepared = streaming ? repairStreamingMarkdown(text) : text;
  const lines = prepared.split("\n");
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
        <ul key={`list-${blocks.length}`} className="my-1.5 list-disc space-y-1 ps-5">
          {children}
        </ul>
      ) : (
        <ol
          key={`list-${blocks.length}`}
          start={listStart}
          className="my-1.5 list-decimal space-y-1 ps-6"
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
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim().toLowerCase();
      const code: string[] = [];
      for (index += 1; index < lines.length && !(lines[index] ?? "").trim().startsWith("```"); index += 1) {
        code.push(lines[index] ?? "");
      }
      if (lang === "maxp-chart" || lang === "chart") {
        try {
          const parsed = JSON.parse(code.join("\n")) as ChatChartSpec;
          if (Array.isArray(parsed?.data) && parsed.data.length >= 2) {
            blocks.push(<ChatChart key={index} spec={parsed} />);
            continue;
          }
        } catch {
          // fall back to code block while streaming incomplete JSON
        }
      }
      if (lang === "maxp-card" || lang === "a2ui-card") {
        try {
          const card = JSON.parse(code.join("\n")) as {
            kind?: string;
            title?: string;
            subtitle?: string;
            badge?: string;
            image?: string;
            metrics?: Array<{ label: string; value: string }>;
            url?: string;
          };
          blocks.push(
            <div key={index} className="my-2.5 flex items-start gap-3 rounded-xl border border-border bg-card p-3.5 shadow-2xs">
              {card.image && isPlatformHost(new URL(card.image).hostname.replace(/^www\./, "")) && (
                <img src={card.image} alt={card.title || ""} className="size-16 shrink-0 rounded-lg border border-border/70 object-cover" />
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-semibold text-foreground">{card.title || "بطاقة MaxP"}</p>
                  {card.badge && (
                    <span className="rounded-full bg-petrol-tint px-2 py-0.5 text-[11px] font-medium text-petrol">{card.badge}</span>
                  )}
                </div>
                {card.subtitle && <p className="text-xs text-muted-foreground">{card.subtitle}</p>}
                {Array.isArray(card.metrics) && card.metrics.length > 0 && (
                  <dl className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5 text-xs">
                    {card.metrics.map((m, mi) => (
                      <div key={mi} className="flex items-baseline gap-1">
                        <dt className="text-muted-foreground">{m.label}:</dt>
                        <dd className="font-mono font-semibold text-foreground" dir="ltr">{m.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {card.url && (
                  <a href={card.url} target="_blank" rel="noreferrer" className="inline-block text-xs text-petrol underline underline-offset-2">
                    فتح في المنصة
                  </a>
                )}
              </div>
            </div>,
          );
          continue;
        } catch {
          // Fall back to regular code block if JSON is incomplete while streaming.
        }
      }
      blocks.push(<CodeBlock key={index} code={code.join("\n")} lang={lang} />);
      continue;
    }
    if (trimmed.startsWith("> ")) {
      const quoteLines: string[] = [trimmed.slice(2)];
      while (index + 1 < lines.length && (lines[index + 1] ?? "").trim().startsWith("> ")) {
        index += 1;
        quoteLines.push((lines[index] ?? "").trim().slice(2));
      }
      blocks.push(
        <blockquote
          key={index}
          className="my-2 rounded-e-lg border-s-2 border-petrol/60 bg-petrol-tint/30 py-1.5 pe-3 ps-3 text-muted-foreground"
        >
          <Inline text={quoteLines.join(" ")} />
        </blockquote>,
      );
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={index} className="my-2 border-border/70" />);
      continue;
    }
    if (!trimmed) {
      blocks.push(<div key={index} className="h-2" />);
      continue;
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
        <p key={index} className="mt-3 text-base font-semibold first:mt-0">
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
