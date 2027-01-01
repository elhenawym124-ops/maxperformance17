from __future__ import annotations

from src.skills.registry import get_skill_registry

# Import all skill instances
from src.skills.products.search import product_search
from src.skills.booking.reserve import booking_reserve
from src.skills.orders.lookup import order_lookup
from src.skills.orders.create_draft import create_draft_order
from src.skills.support.refund import support_refund
from src.skills.support.complaint import support_complaint
from src.skills.knowledge.search import knowledge_search
from src.skills.shipping.rates import shipping_rates_skill
from src.skills.orders.cancel import cancel_order_skill
from src.skills.orders.create_confirmed import create_confirmed_order_skill
from src.skills.booking.info import booking_info_skill
from src.skills.booking.slots import booking_slots_skill
from src.skills.booking.status import booking_status_skill
from src.skills.booking.packages import booking_packages_skill
from src.skills.knowledge.ask_merchant import ask_merchant_skill
from src.skills.products.inventory import inventory_check
from src.skills.customer.info import customer_info
from src.skills.facebook.reply import facebook_reply
from src.skills.promotions.offers_list import offers_list_active_skill
from src.skills.medical_center_management.report import medical_center_management_skill


ALL_SKILLS = (
    product_search,
    booking_reserve,
    order_lookup,
    create_draft_order,
    support_refund,
    support_complaint,
    knowledge_search,
    shipping_rates_skill,
    cancel_order_skill,
    create_confirmed_order_skill,
    booking_info_skill,
    booking_slots_skill,
    booking_status_skill,
    booking_packages_skill,
    ask_merchant_skill,
    inventory_check,
    customer_info,
    facebook_reply,
    offers_list_active_skill,
    medical_center_management_skill,
)


def register_all_skills() -> None:
    registry = get_skill_registry()
    for skill in ALL_SKILLS:
        registry.register(skill)
