-- Migration: Add explicit discount lifecycle fields and indexes to orders & guest_orders
-- Safe, idempotent PostgreSQL migration (no destructive changes, all new columns nullable or defaulted)

ALTER TABLE "orders"
  ADD COLUMN IF NOT EXISTS "discountReason" TEXT,
  ADD COLUMN IF NOT EXISTS "discountStatus" TEXT,
  ADD COLUMN IF NOT EXISTS "discountSource" TEXT,
  ADD COLUMN IF NOT EXISTS "discountApprovalStatus" TEXT,
  ADD COLUMN IF NOT EXISTS "needsDiscountApproval" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "onlineDiscountAmount" DECIMAL(10, 2),
  ADD COLUMN IF NOT EXISTS "onlineDiscountExpiresAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "orders_paymentStatus_paymentMethod_createdAt_idx"
  ON "orders" ("paymentStatus", "paymentMethod", "createdAt");

CREATE INDEX IF NOT EXISTS "orders_companyId_discountStatus_createdAt_idx"
  ON "orders" ("companyId", "discountStatus", "createdAt");

ALTER TABLE "guest_orders"
  ADD COLUMN IF NOT EXISTS "discountReason" TEXT,
  ADD COLUMN IF NOT EXISTS "discountStatus" TEXT,
  ADD COLUMN IF NOT EXISTS "discountSource" TEXT,
  ADD COLUMN IF NOT EXISTS "discountApprovalStatus" TEXT,
  ADD COLUMN IF NOT EXISTS "needsDiscountApproval" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "onlineDiscountAmount" DECIMAL(10, 2),
  ADD COLUMN IF NOT EXISTS "onlineDiscountExpiresAt" TIMESTAMP(3);
