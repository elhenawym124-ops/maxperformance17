-- Add EXCHANGE value to return_type_code enum safely before Prisma db push
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'return_type_code') THEN
    ALTER TYPE "return_type_code" ADD VALUE IF NOT EXISTS 'EXCHANGE';
  END IF;
END $$;
