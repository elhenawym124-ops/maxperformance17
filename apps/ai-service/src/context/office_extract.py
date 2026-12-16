"""Dependency-free text extraction for Excel and Word attachments.

Supports modern Office Open XML files (``.xlsx`` / ``.xlsm`` / ``.docx``) and
plain ``.csv`` exports using only the Python standard library, so ``uv sync
--frozen`` deployments need no lockfile change.  Legacy binary formats
(``.xls`` / ``.doc``) and password-protected files fail closed with a typed
``OfficeExtractError`` so the caller can ask the user to re-save as ``.xlsx`` /
``.docx``.

Output is intentionally bounded (sheets, rows, columns, characters) to keep the
LLM context window predictable while still reporting the real sheet/row counts
so the agent can tell the user when it is looking at a truncated view.
"""

from __future__ import annotations

import csv
import io
import math
import posixpath
import re
import zipfile
import zlib
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta
from typing import Any

MAX_EXCEL_CHARS = 16000
MAX_WORD_CHARS = 16000
MAX_ROWS_PER_SHEET = 300
MAX_COLUMNS = 30
MAX_SHEETS = 4
MAX_WORD_TABLE_ROWS = 150
MAX_WORD_TABLE_COLS = 20
MAX_ZIP_ENTRY_BYTES = 25 * 1024 * 1024
MAX_SCAN_ROWS = 50_000
MAX_CELL_CHARS = 600

LEGACY_EXCEL_EXTENSIONS = {".xls", ".xlsb"}
CSV_EXTENSIONS = {".csv", ".tsv"}
LEGACY_WORD_EXTENSIONS = {".doc"}

_OLE_MAGIC = b"\xd0\xcf\x11\xe0"
_CELL_REF_RE = re.compile(r"^([A-Za-z]+)(\d+)$")
_CONTROL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f]")
_SPACE_RE = re.compile(r"\s+")

# Excel built-in number format ids that render dates / times.
_BUILTIN_DATE_FMT_IDS = frozenset(
    list(range(14, 23)) + list(range(27, 37)) + list(range(45, 48)) + list(range(50, 59))
)
_BUILTIN_TIME_FMT_IDS = frozenset({18, 19, 20, 21, 22, 45, 46, 47})


class OfficeExtractError(ValueError):
    """Typed failure for unreadable / unsupported Office attachments."""

    def __init__(self, code: str, message: str | None = None):
        super().__init__(message or code)
        self.code = code


# ---------------------------------------------------------------------------
# Small shared helpers
# ---------------------------------------------------------------------------


def _ext(filename: str | None) -> str:
    base = str(filename or "").strip().lower()
    idx = base.rfind(".")
    return base[idx:] if idx >= 0 else ""


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _open_zip(data: bytes) -> zipfile.ZipFile:
    try:
        return zipfile.ZipFile(io.BytesIO(data))
    except (zipfile.BadZipFile, OSError, ValueError) as exc:
        raise OfficeExtractError("corrupt_file") from exc


def _strip_zip_bom(data: bytes) -> bytes:
    """Some exporters prepend a UTF-8 BOM before the ZIP magic (EF BB BF PK)."""
    if data[:3] == b"\xef\xbb\xbf" and data[3:5] == b"PK":
        return data[3:]
    return data


def _read_member(
    zf: zipfile.ZipFile,
    name: str,
    *,
    required: bool = False,
    max_bytes: int = MAX_ZIP_ENTRY_BYTES,
) -> bytes | None:
    try:
        info = zf.getinfo(name)
    except KeyError:
        if required:
            raise OfficeExtractError("corrupt_file")
        return None
    if info.file_size > max_bytes:
        raise OfficeExtractError("file_too_large")
    try:
        with zf.open(info) as fh:
            raw = fh.read(max_bytes + 1)
    except (zipfile.BadZipFile, RuntimeError, OSError, EOFError, zlib.error) as exc:
        raise OfficeExtractError("corrupt_file") from exc
    if len(raw) > max_bytes:
        raise OfficeExtractError("file_too_large")
    return raw


