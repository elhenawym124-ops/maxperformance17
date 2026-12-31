from __future__ import annotations

from fastapi import APIRouter

from src.api.admin.agent_routing import router as agent_routing_router
from src.api.admin.agents import router as agents_router
from src.api.admin.departments import router as departments_router
from src.api.admin.dreamer import router as dreamer_router
from src.api.admin.guardrails import router as guardrails_router
from src.api.admin.keys import router as keys_router
from src.api.admin.knowledge_embeddings import router as knowledge_embeddings_router
from src.api.admin.learned_rules import router as learned_rules_router
from src.api.admin.memory import router as memory_router
from src.api.admin.orders import router as orders_router
from src.api.admin.platform_escalations import router as platform_escalations_router
from src.api.admin.playground import router as playground_router
from src.api.admin.product_embeddings import router as product_embeddings_router
from src.api.admin.providers import router as service_providers_router
from src.api.admin.search import router as search_router
from src.api.admin.settings import router as settings_router
from src.api.admin.whatsapp_ai_ignore_list import (
    router as whatsapp_ai_ignore_list_router,
)
from src.api.apps_sync import router as apps_sync_router

router = APIRouter()
router.include_router(agent_routing_router)
router.include_router(agents_router)
router.include_router(apps_sync_router)
router.include_router(departments_router)
router.include_router(search_router)
router.include_router(dreamer_router)
router.include_router(guardrails_router)
router.include_router(keys_router)
router.include_router(knowledge_embeddings_router)
router.include_router(learned_rules_router)
router.include_router(memory_router)
router.include_router(product_embeddings_router)
router.include_router(service_providers_router)
router.include_router(settings_router)
router.include_router(playground_router)
router.include_router(orders_router)
router.include_router(platform_escalations_router)
router.include_router(whatsapp_ai_ignore_list_router)
