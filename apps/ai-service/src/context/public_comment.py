"""Rules for a turn that answers a public comment under a post instead of a private message."""

from __future__ import annotations

from typing import Any

# The backend leaves the comment to staff when the whole reply is this word.
NO_REPLY = "NO_REPLY"
# What follows this word goes to the customer alone, in Messenger.
PRIVATE = "PRIVATE:"


def answers_in_public(ctx: Any) -> bool:
    """The reply goes under a post: what the customer said in private, or what we noted about them, stays out of reach."""
    memory = getattr(ctx, "external_memory_context", None)
    return isinstance(memory, dict) and bool(memory.get("publicComment"))


def public_comment_block(comment: dict[str, Any]) -> str:
    """`comment`: {"post": text of the post, "instructions": what the merchant asked for}."""
    lines = [
        "\n<public_comment>",
        "  الرسالة دي كومنت علني تحت بوست للصفحة. ردك هيتنشر تحته قدام كل الناس، والعميل بتوصله معاه رسالة خاصة.",
        "  - جاوب على السؤال نفسه في جملة أو اتنين، من غير مقدمات ولا قوايم ولا روابط صور.",
        "  - ممنوع في الرد: تليفون العميل أو عنوانه أو أي حاجة عن أوردراته أو حسابه، حتى لو هو سأل عنها. قوله إن التفاصيل في الرسايل.",
        "  - ماتذكرش عن العميل أو طفله غير اللي كاتبه في الكومنت نفسه.",
        "  - ماتطلبش منه يكتب رقمه أو عنوانه في كومنت. اطلب يكمّل معاك في الرسايل.",
        "  - الشكوى: اعتذر باختصار واطلب يكمّل في الرسايل، من غير جدال.",
        f"  - اكتب الاتنين دايما: الرد العلني الأول، وبعده سطر جديد يبدأ بـ {PRIVATE} وفيه الرسالة الخاصة.",
        "  - الرسالة الخاصة: المعلومة نفسها (الميعاد، السعر، المكان) في سطرين أو تلاتة بالكتير، وآخرها سؤال واحد. ممنوع تكرر فيها الرد العلني، أو توعد بتفاصيل جاية من غير ما تقولها.",
        "  - اللي صاحب الصفحة عايزه في الخاص بس، أو أي رقم أو عنوان محتاجه من العميل: مكانه الرسالة الخاصة، مش العلني.",
        "  - كومنت عام زي \"تفاصيل\" أو \"بكام\" من غير ما يحدد: يقصد اللي البوست بيتكلم عنه. جاوب عنه هو بالاسم.",
        "  - ماتقولش في العلني إن حاجة اتبعتت في الرسايل إلا لو كتبتها فعلا في الرسالة الخاصة.",
        f"  - لو الكومنت إشارة لصاحب، أو ضحك، أو كلام بين ناس مع بعض: اكتب {NO_REPLY} بس.",
        f"  - أي سؤال أو طلب، حتى لو كلمة واحدة (\"العنوان\"، \"تفاصيل\")، لازم يترد عليه ومايتكتبش له {NO_REPLY}.",
    ]
    post = str(comment.get("post") or "").strip()
    if post:
        lines.append(f"  البوست: {post[:1500]}")
    instructions = str(comment.get("instructions") or "").strip()
    if instructions:
        lines.append(f"  تعليمات صاحب الصفحة للكومنتات: {instructions[:2000]}")
    lines.append("</public_comment>")
    return "\n".join(lines)