def _parse_xml(raw: bytes) -> ET.Element:
    head = raw[:8192].upper()
    if b"<!DOCTYPE" in head or b"<!ENTITY" in head:
        raise OfficeExtractError("unsafe_xml")
    try:
        return ET.fromstring(raw)
    except ET.ParseError as exc:
        raise OfficeExtractError("corrupt_file") from exc


class _BoundedReader:
    """File wrapper that refuses to decompress more than ``limit`` bytes.

    Protects the streaming XML parser from zip bombs whose central-directory
    sizes disagree with the real decompressed stream.
    """

    def __init__(self, stream: Any, limit: int) -> None:
        self._stream = stream
        self._limit = limit
        self._read = 0

    def read(self, size: int = -1) -> bytes:
        if size is None or size < 0:
            size = 65536
        if self._read > self._limit:
            raise OfficeExtractError("file_too_large")
        chunk = self._stream.read(min(size, self._limit + 1 - self._read))
        self._read += len(chunk)
        if self._read > self._limit:
            raise OfficeExtractError("file_too_large")
        return chunk

    def close(self) -> None:
        try:
            self._stream.close()
        except Exception:
            pass


def _clean_text(value: str, limit: int = MAX_CELL_CHARS) -> str:
    text = _CONTROL_RE.sub("", str(value or ""))
    text = _SPACE_RE.sub(" ", text).strip()
    if limit and len(text) > limit:
        text = text[: limit - 1].rstrip() + "…"
    return text


def _clean_cell(value: str) -> str:
    return _clean_text(value).replace("|", "¦")


def _format_number(value: float) -> str:
    if not math.isfinite(value):
        return str(value)
    if value == int(value) and abs(value) < 1e15:
        return str(int(value))
    return format(value, ".10g")


def _col_index(ref: str) -> int | None:
    match = _CELL_REF_RE.match(str(ref or "").strip())
    if not match:
        return None
    index = 0
    for char in match.group(1).upper():
        index = index * 26 + (ord(char) - 64)
    return index - 1


# ---------------------------------------------------------------------------
# XLSX
# ---------------------------------------------------------------------------


def _rich_text(node: ET.Element) -> str:
    """Concatenate all ``<t>`` runs, ignoring phonetic hints."""
    parts: list[str] = []

    def walk(current: ET.Element) -> None:
        for child in current:
            tag = _local(child.tag)
            if tag == "t":
                parts.append(child.text or "")
            elif tag in ("rPh", "phoneticPr"):
                continue
            else:
                walk(child)

    walk(node)
    return "".join(parts)


def _load_shared_strings(zf: zipfile.ZipFile) -> list[str]:
    raw = _read_member(zf, "xl/sharedStrings.xml")
    if not raw:
        return []
    root = _parse_xml(raw)
    values: list[str] = []
    for item in root:
        if _local(item.tag) != "si":
            continue
        values.append(_rich_text(item))
    return values


def _date_format_flags(num_fmt_id: int, custom: dict[int, str]) -> tuple[bool, bool]:
    code = custom.get(num_fmt_id)
    if code is not None:
        cleaned = re.sub(r'"[^"]*"', "", code)
        cleaned = re.sub(r"\[[^\]]*\]", "", cleaned)
        cleaned = re.sub(r"\\.", "", cleaned).lower()
        has_any = any(ch in cleaned for ch in "ymdhs")
        has_time = any(ch in cleaned for ch in "hs") or "am/pm" in cleaned or "a/p" in cleaned
        return has_any, has_time
    if num_fmt_id in _BUILTIN_DATE_FMT_IDS:
        return True, num_fmt_id in _BUILTIN_TIME_FMT_IDS
    return False, False


def _load_date_styles(zf: zipfile.ZipFile) -> list[tuple[bool, bool]]:
    raw = _read_member(zf, "xl/styles.xml")
    if not raw:
        return []
    root = _parse_xml(raw)
    custom: dict[int, str] = {}
    flags: list[tuple[bool, bool]] = []
    for section in root:
        tag = _local(section.tag)
        if tag == "numFmts":
            for fmt in section:
                if _local(fmt.tag) != "numFmt":
                    continue
                try:
                    fmt_id = int(fmt.get("numFmtId") or "")
                except ValueError:
                    continue
                custom[fmt_id] = str(fmt.get("formatCode") or "")
        elif tag == "cellXfs":
            for xf in section:
                if _local(xf.tag) != "xf":
                    continue
                try:
                    fmt_id = int(xf.get("numFmtId") or "0")
                except ValueError:
                    fmt_id = 0
                flags.append(_date_format_flags(fmt_id, custom))
    return flags


