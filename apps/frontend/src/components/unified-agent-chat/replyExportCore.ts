/**
 * Canvas renderer for one agent reply, exported as a shareable image or PDF.
 * Kept framework-free so the same drawing code powers web and Agent Studio desktop.
 */

export type ReplyExportFormat = "png" | "pdf";

export interface ReplyExportMeta {
  agentName: string;
  at?: string | null;
  exportedAt?: Date;
}

export interface ReplyExportPalette {
  background: string;
  ink: string;
  muted: string;
  border: string;
  accent: string;
  soft: string;
  codeBg: string;
  onAccent: string;
}

export type ReplyBlock =
  | { kind: "paragraph"; text: string }
  | { kind: "heading"; level: number; text: string }
  | { kind: "list"; ordered: boolean; start: number; items: string[] }
  | { kind: "table"; head: string[]; rows: string[][] }
  | { kind: "code"; text: string }
  | {
      kind: "card";
      title: string;
      subtitle: string;
      badge: string;
      metrics: Array<{ label: string; value: string }>;
    }
  | { kind: "rule" };

type Align = "left" | "center" | "right";
type Direction = "ltr" | "rtl";
type Baseline = "top" | "middle" | "alphabetic";

export type ReplyDrawOp =
  | {
      type: "text";
      x: number;
      y: number;
      text: string;
      font: string;
      color: string;
      align: Align;
      direction: Direction;
      baseline: Baseline;
    }
  | {
      type: "rect";
      x: number;
      y: number;
      width: number;
      height: number;
      fill?: string;
      stroke?: string;
      radius?: number;
      strokeWidth?: number;
    }
  | { type: "line"; x1: number; y1: number; x2: number; y2: number; color: string; width: number }
  | { type: "circle"; cx: number; cy: number; r: number; fill: string };

export interface ReplyLayout {
  width: number;
  height: number;
  ops: ReplyDrawOp[];
  /** Vertical spans that read as one unit; PDF page cuts avoid splitting them. */
  bands: Array<{ top: number; bottom: number }>;
}

export interface RenderedReplyExport {
  canvas: HTMLCanvasElement;
  layout: ReplyLayout;
  scaleX: number;
  scaleY: number;
}

const SANS = '"IBM Plex Sans Arabic", "Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif';
const MONO = '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

export const replyFont = (weight: number, size: number): string => `${weight} ${size}px ${SANS}`;
export const replyMono = (weight: number, size: number): string => `${weight} ${size}px ${MONO}`;

const PAGE_WIDTH = 1000;
const PAD_X = 56;
const CONTENT_W = PAGE_WIDTH - PAD_X * 2;
const BODY_SIZE = 20;
const BODY_LINE = 34;
const BODY_FONT = replyFont(400, BODY_SIZE);

export const A4 = { widthMm: 210, heightMm: 297, marginMm: 10 } as const;

