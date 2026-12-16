"""Excel / Word attachment extraction (stdlib-only, no DB or network)."""

from __future__ import annotations

import asyncio
import base64
import io
import zipfile
from unittest.mock import patch

import pytest

from src.context.multimodal import (
    _is_excel_attachment,
    _is_pdf_attachment,
    _is_word_attachment,
    ingest_audio_and_pdf_attachments,
)
from src.context.office_extract import (
    OfficeExtractError,
    extract_excel,
    extract_office,
    extract_word,
)


def _zip_bytes(files: dict[str, bytes | str]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        for name, content in files.items():
            zf.writestr(name, content.encode("utf-8") if isinstance(content, str) else content)
    return buffer.getvalue()


def _data_url(mime: str, payload: bytes) -> str:
    return f"data:{mime};base64,{base64.b64encode(payload).decode('ascii')}"


_SPREADSHEET_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
_WORD_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def _build_xlsx() -> bytes:
    shared = ["الاسم", "السن", "تاريخ الاشتراك", "الحالة", "أحمد", "8", "منتظم", "سارة"]
    shared_xml = "".join(
        f"<si><t>{value}</t></si>" if index < 7 else
        f"<si><r><t>{value}</t></r><r><t xml:space=\"preserve\"> علي</t></r></si>"
        for index, value in enumerate(shared)
    )
    sheet1 = (
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c>'
        '<c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>'
        '<row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2"><v>8</v></c>'
        '<c r="C2" s="1"><v>46027</v></c><c r="D2" t="str"><f>IF(B2&gt;0,"نشط","")</f><v>نشط</v></c>'
        '<c r="E2" t="b"><v>1</v></c></row>'
        '<row r="3"><c r="A3"/><c r="B3"/></row>'
        '<row r="4"><c r="A4" t="s"><v>7</v></c><c r="B4"><v>10</v></c>'
        '<c r="C4" s="2"><v>46028.5</v></c><c r="D4" t="inlineStr"><is><t>مستحق</t></is></c></row>'
        "</sheetData></worksheet>"
    )
    sheet2 = (
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        "<sheetData/></worksheet>"
    )
    return _zip_bytes(
        {
            "xl/workbook.xml": (
                '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                '<workbookPr date1904="0"/><sheets>'
                '<sheet name="الطلاب" sheetId="1" r:id="rId1"/>'
                '<sheet name="الحضور" sheetId="2" r:id="rId2"/>'
                "</sheets></workbook>"
            ),
            "xl/_rels/workbook.xml.rels": (
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                '<Relationship Id="rId1" Target="worksheets/sheet1.xml"/>'
                '<Relationship Id="rId2" Target="worksheets/sheet2.xml"/>'
                "</Relationships>"
            ),
            "xl/sharedStrings.xml": (
                '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                f"{shared_xml}</sst>"
            ),
            "xl/styles.xml": (
                '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                '<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy hh:mm"/></numFmts>'
                '<cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="14"/>'
                '<xf numFmtId="164"/></cellXfs></styleSheet>'
            ),
            "xl/worksheets/sheet1.xml": sheet1,
            "xl/worksheets/sheet2.xml": sheet2,
        }
    )


def _build_docx(*, with_media: bool = False) -> bytes:
    document = (
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'
        '<w:p><w:r><w:t>تقرير متابعة الطلاب</w:t></w:r></w:p>'
        '<w:p><w:r><w:t xml:space="preserve">عدد الطلاب </w:t></w:r><w:r><w:t>10</w:t></w:r>'
        '<w:r><w:tab/><w:t>طلاب</w:t></w:r></w:p>'
        "<w:p><w:r><w:t>الحالة: </w:t></w:r><w:ins><w:r><w:t>مكتمل</w:t></w:r></w:ins>"
        "<w:del><w:r><w:delText>نص محذوف</w:delText></w:r></w:del></w:p>"
        "<w:tbl><w:tblPr/><w:tblGrid/>"
        "<w:tr><w:tc><w:p><w:r><w:t>الاسم</w:t></w:r></w:p></w:tc>"
        "<w:tc><w:p><w:r><w:t>الباقة</w:t></w:r></w:p></w:tc></w:tr>"
        "<w:tr><w:tc><w:p><w:r><w:t>أحمد</w:t></w:r></w:p></w:tc>"
        "<w:tc><w:p><w:r><w:t>Scratch | مستوى 2</w:t></w:r></w:p></w:tc></w:tr>"
        "</w:tbl>"
        "<w:sectPr/></w:body></w:document>"
    )
    files: dict[str, bytes | str] = {"word/document.xml": document}
    if with_media:
        files["word/media/image1.png"] = b"\x89PNG\r\n\x1a\nfake"
    return _zip_bytes(files)


def test_excel_extracts_sheets_shared_strings_dates_numbers_and_booleans():
    text = extract_excel(_build_xlsx(), "students.xlsx")

    assert '## ورقة: "الطلاب" — 3 صف' in text
    assert "الاسم | السن | تاريخ الاشتراك | الحالة" in text
    assert "أحمد | 8 | 2026-01-05 | نشط | TRUE" in text
    assert "سارة علي | 10 | 2026-01-06 12:00 | مستحق" in text
    assert '## ورقة: "الحضور" — فارغة' in text
    # Empty row was skipped; the formula cache is used instead of the formula text.
    assert "IF(" not in text


def test_excel_row_cap_reports_real_total_and_marks_truncation():
    rows_xml = "".join(
        f'<row r="{index}"><c r="A{index}" t="inlineStr"><is><t>طالب {index}</t></is></c>'
        f'<c r="B{index}"><v>{index}</v></c></row>'
        for index in range(1, 11)
    )
    payload = _zip_bytes(
        {
            "xl/workbook.xml": (
                '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                '<sheets><sheet name="List" sheetId="1" r:id="rId1"/></sheets></workbook>'
            ),
            "xl/_rels/workbook.xml.rels": (
                '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                '<Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'
            ),
            "xl/worksheets/sheet1.xml": (
                '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                f"<sheetData>{rows_xml}</sheetData></worksheet>"
            ),
        }
    )

    text = extract_excel(payload, "list.xlsx", max_rows=3)

    assert '## ورقة: "List" — عرض 3 صف من إجمالي 10 صف' in text
    assert "طالب 1 | 1" in text
    assert "طالب 3 | 3" in text
    assert "طالب 4" not in text


def test_csv_supports_cp1256_and_semicolon_delimiter():
    csv_text = "الاسم;السن\nأحمد;8\nسارة;10\n"
    text = extract_excel(csv_text.encode("cp1256"), "students.csv")

    assert "## ملف CSV — 3 صف" in text
    assert "الاسم | السن" in text
    assert "أحمد | 8" in text
    assert "سارة | 10" in text


def test_excel_and_word_tolerate_utf8_bom_before_zip_magic():
    assert "أحمد" in extract_excel(b"\xef\xbb\xbf" + _build_xlsx(), "students.xlsx")
    assert "تقرير متابعة الطلاب" in extract_word(b"\xef\xbb\xbf" + _build_docx(), "report.docx")


def test_docx_extracts_paragraphs_and_tables_and_skips_deleted_text():
    text = extract_word(_build_docx(with_media=True), "report.docx")

    assert "تقرير متابعة الطلاب" in text
    assert "عدد الطلاب 10" in text
    assert "الحالة: مكتمل" in text
    assert "نص محذوف" not in text
    assert "الاسم | الباقة" in text
    assert "أحمد | Scratch ¦ مستوى 2" in text
    assert "1 صورة/وسائط" in text


def test_docx_without_media_has_no_media_note():
    text = extract_word(_build_docx(with_media=False), "report.docx")
    assert "صورة/وسائط" not in text


def test_legacy_and_corrupt_office_files_raise_typed_errors():
    with pytest.raises(OfficeExtractError) as legacy_excel:
        extract_excel(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1legacy", "old.xls")
    assert legacy_excel.value.code == "legacy_excel"

    with pytest.raises(OfficeExtractError) as legacy_word:
        extract_word(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1legacy", "old.doc")
    assert legacy_word.value.code == "legacy_word"

    with pytest.raises(OfficeExtractError) as corrupt:
        extract_excel(b"PK\x03\x04not-a-real-zip", "broken.xlsx")
    assert corrupt.value.code == "corrupt_file"

    with pytest.raises(OfficeExtractError) as dtd:
        extract_excel(
            _zip_bytes(
                {
                    "xl/workbook.xml": '<!DOCTYPE x [<!ENTITY y "z">]><workbook/>',
                }
            ),
            "evil.xlsx",
        )
    assert dtd.value.code == "unsafe_xml"


def test_attachment_classification_keeps_whatsapp_documents_out_of_the_pdf_branch():
    docx_doc = {"type": "document", "mime_type": _WORD_MIME, "filename": "report.docx"}
    xlsx_doc = {"type": "document", "mime_type": _SPREADSHEET_MIME, "filename": "students.xlsx"}

    assert _is_word_attachment(docx_doc) and not _is_pdf_attachment(docx_doc)
    assert _is_excel_attachment(xlsx_doc) and not _is_pdf_attachment(xlsx_doc)
    assert _is_pdf_attachment({"type": "document", "mime_type": "application/pdf", "filename": "a.pdf"})
    assert _is_pdf_attachment({"type": "document", "filename": "legacy.pdf"})
    assert not _is_pdf_attachment({"type": "image", "data_url": "data:image/png;base64,AAAA"})


def test_ingest_reads_excel_and_word_and_leaves_only_images_for_vision():
    xlsx = _build_xlsx()
    docx = _build_docx()
    legacy = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1legacy"
    attachments = [
        {"type": "excel", "name": "students.xlsx", "mime_type": _SPREADSHEET_MIME, "data_url": _data_url(_SPREADSHEET_MIME, xlsx)},
        {"type": "word", "name": "report.docx", "mime_type": _WORD_MIME, "data_url": _data_url(_WORD_MIME, docx)},
        {"type": "excel", "name": "old.xls", "mime_type": "application/vnd.ms-excel", "data_url": _data_url("application/vnd.ms-excel", legacy)},
        {"type": "image", "data_url": "data:image/jpeg;base64,CCCC"},
    ]

    with patch(
        "src.context.multimodal._transcribe_or_parse_via_gemini",
        side_effect=AssertionError("Office files must not be sent to the vision/PDF model"),
    ):
        message, remaining = asyncio.run(ingest_audio_and_pdf_attachments("راجع الملفات", attachments))

    assert "راجع الملفات" in message
    assert "[محتوى ملف Excel (students.xlsx)]" in message
    assert "أحمد | 8 | 2026-01-05 | نشط | TRUE" in message
    assert "[محتوى ملف Word (report.docx)]" in message
    assert "تقرير متابعة الطلاب" in message
    assert "old.xls" in message and "xlsx" in message
    assert [att["type"] for att in remaining] == ["image"]


def test_ingest_prefers_pre_extracted_text_and_never_breaks_on_corrupt_office():
    attachments = [
        {"type": "excel", "name": "pre.xlsx", "extracted_text": "الاسم | الباقة\nأحمد | Scratch"},
        {
            "type": "word",
            "name": "broken.docx",
            "mime_type": _WORD_MIME,
            "data_url": _data_url(_WORD_MIME, b"PK\x03\x04broken"),
        },
    ]

    message, remaining = asyncio.run(ingest_audio_and_pdf_attachments("", attachments))

    assert "[محتوى ملف Excel (pre.xlsx)]" in message
    assert "أحمد | Scratch" in message
    assert "broken.docx" in message
    assert "تالف" in message
    assert remaining == []


def test_extract_office_dispatches_by_kind():
    assert "أحمد" in extract_office("excel", "students.xlsx", _build_xlsx())
    assert "تقرير متابعة الطلاب" in extract_office("word", "report.docx", _build_docx())
    with pytest.raises(OfficeExtractError):
        extract_office("pdf", "file.pdf", b"%PDF")
