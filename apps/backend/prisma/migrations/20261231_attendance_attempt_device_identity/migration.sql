-- Additive columns on hr_attendance_attempts to persist device identity per punch attempt
ALTER TABLE "public"."hr_attendance_attempts" ADD COLUMN IF NOT EXISTS "deviceFingerprint" TEXT;
ALTER TABLE "public"."hr_attendance_attempts" ADD COLUMN IF NOT EXISTS "deviceId" TEXT;
ALTER TABLE "public"."hr_attendance_attempts" ADD COLUMN IF NOT EXISTS "deviceName" TEXT;

CREATE INDEX IF NOT EXISTS "hr_attendance_attempts_companyId_deviceFingerprint_idx"
  ON "public"."hr_attendance_attempts" ("companyId", "deviceFingerprint");