const TABLE_RULE = /^\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?$/;
const BULLET = /^[-•*]\s+(.*)$/;
const NUMBERED = /^(\d{1,3})[.)]\s+(.*)$/;
const HEADING = /^(#{1,4})\s+(.*)$/;
const RULE = /^(-{3,}|\*{3,}|_{3,})$/;
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/;

/** Plain text of inline markdown; canvas bidi needs the whole logical line intact. */
export function replyInlineText(raw: string): string {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

const splitCells = (line: string): string[] =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => replyInlineText(cell));

function parseCard(raw: string): ReplyBlock | null {
  try {
    const card = JSON.parse(raw) as {
      title?: unknown;
      subtitle?: unknown;
      badge?: unknown;
      metrics?: unknown;
    } | null;
    if (!card || typeof card !== "object") return null;
    const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
    const metrics = Array.isArray(card.metrics)
      ? card.metrics
          .map((item) =>
            item && typeof item === "object" ? (item as { label?: unknown; value?: unknown }) : {},
          )
          .map((item) => ({ label: text(item.label), value: text(item.value) }))
          .filter((item) => item.label && item.value)
          .slice(0, 6)
      : [];
    return {
      kind: "card",
      title: text(card.title) || "بطاقة MaxP",
      subtitle: text(card.subtitle),
      badge: text(card.badge),
      metrics,
    };
  } catch {
    return null;
  }
}

export function parseAgentReply(input: string): ReplyBlock[] {
  const lines = String(input ?? "").replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReplyBlock[] = [];

  const startsBlock = (index: number): boolean => {
    const trimmed = (lines[index] ?? "").trim();
    if (!trimmed) return true;
    if (trimmed.startsWith("```") || HEADING.test(trimmed) || RULE.test(trimmed)) return true;
    if (BULLET.test(trimmed) || NUMBERED.test(trimmed)) return true;
    const next = (lines[index + 1] ?? "").trim();
    return trimmed.includes("|") && next.includes("|") && TABLE_RULE.test(next);
  };

  for (let index = 0; index < lines.length; ) {
    const trimmed = (lines[index] ?? "").trim();
    if (!trimmed) {
      index += 1;
      continue;
    }

    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim().toLowerCase();
      const code: string[] = [];
      let next = index + 1;
      while (next < lines.length && !(lines[next] ?? "").trim().startsWith("```")) {
        code.push(lines[next] ?? "");
        next += 1;
      }
      const raw = code.join("\n");
      const card = lang === "maxp-card" || lang === "a2ui-card" ? parseCard(raw) : null;
      if (card) blocks.push(card);
      else blocks.push({ kind: "code", text: raw });
      index = next < lines.length ? next + 1 : next;
      continue;
    }

    if (trimmed.includes("|")) {
      const rule = (lines[index + 1] ?? "").trim();
      if (rule.includes("|") && TABLE_RULE.test(rule)) {
        const head = splitCells(trimmed);
        const rows: string[][] = [];
        let next = index + 2;
        while (next < lines.length && (lines[next] ?? "").includes("|")) {
          const cells = splitCells(lines[next] ?? "");
          rows.push(head.map((_, column) => cells[column] ?? ""));
          next += 1;
        }
        blocks.push({ kind: "table", head, rows });
        index = next;
        continue;
      }
    }

    const heading = HEADING.exec(trimmed);
    if (heading) {
      blocks.push({
        kind: "heading",
        level: (heading[1] ?? "#").length,
        text: replyInlineText(heading[2] ?? ""),
      });
      index += 1;
      continue;
    }

    if (RULE.test(trimmed)) {
      blocks.push({ kind: "rule" });
      index += 1;
      continue;
    }

    const bullet = BULLET.exec(trimmed);
    const numbered = bullet ? null : NUMBERED.exec(trimmed);
    if (bullet || numbered) {
      const ordered = Boolean(numbered);
      const items: string[] = [];
      let next = index;
      const start = numbered ? Number(numbered[1] ?? 1) : 1;
      while (next < lines.length) {
        const current = (lines[next] ?? "").trim();
        const match = ordered ? NUMBERED.exec(current) : BULLET.exec(current);
        if (!match) break;
        items.push(replyInlineText((ordered ? match[2] : match[1]) ?? ""));
        next += 1;
      }
      blocks.push({ kind: "list", ordered, start, items });
      index = next;
      continue;
    }

    const parts: string[] = [];
    let next = index;
    while (next < lines.length && !startsBlock(next)) {
      const part = replyInlineText(lines[next] ?? "");
      if (part) parts.push(part);
      next += 1;
    }
    if (!parts.length) {
      index += 1;
      continue;
    }
    blocks.push({ kind: "paragraph", text: parts.join(" ") });
    index = next;
  }

  return blocks;
}

export type ReplyMeasure = (text: string, font: string) => number;

