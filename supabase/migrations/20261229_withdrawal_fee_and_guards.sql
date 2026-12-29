-- AlphaXInvest Migration: ₱150 Minimum Withdrawal, 5% Additive Fee & Anti-Negative-Balance Guards
-- Safe to run multiple times (idempotent) in Supabase Dashboard -> SQL Editor.

BEGIN;

-- 1. Hard negative-balance safeguard on public.users.balance
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint c
    WHERE c.conrelid = 'public.users'::regclass
      AND c.contype = 'c'
      AND (
        c.conname = 'chk_users_balance_non_negative'
        OR pg_get_constraintdef(c.oid) ~* '\bbalance\b\s*>=\s*0'
      )
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT chk_users_balance_non_negative CHECK (balance >= 0);
  END IF;
END $$;

-- 2. Add fee_amount (5% additive fee) and total_deducted (amount + fee_amount) to public.withdrawals
ALTER TABLE public.withdrawals
  ADD COLUMN IF NOT EXISTS fee_amount NUMERIC(14, 2) NOT NULL DEFAULT 0;

ALTER TABLE public.withdrawals
  ADD COLUMN IF NOT EXISTS total_deducted NUMERIC(14, 2) NOT NULL DEFAULT 0;

-- Backfill any legacy rows created before fee tracking existed
UPDATE public.withdrawals
  SET total_deducted = ROUND(amount + COALESCE(fee_amount, 0), 2)
  WHERE total_deducted = 0 OR total_deducted < amount;

-- 3. Update amount check constraint to enforce ₱150.00 minimum on all new/updated rows
-- Uses NOT VALID so any legacy historical ₱100–₱149 rows remain intact while all new inserts must satisfy >= 150.
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.withdrawals'::regclass
      AND c.contype = 'c'
      AND c.conname NOT IN (
        'chk_withdrawals_fee_non_negative',
        'chk_withdrawals_total_gte_amount'
      )
      AND pg_get_constraintdef(c.oid) ~* '\bamount\b\s*>='
      AND pg_get_constraintdef(c.oid) NOT LIKE '%total_deducted%'
  LOOP
    EXECUTE format('ALTER TABLE public.withdrawals DROP CONSTRAINT IF EXISTS %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.withdrawals
  ADD CONSTRAINT chk_withdrawals_amount_min CHECK (amount >= 150 AND amount <= 10000000) NOT VALID;

ALTER TABLE public.withdrawals
  DROP CONSTRAINT IF EXISTS chk_withdrawals_fee_non_negative;
ALTER TABLE public.withdrawals
  ADD CONSTRAINT chk_withdrawals_fee_non_negative CHECK (fee_amount >= 0);

ALTER TABLE public.withdrawals
  DROP CONSTRAINT IF EXISTS chk_withdrawals_total_gte_amount;
ALTER TABLE public.withdrawals
  ADD CONSTRAINT chk_withdrawals_total_gte_amount CHECK (total_deducted >= amount);

-- 4. Ensure RLS and service_role privileges remain locked down
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.withdrawals ENABLE ROW LEVEL SECURITY;

GRANT ALL PRIVILEGES ON TABLE public.users TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.withdrawals TO service_role;

-- 5. Recreate atomic submit_withdrawal RPC with ₱150 min, server-computed 5% additive fee,
--    and single conditional UPDATE (WHERE id = p_user_id AND balance >= v_total).
--    DROP first because return signature changes from UUID to TABLE.
DROP FUNCTION IF EXISTS public.submit_withdrawal(TEXT, NUMERIC, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.submit_withdrawal(
  p_user_id TEXT,
  p_amount NUMERIC,
  p_method TEXT,
  p_account_name TEXT,
  p_account_number TEXT
) RETURNS TABLE(
  withdrawal_id UUID,
  amount NUMERIC(14, 2),
  fee_amount NUMERIC(14, 2),
  total_deducted NUMERIC(14, 2)
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_amount NUMERIC(14, 2);
  v_fee NUMERIC(14, 2);
  v_total NUMERIC(14, 2);
  v_wd_id UUID;
BEGIN
  IF p_amount IS NULL OR p_amount < 150 OR p_amount > 10000000 THEN
    RAISE EXCEPTION 'MIN_WITHDRAWAL';
  END IF;

  IF p_method NOT IN ('GCash', 'Maya') THEN
    RAISE EXCEPTION 'INVALID_METHOD';
  END IF;

  v_amount := ROUND(p_amount, 2);
  v_fee := ROUND(v_amount * 0.05, 2);
  v_total := ROUND(v_amount + v_fee, 2);

  -- Atomic conditional debit prevents race conditions and negative balances
  UPDATE public.users
    SET balance = ROUND(balance - v_total, 2)
    WHERE id = p_user_id
      AND balance >= v_total;

  IF NOT FOUND THEN
    IF NOT EXISTS (SELECT 1 FROM public.users WHERE id = p_user_id) THEN
      RAISE EXCEPTION 'USER_NOT_FOUND';
    END IF;
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE';
  END IF;

  INSERT INTO public.withdrawals (
    user_id,
    amount,
    fee_amount,
    total_deducted,
    withdrawal_method,
    account_name,
    account_number,
    status,
    created_at
  ) VALUES (
    p_user_id,
    v_amount,
    v_fee,
    v_total,
    p_method,
    p_account_name,
    p_account_number,
    'pending',
    now()
  )
  RETURNING id INTO v_wd_id;

  RETURN QUERY SELECT v_wd_id, v_amount, v_fee, v_total;
END;
$$;

-- 6. Update admin_reject_withdrawal RPC to atomically refund the FULL total_deducted (amount + 5% fee)
CREATE OR REPLACE FUNCTION public.admin_reject_withdrawal(p_withdrawal_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_wd RECORD;
  v_refund NUMERIC(14, 2);
BEGIN
  SELECT * INTO v_wd FROM public.withdrawals WHERE id = p_withdrawal_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;
  IF v_wd.status <> 'pending' THEN
    RAISE EXCEPTION 'NOT_PENDING';
  END IF;

  v_refund := COALESCE(
    NULLIF(v_wd.total_deducted, 0),
    ROUND(v_wd.amount + COALESCE(v_wd.fee_amount, 0), 2)
  );

  UPDATE public.users SET balance = ROUND(balance + v_refund, 2) WHERE id = v_wd.user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;

  UPDATE public.withdrawals SET status = 'rejected' WHERE id = p_withdrawal_id;
END;
$$;

-- 7. Keep RPC execution strictly locked to service_role
REVOKE EXECUTE ON FUNCTION public.submit_withdrawal(TEXT, NUMERIC, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.submit_withdrawal(TEXT, NUMERIC, TEXT, TEXT, TEXT) TO service_role;

REVOKE EXECUTE ON FUNCTION public.admin_reject_withdrawal(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_reject_withdrawal(UUID) TO service_role;

COMMIT;
