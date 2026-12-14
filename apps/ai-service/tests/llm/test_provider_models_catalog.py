from __future__ import annotations

from src.llm.model_manager import SUPPORTED_PROVIDER_ORDER, ModelManager
from src.llm.provider_models_catalog import _parse_opencode_models, get_fallback_models


def test_opencode_in_supported_provider_order_and_default_model():
    assert "OPENCODE" in SUPPORTED_PROVIDER_ORDER
    mm = ModelManager()
    assert mm._default_model_for_provider("OPENCODE") == "deepseek-v4.1-flash"


def test_parse_opencode_models_filters_chat_and_marks_compatibility_and_free():
    payload = {
        "data": [
            {
                "id": "whisper-large-v3",
                "name": "Whisper",
                "type": "transcription",
                "recommended_api": "transcriptions",
                "api": {"transcriptions": {"base_url": "https://opencode.ai/inference/openai/v1"}},
            },
            {
                "id": "claude-sonnet-5-5",
                "name": "Claude Sonnet 5.5",
                "type": "chat",
                "recommended_api": "messages",
                "api": {"messages": {"base_url": "https://opencode.ai/inference/anthropic/v1"}},
                "cost": {"text": {"input": {"price": 3.0}, "output": {"price": 15.0}}},
                "capabilities": {"tools": {"supported": True}, "reasoning": {"supported": True}},
                "modalities": {"input": ["text", "image/png"], "output": ["text"]},
                "limit": {"context": 200000},
            },
            {
                "id": "deepseek-v4.1-flash",
                "name": "DeepSeek V4.1 Flash",
                "type": "chat",
                "recommended_api": "chat-completions",
                "api": {"chat-completions": {"base_url": "https://opencode.ai/inference/openai/v1"}},
                "cost": {"text": {"input": {"price": 0.3}, "output": {"price": 1.2}}},
                "capabilities": {"tools": {"supported": True}, "reasoning": {"supported": False}},
                "limit": {"context": 131072},
            },
            {
                "id": "big-pickle",
                "name": "Big Pickle",
                "type": "chat",
                "recommended_api": "chat-completions",
                "api": {"chat-completions": {"base_url": "https://opencode.ai/inference/openai/v1"}},
                "cost": {"text": {"input": {"price": 0}, "output": {"price": 0}}},
                "capabilities": {"tools": {"supported": True}, "reasoning": {"supported": True}},
                "limit": {"context": 200000},
            },
        ]
    }
    models = _parse_opencode_models(payload)
    ids = [m["id"] for m in models]
    assert "whisper-large-v3" not in ids
    # Compatible + free comes first, then compatible paid, then incompatible.
    assert ids == ["big-pickle", "deepseek-v4.1-flash", "claude-sonnet-5-5"]
    assert models[0]["is_free"] is True and models[0]["compatible"] is True
    assert models[1]["is_free"] is False and models[1]["compatible"] is True
    assert models[2]["compatible"] is False and models[2]["supports_vision"] is True


def test_opencode_fallback_models_non_empty():
    fallback = get_fallback_models("OPENCODE")
    assert len(fallback) >= 5
    assert any(m["id"] == "deepseek-v4.1-flash" for m in fallback)
    assert any(m["is_free"] for m in fallback)
