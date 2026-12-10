-- AI reply timing policy (Channel Routing → إعدادات الرد)
-- Additive only: existing rows keep the previous hardcoded behaviour
-- (5s message merge window, 2h silence after a human reply).
ALTER TABLE public.ai_settings ADD COLUMN IF NOT EXISTS "replyDelaySeconds" INTEGER NOT NULL DEFAULT 5;
ALTER TABLE public.ai_settings ADD COLUMN IF NOT EXISTS "humanPauseMinutes" INTEGER NOT NULL DEFAULT 120;
