from __future__ import annotations

from src.tools.definitions.shipping import _carrier_categories, _carrier_label


def test_carrier_label_unwraps_carrier_objects():
    assert _carrier_label({"value": "open", "label": "جديدة"}) == "جديدة"
    assert _carrier_label({"value": "high", "label": "مرتفعة"}) == "مرتفعة"
    assert _carrier_label({"value": "in_progress"}) == "in_progress"
    assert _carrier_label("medium") == "medium"
    assert _carrier_label(None) == ""


def test_carrier_label_never_returns_python_dict_repr():
    value = {"value": "open", "label": "جديدة"}
    assert "{'value'" not in _carrier_label(value)


def test_carrier_categories_finds_nested_list():
    payload = {
        "success": True,
        "data": {
            "success": True,
            "types": [{"id": 2, "name": "استفسار عن شحنة"}, {"id": 49, "name": "شكوى مالية"}],
            "message": "ok",
        },
    }
    categories = _carrier_categories(payload)
    assert [c["id"] for c in categories] == [2, 49]


def test_carrier_categories_ignores_envelope_keys():
    """Regression: the tool used to iterate the envelope keys and return
    success/types/message/data as if they were categories."""
    payload = {"success": True, "message": "ok", "data": []}
    assert _carrier_categories(payload) == []

    payload_with_types = {"success": True, "types": [{"id": 1, "name": "x"}]}
    assert _carrier_categories(payload_with_types) == [{"id": 1, "name": "x"}]


def test_carrier_categories_accepts_plain_list_and_junk():
    assert _carrier_categories([{"id": 1}]) == [{"id": 1}]
    assert _carrier_categories(None) == []
    assert _carrier_categories("oops") == []
