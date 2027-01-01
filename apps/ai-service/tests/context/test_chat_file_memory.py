"""A file sent in an agent chat stays readable in the next turns of that chat."""
import asyncio
import json
from types import SimpleNamespace

from src.context.assembler import ContextAssembler, keep_file_texts
from src.context.multimodal import OFFICE_TEXT_LIMIT, _within_text_limit
from src.pipeline.context import PipelineContext


class _Session:
    """Answers the chat queries with fixed rows and remembers every write."""

    def __init__(self, rows):
        self.rows = rows
        self.writes = []
        self.commits = 0

    async def execute(self, stmt, params=None):
        sql = str(stmt)
        if sql.startswith("UPDATE"):
            self.writes.append(params)
        rows = self.rows if "agent_studio_messages" in sql else []
        return SimpleNamespace(fetchall=lambda: list(rows), fetchone=lambda: rows[0] if rows else None)

    async def commit(self):
        self.commits += 1

    async def rollback(self):
        pass


def _file(name, text=None):
    return {"id": "att_1", "type": "pdf", "name": name, "mimeType": "application/pdf", "dataUrl": "", **({"text": text} if text else {})}


def _history(rows, message):
    """`rows` newest first, as the query returns them."""
    ctx = PipelineContext(message=message, thread_id="agentchat_1", company_id="co", customer_id="u")
    ctx.conversation_id = "agentchat_1"
    ctx.session = _Session(rows)
    return asyncio.run(ContextAssembler().fetch_message_history(ctx))


def test_text_is_kept_on_the_entry_with_the_same_name():
    stored = [{"id": "att_1", "type": "image", "name": "صورة", "dataUrl": "data:image/png;base64,AA"}, _file("guide.pdf")]
    session = _Session([("m1", stored)])
    asyncio.run(keep_file_texts(session, "co", "agentchat_1", [
        {"type": "image", "name": "صورة"}, {"type": "pdf", "name": "guide.pdf", "extracted_text": "سعر الاشتراك\0 100"},
    ]))
    assert session.commits == 1
    saved = json.loads(session.writes[0]["images"])
    assert saved[1]["text"] == "سعر الاشتراك 100"
    assert saved[0] == stored[0]


def test_two_files_with_one_name_keep_their_own_text():
    session = _Session([("m1", [_file("a.pdf"), _file("a.pdf")])])
    asyncio.run(keep_file_texts(session, "co", "agentchat_1", [
        {"name": "a.pdf", "extracted_text": "الأول"}, {"name": "a.pdf", "extracted_text": "الثاني"},
    ]))
    assert [i["text"] for i in json.loads(session.writes[0]["images"])] == ["الأول", "الثاني"]


def test_nothing_is_written_without_a_read_file_or_a_stored_message():
    session = _Session([("m1", [_file("a.pdf")])])
    asyncio.run(keep_file_texts(session, "co", "agentchat_1", [{"type": "image", "name": "x"}]))
    empty = _Session([])
    asyncio.run(keep_file_texts(empty, "co", "agentchat_1", [{"name": "a.pdf", "extracted_text": "نص"}]))
    assert session.writes == [] and empty.writes == []


def test_the_next_turn_still_reads_the_file():
    rows = [
        ("كمّلي", "user", None),
        ("قرأت الملف.", "assistant", None),
        ("اقرأي الملف", "user", [_file("guide.pdf", "الخطوة السابعة: التحويل")]),
    ]
    history = _history(rows, "كمّلي")
    assert [m["role"] for m in history] == ["user", "assistant"]
    assert history[0]["content"] == "اقرأي الملف\n\n[محتوى ملف (guide.pdf)]:\nالخطوة السابعة: التحويل"


def test_the_message_being_answered_is_not_repeated():
    rows = [
        ("اقرأي الملف", "user", [_file("guide.pdf", "نص الملف")]),
        ("أهلا", "assistant", None),
        ("ازيك", "user", None),
    ]
    history = _history(rows, "اقرأي الملف\n\n[محتوى ملف PDF (guide.pdf)]:\nنص الملف")
    assert [m["content"] for m in history] == ["ازيك", "أهلا"]
    assert _history(rows[:1], "اقرأي الملف\n\n[محتوى ملف PDF (guide.pdf)]:\nنص الملف") == []


def test_only_the_newest_files_that_fit_are_shown():
    rows = [
        ("تمام", "user", None),
        ("وده التاني", "user", [_file("new.pdf", "ج" * OFFICE_TEXT_LIMIT)]),
        ("ماشي", "assistant", None),
        ("ده الأول", "user", [_file("old.pdf", "ق" * 300)]),
    ]
    history = _history(rows, "تمام")
    assert "ج" * OFFICE_TEXT_LIMIT in history[2]["content"]
    assert "ق" * 300 not in history[0]["content"]
    assert "old.pdf" in history[0]["content"]


def test_a_file_cut_at_the_limit_still_comes_back():
    cut = _within_text_limit("س" * 20000)
    history = _history([("تمام", "user", None), ("ملف", "user", [_file("big.pdf", cut)])], "تمام")
    assert cut in history[0]["content"]
