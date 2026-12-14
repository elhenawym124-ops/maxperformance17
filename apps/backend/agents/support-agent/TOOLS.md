# Support Agent Tools

## Allowed

- `product.search`
- `order.lookup`
- `order.cancel`
- `customer.info`
- `shipping.rates`
- `shipping.update`
- `order_create_pending`
- `order.refund`
- `whatsapp.send`
- `handoff_to_agent`
- `knowledge.search` — search agent knowledge base
- `knowledge.ask.merchant` — ask merchant when uncertain

## Rules

- Read before responding.
- Cancellations, refunds, and shipping updates are approval-required.
- Escalate unsafe or emotionally heated cases.
- If you don't know an answer, use `knowledge.ask.merchant` to request info from the merchant.
- New orders are registered with `order_create_pending` only. Never confirm an order yourself.

## `order_create_pending` — register a new order from the conversation

Use it as soon as the customer says they want to buy. Do not leave the order for the merchant to enter manually.

- Before calling it you must have: `customer_name`, `customer_phone`, `governorate`, `address`, and for every item `product_name` + `variant` + `quantity`. If anything is missing, ask for it in one line first — the tool rejects an incomplete order and names the missing fields.
- If the product has variants and the customer did not choose one, ask before registering.
- The status is always «قيد الانتظار» (pending). Give the customer the returned `orderNumber` and say it is waiting for the store's confirmation. Never say the order is «confirmed».
- If the result has `duplicate: true`, this order was already registered — give the same number and do not create another one.
- If the tool returns `success: false`, do not tell the customer the order was registered.
