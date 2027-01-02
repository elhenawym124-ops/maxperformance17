from __future__ import annotations

import asyncio
import time
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any

import httpx
import structlog

from src.config import get_settings

logger = structlog.get_logger(__name__)

# App-bound capabilities must run as the permissioned AI_BRIDGE identity so the
# backend's app/permission middleware applies. The shared service token is a
# god-mode identity that bypasses both — falling back to it would silently
# execute a capability for a tenant that does not own the app.
_strict_capability_identity: ContextVar[bool] = ContextVar(
    "maxp_strict_capability_identity", default=False
)


@contextmanager
def strict_capability_identity(enabled: bool = True) -> Iterator[None]:
    token = _strict_capability_identity.set(bool(enabled))
    try:
        yield
    finally:
        _strict_capability_identity.reset(token)


class BackendAPIError(RuntimeError):
    """Structured exception for backend API errors carrying human-readable message and error code."""

    def __init__(
        self,
        message: str,
        status_code: int = 500,
        error_code: str | None = None,
        field: str | None = None,
        details: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_code = error_code
        self.field = field
        self.details = details or {}


class BackendClient:
    """HTTP client for calling Node.js backend REST APIs directly.
    
    Replaces the ai-bridge pattern by calling business APIs directly.
    """

    # company timezone: read once per 10 minutes, not once per tool call
    _company_tz_cache: dict[str, tuple[str, float]] = {}
    _COMPANY_TZ_TTL = 600.0

    async def get_company_timezone(self, company_id: str, default: str = "Africa/Cairo") -> str:
        """IANA timezone of the tenant (cached). Never raises — falls back to `default`."""
        if not company_id:
            return default
        now = time.monotonic()
        cached = self._company_tz_cache.get(company_id)
        if cached and cached[1] > now:
            return cached[0]
        tz_name = default
        try:
            result = await self._request("GET", f"/api/v1/internal/company/{company_id}/context")
            tz_name = str((result.get("data") or {}).get("timezone") or default)
        except Exception as exc:  # never break a customer reply over a timezone read
            logger.debug("company_timezone_fetch_failed", company_id=company_id, error=str(exc))
        self._company_tz_cache[company_id] = (tz_name, now + self._COMPANY_TZ_TTL)
        return tz_name

    def __init__(self) -> None:
        settings = get_settings()
        api_url = settings.maxp_api_url.rstrip("/")
        self.base_url = api_url
        self.token = settings.maxp_service_token
        self._client: httpx.AsyncClient | None = None

    async def _get_client(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(
                base_url=self.base_url,
                headers={
                    "Authorization": f"Bearer {self.token}",
                    "Content-Type": "application/json",
                },
                timeout=60.0,
                trust_env=False,
                verify=False,
            )
        return self._client

    async def _get_bridge_session(self, company_id: str, user_id: str | None = None) -> str | None:
        """Fetch a short-lived permissioned bridge JWT for a company, or one as the person asking (``user_id``).

        The AI_BRIDGE identity is a real backend User (AGENT role) whose
        company-scoped role carries only the bridge's permission keys —
        permission checks and audit logs apply, unlike the god-mode service
        token. Cached per company with TTL; failures fall back to the
        service token (never break a live chat over identity minting).
        """
        now = time.monotonic()
        key = f"{company_id}:{user_id}" if user_id else company_id
        cached = self._bridge_sessions.get(key)
        if cached and cached[1] > now:
            return cached[0]

        client = await self._get_client()
        try:
            response = await client.post(
                "/api/v1/internal/service-session",
                json={"companyId": company_id, **({"userId": user_id} if user_id else {})},
            )
            if response.is_success:
                token = str(response.json().get("token") or "")
                if token:
                    self._bridge_sessions[key] = (token, now + 600.0)
                    return token
        except Exception:
            pass
        return None

    async def request_capability(
        self,
        method: str,
        path: str,
        params: dict[str, Any] | None = None,
        json_body: dict[str, Any] | None = None,
        as_user: str | None = None,
        max_attempts: int | None = None,
    ) -> dict[str, Any]:
        """Generic capability call used by the agent tool catalog bridge.

        Executes an arbitrary method+path against the backend — the path and
        method always come from a curated ``ai.agent_tool_catalog`` row, never
        from the LLM. ``companyId`` scoping is added by the caller. Auth uses
        the permissioned AI_BRIDGE session. Inside
        ``strict_capability_identity()`` a minting failure is an error, not a
        silent fallback to the god-mode service token. ``as_user`` runs the
        call with that person's own access, and never falls back either.
        """
        if not hasattr(self, "_bridge_sessions"):
            self._bridge_sessions: dict[str, tuple[str, float]] = {}
        company_id = ""
        if params and params.get("companyId"):
            company_id = str(params["companyId"])
        elif json_body and json_body.get("companyId"):
            company_id = str(json_body["companyId"])
        from src.pipeline.agent_scope import agent_attribution_headers

        headers: dict[str, str] = agent_attribution_headers()
        if company_id:
            session_for = (company_id, as_user) if as_user else (company_id,)
            bridge_token = await self._get_bridge_session(*session_for)
            if bridge_token:
                headers["Authorization"] = f"Bearer {bridge_token}"
            elif as_user or _strict_capability_identity.get():
                raise BackendAPIError(
                    "Permissioned tenant session unavailable — refusing to run "
                    "an app-bound capability as the shared service identity",
                    status_code=503,
                    error_code="CAPABILITY_IDENTITY_UNAVAILABLE",
                )
        elif as_user or _strict_capability_identity.get():
            raise BackendAPIError(
                "companyId is required when running a permissioned capability",
                status_code=400,
                error_code="CAPABILITY_COMPANY_REQUIRED",
            )
        return await self._request(
            method.upper(),
            path,
            params=params,
            json_body=json_body,
            headers=headers or None,
            **({"max_attempts": max_attempts} if max_attempts else {}),
        )

    async def _request(
        self,
        method: str,
        path: str,
        params: dict[str, Any] | None = None,
        json_body: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
        max_attempts: int | None = None,
        timeout: float | None = None,
    ) -> dict[str, Any]:
        """Make an HTTP request with error extraction, idempotency protection, and retry logic."""
        client = await self._get_client()
        method_upper = method.upper()
        req_headers = dict(headers or {})
        is_mutating = method_upper in ("POST", "PUT", "PATCH", "DELETE")
        if is_mutating and "Idempotency-Key" not in req_headers:
            import uuid as _uuid
            req_headers["Idempotency-Key"] = f"ai-{_uuid.uuid4().hex}"
        if max_attempts is None:
            attempts = 1 if (is_mutating and not req_headers.get("Idempotency-Key")) else 3
        else:
            attempts = max(1, min(int(max_attempts), 3))
        last_error: Exception | None = None
        for attempt in range(attempts):
            try:
                response = await client.request(
                    method,
                    path,
                    params=params,
                    json=json_body,
                    headers=req_headers,
                    **({"timeout": timeout} if timeout else {}),
                )
                if response.is_success:
                    return response.json()  # type: ignore[no-any-return]

                # Parse error response body
                err_data: dict[str, Any] = {}
                try:
                    err_data = response.json()
                except Exception:
                    pass

                err_msg = (
                    err_data.get("error")
                    or err_data.get("message")
                    or f"HTTP error {response.status_code}"
                )
                err_code = err_data.get("errorCode")
                err_field = err_data.get("field")

                # Client errors (4xx) should not be retried blindly
                if 400 <= response.status_code < 500:
                    raise BackendAPIError(
                        message=str(err_msg),
                        status_code=response.status_code,
                        error_code=err_code,
                        field=err_field,
                        details=err_data,
                    )

                last_error = BackendAPIError(
                    message=str(err_msg),
                    status_code=response.status_code,
                    error_code=err_code,
                    field=err_field,
                    details=err_data,
                )
                if attempt < attempts - 1:
                    await asyncio.sleep(2 ** attempt)
            except BackendAPIError:
                raise
            except httpx.HTTPStatusError as e:
                last_error = e
                if attempt < attempts - 1:
                    await asyncio.sleep(2 ** attempt)
            except httpx.RequestError as e:
                last_error = e
                if attempt < attempts - 1:
                    await asyncio.sleep(2 ** attempt)

        if isinstance(last_error, BackendAPIError):
            raise last_error
        raise BackendAPIError(
            message="تعذر إكمال الاتصال بالخدمة الداخلية حالياً. يرجى إعادة المحاولة.",
            status_code=503,
            details={"original_error": str(last_error)},
        ) from last_error

    # ── Product APIs ──

    async def execute_bridge_tool(
        self,
        company_id: str,
        tool_name: str,
        input_data: dict[str, Any],
        thread_id: str | None = None,
    ) -> dict[str, Any]:
        return await self._request("POST", "/api/v1/ai-bridge/tools/execute", json_body={
            "companyId": company_id,
            "toolName": tool_name,
            "input": input_data,
            "threadId": thread_id,
        })

    async def search_products(
        self,
        company_id: str,
        query: str,
        limit: int = 10,
        product_size: str | None = None,
        product_color: str | None = None,
        conversation_id: str | None = None,
        references_previous_product: bool | None = None,
        use_vector: bool = True,
    ) -> list[dict[str, Any]]:
        body: dict[str, Any] = {
            "companyId": company_id,
            "query": query,
            "limit": limit,
            "useVector": use_vector,
        }
        if product_size:
            body["productSize"] = product_size
        if product_color:
            body["productColor"] = product_color
        if conversation_id:
            body["conversationId"] = conversation_id
        if references_previous_product is not None:
            body["referencesPreviousProduct"] = references_previous_product
        result = await self._request("POST", "/api/v1/ai-bridge/product-search", json_body=body)
        return result.get("data", result.get("products", []))

    async def get_product(self, company_id: str, product_id: str) -> dict[str, Any] | None:
        try:
            return await self._request("GET", f"/api/v1/products/{product_id}", params={"companyId": company_id})
        except RuntimeError:
            return None

    async def get_low_stock_products(
        self, company_id: str, threshold: int = 5, limit: int = 10
    ) -> list[dict[str, Any]]:
        result = await self._request("GET", "/api/v1/inventory/alerts", params={
            "threshold": threshold, "limit": limit, "companyId": company_id,
        })
        data = result.get("data", {})
        if isinstance(data, dict):
            return list(data.get("lowStock", [])) + list(data.get("outOfStock", []))
        return data if isinstance(data, list) else []

    async def get_top_selling_products(
        self, company_id: str, period: str = "month", limit: int = 5
    ) -> list[dict[str, Any]]:
        # Use orders v2 stats to determine top sellers
        result = await self._request("GET", "/api/v1/orders-v2/stats/summary", params={
            "period": period, "companyId": company_id,
        })
        return result.get("topProducts", result.get("data", []))

    async def get_product_performance(
        self, company_id: str, product_id: str, period: str = "month"
    ) -> dict[str, Any]:
        """Get per-product conversion and sales metrics."""
        return await self._request(
            "GET", f"/api/v1/analytics/products/{product_id}/conversion",
            params={"period": period, "companyId": company_id},
        )

    # ── Order APIs ──

    async def get_order_by_number(
        self, company_id: str, order_number: str
    ) -> dict[str, Any] | None:
        try:
            return await self._request(
                "GET", f"/api/v1/orders-v2/simple/{order_number}",
                params={"companyId": company_id},
            )
        except RuntimeError:
            return None

    async def list_recent_orders(
        self,
        company_id: str,
        limit: int = 25,
        status: str | None = None,
        period: str | None = None,
        date: str | None = None,
    ) -> list[dict[str, Any]]:
        params: dict[str, Any] = {"limit": limit, "companyId": company_id}
        if status:
            params["status"] = status
        if period:
            params["period"] = period
        if date:
            params["date"] = date
        result = await self._request("GET", "/api/v1/orders-v2/simple", params=params)
        return result.get("data", result.get("orders", []))

    async def get_order_summary(
        self, company_id: str, period: str = "today"
    ) -> dict[str, Any]:
        return await self._request("GET", "/api/v1/orders-v2/stats/summary", params={
            "period": period, "companyId": company_id,
        })

    async def create_order(
        self, company_id: str, order_data: dict[str, Any]
    ) -> dict[str, Any]:
        order_data.setdefault("companyId", company_id)
        bridge_response = await self.execute_bridge_tool(
            company_id,
            "order.create_confirmed",
            order_data,
        )
        tool_result = bridge_response.get("result", bridge_response)
        if isinstance(tool_result, dict) and tool_result.get("success") is False:
            raise RuntimeError(str(tool_result.get("error") or "order.create_confirmed failed"))
        if isinstance(tool_result, dict) and isinstance(tool_result.get("output"), dict):
            return tool_result["output"]
        return tool_result if isinstance(tool_result, dict) else {"result": tool_result}

    async def update_order_status(
        self, company_id: str, order_number: str, status: str
    ) -> dict[str, Any]:
        return await self._request(
            "PATCH", f"/api/v1/orders-v2/simple/{order_number}/status",
            json_body={"status": status, "companyId": company_id},
        )

    async def confirm_order(
        self, company_id: str, order_number: str, notes: str | None = None
    ) -> dict[str, Any]:
        """Confirm an existing order (status -> CONFIRMED) through the backend.

        Reuses the merchant order-status route so all side effects run:
        confirmedAt/confirmedBy, ORDER_CONFIRMED WhatsApp notification, and
        Turbo auto-shipment (passing the order to the shipping company).
        """
        body: dict[str, Any] = {"status": "CONFIRMED", "companyId": company_id}
        if notes:
            body["notes"] = notes
        return await self._request(
            "PATCH", f"/api/v1/orders-v2/{order_number}/status",
            json_body=body,
        )

    async def update_order_details(
        self,
        company_id: str,
        order_number: str,
        data: dict[str, Any],
    ) -> dict[str, Any]:
        """Update order address/contact details via orderDetailsUpdateService."""
        payload = {**data, "companyId": company_id}
        return await self._request(
            "PUT", f"/api/v1/orders-v2/simple/{order_number}",
            json_body=payload,
        )

    async def get_shipping_company_governorates(
        self, company_id: str
    ) -> dict[str, Any]:
        """Fetch the shipping company's governorate map (Turbo governments)."""
        return await self._request(
            "GET", "/api/v1/turbo/governments",
            params={"companyId": company_id},
        )

    async def get_shipping_company_areas(
        self, company_id: str, government_id: str
    ) -> dict[str, Any]:
        """Fetch the shipping company's areas for a governorate (Turbo areas)."""
        return await self._request(
            "GET", f"/api/v1/turbo/areas/{government_id}",
            params={"companyId": company_id},
        )

    async def search_area_by_text(
        self, company_id: str, query: str, limit: int = 10
    ) -> dict[str, Any]:
        """Search the shipping company's area map by free text (Turbo search-area)."""
        return await self._request(
            "GET", "/api/v1/turbo/search-area",
            params={"q": query, "limit": limit, "companyId": company_id},
        )

    async def cancel_order(
        self, company_id: str, order_number: str, reason: str | None = None
    ) -> dict[str, Any]:
        return await self._request(
            "POST", f"/api/v1/orders-v2/simple/{order_number}/cancel",
            json_body={"reason": reason, "companyId": company_id},
        )

    async def postpone_order_call(
        self,
        company_id: str,
        order_number: str | None = None,
        order_id: str | None = None,
        until_date: str = "",
        reason: str = "",
    ) -> dict[str, Any]:
        """Postpone an order confirmation call until a specific date."""
        body: dict[str, Any] = {
            "companyId": company_id,
            "orderNumber": order_number,
            "orderId": order_id,
            "untilDate": until_date,
            "until_date": until_date,
            "reason": reason,
        }
        return await self._request("POST", "/api/v1/voice/postpone", json_body=body)

    async def get_shipping_rate(
        self, company_id: str, governorate: str, city: str | None = None, weight: float | None = None
    ) -> dict[str, Any] | None:
        try:
            return await self._request(
                "GET", f"/api/v1/shipping-zones/public/{company_id}/calculate",
                params={"governorate": governorate, "city": city or "", "weight": weight or 0},
            )
        except RuntimeError:
            return None

    async def update_order_payment_status(
        self,
        company_id: str,
        order_number: str,
        payment_status: str,
        notes: str | None = None,
    ) -> dict[str, Any]:
        """Update an order's payment status (e.g. REFUNDED) via orders-v2.

        The backend route records the change (with reason notes) in the
        order's status history — the real audit trail for refunds.
        """
        body: dict[str, Any] = {
            "paymentStatus": payment_status.upper(),
            "companyId": company_id,
        }
        if notes:
            body["notes"] = notes
        return await self._request(
            "POST", f"/api/v1/orders-v2/simple/{order_number}/payment-status",
            json_body=body,
        )

    async def create_coupon(
        self, company_id: str, data: dict[str, Any]
    ) -> dict[str, Any]:
        """Create a coupon via the coupons-pro app route (POST /coupons)."""
        return await self._request(
            "POST", "/api/v1/coupons",
            json_body={**data, "companyId": company_id},
        )

    # ── Customer APIs ──

    async def search_customers(
        self, company_id: str, query: str, limit: int = 5
    ) -> list[dict[str, Any]]:
        result = await self._request("GET", "/api/v1/customers/search", params={
            "q": query, "limit": limit, "companyId": company_id,
        })
        return result.get("data", result.get("customers", []))

    async def get_customer(
        self, company_id: str, customer_id: str
    ) -> dict[str, Any] | None:
        try:
            return await self._request(
                "GET", f"/api/v1/customers/{customer_id}",
                params={"companyId": company_id},
            )
        except RuntimeError:
            return None

    async def get_customer_orders(
        self, company_id: str, customer_id: str, limit: int = 5
    ) -> list[dict[str, Any]]:
        result = await self._request(
            "GET", f"/api/v1/customers/{customer_id}/orders",
            params={"limit": limit, "companyId": company_id},
        )
        return result.get("data", result.get("orders", []))

    # ── Inventory APIs ──

    async def check_inventory(
        self, company_id: str, product_id: str
    ) -> dict[str, Any] | None:
        try:
            return await self._request(
                "GET", f"/api/v1/inventory/product/{product_id}",
                params={"companyId": company_id},
            )
        except RuntimeError:
            return None

    async def adjust_inventory(
        self, company_id: str, product_id: str, quantity: int, reason: str | None = None
    ) -> dict[str, Any]:
        return await self._request(
            "POST", "/api/v1/inventory/update-stock",
            json_body={
                "productId": product_id,
                "quantity": quantity,
                "reason": reason or "AI agent adjustment",
                "companyId": company_id,
            },
        )

    async def get_inventory_alerts(
        self, company_id: str, threshold: int = 5
    ) -> list[dict[str, Any]]:
        result = await self._request("GET", "/api/v1/inventory/alerts", params={
            "threshold": threshold, "companyId": company_id,
        })
        return result.get("data", result.get("products", []))

    # ── Competitor APIs ──

    async def search_competitors(
        self, company_id: str, query: str, limit: int = 10
    ) -> list[dict[str, Any]]:
        result = await self._request("GET", "/api/v1/competitors", params={
            "search": query, "limit": limit, "companyId": company_id,
        })
        return result.get("data", result.get("competitors", []))

    async def get_competitor_products(
        self, company_id: str, competitor_id: str, limit: int = 20
    ) -> list[dict[str, Any]]:
        result = await self._request(
            "GET", f"/api/v1/competitors/{competitor_id}/products",
            params={"limit": limit, "companyId": company_id},
        )
        return result.get("data", result.get("products", []))

    async def competitor_price_compare(
        self, company_id: str, competitor_id: str
    ) -> dict[str, Any]:
        return await self._request(
            "GET", f"/api/v1/competitors/{competitor_id}/price-compare",
            params={"companyId": company_id},
        )

    async def get_competitor_ads(
        self, company_id: str, competitor_id: str, limit: int = 10
    ) -> list[dict[str, Any]]:
        result = await self._request(
            "GET", f"/api/v1/competitors/{competitor_id}/ads",
            params={"limit": limit, "companyId": company_id},
        )
        return result.get("data", result.get("ads", []))

    # ── WhatsApp APIs ──

    async def send_whatsapp_message(
        self, company_id: str, phone: str, message: str, media_url: str | None = None
    ) -> dict[str, Any]:
        body = {"phone": phone, "message": message, "companyId": company_id}
        if media_url:
            body["mediaUrl"] = media_url
        return await self._request(
            "POST", "/api/v1/whatsapp/whatsapp",
            json_body=body,
        )

    async def send_whatsapp_location(
        self,
        company_id: str,
        phone: str,
        latitude: float,
        longitude: float,
        name: str = "",
        address: str = "",
        message: str = "",
    ) -> dict[str, Any]:
        """Send a real WhatsApp location pin through the local bridge.

        Same auth/route as ``send_whatsapp_message``; the route accepts a
        ``location`` object instead of text (an optional caption follows it).
        """
        body: dict[str, Any] = {
            "phone": phone,
            "companyId": company_id,
            "location": {
                "latitude": latitude,
                "longitude": longitude,
                "name": name,
                "address": address,
            },
        }
        if message:
            body["message"] = message
        return await self._request(
            "POST", "/api/v1/whatsapp/whatsapp",
            json_body=body,
        )

    async def schedule_whatsapp_followup(
        self, company_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        """Schedule ONE delayed WhatsApp follow-up message for a customer.

        Same local-bridge auth as ``send_whatsapp_message``. Backend contract:
        200 {success: true, followupId, scheduledAt} on success, else
        {success: false, errorCode, error}.
        """
        return await self._request(
            "POST",
            "/api/v1/whatsapp/followups",
            json_body={**payload, "companyId": company_id},
        )

    # ── Facebook/Messenger APIs ──

    async def send_facebook_message(
        self,
        company_id: str,
        recipient_id: str,
        message: str,
        page_id: str,
        message_type: str = "TEXT",
        media_url: str | None = None,
    ) -> dict[str, Any]:
        payload = {
            "recipientId": recipient_id,
            "message": message,
            "pageId": page_id,
            "companyId": company_id,
            "messageType": message_type,
        }
        if media_url:
            payload["mediaUrl"] = media_url

        result = await self._request(
            "POST", "/api/v1/facebook/status/test-message",
            json_body=payload,
        )
        return result.get("result", result.get("data", result))

    async def generate_competitor_report(
        self, company_id: str, competitor_id: str, report_type: str = "weekly"
    ) -> dict[str, Any]:
        return await self._request(
            "POST", f"/api/v1/competitors/{competitor_id}/reports/generate",
            json_body={"type": report_type, "companyId": company_id},
        )

    # ── Shipping APIs ──

    async def get_shipping_rates(
        self, company_id: str, governorate: str
    ) -> dict[str, Any]:
        return await self._request(
            "GET", f"/api/v1/shipping-zones/public/{company_id}/calculate",
            params={"governorate": governorate},
        )

    async def get_shipping_ticket_categories(
        self, company_id: str
    ) -> dict[str, Any]:
        """Fetch ticket categories/inquiry types from the shipping carrier (Turbo)."""
        return await self._request(
            "GET", "/api/v1/turbo/tickets/categories",
            params={"companyId": company_id},
            headers={"x-company-id": company_id},
        )

    async def get_delayed_orders(
        self, company_id: str, days: int = 2, status: str | None = None, limit: int = 50
    ) -> dict[str, Any]:
        """Fetch delayed orders from backend agent-automation API."""
        params: dict[str, Any] = {"minDays": days, "limit": limit}
        if status:
            params["status"] = status
        return await self._request(
            "GET", "/api/v1/agent-automation/shipping/delayed",
            params=params,
            headers={"x-company-id": company_id},
        )

    async def get_shipping_tickets(
        self, company_id: str, page: int = 1, per_page: int = 15, status: str = "all", search: str | None = None
    ) -> dict[str, Any]:
        """Fetch support tickets from the shipping carrier (Turbo)."""
        params: dict[str, Any] = {"companyId": company_id, "page": page, "per_page": per_page, "status": status}
        if search:
            params["search"] = search
        return await self._request(
            "GET", "/api/v1/turbo/tickets",
            params=params,
            headers={"x-company-id": company_id},
        )

    async def get_shipping_ticket(
        self, company_id: str, ticket_id: str | int
    ) -> dict[str, Any]:
        """Fetch details and messages for a specific shipping ticket."""
        return await self._request(
            "GET", f"/api/v1/turbo/tickets/{ticket_id}",
            params={"companyId": company_id},
            headers={"x-company-id": company_id},
        )

    async def create_shipping_ticket(
        self,
        company_id: str,
        content: str,
        category_id: int | str | None = None,
        code: str | None = None,
        priority: str = "medium",
        related_to: str = "shipments",
    ) -> dict[str, Any]:
        """Open a new support ticket with the shipping carrier (Turbo)."""
        payload: dict[str, Any] = {
            "content": content,
            "priority": priority,
            "relatedTo": related_to,
            "targetCompanyId": company_id,
        }
        if category_id is not None:
            payload["categoryId"] = category_id
        if code:
            payload["code"] = code
        return await self._request(
            "POST", "/api/v1/turbo/tickets",
            json_body=payload,
            params={"companyId": company_id},
            headers={"x-company-id": company_id},
        )

    async def create_hr_leave_request(self, company_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        return await self._request("POST", "/api/v1/hr/leaves", json_body=payload,
                                   headers={"x-company-id": company_id})

    async def create_hr_permission_request(self, company_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        return await self._request("POST", "/api/v1/hr/permissions", json_body=payload,
                                   headers={"x-company-id": company_id})

    async def create_hr_advance_request(self, company_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        return await self._request("POST", "/api/v1/hr/advances", json_body=payload,
                                   headers={"x-company-id": company_id})

    async def reply_shipping_ticket(
        self, company_id: str, ticket_id: str | int, message: str
    ) -> dict[str, Any]:
        """Send a reply to an existing shipping ticket."""
        from src.pipeline.agent_scope import agent_attribution_headers

        headers = {"x-company-id": company_id, **agent_attribution_headers()}
        return await self._request(
            "POST", f"/api/v1/turbo/tickets/{ticket_id}/reply",
            json_body={"message": message, "companyId": company_id},
            params={"companyId": company_id},
            headers=headers,
        )

    async def get_shipment_conversations(
        self,
        company_id: str,
        page: int = 1,
        per_page: int = 15,
        read_status: str = "all",
        code: str | None = None,
    ) -> dict[str, Any]:
        """Fetch direct shipment conversations (محادثات الشحنات) from Turbo."""
        params: dict[str, Any] = {
            "companyId": company_id,
            "page": page,
            "per_page": per_page,
            "readStatus": read_status,
        }
        if code:
            params["code"] = str(code).strip()
        return await self._request(
            "GET", "/api/v1/turbo/shipment-conversations",
            params=params,
            headers={"x-company-id": company_id},
        )

    async def get_shipment_conversation_messages(
        self, company_id: str, code: str
    ) -> dict[str, Any]:
        """Fetch messages and linked order details for a specific shipment conversation."""
        return await self._request(
            "GET", f"/api/v1/turbo/shipment-conversations/{str(code).strip()}/messages",
            params={"companyId": company_id},
            headers={"x-company-id": company_id},
        )

    async def send_shipment_conversation_message(
        self, company_id: str, code: str, message: str
    ) -> dict[str, Any]:
        """Send a direct message on a shipment conversation to Turbo courier/branch."""
        from src.pipeline.agent_scope import agent_attribution_headers

        headers = {"x-company-id": company_id, **agent_attribution_headers()}
        return await self._request(
            "POST", f"/api/v1/turbo/shipment-conversations/{str(code).strip()}/send",
            json_body={"message": message, "companyId": company_id},
            params={"companyId": company_id},
            headers=headers,
        )

    async def track_shipment_by_code(
        self, company_id: str, order_or_tracking_code: str
    ) -> dict[str, Any]:
        """Track a Turbo shipment in real-time by order number or tracking code."""
        from urllib.parse import quote

        safe_code = quote(str(order_or_tracking_code).strip(), safe="")
        return await self._request(
            "GET", f"/api/v1/turbo/orders/{safe_code}/track",
            params={"companyId": company_id},
            headers={"x-company-id": company_id},
        )

    async def track_bosta_shipment(
        self, company_id: str, tracking_number: str
    ) -> dict[str, Any]:
        """Track a Bosta shipment in real-time by tracking number."""
        from urllib.parse import quote

        safe_tracking = quote(str(tracking_number).strip(), safe="")
        return await self._request(
            "GET", f"/api/v1/bosta/track/{safe_tracking}",
            params={"companyId": company_id},
            headers={"x-company-id": company_id},
        )

    async def track_qp_express_shipment(
        self, company_id: str, tracking_number: str
    ) -> dict[str, Any]:
        """Track a QP Express shipment in real-time by serial / tracking number."""
        from urllib.parse import quote

        safe_tracking = quote(str(tracking_number).strip(), safe="")
        return await self._request(
            "GET", f"/api/v1/qp-express/track/{safe_tracking}",
            params={"companyId": company_id},
            headers={"x-company-id": company_id},
        )

    async def get_shipping_threads(
        self, company_id: str, status: str | None = None, unread_only: bool = False, limit: int = 25
    ) -> dict[str, Any]:
        """Fetch carrier ticket threads from shipping agent service."""
        params: dict[str, Any] = {"limit": limit}
        if status:
            params["status"] = status
        if unread_only:
            params["unreadOnly"] = "true"
        return await self._request(
            "GET", "/api/v1/shipping-agent/threads",
            params=params,
            headers={"x-company-id": company_id},
        )

    async def get_shipping_thread(
        self, company_id: str, thread_id: str
    ) -> dict[str, Any]:
        """Fetch single carrier ticket thread and messages."""
        return await self._request(
            "GET", f"/api/v1/shipping-agent/threads/{thread_id}",
            headers={"x-company-id": company_id},
        )

    async def reply_shipping_thread(
        self, company_id: str, thread_id: str, message: str
    ) -> dict[str, Any]:
        """Send a reply to a carrier ticket thread."""
        from src.pipeline.agent_scope import agent_attribution_headers

        headers = {"x-company-id": company_id, **agent_attribution_headers()}
        return await self._request(
            "POST", f"/api/v1/shipping-agent/threads/{thread_id}/reply",
            json_body={"message": message},
            headers=headers,
        )

    async def get_customer_chat_history(
        self,
        company_id: str,
        *,
        phone: str | None = None,
        order_number: str | None = None,
        customer_id: str | None = None,
        channel: str = "ALL",
        limit: int = 40,
    ) -> dict[str, Any]:
        """Fetch customer WhatsApp + Messenger chat history and notification logs."""
        params: dict[str, Any] = {
            "companyId": company_id,
            "channel": channel or "ALL",
            "limit": limit,
        }
        if phone:
            params["phone"] = phone
        if order_number:
            params["orderNumber"] = order_number
        if customer_id:
            params["customerId"] = customer_id
        return await self._request(
            "GET", "/api/v1/internal/customer-chat-history",
            params=params,
            headers={"x-company-id": company_id},
        )

    # ── Audit APIs ──

    async def get_audit_trail(
        self, company_id: str, limit: int = 5, agent_id: str | None = None
    ) -> dict[str, Any]:
        params: dict[str, Any] = {"limit": limit, "companyId": company_id}
        if agent_id:
            params["agentId"] = agent_id
        return await self._request(
            "GET", "/api/v1/agent/audit-trail",
            params=params,
        )

    # ── Agent Profile APIs ──

    async def update_agent_profile(
        self, company_id: str, agent_id: str, data: dict[str, Any]
    ) -> dict[str, Any]:
        return await self._request(
            "PUT", f"/api/v1/agent/agents/{agent_id}",
            json_body={**data, "companyId": company_id},
        )


    # ── Booking APIs ──

    async def get_booking_branches(self, company_id: str) -> list[dict[str, Any]]:
        result = await self._request("GET", "/api/v1/booking/branches", params={"companyId": company_id})
        return result.get("data", [])

    async def get_booking_doctors(self, company_id: str, branch_id: str | None = None) -> list[dict[str, Any]]:
        params: dict[str, Any] = {"companyId": company_id}
        if branch_id:
            params["branchId"] = branch_id
        result = await self._request("GET", "/api/v1/booking/doctors", params=params)
        return result.get("data", [])

    async def get_booking_services(self, company_id: str, branch_id: str | None = None) -> list[dict[str, Any]]:
        params: dict[str, Any] = {"companyId": company_id}
        if branch_id:
            params["branchId"] = branch_id
        result = await self._request("GET", "/api/v1/booking/services", params=params)
        return result.get("data", [])

    async def get_booking_available_slots(
        self, company_id: str, branch_id: str, date: str,
        doctor_id: str | None = None, service_id: str | None = None,
    ) -> list[str]:
        params: dict[str, Any] = {
            "companyId": company_id, "branchId": branch_id, "date": date,
        }
        if doctor_id:
            params["doctorId"] = doctor_id
        if service_id:
            params["serviceId"] = service_id
        result = await self._request("GET", "/api/v1/booking/appointments/available-slots", params=params)
        return result.get("data", [])

    # ── Education APIs ──

    async def get_education_subjects(self, company_id: str) -> list[dict[str, Any]]:
        result = await self._request("GET", "/api/v1/education/subjects", params={"companyId": company_id})
        return result.get("data", [])

    async def create_education_subject(
        self,
        company_id: str,
        data: dict[str, Any],
    ) -> dict[str, Any]:
        """Create an education subject / program track. Owner-approved action only."""
        return await self._request(
            "POST",
            "/api/v1/education/subjects",
            params={"companyId": company_id},
            json_body={**data, "companyId": company_id},
        )

    async def get_education_packages(self, company_id: str, subject_id: str | None = None) -> list[dict[str, Any]]:
        params: dict[str, Any] = {"companyId": company_id}
        if subject_id:
            params["subjectId"] = subject_id
        result = await self._request("GET", "/api/v1/education/packages", params=params)
        return result.get("data", [])

    async def get_education_package(self, company_id: str, package_id: str) -> dict[str, Any] | None:
        try:
            result = await self._request("GET", f"/api/v1/education/packages/{package_id}", params={"companyId": company_id})
            return result.get("data")
        except RuntimeError:
            return None

    async def create_education_package(
        self,
        company_id: str,
        data: dict[str, Any],
    ) -> dict[str, Any]:
        """Create an education package (monthly level, seasonal camp, private/group). Owner-approved action only."""
        return await self._request(
            "POST",
            "/api/v1/education/packages",
            params={"companyId": company_id},
            json_body={**data, "companyId": company_id},
        )

    async def update_education_package(
        self,
        company_id: str,
        package_id: str,
        data: dict[str, Any],
    ) -> dict[str, Any]:
        """Update a package (price/hours/name). Owner-approved action only."""
        return await self._request(
            "PUT",
            f"/api/v1/education/packages/{package_id}",
            params={"companyId": company_id},
            json_body={**data, "companyId": company_id},
        )

    async def get_education_teachers(self, company_id: str) -> list[dict[str, Any]]:
        result = await self._request("GET", "/api/v1/education/teachers", params={"companyId": company_id})
        return result.get("data", [])

    async def get_education_demo_days(self, company_id: str) -> list[dict[str, Any]]:
        """Upcoming demo days for the education center (2026-11-13: feeds education_info)."""
        result = await self._request("GET", "/api/v1/education/demo-day", params={"companyId": company_id})
        return result.get("data", [])

    async def get_education_funnel_stats(self, company_id: str, period: str = "all") -> dict[str, Any]:
        """Education conversion funnel & Demo Day show-up/conversion metrics."""
        result = await self._request(
            "GET",
            "/api/v1/education/notifications/funnel",
            params={"companyId": company_id, "period": period},
        )
        return result.get("data", {})

    async def get_education_notification_schedule(self, company_id: str) -> list[dict[str, Any]]:
        """WhatsApp automation schedule & enabled status for all education events."""
        result = await self._request(
            "GET",
            "/api/v1/education/notifications/schedule",
            params={"companyId": company_id},
        )
        return result.get("data", [])

    async def get_education_notification_logs(
        self,
        company_id: str,
        event_type: str = "",
        status: str = "",
        search: str = "",
        limit: int = 30,
    ) -> list[dict[str, Any]]:
        """Recent WhatsApp education notification delivery logs (phones are server-masked)."""
        params: dict[str, Any] = {"companyId": company_id, "limit": min(max(1, limit), 100)}
        if event_type:
            params["eventType"] = event_type
        if status:
            params["status"] = status
        if search:
            params["search"] = search
        result = await self._request("GET", "/api/v1/education/notifications/logs", params=params)
        return result.get("data", [])

    async def get_education_branches(self, company_id: str) -> list[dict[str, Any]]:
        """Center branches — the only valid venue targets for an offline demo day."""
        result = await self._request("GET", "/api/v1/education/branches", params={"companyId": company_id})
        return result.get("data", [])

    async def create_education_demo_day(self, company_id: str, data: dict[str, Any]) -> dict[str, Any]:
        """Create a demo-day event through the canonical admin endpoint.

        Auth is the service identity (AI_SERVICE), which the education router
        admits like an admin; the merchant approval gate lives in the tool
        pipeline, never here.
        """
        return await self._request(
            "POST",
            "/api/v1/education/demo-day",
            params={"companyId": company_id},
            json_body={**data, "companyId": company_id},
        )

    async def update_education_demo_day(
        self,
        company_id: str,
        demo_day_id: str,
        data: dict[str, Any],
    ) -> dict[str, Any]:
        """Update a demo-day event; the backend notifies registered attendees of the change."""
        return await self._request(
            "PUT",
            f"/api/v1/education/demo-day/{demo_day_id}",
            params={"companyId": company_id},
            json_body={**data, "companyId": company_id},
        )

    async def book_education_demo_day(
        self,
        company_id: str,
        demo_day_id: str,
        data: dict[str, Any],
    ) -> dict[str, Any]:
        """Register a parent/child on a demo day through the internal agent endpoint.

        The endpoint owns ownership/capacity/idempotency checks; the returned
        ``alreadyRegistered`` flag keeps a parent repeating the request from
        creating a duplicate attendee.
        """
        return await self._request(
            "POST",
            f"/api/v1/internal/education/demo-day/{demo_day_id}/attendee",
            json_body={**data, "companyId": company_id},
        )

    async def create_education_demo_day_request(
        self,
        company_id: str,
        data: dict[str, Any],
    ) -> dict[str, Any]:
        """Record a Demo Day waitlist request when no upcoming Demo Day event exists."""
        return await self._request(
            "POST",
            "/api/v1/internal/education/demo-day/request",
            json_body={**data, "companyId": company_id},
        )

    async def get_education_demo_day_requests(
        self,
        company_id: str,
        include_assigned: bool = False,
    ) -> list[dict[str, Any]]:
        """List open Demo Day waitlist requests for the education center."""
        params: dict[str, Any] = {"companyId": company_id}
        if include_assigned:
            params["includeAssigned"] = "true"
        result = await self._request(
            "GET",
            "/api/v1/internal/education/demo-day/requests",
            params=params,
        )
        return result.get("data", [])

    async def get_education_demo_lead_workload(
        self, company_id: str, user_id: str
    ) -> dict[str, Any]:
        """Demo Day lead workload for a signed-in supervisor."""
        return await self._request(
            "GET",
            "/api/v1/internal/education/demo-day/lead-workload",
            params={"companyId": company_id, "actingUserId": user_id},
        )

    async def assign_education_demo_leads(
        self, company_id: str, user_id: str, data: dict[str, Any]
    ) -> dict[str, Any]:
        """Distribute, assign or move Demo Day leads on behalf of a supervisor."""
        return await self._request(
            "POST",
            "/api/v1/internal/education/demo-day/lead-assign",
            json_body={**data, "companyId": company_id, "actingUserId": user_id},
        )

    async def get_education_students(self, company_id: str, customer_id: str | None = None) -> list[dict[str, Any]]:
        params: dict[str, Any] = {"companyId": company_id}
        if customer_id:
            params["customerId"] = customer_id
        result = await self._request("GET", "/api/v1/education/students", params=params)
        return result.get("data", [])

    async def create_education_student(self, company_id: str, data: dict[str, Any]) -> dict[str, Any]:
        return await self._request("POST", "/api/v1/education/students", json_body={**data, "companyId": company_id})

    async def create_education_enrollment(self, company_id: str, data: dict[str, Any]) -> dict[str, Any]:
        return await self._request("POST", "/api/v1/education/enrollments", json_body={**data, "companyId": company_id})

    async def get_education_enrollment(self, company_id: str, enrollment_id: str) -> dict[str, Any]:
        try:
            result = await self._request("GET", f"/api/v1/education/enrollments/{enrollment_id}", params={"companyId": company_id})
            return result.get("data", {})
        except RuntimeError:
            return {}

    async def create_education_session(self, company_id: str, data: dict[str, Any]) -> dict[str, Any]:
        return await self._request("POST", "/api/v1/education/sessions", json_body={**data, "companyId": company_id})

    async def get_education_sessions(self, company_id: str, student_id: str, status: str = "") -> list[dict[str, Any]]:
        params: dict[str, Any] = {"companyId": company_id, "studentId": student_id}
        if status:
            params["status"] = status
        result = await self._request("GET", "/api/v1/education/sessions", params=params)
        return result.get("data", [])

    async def cancel_education_session(self, company_id: str, session_id: str) -> dict[str, Any]:
        return await self._request("PUT", f"/api/v1/education/sessions/{session_id}/cancel", json_body={"companyId": company_id})

    async def create_customer(self, company_id: str, data: dict[str, Any]) -> dict[str, Any]:
        return await self._request("POST", "/api/v1/customers", json_body={**data, "companyId": company_id})

    async def upsert_customer_by_phone(self, company_id: str, data: dict[str, Any]) -> dict[str, Any]:
        """Attach a phone (plus optional lead-draft slots) to the conversation customer.

        Service-token endpoint: the agent has no tenant JWT, and the backend owns
        the one-customer-per-number dedupe.
        """
        return await self._request(
            "POST",
            "/api/v1/internal/customers/upsert-by-phone",
            json_body={**data, "companyId": company_id},
        )

    async def flag_conversation_for_human(
        self,
        company_id: str,
        conversation_id: str,
        reason: str = "agent_requested",
        *,
        customer_id: str | None = None,
        customer_request: str | None = None,
        target_role: str | None = None,
        keep_agent: bool = False,
    ) -> dict[str, Any]:
        """Flag a conversation as needing human follow-up (agent-initiated handoff).

        The agent stops answering there for a day, unless ``keep_agent`` is set.
        """
        body: dict[str, Any] = {"companyId": company_id, "reason": reason}
        if keep_agent:
            body["keepAgent"] = True
        if customer_id:
            body["customerId"] = customer_id
        if customer_request:
            body["customerRequest"] = customer_request[:300]
        if target_role:
            body["targetRole"] = target_role
        return await self._request(
            "POST",
            f"/api/v1/conversations/{conversation_id}/flag-human",
            json_body=body,
        )

    async def generate_image(self, company_id: str, **brief: Any) -> dict[str, Any]:
        """Make an image under the company's own plan and daily limit.

        One attempt only: a second one would be paid for again.
        """
        return await self._request(
            "POST",
            "/api/v1/ai-image/generate",
            json_body={"companyId": company_id, **{k: v for k, v in brief.items() if v}},
            max_attempts=1,
            timeout=200.0,
        )

    async def notify_knowledge_question(
        self,
        company_id: str,
        question_id: str,
        question: str = "",
        conversation_id: str | None = None,
    ) -> dict[str, Any]:
        """Push a pending knowledge question to the company's configured team
        members over WhatsApp / Telegram / in-app (non-blocking for the agent)."""
        return await self._request(
            "POST",
            "/api/v1/ai-handover/notify-question",
            json_body={
                "companyId": company_id,
                "questionId": question_id,
                "question": question,
                "conversationId": conversation_id,
            },
        )

    async def notify_new_order(
        self,
        company_id: str,
        order_number: str,
        source: str = "conversation",
    ) -> dict[str, Any]:
        """Notify the merchant team (in-app / WhatsApp / Telegram per tenant
        opt-in settings) after the agent registers a new PENDING order."""
        return await self._request(
            "POST",
            "/api/v1/ai-handover/notify-new-order",
            json_body={
                "companyId": company_id,
                "orderNumber": order_number,
                "source": source,
            },
        )

    async def create_booking_appointment(
        self, company_id: str, data: dict[str, Any], agent_name: str | None = None
    ) -> dict[str, Any]:
        body = {**data, "companyId": company_id}
        if agent_name:
            body["createdByName"] = agent_name
        return await self._request("POST", "/api/v1/booking/appointments", json_body=body)

    async def confirm_booking_appointment(
        self, company_id: str, appointment_id: str
    ) -> dict[str, Any]:
        return await self._request(
            "PUT", f"/api/v1/booking/appointments/{appointment_id}/confirm",
            json_body={"companyId": company_id},
        )

    async def cancel_booking_appointment(
        self, company_id: str, appointment_id: str, reason: str | None = None
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"companyId": company_id}
        if reason:
            body["reason"] = reason
        return await self._request(
            "PUT", f"/api/v1/booking/appointments/{appointment_id}/status",
            json_body={"status": "cancelled", **body},
        )

    # ── Coupon / Promotion APIs ──

    async def get_coupons(
        self, company_id: str, is_active: bool = True, limit: int = 100
    ) -> list[dict[str, Any]]:
        all_coupons: list[dict[str, Any]] = []
        page = 1
        total_pages = 1
        while page <= total_pages:
            result = await self._request(
                "GET",
                "/api/v1/coupons",
                params={
                    "isActive": str(is_active).lower(),
                    "companyId": company_id,
                    "page": page,
                    "limit": limit,
                },
            )
            if isinstance(result, list):
                data = result
            elif isinstance(result, dict):
                data = result.get("data", result.get("items", result.get("coupons", [])))
                if isinstance(data, dict):
                    data = data.get("items", data.get("coupons", []))
            else:
                data = []

            if isinstance(data, list):
                all_coupons.extend(data)
            pagination = result.get("pagination")
            if isinstance(pagination, dict):
                try:
                    total_pages = int(
                        pagination.get("totalPages")
                        or pagination.get("pages")
                        or 1
                    )
                except (TypeError, ValueError):
                    total_pages = 1
            else:
                break
            if not data:
                break
            page += 1
        return all_coupons

    async def get_store_promotion(
        self, company_id: str
    ) -> dict[str, Any] | None:
        result = await self._request("GET", "/api/v1/store-promotions", params={"companyId": company_id})
        data = result.get("data")
        return data if isinstance(data, dict) else None

    async def get_promotion_settings(
        self, company_id: str
    ) -> dict[str, Any] | None:
        result = await self._request("GET", "/api/v1/promotion-settings", params={"companyId": company_id})
        data = result.get("data")
        return data if isinstance(data, dict) else None

    async def get_public_storefront_settings(
        self, company_id: str
    ) -> dict[str, Any]:
        """Fetch public storefront settings including conversion tools and bought-together configuration."""
        result = await self._request(
            "GET",
            "/api/v1/public/storefront/settings",
            params={"companyId": company_id},
        )
        data = result.get("data")
        return data if isinstance(data, dict) else result

    async def get_store_products(
        self, company_id: str, limit: int = 100
    ) -> list[dict[str, Any]]:
        """Fetch all store products across all pages to inspect quantity offers and product discounts."""
        all_products: list[dict[str, Any]] = []
        page = 1
        total_pages = 1
        while page <= total_pages:
            result = await self._request(
                "GET",
                "/api/v1/products",
                params={
                    "companyId": company_id,
                    "page": page,
                    "limit": limit,
                },
            )
            data = result.get("data", result.get("products", []))
            if isinstance(data, list):
                all_products.extend(data)
            pagination = result.get("pagination")
            if isinstance(pagination, dict):
                try:
                    total_pages = int(
                        pagination.get("totalPages")
                        or pagination.get("pages")
                        or 1
                    )
                except (TypeError, ValueError):
                    total_pages = 1
            else:
                break
            if not data:
                break
            page += 1
        return all_products

    async def validate_coupon(
        self, company_id: str, code: str, order_amount: str = "0", customer_id: str | None = None
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"code": code, "orderAmount": order_amount, "companyId": company_id}
        if customer_id:
            body["customerId"] = customer_id
        return await self._request("POST", "/api/v1/coupons/validate", json_body=body)

    async def get_booking_appointment_details(
        self, company_id: str, appointment_id: str
    ) -> dict[str, Any] | None:
        try:
            return await self._request(
                "GET", f"/api/v1/booking/appointments/{appointment_id}",
                params={"companyId": company_id},
            )
        except RuntimeError:
            return None

    # ── Booking Draft APIs ──

    async def create_booking_draft(self, company_id: str) -> dict[str, Any]:
        return await self._request("POST", "/api/v1/booking/drafts", json_body={"companyId": company_id})

    async def set_booking_draft_field(self, company_id: str, draft_id: str, field: str, value: str) -> dict[str, Any]:
        return await self._request(
            "PUT", f"/api/v1/booking/drafts/{draft_id}/field",
            json_body={"companyId": company_id, "field": field, "value": value},
        )

    async def get_booking_draft(self, company_id: str, draft_id: str) -> dict[str, Any]:
        return await self._request("GET", f"/api/v1/booking/drafts/{draft_id}", params={"companyId": company_id})

    async def finalize_booking_draft(self, company_id: str, draft_id: str) -> dict[str, Any]:
        return await self._request("POST", f"/api/v1/booking/drafts/{draft_id}/finalize", json_body={"companyId": company_id})

    # ── Booking Admin APIs (branches CRUD) ──

    async def create_booking_branch(self, company_id: str, data: dict[str, Any]) -> dict[str, Any]:
        return await self._request("POST", "/api/v1/booking/branches", json_body={**data, "companyId": company_id})

    async def update_booking_branch(self, company_id: str, branch_id: str, data: dict[str, Any]) -> dict[str, Any]:
        return await self._request("PUT", f"/api/v1/booking/branches/{branch_id}", json_body={**data, "companyId": company_id})

    async def delete_booking_branch(self, company_id: str, branch_id: str) -> dict[str, Any]:
        return await self._request("DELETE", f"/api/v1/booking/branches/{branch_id}", json_body={"companyId": company_id})

    # ── Booking Admin APIs (doctors CRUD) ──

    async def create_booking_doctor(self, company_id: str, data: dict[str, Any]) -> dict[str, Any]:
        return await self._request("POST", "/api/v1/booking/doctors", json_body={**data, "companyId": company_id})

    async def update_booking_doctor(self, company_id: str, doctor_id: str, data: dict[str, Any]) -> dict[str, Any]:
        return await self._request("PUT", f"/api/v1/booking/doctors/{doctor_id}", json_body={**data, "companyId": company_id})

    async def delete_booking_doctor(self, company_id: str, doctor_id: str) -> dict[str, Any]:
        return await self._request("DELETE", f"/api/v1/booking/doctors/{doctor_id}", json_body={"companyId": company_id})

    # ── Booking Admin APIs (services CRUD + toggle) ──

    async def create_booking_service(self, company_id: str, data: dict[str, Any]) -> dict[str, Any]:
        return await self._request("POST", "/api/v1/booking/services", json_body={**data, "companyId": company_id})

    async def update_booking_service(self, company_id: str, service_id: str, data: dict[str, Any]) -> dict[str, Any]:
        return await self._request("PUT", f"/api/v1/booking/services/{service_id}", json_body={**data, "companyId": company_id})

    async def delete_booking_service(self, company_id: str, service_id: str) -> dict[str, Any]:
        return await self._request("DELETE", f"/api/v1/booking/services/{service_id}", json_body={"companyId": company_id})

    async def toggle_booking_service(self, company_id: str, service_id: str) -> dict[str, Any]:
        return await self._request("PATCH", f"/api/v1/booking/services/{service_id}/toggle", json_body={"companyId": company_id})

    # ── Booking Admin APIs (appointments management) ──

    async def get_booking_appointments(
        self, company_id: str, filters: dict[str, Any] | None = None,
    ) -> list[dict[str, Any]]:
        params: dict[str, Any] = {"companyId": company_id}
        if filters:
            params.update({k: v for k, v in filters.items() if v is not None})
        result = await self._request("GET", "/api/v1/booking/appointments", params=params)
        return result.get("data", [])

    async def update_booking_appointment_status(
        self, company_id: str, appointment_id: str, status: str, notes: str | None = None,
    ) -> dict[str, Any]:
        body: dict[str, Any] = {"companyId": company_id, "status": status}
        if notes:
            body["notes"] = notes
        return await self._request("PUT", f"/api/v1/booking/appointments/{appointment_id}/status", json_body=body)

    async def bulk_delete_booking_appointments(self, company_id: str, ids: list[str]) -> dict[str, Any]:
        return await self._request("POST", "/api/v1/booking/appointments/bulk-delete", json_body={"companyId": company_id, "ids": ids})

    # ── Facebook Ads APIs ──

    async def publish_facebook_ad_draft(
        self,
        company_id: str,
        draft_id: str,
        overrides: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        """Publish an approved Facebook ad draft to Meta Marketing API via Node.js backend."""
        return await self._request(
            "POST",
            f"/api/v1/facebook-ads/ai/drafts/{draft_id}/publish",
            json_body=overrides or {},
            headers={"X-Company-Id": company_id},
        )

    async def update_facebook_ad_draft(
        self,
        company_id: str,
        draft_id: str,
        updates: dict[str, Any],
    ) -> dict[str, Any]:
        """Update an unpublished Facebook ad draft (e.g. attach video_url/image_url) via Node.js backend."""
        return await self._request(
            "PATCH",
            f"/api/v1/facebook-ads/ai/drafts/{draft_id}",
            json_body=updates,
            headers={"X-Company-Id": company_id},
        )

    async def delete_facebook_ad_draft(
        self,
        company_id: str,
        draft_id: str,
        *,
        mode: str = "delete",
    ) -> dict[str, Any]:
        """Delete an unpublished Facebook ad draft or archive a draft via Node.js backend."""
        return await self._request(
            "DELETE",
            f"/api/v1/facebook-ads/ai/drafts/{draft_id}",
            params={"mode": mode},
            headers={"X-Company-Id": company_id},
        )

    async def update_facebook_campaign_status(
        self,
        company_id: str,
        campaign_id: str,
        status: str,
    ) -> dict[str, Any]:
        """Pause or Activate an active Facebook campaign directly on Meta."""
        return await self._request(
            "POST",
            f"/api/v1/facebook-ads/ai/campaigns/{campaign_id}/status",
            json_body={"status": status},
            headers={"X-Company-Id": company_id},
        )

    async def update_facebook_campaign_budget(
        self,
        company_id: str,
        campaign_id: str,
        daily_budget: float,
    ) -> dict[str, Any]:
        """Update daily budget of an active Facebook campaign directly on Meta."""
        return await self._request(
            "POST",
            f"/api/v1/facebook-ads/ai/campaigns/{campaign_id}/budget",
            json_body={"daily_budget": daily_budget},
            headers={"X-Company-Id": company_id},
        )

    async def search_facebook_targeting(
        self,
        company_id: str,
        query: str,
        search_type: str = "adgeolocation",
        country_code: str | None = "EG",
        limit: int = 10,
    ) -> dict[str, Any]:
        """Dynamically search Meta geolocations (regions/cities/zip) or interests via Node.js backend."""
        return await self._request(
            "GET",
            "/api/v1/facebook-ads/ai/targeting/search",
            params={
                "q": query,
                "type": search_type,
                "countryCode": country_code or "EG",
                "limit": limit,
            },
            headers={"X-Company-Id": company_id},
        )

    async def inspect_facebook_targeting(
        self,
        company_id: str,
        campaign_id: str | None = None,
        adset_id: str | None = None,
    ) -> dict[str, Any]:
        """Inspect live Meta targeting parameters (regions, ages, genders, custom locations) for an AdSet or Campaign."""
        params: dict[str, Any] = {}
        if campaign_id:
            params["campaignId"] = campaign_id
        if adset_id:
            params["adSetId"] = adset_id
        return await self._request(
            "GET",
            "/api/v1/facebook-ads/ai/targeting/inspect",
            params=params,
            headers={"X-Company-Id": company_id},
        )

    async def get_facebook_remote_ad_accounts(
        self,
        company_id: str,
        refresh: bool = True,
    ) -> dict[str, Any]:
        """Fetch all remote Meta Ad Accounts visible to the company's Meta Ads token."""
        params: dict[str, Any] = {}
        if refresh:
            params["refresh"] = "true"
        return await self._request(
            "GET",
            "/api/v1/facebook-ads/ad-accounts",
            params=params or None,
            headers={"X-Company-Id": company_id},
        )

    async def get_facebook_business_managers(
        self,
        company_id: str,
        business_id: str | None = None,
        ad_account_id: str | None = None,
    ) -> dict[str, Any]:
        """Fetch Meta Business Managers and optional BM/account users & permissions."""
        params: dict[str, Any] = {}
        if business_id:
            params["businessId"] = business_id
        if ad_account_id:
            params["adAccountId"] = ad_account_id
        return await self._request(
            "GET",
            "/api/v1/facebook-ads/business-managers",
            params=params or None,
            headers={"X-Company-Id": company_id},
        )

    async def save_facebook_ad_account(
        self,
        company_id: str,
        account_id: str,
        name: str | None = None,
        currency: str | None = None,
        timezone: str | None = None,
    ) -> dict[str, Any]:
        """Save and activate a Meta Ad Account for the company."""
        body: dict[str, Any] = {"accountId": account_id}
        if name:
            body["name"] = name
        if currency:
            body["currency"] = currency
        if timezone:
            body["timezone"] = timezone
        return await self._request(
            "POST",
            "/api/v1/facebook-ads/ad-accounts/save",
            json_body=body,
            headers={"X-Company-Id": company_id},
        )

    async def bulk_update_facebook_ads_status(
        self,
        company_id: str,
        entity_type: str,
        ids: list[str],
        status: str,
    ) -> dict[str, Any]:
        """Bulk pause or activate multiple Facebook campaigns, ad sets, or ads."""
        return await self._request(
            "POST",
            "/api/v1/facebook-ads/bulk/status",
            json_body={
                "entityType": entity_type,
                "ids": ids,
                "status": status,
            },
            headers={"X-Company-Id": company_id},
        )

    async def bulk_update_facebook_ads_budget(
        self,
        company_id: str,
        entity_type: str,
        items: list[dict[str, Any]],
        allow_high_jump: bool = False,
    ) -> dict[str, Any]:
        """Bulk update daily budgets for multiple Facebook campaigns or ad sets."""
        return await self._request(
            "POST",
            "/api/v1/facebook-ads/bulk/budget",
            json_body={
                "entityType": entity_type,
                "items": items,
                "allowHighJump": allow_high_jump,
            },
            headers={"X-Company-Id": company_id},
        )

    async def get_store_profit_analytics(
        self,
        company_id: str,
        start_date: str | None = None,
        end_date: str | None = None,
    ) -> dict[str, Any]:
        """Fetch net profit analytics (revenue, COGS, shipping, net margin) for delivered orders."""
        params: dict[str, Any] = {}
        if start_date:
            params["startDate"] = start_date
        if end_date:
            params["endDate"] = end_date
        return await self._request(
            "GET",
            "/api/v1/analytics/profit",
            params=params or None,
            headers={"X-Company-Id": company_id},
        )

    async def sync_facebook_ad_account(
        self,
        company_id: str,
        ad_account_id: str | None = None,
        include_structure: bool = True,
    ) -> dict[str, Any]:
        """Trigger immediate Meta Graph API sync (campaigns, ad sets, ads, 30-day insights)."""
        body: dict[str, Any] = {"includeStructure": include_structure}
        if ad_account_id:
            body["adAccountId"] = ad_account_id
        return await self._request(
            "POST",
            "/api/v1/facebook-ads/sync",
            json_body=body,
            headers={"X-Company-Id": company_id},
        )

    async def get_facebook_ads_connection_health(self, company_id: str) -> dict[str, Any]:
        """Fetch live Meta Ads connection health, token permissions, unsaved accounts, and sync status."""
        return await self._request(
            "GET",
            "/api/v1/facebook-ads/connection/health",
            headers={"X-Company-Id": company_id},
        )

    async def get_facebook_page_posts(
        self,
        company_id: str,
        page_id: str,
        limit: int = 25,
    ) -> dict[str, Any]:
        """Fetch published posts and reels from a connected Facebook Page for EXISTING_POST ad boosting."""
        return await self._request(
            "GET",
            f"/api/v1/facebook-ads/pages/{page_id}/posts",
            params={"limit": limit},
            headers={"X-Company-Id": company_id},
        )

    async def list_marketplace_apps(
        self,
        company_id: str,
        search: str | None = None,
        limit: int = 50,
    ) -> list[dict[str, Any]]:
        """List available marketplace apps (optional search filter)."""
        params: dict[str, Any] = {"limit": limit}
        if search:
            params["search"] = search
        result = await self._request(
            "GET",
            "/api/v1/marketplace/apps",
            params=params,
            headers={"X-Company-Id": company_id},
        )
        data = result.get("data", result.get("apps", []))
        return data if isinstance(data, list) else []

    async def get_company_wallet_balance(
        self,
        company_id: str,
    ) -> dict[str, Any]:
        """Fetch the company's current wallet balance and currency."""
        return await self._request(
            "GET",
            "/api/v1/wallet/balance",
            headers={"X-Company-Id": company_id},
        )

    async def get_marketplace_app_details(
        self,
        company_id: str,
        slug: str,
    ) -> dict[str, Any]:
        """Get single marketplace app metadata and pricing by slug."""
        return await self._request(
            "GET",
            f"/api/v1/marketplace/apps/{slug}",
            headers={"X-Company-Id": company_id},
        )

    async def install_marketplace_app(
        self,
        company_id: str,
        slug: str,
        pricing_model: str | None = None,
        billing_cycle: str = "monthly",
        max_cost: float | None = None,
    ) -> dict[str, Any]:
        """Install or renew a marketplace app. Above ``max_cost`` the backend refuses instead of debiting the wallet."""
        body: dict[str, Any] = {"billingCycle": billing_cycle}
        if pricing_model:
            body["pricingModel"] = pricing_model
        if max_cost is not None:
            body["maxCost"] = max_cost
        return await self._request(
            "POST",
            f"/api/v1/marketplace/apps/{slug}/install",
            json_body=body,
            headers={"X-Company-Id": company_id},
        )

    async def uninstall_marketplace_app(
        self,
        company_id: str,
        slug: str,
    ) -> dict[str, Any]:
        """Uninstall/deactivate an installed marketplace app for the company."""
        return await self._request(
            "POST",
            f"/api/v1/marketplace/apps/{slug}/uninstall",
            json_body={},
            headers={"X-Company-Id": company_id},
        )

    async def get_storefront_settings(self, company_id: str) -> dict[str, Any]:
        """Fetch tenant storefront settings (payment methods, gateway status masked server-side, COD deposit)."""
        return await self._request(
            "GET",
            "/api/v1/storefront-settings",
            params={"companyId": company_id},
        )

    async def update_storefront_settings(self, company_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        """Partially update tenant storefront settings; only provided keys are changed."""
        return await self._request(
            "PUT",
            "/api/v1/storefront-settings",
            params={"companyId": company_id},
            json_body=payload,
        )

    async def get_storefront_pixels(self, company_id: str) -> dict[str, Any]:
        """List configured Facebook Pixel profiles for the store."""
        return await self._request(
            "GET",
            "/api/v1/storefront-settings/pixels",
            params={"companyId": company_id},
            headers={"X-Company-Id": company_id},
        )

    async def get_storefront_pixel_diagnostics(self, company_id: str) -> dict[str, Any]:
        """Fetch pixel & CAPI diagnostics for the store."""
        return await self._request(
            "GET",
            "/api/v1/storefront-settings/pixel-diagnostics",
            params={"companyId": company_id},
            headers={"X-Company-Id": company_id},
        )

    async def add_storefront_pixel(self, company_id: str, payload: dict[str, Any]) -> dict[str, Any]:
        """Create a storefront pixel configuration."""
        return await self._request(
            "POST",
            "/api/v1/storefront-settings/pixels",
            params={"companyId": company_id},
            json_body=payload,
            headers={"X-Company-Id": company_id},
        )

    async def update_storefront_pixel(
        self, company_id: str, pixel_record_id: str, payload: dict[str, Any]
    ) -> dict[str, Any]:
        """Update an existing storefront pixel configuration."""
        return await self._request(
            "PUT",
            f"/api/v1/storefront-settings/pixels/{pixel_record_id}",
            params={"companyId": company_id},
            json_body=payload,
            headers={"X-Company-Id": company_id},
        )

    async def test_storefront_pixel(
        self, company_id: str, pixel_record_id: str | None = None
    ) -> dict[str, Any]:
        """Verify pixel ownership & connectivity against Meta Graph API."""
        path = (
            f"/api/v1/storefront-settings/pixels/{pixel_record_id}/test"
            if pixel_record_id
            else "/api/v1/storefront-settings/test-facebook-pixel"
        )
        return await self._request(
            "POST",
            path,
            params={"companyId": company_id},
            json_body={},
            headers={"X-Company-Id": company_id},
        )

    async def get_facebook_ad_pixels(
        self, company_id: str, ad_account_id: str | None = None
    ) -> dict[str, Any]:
        """Fetch Meta Pixels belonging to the connected or specified Facebook Ad Account."""
        params: dict[str, Any] = {}
        if ad_account_id:
            params["adAccountId"] = ad_account_id
        return await self._request(
            "GET",
            "/api/v1/facebook-ads/pixels",
            params=params or None,
            headers={"X-Company-Id": company_id},
        )

    async def upload_product_image(
        self,
        company_id: str,
        *,
        data_url: str | None = None,
        base64_data: str | None = None,
        mime_type: str | None = None,
        image_url: str | None = None,
    ) -> dict[str, Any]:
        """Persist a product image (from chat attachment dataUrl/base64 or safe public URL) to /uploads/products."""
        body: dict[str, Any] = {"companyId": company_id}
        if data_url:
            body["dataUrl"] = data_url
        if base64_data:
            body["base64Data"] = base64_data
        if mime_type:
            body["mimeType"] = mime_type
        if image_url:
            body["imageUrl"] = image_url
        return await self._request(
            "POST",
            "/api/v1/internal/products/upload-image",
            json_body=body,
            headers={"X-Company-Id": company_id},
        )

    async def list_company_apps(self, company_id: str) -> list[dict[str, Any]]:
        """List installed marketplace apps (TRIAL/ACTIVE) with their settings JSON."""
        result = await self._request(
            "GET",
            "/api/v1/my-apps",
            params={"companyId": company_id},
        )
        data = result.get("data", [])
        return data if isinstance(data, list) else []

    async def update_company_app_settings(
        self, company_id: str, app_id: str, settings: dict[str, Any]
    ) -> dict[str, Any]:
        """Replace a CompanyApp settings JSON. Callers must read-merge-write; backend replaces wholesale."""
        return await self._request(
            "PUT",
            f"/api/v1/my-apps/{app_id}/settings",
            params={"companyId": company_id},
            json_body={"settings": settings},
        )



_backend_client: BackendClient | None = None


def get_backend_client() -> BackendClient:
    global _backend_client
    if _backend_client is None:
        _backend_client = BackendClient()
    return _backend_client


async def api_get(path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
    client = get_backend_client()
    return await client._request("GET", path, params=params)


async def api_post(path: str, json_body: dict[str, Any] | None = None) -> dict[str, Any]:
    client = get_backend_client()
    return await client._request("POST", path, json_body=json_body)
