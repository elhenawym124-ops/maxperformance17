-- Migration: remember which inbox conversation a demo-day lead was registered from
-- Created: 2026-12-08

ALTER TABLE "education_demo_attendees" ADD COLUMN IF NOT EXISTS "conversationId" TEXT;

CREATE INDEX IF NOT EXISTS "idx_edu_demo_att_conversation" ON "education_demo_attendees"("conversationId");