def _format_excel_date(serial: float, has_time: bool, date1904: bool) -> str:
    base = datetime(1904, 1, 1) if date1904 else datetime(1899, 12, 30)
    try:
        moment = base + timedelta(days=serial)
    except (OverflowError, ValueError):
        return _format_number(serial)
    if serial < 1 and has_time:
        return moment.strftime("%H:%M")
    if has_time and (moment.hour or moment.minute or moment.second):
        return moment.strftime("%Y-%m-%d %H:%M")
    return moment.strftime("%Y-%m-%d")


def _cell_has_value(cell: ET.Element) -> bool:
    for child in cell:
        tag = _local(child.tag)
        if tag == "v" and (child.text or "").strip():
            return True
        if tag == "is":
            return bool(_rich_text(child).strip())
    return False


def _cell_value(
    cell: ET.Element,
    shared: list[str],
    date_styles: list[tuple[bool, bool]],
    date1904: bool,
) -> str:
    cell_type = (cell.get("t") or "").strip()
    raw_value: str | None = None
    inline_text: str | None = None
    for child in cell:
        tag = _local(child.tag)
        if tag == "v":
            raw_value = child.text or ""
        elif tag == "is":
            inline_text = _rich_text(child)

    if cell_type == "inlineStr":
        return _clean_cell(inline_text or "")
    if raw_value is None or not raw_value.strip():
        return ""
    if cell_type == "s":
        try:
            index = int(raw_value)
        except ValueError:
            return ""
        return _clean_cell(shared[index]) if 0 <= index < len(shared) else ""
    if cell_type == "b":
        return "TRUE" if raw_value.strip().lower() in ("1", "true") else "FALSE"
    if cell_type in ("str", "e", "d"):
        return _clean_cell(raw_value)

    try:
        number = float(raw_value)
    except ValueError:
        return _clean_cell(raw_value)

    style_index = -1
    raw_style = cell.get("s")
    if raw_style is not None:
        try:
            style_index = int(raw_style)
        except ValueError:
            style_index = -1
    if 0 <= style_index < len(date_styles) and date_styles[style_index][0]:
        return _format_excel_date(number, date_styles[style_index][1], date1904)
    return _format_number(number)


def _resolve_sheet_target(target: str) -> str:
    cleaned = str(target or "").strip().lstrip("/")
    if not cleaned:
        return ""
    if cleaned.lower().startswith("xl/"):
        return posixpath.normpath(cleaned)
    return posixpath.normpath(posixpath.join("xl", cleaned))


