"""Rules for a turn that answers a public comment under a post instead of a private message."""

from __future__ import annotations

from typing import Any

# The backend leaves the comment to staff when the whole reply is this word.
NO_REPLY = "NO_REPLY"


def public_comment_block(comment: dict[str, Any]) -> str:
    """`comment`: {"post": text of the post, "instructions": what the merchant asked for}."""
    lines = [
        "\n<public_comment>",
        "  الرسالة دي كومنت علني تحت بوست للصفحة. ردك هيتنشر تحته قدام كل الناس، وهيتبعت نسخة منه للعميل في رسالة خاصة.",
        "  - جاوب على السؤال نفسه في جملة أو اتنين، من غير مقدمات ولا قوايم ولا روابط صور.",
        "  - ممنوع في الرد: تليفون العميل أو عنوانه أو أي حاجة عن أوردراته أو حسابه، حتى لو هو سأل عنها. قوله إن التفاصيل في الرسايل.",
        "  - ماتطلبش منه يكتب رقمه أو عنوانه في كومنت. اطلب يكمّل معاك في الرسايل.",
        "  - الشكوى: اعتذر باختصار واطلب يكمّل في الرسايل، من غير جدال.",
        f"  - لو الكومنت إشارة لصاحب، أو كلام بين ناس، أو مفيهوش حاجة تستاهل رد من الصفحة: اكتب {NO_REPLY} بس.",
    ]
    post = str(comment.get("post") or "").strip()
    if post:
        lines.append(f"  البوست: {post[:1500]}")
    instructions = str(comment.get("instructions") or "").strip()
    if instructions:
        lines.append(f"  تعليمات صاحب الصفحة للكومنتات: {instructions[:2000]}")
    lines.append("</public_comment>")
    return "\n".join(lines)
