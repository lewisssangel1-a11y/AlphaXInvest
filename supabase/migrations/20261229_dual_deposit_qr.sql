-- AlphaXInvest Migration: Dual Deposit QR Slots (GCash & Maya)
-- Safe to run multiple times (idempotent) in Supabase Dashboard -> SQL Editor.

BEGIN;

-- 1. Add independent GCash and Maya Deposit QR URL columns to public.app_config
ALTER TABLE public.app_config
  ADD COLUMN IF NOT EXISTS gcash_qr_url TEXT NOT NULL DEFAULT '';

ALTER TABLE public.app_config
  ADD COLUMN IF NOT EXISTS maya_qr_url TEXT NOT NULL DEFAULT '';

-- 2. Preserve any existing live single Deposit QR image by migrating it into the GCash slot
--    (Only runs when gcash_qr_url is currently empty so existing dual-slot values are never overwritten.)
UPDATE public.app_config
  SET gcash_qr_url = active_deposit_qr_url,
      updated_at = now()
  WHERE id = 'appConfig'
    AND (gcash_qr_url IS NULL OR btrim(gcash_qr_url) = '')
    AND active_deposit_qr_url IS NOT NULL
    AND btrim(active_deposit_qr_url) <> '';

-- 3. Ensure RLS and service_role privileges remain intact
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;
GRANT ALL PRIVILEGES ON TABLE public.app_config TO service_role;

-- 4. Ensure public storage bucket for deposit & community QR assets exists
INSERT INTO storage.buckets (id, name, public)
VALUES ('admin-qr', 'admin-qr', true)
ON CONFLICT (id) DO UPDATE SET public = true;

COMMIT;