def _read_sheet_rows(
    zf: zipfile.ZipFile,
    path: str,
    shared: list[str],
    date_styles: list[tuple[bool, bool]],
    date1904: bool,
    *,
    max_rows: int,
    max_cols: int,
) -> tuple[list[list[str]], int, bool, bool]:
    """Return (rows, total_non_empty_rows, has_extra_columns, count_incomplete)."""
    try:
        info = zf.getinfo(path)
    except KeyError:
        return [], 0, False, False
    if info.file_size > MAX_ZIP_ENTRY_BYTES:
        raise OfficeExtractError("file_too_large")

    rows: list[list[str]] = []
    total_rows = 0
    extra_columns = False
    incomplete = False
    filled = False
    scanned = 0

    try:
        with zf.open(info) as raw_fh:
            fh = _BoundedReader(raw_fh, MAX_ZIP_ENTRY_BYTES)
            for _, elem in ET.iterparse(fh, events=("end",)):
                if _local(elem.tag) != "row":
                    continue
                scanned += 1
                if scanned > MAX_SCAN_ROWS:
                    incomplete = True
                    break
                if filled:
                    if any(_local(c.tag) == "c" and _cell_has_value(c) for c in elem):
                        total_rows += 1
                    elem.clear()
                    continue

                cells: dict[int, str] = {}
                max_col = -1
                auto_col = 0
                for cell in elem:
                    if _local(cell.tag) != "c":
                        continue
                    col = _col_index(cell.get("r") or "")
                    if col is None:
                        col = auto_col
                    auto_col = col + 1
                    if col >= max_cols:
                        if _cell_has_value(cell):
                            extra_columns = True
                        continue
                    value = _cell_value(cell, shared, date_styles, date1904)
                    if value:
                        cells[col] = value
                        if col > max_col:
                            max_col = col
                if max_col >= 0:
                    total_rows += 1
                    row_values = [cells.get(i, "") for i in range(max_col + 1)]
                    while row_values and not row_values[-1]:
                        row_values.pop()
                    if row_values:
                        rows.append(row_values)
                    if total_rows >= max_rows:
                        filled = True
                elem.clear()
    except (zipfile.BadZipFile, RuntimeError, OSError, EOFError, zlib.error, ET.ParseError) as exc:
        raise OfficeExtractError("corrupt_file") from exc
    return rows, total_rows, extra_columns, incomplete


def _extract_xlsx(
    data: bytes,
    filename: str,
    *,
    max_chars: int,
    max_rows: int,
    max_cols: int,
    max_sheets: int,
) -> str:
    with _open_zip(data) as zf:
        workbook_raw = _read_member(zf, "xl/workbook.xml", required=True)
        workbook = _parse_xml(workbook_raw)

        date1904 = False
        sheets: list[tuple[str, str | None]] = []
        for node in workbook.iter():
            tag = _local(node.tag)
            if tag == "workbookPr":
                date1904 = str(node.get("date1904") or "").strip().lower() in ("1", "true")
            elif tag == "sheet":
                name = str(node.get("name") or f"Sheet{len(sheets) + 1}")
                rel_id = None
                for key, value in node.attrib.items():
                    if _local(key) == "id":
                        rel_id = value
                        break
                sheets.append((name, rel_id))

        if not sheets:
            raise OfficeExtractError("corrupt_file")

        rels_raw = _read_member(zf, "xl/_rels/workbook.xml.rels")
        targets: dict[str, str] = {}
        if rels_raw:
            for rel in _parse_xml(rels_raw):
                if _local(rel.tag) == "Relationship":
                    targets[str(rel.get("Id") or "")] = str(rel.get("Target") or "")

        shared = _load_shared_strings(zf)
        date_styles = _load_date_styles(zf)
        names = set(zf.namelist())

        blocks: list[str] = []
        used = 0
        parsed = 0
        truncated_chars = False

        for index, (name, rel_id) in enumerate(sheets[:max_sheets]):
            target = targets.get(rel_id or "") if rel_id else ""
            path = _resolve_sheet_target(target) if target else ""
            if not path or path not in names:
                fallback = f"xl/worksheets/sheet{index + 1}.xml"
                path = fallback if fallback in names else path
            rows, total_rows, extra_columns, incomplete = _read_sheet_rows(
                zf,
                path,
                shared,
                date_styles,
                date1904,
                max_rows=max_rows,
                max_cols=max_cols,
            )
            title = _clean_text(name, 80) or f"Sheet{index + 1}"
            if not rows:
                block = f'## ورقة: "{title}" — فارغة'
            else:
                if incomplete:
                    count_label = f"عرض {len(rows)} صف من أكثر من {total_rows} صف"
                elif total_rows > len(rows):
                    count_label = f"عرض {len(rows)} صف من إجمالي {total_rows} صف"
                else:
                    count_label = f"{total_rows} صف"
                header = f'## ورقة: "{title}" — {count_label}'
                if extra_columns:
                    header += f" (تم تجاهل الأعمدة بعد {max_cols})"
                lines = [header]
                lines.extend(" | ".join(row) for row in rows)
                block = "\n".join(lines)

            separator = "\n\n" if blocks else ""
            projected = used + len(separator) + len(block)
            if projected > max_chars:
                remaining = max_chars - used - len(separator)
                if remaining > 120:
                    blocks.append(block[:remaining].rstrip())
                truncated_chars = True
                break
            blocks.append(block)
            used = projected
            parsed += 1

        notes: list[str] = []
        omitted = len(sheets) - parsed
        if omitted > 0 and not truncated_chars:
            notes.append(f"[تم تجاهل {omitted} ورقة إضافية — الحد الأقصى {max_sheets} أوراق]")
        if truncated_chars:
            notes.append(f"[تم اقتطاع بقية المحتوى عند الحد الأقصى ({max_chars} حرف)]")

        output = "\n\n".join(blocks)
        if notes:
            output = f"{output}\n" + "\n".join(notes)
        return output.strip()


