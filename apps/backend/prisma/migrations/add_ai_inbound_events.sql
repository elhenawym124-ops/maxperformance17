-- Durable inbound AI-reply queue (services/aiReply/inboundQueue.js)
-- One row per customer message that still owes the agent a reply. The BullMQ
-- job only carries the conversation key; these rows are the merge buffer.
CREATE TABLE IF NOT EXISTS ai_inbound_events (
  id              text PRIMARY KEY,
  "companyId"     text,
  channel         text NOT NULL DEFAULT 'FACEBOOK',
  "conversationKey" text NOT NULL,
  payload         text NOT NULL,
  status          text NOT NULL DEFAULT 'PENDING',
  attempts        integer NOT NULL DEFAULT 0,
  "lastError"     text,
  "claimedAt"     timestamp(3),
  "createdAt"     timestamp(3) NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ai_inbound_events_status_created_idx
  ON ai_inbound_events (status, "createdAt");

CREATE INDEX IF NOT EXISTS ai_inbound_events_key_status_idx
  ON ai_inbound_events ("conversationKey", status);
