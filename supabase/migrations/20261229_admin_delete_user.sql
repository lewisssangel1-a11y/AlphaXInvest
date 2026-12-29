-- AlphaXInvest Migration: Admin User Deletion RPC & Foreign Key Integrity Verification
-- Safe to run multiple times (idempotent) in Supabase Dashboard -> SQL Editor.

BEGIN;

-- 1. Ensure referrer columns remain nullable so innocent downline accounts are preserved on upline deletion
ALTER TABLE public.users
  ALTER COLUMN referred_by DROP NOT NULL;

ALTER TABLE public.referral_codes
  ALTER COLUMN referred_by DROP NOT NULL;

-- 2. Verify/normalize foreign key constraints referencing public.users(id) and public.investments(id)
--    - User-owned records: ON DELETE CASCADE
--    - Redeemed coupon audit reference (coupons.used_by): ON DELETE SET NULL
DO $$
DECLARE
  v_con RECORD;
BEGIN
  -- Helper cleanup: drop existing single-column FKs on targeted columns so we can enforce exact ON DELETE behavior

  -- referral_codes.user_id -> CASCADE
  FOR v_con IN
    SELECT c.conname FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.conrelid = 'public.referral_codes'::regclass AND c.contype = 'f' AND a.attname = 'user_id'
  LOOP
    EXECUTE format('ALTER TABLE public.referral_codes DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
  ALTER TABLE public.referral_codes
    ADD CONSTRAINT fk_referral_codes_user_id
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

  -- investments.user_id -> CASCADE
  FOR v_con IN
    SELECT c.conname FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.conrelid = 'public.investments'::regclass AND c.contype = 'f' AND a.attname = 'user_id'
  LOOP
    EXECUTE format('ALTER TABLE public.investments DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
  ALTER TABLE public.investments
    ADD CONSTRAINT fk_investments_user_id
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

  -- deposits.user_id -> CASCADE
  FOR v_con IN
    SELECT c.conname FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.conrelid = 'public.deposits'::regclass AND c.contype = 'f' AND a.attname = 'user_id'
  LOOP
    EXECUTE format('ALTER TABLE public.deposits DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
  ALTER TABLE public.deposits
    ADD CONSTRAINT fk_deposits_user_id
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

  -- withdrawals.user_id -> CASCADE
  FOR v_con IN
    SELECT c.conname FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.conrelid = 'public.withdrawals'::regclass AND c.contype = 'f' AND a.attname = 'user_id'
  LOOP
    EXECUTE format('ALTER TABLE public.withdrawals DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
  ALTER TABLE public.withdrawals
    ADD CONSTRAINT fk_withdrawals_user_id
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

  -- roulette_logs.user_id -> CASCADE
  FOR v_con IN
    SELECT c.conname FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.conrelid = 'public.roulette_logs'::regclass AND c.contype = 'f' AND a.attname = 'user_id'
  LOOP
    EXECUTE format('ALTER TABLE public.roulette_logs DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
  ALTER TABLE public.roulette_logs
    ADD CONSTRAINT fk_roulette_logs_user_id
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

  -- coupons.used_by -> SET NULL (preserve coupon redemption record)
  FOR v_con IN
    SELECT c.conname FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.conrelid = 'public.coupons'::regclass AND c.contype = 'f' AND a.attname = 'used_by'
  LOOP
    EXECUTE format('ALTER TABLE public.coupons DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
  ALTER TABLE public.coupons
    ADD CONSTRAINT fk_coupons_used_by
    FOREIGN KEY (used_by) REFERENCES public.users(id) ON DELETE SET NULL;

  -- referral_bonuses.upline_user_id -> CASCADE
  FOR v_con IN
    SELECT c.conname FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.conrelid = 'public.referral_bonuses'::regclass AND c.contype = 'f' AND a.attname = 'upline_user_id'
  LOOP
    EXECUTE format('ALTER TABLE public.referral_bonuses DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
  ALTER TABLE public.referral_bonuses
    ADD CONSTRAINT fk_referral_bonuses_upline_user_id
    FOREIGN KEY (upline_user_id) REFERENCES public.users(id) ON DELETE CASCADE;

  -- referral_bonuses.downline_user_id -> CASCADE
  FOR v_con IN
    SELECT c.conname FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.conrelid = 'public.referral_bonuses'::regclass AND c.contype = 'f' AND a.attname = 'downline_user_id'
  LOOP
    EXECUTE format('ALTER TABLE public.referral_bonuses DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
  ALTER TABLE public.referral_bonuses
    ADD CONSTRAINT fk_referral_bonuses_downline_user_id
    FOREIGN KEY (downline_user_id) REFERENCES public.users(id) ON DELETE CASCADE;

  -- referral_bonuses.investment_id -> CASCADE
  FOR v_con IN
    SELECT c.conname FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.conrelid = 'public.referral_bonuses'::regclass AND c.contype = 'f' AND a.attname = 'investment_id'
  LOOP
    EXECUTE format('ALTER TABLE public.referral_bonuses DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
  ALTER TABLE public.referral_bonuses
    ADD CONSTRAINT fk_referral_bonuses_investment_id
    FOREIGN KEY (investment_id) REFERENCES public.investments(id) ON DELETE CASCADE;

  -- milestone_claims.user_id -> CASCADE
  FOR v_con IN
    SELECT c.conname FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.conrelid = 'public.milestone_claims'::regclass AND c.contype = 'f' AND a.attname = 'user_id'
  LOOP
    EXECUTE format('ALTER TABLE public.milestone_claims DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
  ALTER TABLE public.milestone_claims
    ADD CONSTRAINT fk_milestone_claims_user_id
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;
END $$;

-- 3. Ensure RLS and service_role privileges remain intact
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deposits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.withdrawals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roulette_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_bonuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.milestone_claims ENABLE ROW LEVEL SECURITY;

GRANT ALL PRIVILEGES ON TABLE
  public.users,
  public.referral_codes,
  public.investments,
  public.deposits,
  public.withdrawals,
  public.coupons,
  public.roulette_logs,
  public.referral_bonuses,
  public.milestone_claims
TO service_role;

-- 4. Atomic admin_delete_user RPC (preserves downline members by clearing referred_by)
CREATE OR REPLACE FUNCTION public.admin_delete_user(p_user_id TEXT)
RETURNS TABLE(
  deleted_user_id TEXT,
  deleted_mobile TEXT,
  cleared_downlines INT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_user RECORD;
  v_cleared INT := 0;
BEGIN
  SELECT id, mobile_number, referral_code
    INTO v_user
    FROM public.users
    WHERE id = p_user_id
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;

  -- Preserve all downline accounts and clear their referrer link
  IF v_user.referral_code IS NOT NULL AND length(trim(v_user.referral_code)) > 0 THEN
    UPDATE public.users
      SET referred_by = NULL
      WHERE referred_by = v_user.referral_code
        AND id <> p_user_id;
    GET DIAGNOSTICS v_cleared = ROW_COUNT;

    UPDATE public.referral_codes
      SET referred_by = NULL
      WHERE referred_by = v_user.referral_code
        AND user_id <> p_user_id;
  END IF;

  -- Explicitly clean up dependent records inside the same transaction
  DELETE FROM public.referral_bonuses
    WHERE upline_user_id = p_user_id OR downline_user_id = p_user_id;

  DELETE FROM public.milestone_claims WHERE user_id = p_user_id;
  DELETE FROM public.roulette_logs WHERE user_id = p_user_id;
  DELETE FROM public.withdrawals WHERE user_id = p_user_id;
  DELETE FROM public.deposits WHERE user_id = p_user_id;
  DELETE FROM public.investments WHERE user_id = p_user_id;
  DELETE FROM public.referral_codes WHERE user_id = p_user_id;

  UPDATE public.coupons SET used_by = NULL WHERE used_by = p_user_id;

  DELETE FROM public.users WHERE id = p_user_id;

  RETURN QUERY SELECT v_user.id, v_user.mobile_number, v_cleared;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.admin_delete_user(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_delete_user(TEXT) TO service_role;

COMMIT;