# ---------------------------------------------------------------------------
# CSV
# ---------------------------------------------------------------------------


def _decode_text(data: bytes) -> str:
    if data.startswith(b"\xef\xbb\xbf"):
        return data.decode("utf-8-sig", errors="replace")
    if data.startswith((b"\xff\xfe", b"\xfe\xff")):
        return data.decode("utf-16", errors="replace")
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError:
        pass
    try:
        return data.decode("cp1256")
    except UnicodeDecodeError:
        return data.decode("latin-1", errors="replace")


def _looks_like_delimited_text(data: bytes) -> bool:
    head = data[:4096]
    if (
        not head
        or b"\x00" in head
        or head[:4] == _OLE_MAGIC
        or head[:2] == b"PK"
        or (head[:3] == b"\xef\xbb\xbf" and head[3:5] == b"PK")
    ):
        return False
    stripped = head.lstrip()
    if stripped[:1] in (b"<", b"{"):
        return False
    # Binary junk (legacy .xls/.doc bodies, images) is full of control bytes.
    control = sum(1 for byte in head if byte < 9 or 13 < byte < 32)
    if control > max(2, len(head) // 50):
        return False
    try:
        text = head.decode("utf-8")
    except UnicodeDecodeError:
        try:
            text = head.decode("cp1256")
        except UnicodeDecodeError:
            return False
    lines = [line for line in text.splitlines() if line.strip()]
    first_line = lines[0] if lines else ""
    return any(delimiter in first_line for delimiter in ",;\t|")


def _guess_delimiter(text: str) -> str:
    sample = text[:8192]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t|")
        return dialect.delimiter
    except csv.Error:
        pass
    first_line = sample.splitlines()[0] if sample.splitlines() else ""
    counts = {delimiter: first_line.count(delimiter) for delimiter in (",", ";", "\t", "|")}
    best = max(counts, key=lambda key: counts[key])
    return best if counts[best] > 0 else ","


def _extract_csv(
    data: bytes,
    filename: str,
    *,
    max_chars: int,
    max_rows: int,
    max_cols: int,
) -> str:
    text = _decode_text(data)
    if not text.strip():
        return ""
    delimiter = _guess_delimiter(text)
    rows: list[list[str]] = []
    total_rows = 0
    extra_columns = False
    incomplete = False
    try:
        for raw_row in csv.reader(io.StringIO(text), delimiter=delimiter):
            if not any(str(cell).strip() for cell in raw_row):
                continue
            if len(raw_row) > max_cols and any(str(cell).strip() for cell in raw_row[max_cols:]):
                extra_columns = True
            total_rows += 1
            if total_rows > MAX_SCAN_ROWS:
                incomplete = True
                total_rows -= 1
                break
            if len(rows) >= max_rows:
                continue
            cleaned = [_clean_cell(str(cell)) for cell in raw_row[:max_cols]]
            while cleaned and not cleaned[-1]:
                cleaned.pop()
            if cleaned:
                rows.append(cleaned)
    except csv.Error as exc:
        raise OfficeExtractError("corrupt_file") from exc

    if not rows:
        return ""
    if incomplete:
        count_label = f"عرض {len(rows)} صف من أكثر من {total_rows} صف"
    elif total_rows > len(rows):
        count_label = f"عرض {len(rows)} صف من إجمالي {total_rows} صف"
    else:
        count_label = f"{total_rows} صف"
    header = f"## ملف CSV — {count_label}"
    if extra_columns:
        header += f" (تم تجاهل الأعمدة بعد {max_cols})"
    lines = [header]
    lines.extend(" | ".join(row) for row in rows)
    output = "\n".join(lines)
    if len(output) > max_chars:
        output = output[:max_chars].rstrip()
        output += f"\n[تم اقتطاع بقية المحتوى عند الحد الأقصى ({max_chars} حرف)]"
    return output


# ---------------------------------------------------------------------------
# DOCX
# ---------------------------------------------------------------------------

_WORD_SKIP_INLINE = {
    "pPr",
    "rPr",
    "drawing",
    "pict",
    "object",
    "del",
    "moveFrom",
    "instrText",
    "delText",
    "rPh",
    "txbxContent",
    "footnoteReference",
    "endnoteReference",
    "commentReference",
}


def _word_paragraph_text(paragraph: ET.Element) -> str:
    parts: list[str] = []

    def walk(node: ET.Element) -> None:
        for child in node:
            tag = _local(child.tag)
            if tag in _WORD_SKIP_INLINE:
                continue
            if tag == "t":
                parts.append(child.text or "")
            elif tag == "tab":
                parts.append("\t")
            elif tag in ("br", "cr"):
                parts.append("\n")
            elif tag == "noBreakHyphen":
                parts.append("-")
            else:
                walk(child)

    walk(paragraph)
    return "".join(parts)


def _word_cell_text(cell: ET.Element) -> str:
    chunks: list[str] = []
    for child in cell:
        tag = _local(child.tag)
        if tag == "p":
            text = _word_paragraph_text(child).strip()
            if text:
                chunks.append(text)
        elif tag == "tbl":
            rows = _word_table_rows(child)
            chunks.extend(" / ".join(value for value in row if value) for row in rows if any(row))
        elif tag in ("sdt", "sdtContent"):
            nested = _word_cell_text(child)
            if nested:
                chunks.append(nested)
    return " ".join(chunks).strip()


def _word_table_rows(table: ET.Element) -> list[list[str]]:
    rows: list[list[str]] = []
    for child in table:
        tag = _local(child.tag)
        if tag == "tr":
            cells: list[str] = []
            for cell in child:
                cell_tag = _local(cell.tag)
                if cell_tag == "tc":
                    cells.append(_clean_cell(_word_cell_text(cell)))
                elif cell_tag in ("sdt", "sdtContent"):
                    for nested in cell.iter():
                        if _local(nested.tag) == "tc":
                            cells.append(_clean_cell(_word_cell_text(nested)))
            if any(cells):
                rows.append(cells)
        elif tag in ("sdt", "sdtContent"):
            rows.extend(_word_table_rows(child))
    return rows


def _collect_word_blocks(container: ET.Element, blocks: list[str]) -> None:
    for child in container:
        tag = _local(child.tag)
        if tag == "p":
            text = _word_paragraph_text(child).strip()
            if text:
                blocks.append(text)
        elif tag == "tbl":
            table_rows = _word_table_rows(child)
            if not table_rows:
                continue
            lines: list[str] = []
            for row in table_rows[:MAX_WORD_TABLE_ROWS]:
                clipped = list(row[:MAX_WORD_TABLE_COLS])
                while clipped and not clipped[-1]:
                    clipped.pop()
                if clipped:
                    lines.append(" | ".join(clipped))
            if len(table_rows) > MAX_WORD_TABLE_ROWS:
                lines.append(
                    f"[تم اقتطاع بقية الجدول — عرض أول {MAX_WORD_TABLE_ROWS} صف من {len(table_rows)}]"
                )
            if lines:
                blocks.append("\n".join(lines))
        elif tag in ("del", "moveFrom", "sectPr", "tblPr", "tblGrid"):
            continue
        elif tag in ("sdt", "sdtContent", "customXml", "smartTag"):
            _collect_word_blocks(child, blocks)


def _extract_docx(data: bytes, *, max_chars: int) -> str:
    if data[:2] != b"PK":
        if data[:4] == _OLE_MAGIC:
            # Password-protected .docx is stored as an OLE container too.
            raise OfficeExtractError("legacy_word")
        raise OfficeExtractError("corrupt_file")
    with _open_zip(data) as zf:
        raw = _read_member(zf, "word/document.xml", required=True)
        root = _parse_xml(raw)
        body = next((node for node in root if _local(node.tag) == "body"), None)
        if body is None:
            raise OfficeExtractError("corrupt_file")
        blocks: list[str] = []
        _collect_word_blocks(body, blocks)
        text = "\n".join(block for block in blocks if block.strip())
        text = re.sub(r"\n{3,}", "\n\n", text).strip()
        media_count = sum(
            1
            for name in zf.namelist()
            if name.startswith("word/media/") and not name.endswith("/") and not name.endswith(".rels")
        )

        notes: list[str] = []
        if media_count:
            notes.append(f"[يحتوي المستند على {media_count} صورة/وسائط — تم قراءة النص فقط.]")

        if len(text) > max_chars:
            shortened = text[:max_chars]
            newline = shortened.rfind("\n")
            if newline > int(max_chars * 0.6):
                shortened = shortened[:newline]
            text = shortened.rstrip() + f"\n[تم اقتطاع بقية المحتوى عند الحد الأقصى ({max_chars} حرف)]"
        if notes:
            text = f"{text}\n" + "\n".join(notes) if text else "\n".join(notes)
        return text.strip()


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


def extract_excel(
    data: bytes,
    filename: str = "file.xlsx",
    *,
    max_chars: int = MAX_EXCEL_CHARS,
    max_rows: int = MAX_ROWS_PER_SHEET,
    max_cols: int = MAX_COLUMNS,
    max_sheets: int = MAX_SHEETS,
) -> str:
    """Extract bounded sheet text from .xlsx / .xlsm / .csv content."""
    if not data:
        raise OfficeExtractError("corrupt_file")
    ext = _ext(filename)
    zip_payload = _strip_zip_bom(data)
    if zip_payload[:2] == b"PK":
        return _extract_xlsx(
            zip_payload,
            filename,
            max_chars=max_chars,
            max_rows=max_rows,
            max_cols=max_cols,
            max_sheets=max_sheets,
        )
    if ext in CSV_EXTENSIONS:
        return _extract_csv(data, filename, max_chars=max_chars, max_rows=max_rows, max_cols=max_cols)
    if ext in LEGACY_EXCEL_EXTENSIONS or data[:4] == _OLE_MAGIC:
        # Some legacy systems export .xls as CSV text; still accept plain text.
        if _looks_like_delimited_text(data):
            return _extract_csv(
                data, filename, max_chars=max_chars, max_rows=max_rows, max_cols=max_cols
            )
        raise OfficeExtractError("legacy_excel")
    if _looks_like_delimited_text(data):
        return _extract_csv(data, filename, max_chars=max_chars, max_rows=max_rows, max_cols=max_cols)
    raise OfficeExtractError("unsupported_excel")


def extract_word(
    data: bytes,
    filename: str = "file.docx",
    *,
    max_chars: int = MAX_WORD_CHARS,
) -> str:
    """Extract paragraphs and tables from .docx content."""
    if not data:
        raise OfficeExtractError("corrupt_file")
    ext = _ext(filename)
    zip_payload = _strip_zip_bom(data)
    if zip_payload[:2] != b"PK":
        if ext in LEGACY_WORD_EXTENSIONS or data[:4] == _OLE_MAGIC:
            raise OfficeExtractError("legacy_word")
        raise OfficeExtractError("corrupt_file")
    return _extract_docx(zip_payload, max_chars=max_chars)


def extract_office(kind: str, filename: str, data: bytes) -> str:
    """Dispatch by attachment kind (``excel`` / ``word``)."""
    normalized = (kind or "").strip().lower()
    if normalized in {"excel", "spreadsheet", "xlsx", "xls", "xlsm", "csv"}:
        return extract_excel(data, filename)
    if normalized in {"word", "docx", "doc", "document_word"}:
        return extract_word(data, filename)
    raise OfficeExtractError("unsupported_kind")
