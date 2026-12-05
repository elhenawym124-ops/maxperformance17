from __future__ import annotations

from src.tools.definitions.shipping import _pick_shipment_category

REAL_PAYLOAD = {
    "success": True,
    "data": {
        "success": True,
        "types": [
            {
                "id": 2,
                "name": "شكوى",
                "related_to": "others",
                "children": [
                    {
                        "id": 9,
                        "name": "تسليم الطرد",
                        "related_to": "shipments",
                        "children": [
                            {"id": 19, "name": "تأخير التسليم", "related_to": "shipments", "children": []},
                            {"id": 26, "name": "مشكلة مع الكابتن", "related_to": "shipments", "children": []},
                        ],
                    }
                ],
            }
        ],
    },
}


def test_picks_shipment_leaf_from_nested_envelope():
    assert _pick_shipment_category(REAL_PAYLOAD) == 19


def test_picks_shipment_node_from_flat_list():
    payload = {"types": [{"id": 22, "name": "تبديل فى التسليم", "related_to": "shipments", "children": []}]}
    assert _pick_shipment_category(payload) == 22


def test_returns_none_without_shipment_categories():
    assert _pick_shipment_category({"data": {"types": []}}) is None
    assert _pick_shipment_category(None) is None
