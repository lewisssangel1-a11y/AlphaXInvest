-- AlphaXInvest Migration: Deposit Payment Method Tracking (GCash vs. Maya)
-- Run this script once in Supabase Dashboard -> SQL Editor.
-- Safe and idempotent: preserves all existing historical deposit records with NULL (displayed as "N/A").

ALTER TABLE public.deposits
  ADD COLUMN IF NOT EXISTS payment_method TEXT;

-- Normalize any pre-existing non-empty values to lowercase before adding the check constraint
UPDATE public.deposits
  SET payment_method = LOWER(TRIM(payment_method))
  WHERE payment_method IS NOT NULL
    AND payment_method <> LOWER(TRIM(payment_method));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_deposits_payment_method'
      AND conrelid = 'public.deposits'::regclass
  ) THEN
    ALTER TABLE public.deposits
      ADD CONSTRAINT chk_deposits_payment_method
      CHECK (payment_method IS NULL OR payment_method IN ('gcash', 'maya'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_deposits_payment_method ON public.deposits(payment_method);

-- Ensure Row Level Security remains enabled and service_role retains full access
ALTER TABLE public.deposits ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.deposits TO service_role;