export function wrapReplyText(
  text: string,
  maxWidth: number,
  font: string,
  measure: ReplyMeasure,
): string[] {
  const source = text.replace(/\s+/g, " ").trim();
  if (!source) return [];
  if (maxWidth <= 0) return [source];
  const words = source.split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";

  const place = (word: string) => {
    if (!line) {
      line = word;
      return;
    }
    if (measure(`${line} ${word}`, font) <= maxWidth) {
      line = `${line} ${word}`;
      return;
    }
    lines.push(line);
    line = word;
  };

  for (const word of words) {
    if (measure(word, font) <= maxWidth) {
      place(word);
      continue;
    }
    if (line) {
      lines.push(line);
      line = "";
    }
    let piece = "";
    for (const char of Array.from(word)) {
      const candidate = piece + char;
      if (piece && measure(candidate, font) > maxWidth) {
        lines.push(piece);
        piece = char;
      } else {
        piece = candidate;
      }
    }
    line = piece;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [source];
}

export function fitReplyColumnWidths(natural: number[], total: number, minimum: number): number[] {
  if (!natural.length) return [];
  const floor = Math.min(minimum, total / natural.length);
  const widths = natural.map((width) => Math.max(floor, width));
  for (let pass = 0; pass < 40; pass += 1) {
    const sum = widths.reduce((acc, width) => acc + width, 0);
    if (Math.abs(sum - total) < 0.01) break;
    if (sum < total) {
      const extra = total - sum;
      return widths.map((width) => width + (extra * width) / sum);
    }
    const excess = sum - total;
    const flexible = widths
      .map((width, index) => ({ width, index }))
      .filter(({ width }) => width > floor + 0.01);
    if (!flexible.length) break;
    const flexTotal = flexible.reduce((acc, { width }) => acc + width - floor, 0);
    if (flexTotal <= 0) break;
    for (const { width, index } of flexible) {
      widths[index] = Math.max(floor, width - (excess * (width - floor)) / flexTotal);
    }
  }
  const sum = widths.reduce((acc, width) => acc + width, 0);
  return sum > 0 ? widths.map((width) => (width * total) / sum) : widths;
}

export function formatReplyDate(value?: string | Date | null): string {
  const date = value instanceof Date ? value : value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("ar-EG-u-nu-latn", {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace("T", " ");
  }
}

export function replyExportStem(agentName: string, at: Date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  const safe =
    agentName
      .trim()
      .replace(/[\\/:*?"<>|\s]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "agent";
  const stamp = `${at.getFullYear()}${pad(at.getMonth() + 1)}${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}`;
  return `رد-${safe}-${stamp}`;
}

export function replyExportFilename(
  agentName: string,
  extension: ReplyExportFormat,
  at: Date = new Date(),
): string {
  return `${replyExportStem(agentName, at)}.${extension}`;
}

/** Light document palette read from the live CSS tokens; dark mode does not produce dark exports. */
export function readReplyPalette(probeClass = ""): ReplyExportPalette {
  const fallback: ReplyExportPalette = {
    background: "white",
    ink: "black",
    muted: "dimgray",
    border: "gainsboro",
    accent: "darkslategray",
    soft: "whitesmoke",
    codeBg: "whitesmoke",
    onAccent: "white",
  };
  if (typeof document === "undefined" || !document.body) return fallback;
  const root = document.documentElement;
  const wasDark = root.classList.contains("dark");
  if (wasDark) root.classList.remove("dark");
  const probe = document.createElement("div");
  if (probeClass) probe.className = probeClass;
  probe.style.cssText = "position:fixed;inset-inline-start:-9999px;top:0;visibility:hidden;pointer-events:none";
  document.body.appendChild(probe);
  try {
    const styles = getComputedStyle(probe);
    const pick = (...names: string[]) => {
      for (const name of names) {
        const value = styles.getPropertyValue(name).trim();
        if (value) return value;
      }
      return "";
    };
    const soft = pick("--petrol-tint", "--color-primary-50", "--p-subtle", "--secondary", "--color-muted");
    return {
      background: pick("--p-surface", "--card", "--color-card") || fallback.background,
      ink: pick("--p-text", "--foreground", "--color-foreground") || fallback.ink,
      muted: pick("--p-text-subdued", "--muted-foreground", "--color-muted-foreground") || fallback.muted,
      border: pick("--p-border", "--border", "--color-border") || fallback.border,
      accent: pick("--petrol", "--primary", "--color-primary") || fallback.accent,
      soft: soft || fallback.soft,
      codeBg: pick("--p-subtle", "--muted", "--color-muted") || soft || fallback.codeBg,
      onAccent: pick("--on-petrol", "--color-primary-foreground", "--primary-foreground") || fallback.onAccent,
    };
  } finally {
    probe.remove();
    if (wasDark) root.classList.add("dark");
  }
}

export function layoutAgentReply(
  blocks: ReplyBlock[],
  meta: ReplyExportMeta,
  palette: ReplyExportPalette,
  measure: ReplyMeasure,
): ReplyLayout {
  const ops: ReplyDrawOp[] = [];
  const bands: Array<{ top: number; bottom: number }> = [];
  const text = (
    x: number,
    y: number,
    value: string,
    font: string,
    color: string,
    align: Align,
    direction: Direction,
    baseline: Baseline = "middle",
  ) => {
    ops.push({ type: "text", x, y, text: value, font, color, align, direction, baseline });
  };
  const right = PAGE_WIDTH - PAD_X;

  const agentName = meta.agentName?.trim() || "الوكيل";
  const dateLabel = formatReplyDate(meta.at ?? meta.exportedAt ?? new Date());
  const headerTop = 44;
  const avatar = 52;
  ops.push({ type: "circle", cx: right - avatar / 2, cy: headerTop + avatar / 2, r: avatar / 2, fill: palette.accent });
  text(
    right - avatar / 2,
    headerTop + avatar / 2 + 1,
    Array.from(agentName)[0] || "و",
    replyFont(700, 24),
    palette.onAccent,
    "center",
    "rtl",
  );
  const nameRight = right - avatar - 16;
  text(nameRight, headerTop + 14, agentName, replyFont(700, 26), palette.ink, "right", "rtl");
  text(
    nameRight,
    headerTop + 42,
    ["ردّ الوكيل", dateLabel].filter(Boolean).join(" · "),
    replyFont(400, 15),
    palette.muted,
    "right",
    "rtl",
  );
  text(PAD_X, headerTop + avatar / 2, "MaxP", replyFont(700, 22), palette.accent, "left", "ltr");
  const headerRule = headerTop + avatar + 22;
  ops.push({ type: "line", x1: PAD_X, y1: headerRule, x2: right, y2: headerRule, color: palette.border, width: 1 });

  let y = headerRule + 36;
  let first = true;
  let pendingHeading: { top: number; bottom: number } | null = null;
  const addBand = (top: number, bottom: number) => {
    if (pendingHeading) {
      pendingHeading.bottom = Math.max(pendingHeading.bottom, bottom);
      pendingHeading = null;
    } else {
      bands.push({ top, bottom });
    }
  };
  const openBlock = (gap = 16) => {
    if (!first) y += gap;
    first = false;
  };

  for (const block of blocks) {
    if (block.kind === "heading") {
      openBlock(20);
      const size = block.level <= 1 ? 28 : block.level === 2 ? 25 : 22;
      const font = replyFont(700, size);
      const lineHeight = Math.round(size * 1.56);
      const lines = wrapReplyText(block.text, CONTENT_W, font, measure);
      const headingTop = y;
      for (const line of lines) {
        text(right, y + lineHeight / 2, line, font, block.level <= 2 ? palette.accent : palette.ink, "right", "rtl");
        y += lineHeight;
      }
      if (pendingHeading) pendingHeading.bottom = y - 3;
      else {
        pendingHeading = { top: headingTop + 3, bottom: y - 3 };
        bands.push(pendingHeading);
      }
      y += 6;
      continue;
    }

    if (block.kind === "paragraph") {
      openBlock();
      const lines = wrapReplyText(block.text, CONTENT_W, BODY_FONT, measure);
      for (const line of lines) {
        text(right, y + BODY_LINE / 2, line, BODY_FONT, palette.ink, "right", "rtl");
        addBand(y + 3, y + BODY_LINE - 3);
        y += BODY_LINE;
      }
      y += 8;
      continue;
    }

    if (block.kind === "list") {
      openBlock();
      const indent = 36;
      const prefixFont = replyFont(600, BODY_SIZE);
      block.items.forEach((item, index) => {
        const lines = wrapReplyText(item, CONTENT_W - indent, BODY_FONT, measure);
        const prefix = block.ordered ? `${block.start + index}.` : "•";
        text(right, y + BODY_LINE / 2, prefix, prefixFont, palette.accent, "right", "rtl");
        for (const line of lines) {
          text(right - indent, y + BODY_LINE / 2, line, BODY_FONT, palette.ink, "right", "rtl");
          addBand(y + 3, y + BODY_LINE - 3);
          y += BODY_LINE;
        }
        y += 6;
      });
      y += 4;
      continue;
    }

    if (block.kind === "table") {
      openBlock();
      const padX = 12;
      const padY = 10;
      const cellSize = 17;
      const cellLH = 27;
      const bodyFont = replyFont(400, cellSize);
      const headFont = replyFont(600, cellSize);
      const columns = block.head.length;
      if (!columns) continue;
      const natural = block.head.map((cell, column) => {
        let widest = measure(cell, headFont);
        for (const row of block.rows) widest = Math.max(widest, measure(row[column] ?? "", bodyFont));
        return widest + padX * 2;
      });
      const widths = fitReplyColumnWidths(natural, CONTENT_W, columns > 4 ? 68 : 92);
      const widthOf = (column: number) => widths[column] ?? 0;
      const cellsHead = block.head.map((cell, column) =>
        wrapReplyText(cell, widthOf(column) - padX * 2, headFont, measure),
      );
      const cellsBody = block.rows.map((row) =>
        block.head.map((_, column) =>
          wrapReplyText(row[column] ?? "", widthOf(column) - padX * 2, bodyFont, measure),
        ),
      );
      const heightOf = (cells: string[][]) => {
        const lines = Math.max(1, ...cells.map((cell) => cell.length));
        return Math.max(44, lines * cellLH + padY * 2);
      };
      const headHeight = heightOf(cellsHead);
      const bodyHeights = cellsBody.map(heightOf);
      const tableTop = y;
      ops.push({
        type: "rect",
        x: PAD_X,
        y: tableTop,
        width: CONTENT_W,
        height: headHeight,
        fill: palette.soft,
        radius: 10,
      });
      ops.push({ type: "rect", x: PAD_X, y: tableTop + headHeight - 11, width: CONTENT_W, height: 11, fill: palette.soft });

      const drawRow = (cells: string[][], font: string, height: number, rowTop: number) => {
        let columnRight = right;
        for (let column = 0; column < columns; column += 1) {
          const cellLines = cells[column] ?? [];
          cellLines.forEach((line, lineIndex) => {
            text(
              columnRight - padX,
              rowTop + padY + lineIndex * cellLH + cellLH / 2,
              line,
              font,
              palette.ink,
              "right",
              "rtl",
            );
          });
          columnRight -= widthOf(column);
        }
      };

      drawRow(cellsHead, headFont, headHeight, tableTop);
      addBand(tableTop, tableTop + headHeight);
      let rowTop = tableTop + headHeight;
      block.rows.forEach((_, rowIndex) => {
        const rowCells = cellsBody[rowIndex];
        const height = bodyHeights[rowIndex];
        if (!rowCells || height === undefined) return;
        drawRow(rowCells, bodyFont, height, rowTop);
        addBand(rowTop, rowTop + height);
        rowTop += height;
        if (rowIndex < block.rows.length - 1) {
          ops.push({ type: "line", x1: PAD_X, y1: rowTop, x2: right, y2: rowTop, color: palette.border, width: 1 });
        }
      });
      const tableHeight = rowTop - tableTop;
      ops.push({
        type: "rect",
        x: PAD_X,
        y: tableTop,
        width: CONTENT_W,
        height: tableHeight,
        stroke: palette.border,
        radius: 10,
        strokeWidth: 1,
      });
      y = tableTop + tableHeight + 20;
      continue;
    }

    if (block.kind === "code") {
      openBlock();
      const pad = 16;
      const codeFont = ARABIC.test(block.text) ? replyFont(400, 17) : replyMono(400, 16);
      const codeLH = 26;
      const lines: string[] = [];
      for (const rawLine of block.text.split("\n")) {
        const wrapped = wrapReplyText(rawLine.replace(/\t/g, "  "), CONTENT_W - pad * 2, codeFont, measure);
        if (wrapped.length) lines.push(...wrapped);
        else lines.push("");
      }
      if (!lines.length) lines.push("");
      const blockHeight = lines.length * codeLH + pad * 2;
      ops.push({ type: "rect", x: PAD_X, y, width: CONTENT_W, height: blockHeight, fill: palette.codeBg, radius: 12 });
      addBand(y, y + blockHeight);
      lines.forEach((line, index) => {
        text(PAD_X + pad, y + pad + index * codeLH + codeLH / 2, line, codeFont, palette.ink, "left", "ltr");
      });
      y += blockHeight + 18;
      continue;
    }

    if (block.kind === "card") {
      openBlock();
      const pad = 20;
      const innerWidth = CONTENT_W - pad * 2;
      const title = block.badge ? `${block.title} · ${block.badge}` : block.title;
      const titleFont = replyFont(700, 21);
      const subFont = replyFont(400, 16);
      const metricFont = replyFont(400, 17);
      const titleLines = wrapReplyText(title, innerWidth, titleFont, measure);
      const subtitleLines = block.subtitle ? wrapReplyText(block.subtitle, innerWidth, subFont, measure) : [];
      const metricLines = block.metrics.map((metric) => `${metric.label}: ${metric.value}`);
      const metricWrapped = metricLines.flatMap((line) => wrapReplyText(line, innerWidth, metricFont, measure));
      const titleH = titleLines.length * 32;
      const subtitleH = subtitleLines.length ? 6 + subtitleLines.length * 26 : 0;
      const metricsH = metricWrapped.length ? 8 + metricWrapped.length * 28 : 0;
      const cardHeight = pad * 2 + titleH + subtitleH + metricsH;
      ops.push({
        type: "rect",
        x: PAD_X,
        y,
        width: CONTENT_W,
        height: cardHeight,
        fill: palette.background,
        stroke: palette.border,
        radius: 14,
        strokeWidth: 1,
      });
      addBand(y, y + cardHeight);
      let cursor = y + pad;
      for (const line of titleLines) {
        text(right - pad, cursor + 16, line, titleFont, palette.ink, "right", "rtl");
        cursor += 32;
      }
      if (subtitleLines.length) {
        cursor += 6;
        for (const line of subtitleLines) {
          text(right - pad, cursor + 13, line, subFont, palette.muted, "right", "rtl");
          cursor += 26;
        }
      }
      if (metricWrapped.length) {
        cursor += 8;
        for (const line of metricWrapped) {
          text(right - pad, cursor + 14, line, metricFont, palette.ink, "right", "rtl");
          cursor += 28;
        }
      }
      y += cardHeight + 18;
      continue;
    }

    if (block.kind === "rule") {
      openBlock(12);
      ops.push({ type: "line", x1: PAD_X, y1: y + 2, x2: right, y2: y + 2, color: palette.border, width: 1 });
      y += 24;
    }
  }

  if (!blocks.length) {
    text(right, y + BODY_LINE / 2, "لا يوجد محتوى للتصدير.", BODY_FONT, palette.muted, "right", "rtl");
    addBand(y + 3, y + BODY_LINE - 3);
    y += BODY_LINE + 12;
  }

  const footerRule = y + 14;
  ops.push({ type: "line", x1: PAD_X, y1: footerRule, x2: right, y2: footerRule, color: palette.border, width: 1 });
  const footerY = footerRule + 28;
  text(
    PAGE_WIDTH / 2,
    footerY,
    `تم التصدير من MaxP${dateLabel ? ` · ${dateLabel}` : ""}`,
    replyFont(400, 14),
    palette.muted,
    "center",
    "rtl",
  );
  const height = footerY + 34;
  const lastBand = bands[bands.length - 1];
  if (lastBand) lastBand.bottom = Math.max(lastBand.bottom, height);
  else bands.push({ top: footerRule, bottom: height });
  return { width: PAGE_WIDTH, height, ops, bands };
}

export function paintReplyLayout(ctx: CanvasRenderingContext2D, layout: ReplyLayout): void {
  for (const op of layout.ops) {
    if (op.type === "text") {
      ctx.save();
      ctx.font = op.font;
      ctx.fillStyle = op.color;
      ctx.textAlign = op.align;
      ctx.textBaseline = op.baseline;
      ctx.direction = op.direction;
      ctx.fillText(op.text, op.x, op.y);
      ctx.restore();
    } else if (op.type === "rect") {
      ctx.save();
      ctx.beginPath();
      if (op.radius && typeof ctx.roundRect === "function") ctx.roundRect(op.x, op.y, op.width, op.height, op.radius);
      else ctx.rect(op.x, op.y, op.width, op.height);
      if (op.fill) {
        ctx.fillStyle = op.fill;
        ctx.fill();
      }
      if (op.stroke) {
        ctx.strokeStyle = op.stroke;
        ctx.lineWidth = op.strokeWidth ?? 1;
        ctx.stroke();
      }
      ctx.restore();
    } else if (op.type === "line") {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(op.x1, op.y1);
      ctx.lineTo(op.x2, op.y2);
      ctx.strokeStyle = op.color;
      ctx.lineWidth = op.width;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.beginPath();
      ctx.arc(op.cx, op.cy, op.r, 0, Math.PI * 2);
      ctx.fillStyle = op.fill;
      ctx.fill();
      ctx.restore();
    }
  }
}

export function renderReplyExport(args: {
  text?: string;
  blocks?: ReplyBlock[];
  meta: ReplyExportMeta;
  palette?: ReplyExportPalette;
  scale?: number;
}): RenderedReplyExport {
  const palette = args.palette ?? readReplyPalette();
  const measureCanvas = document.createElement("canvas");
  const measureCtx = measureCanvas.getContext("2d");
  if (!measureCtx) throw new Error("تعذر تجهيز الصورة على هذا الجهاز");
  const measure: ReplyMeasure = (value, font) => {
    measureCtx.font = font;
    return measureCtx.measureText(value).width;
  };
  const blocks = args.blocks ?? parseAgentReply(args.text ?? "");
  const layout = layoutAgentReply(blocks, { ...args.meta, agentName: args.meta.agentName?.trim() || "الوكيل" }, palette, measure);
  const requested = args.scale ?? 2;
  const maxSide = 30000;
  const maxArea = 100_000_000;
  let scale = Math.min(requested, maxSide / layout.height, Math.sqrt(maxArea / (layout.width * layout.height)));
  scale = Math.max(0.25, scale);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(layout.width * scale));
  canvas.height = Math.max(1, Math.round(layout.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("تعذر تجهيز الصورة على هذا الجهاز");
  ctx.scale(canvas.width / layout.width, canvas.height / layout.height);
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, layout.width, layout.height);
  paintReplyLayout(ctx, layout);
  return { canvas, layout, scaleX: canvas.width / layout.width, scaleY: canvas.height / layout.height };
}

/** Page boundaries in layout units; cuts land in gaps instead of through lines/rows. */
export function replyPdfPageRanges(layout: Pick<ReplyLayout, "width" | "height" | "bands">): Array<{ start: number; end: number }> {
  const contentW = A4.widthMm - A4.marginMm * 2;
  const contentH = A4.heightMm - A4.marginMm * 2;
  const pageHeight = (layout.width * contentH) / contentW;
  const ranges: Array<{ start: number; end: number }> = [];
  let start = 0;
  let guard = 0;
  while (layout.height - start > pageHeight + 1 && guard < 1000) {
    guard += 1;
    const target = start + pageHeight;
    const lowerBound = start + pageHeight * 0.55;
    const forbidden = layout.bands
      .map((band) => ({ top: band.top - 6, bottom: band.bottom + 6 }))
      .filter((band) => band.bottom > start + 1 && band.top < target - 1)
      .sort((a, b) => a.top - b.top);
    let cursor = start;
    let best = 0;
    for (const band of forbidden) {
      const gapTop = Math.max(cursor, start);
      const gapBottom = Math.min(band.top, target);
      if (gapBottom > gapTop && gapBottom >= lowerBound) best = Math.max(best, gapBottom);
      if (band.bottom > cursor) cursor = band.bottom;
      if (cursor >= target) break;
    }
    if (cursor < target && target >= lowerBound) best = Math.max(best, target);
    const cut = Math.floor(best > start + 60 ? best : target);
    ranges.push({ start, end: cut });
    start = cut;
  }
  ranges.push({ start, end: layout.height });
  return ranges;
}

export interface ReplyPdfPage {
  dataUrl: string;
  widthMm: number;
  heightMm: number;
}

export function sliceReplyPdfPages(rendered: RenderedReplyExport, quality = 0.94): ReplyPdfPage[] {
  const { canvas, layout, scaleX, scaleY } = rendered;
  const contentW = A4.widthMm - A4.marginMm * 2;
  return replyPdfPageRanges(layout).map((range) => {
    const fromY = Math.max(0, Math.floor(range.start * scaleY));
    const toY = Math.min(canvas.height, Math.ceil(range.end * scaleY));
    const height = Math.max(1, toY - fromY);
    const slice = document.createElement("canvas");
    slice.width = canvas.width;
    slice.height = height;
    const context = slice.getContext("2d");
    if (!context) throw new Error("تعذر تجهيز ملف PDF على هذا الجهاز");
    context.drawImage(canvas, 0, fromY, canvas.width, height, 0, 0, canvas.width, height);
    return {
      dataUrl: slice.toDataURL("image/jpeg", quality),
      widthMm: contentW,
      heightMm: (height / canvas.width) * contentW,
    };
  });
}

export function replyPdfDataUrlToBase64(dataUrl: string): string {
  const marker = ";base64,";
  const index = dataUrl.indexOf(marker);
  return index >= 0 ? dataUrl.slice(index + marker.length) : dataUrl;
}
