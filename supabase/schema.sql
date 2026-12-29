-- AlphaXInvest Supabase PostgreSQL Schema & Atomic RPC Transactions
-- Run this script once in your Supabase Dashboard -> SQL Editor.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Core Tables
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  mobile_number TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  balance NUMERIC(14, 2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  referral_code TEXT UNIQUE NOT NULL,
  referred_by TEXT,
  withdrawal_method TEXT CHECK (withdrawal_method IS NULL OR withdrawal_method IN ('GCash', 'Maya')),
  account_name TEXT,
  account_number TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.referral_codes (
  code TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  referred_by TEXT,
  masked_mobile TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_referral_codes_referred_by ON public.referral_codes(referred_by);

CREATE TABLE IF NOT EXISTS public.investments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  plan_name TEXT NOT NULL CHECK (plan_name IN (
    'Spark 150', 'Vertex 300', 'Apex 600', 'Zenith 1200', 'Sovereign 2400', 'Obsidian 4800'
  )),
  cost NUMERIC(14, 2) NOT NULL CHECK (cost > 0),
  daily_return NUMERIC(14, 2) NOT NULL CHECK (daily_return > 0),
  days_remaining INT NOT NULL CHECK (days_remaining >= 0),
  days_collected_count INT NOT NULL DEFAULT 0 CHECK (days_collected_count >= 0),
  last_collected_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_investments_user_id ON public.investments(user_id);

CREATE TABLE IF NOT EXISTS public.deposits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 50 AND amount <= 10000000),
  reference_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_deposits_user_id ON public.deposits(user_id);
CREATE INDEX IF NOT EXISTS idx_deposits_ref ON public.deposits(reference_number);

CREATE TABLE IF NOT EXISTS public.withdrawals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 100 AND amount <= 10000000),
  withdrawal_method TEXT NOT NULL CHECK (withdrawal_method IN ('GCash', 'Maya')),
  account_name TEXT NOT NULL,
  account_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'paid')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_withdrawals_user_id ON public.withdrawals(user_id);

CREATE TABLE IF NOT EXISTS public.coupons (
  code TEXT PRIMARY KEY,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0 AND amount <= 100000),
  is_used BOOLEAN NOT NULL DEFAULT false,
  used_by TEXT REFERENCES public.users(id) ON DELETE SET NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.app_config (
  id TEXT PRIMARY KEY CHECK (id = 'appConfig'),
  active_deposit_qr_url TEXT NOT NULL DEFAULT '',
  community_chat_link TEXT NOT NULL DEFAULT '',
  community_qr_url TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.app_config (id, active_deposit_qr_url, community_chat_link, community_qr_url)
VALUES ('appConfig', '', '', '')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.roulette_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  mobile_number TEXT NOT NULL,
  bet_amount NUMERIC(14, 2) NOT NULL CHECK (bet_amount >= 10 AND bet_amount <= 50000),
  outcome TEXT NOT NULL,
  multiplier NUMERIC(6, 2) NOT NULL CHECK (multiplier >= 0),
  payout NUMERIC(14, 2) NOT NULL CHECK (payout >= 0),
  player_profit NUMERIC(14, 2) NOT NULL,
  house_profit NUMERIC(14, 2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_roulette_logs_user_id ON public.roulette_logs(user_id);

-- 2. Lock down tables with RLS (all access runs through Express server using SUPABASE_SECRET_KEY)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deposits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.withdrawals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roulette_logs ENABLE ROW LEVEL SECURITY;

-- 3. Storage bucket for deposit & community QR assets
INSERT INTO storage.buckets (id, name, public)
VALUES ('admin-qr', 'admin-qr', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- 4. Atomic Transactional RPC Functions

CREATE OR REPLACE FUNCTION public.purchase_investment(
  p_user_id TEXT,
  p_plan_name TEXT,
  p_cost NUMERIC,
  p_daily_return NUMERIC,
  p_duration_days INT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_balance NUMERIC(14, 2);
  v_inv_id UUID;
BEGIN
  SELECT balance INTO v_balance FROM public.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;
  IF v_balance < p_cost THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE';
  END IF;

  UPDATE public.users SET balance = ROUND(balance - p_cost, 2) WHERE id = p_user_id;

  INSERT INTO public.investments (
    user_id, plan_name, cost, daily_return, days_remaining, days_collected_count, last_collected_at, created_at
  ) VALUES (
    p_user_id, p_plan_name, p_cost, p_daily_return, p_duration_days, 0, now(), now()
  )
  RETURNING id INTO v_inv_id;

  RETURN v_inv_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.settle_matured_investments(p_user_id TEXT)
RETURNS TABLE(cycles_settled INT, amount_credited NUMERIC)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_inv RECORD;
  v_due INT;
  v_settle INT;
  v_credit NUMERIC(14, 2);
  v_total_cycles INT := 0;
  v_total_credit NUMERIC(14, 2) := 0;
BEGIN
  PERFORM 1 FROM public.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    cycles_settled := 0;
    amount_credited := 0;
    RETURN NEXT;
    RETURN;
  END IF;

  FOR v_inv IN
    SELECT * FROM public.investments
    WHERE user_id = p_user_id AND days_remaining > 0
    FOR UPDATE
  LOOP
    v_due := FLOOR(EXTRACT(EPOCH FROM (now() - COALESCE(v_inv.last_collected_at, v_inv.created_at))) / 86400)::INT;
    v_settle := LEAST(GREATEST(v_due, 0), v_inv.days_remaining);
    IF v_settle > 0 THEN
      v_credit := ROUND(v_settle * v_inv.daily_return, 2);
      UPDATE public.investments
      SET
        days_remaining = days_remaining - v_settle,
        days_collected_count = days_collected_count + v_settle,
        last_collected_at = COALESCE(last_collected_at, created_at) + make_interval(secs => v_settle * 86400)
      WHERE id = v_inv.id;

      v_total_cycles := v_total_cycles + v_settle;
      v_total_credit := v_total_credit + v_credit;
    END IF;
  END LOOP;

  IF v_total_credit > 0 THEN
    UPDATE public.users SET balance = ROUND(balance + v_total_credit, 2) WHERE id = p_user_id;
  END IF;

  cycles_settled := v_total_cycles;
  amount_credited := v_total_credit;
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_withdrawal(
  p_user_id TEXT,
  p_amount NUMERIC,
  p_method TEXT,
  p_account_name TEXT,
  p_account_number TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_balance NUMERIC(14, 2);
  v_wd_id UUID;
BEGIN
  SELECT balance INTO v_balance FROM public.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;
  IF v_balance < p_amount THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE';
  END IF;

  UPDATE public.users SET balance = ROUND(balance - p_amount, 2) WHERE id = p_user_id;

  INSERT INTO public.withdrawals (
    user_id, amount, withdrawal_method, account_name, account_number, status, created_at
  ) VALUES (
    p_user_id, ROUND(p_amount, 2), p_method, p_account_name, p_account_number, 'pending', now()
  )
  RETURNING id INTO v_wd_id;

  RETURN v_wd_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.redeem_coupon(
  p_user_id TEXT,
  p_code TEXT
) RETURNS NUMERIC
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_coupon RECORD;
BEGIN
  PERFORM 1 FROM public.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;

  SELECT * INTO v_coupon FROM public.coupons WHERE code = UPPER(p_code) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'COUPON_NOT_FOUND';
  END IF;
  IF v_coupon.is_used THEN
    RAISE EXCEPTION 'COUPON_USED';
  END IF;

  UPDATE public.coupons
  SET is_used = true, used_by = p_user_id, used_at = now()
  WHERE code = v_coupon.code;

  UPDATE public.users
  SET balance = ROUND(balance + v_coupon.amount, 2)
  WHERE id = p_user_id;

  RETURN v_coupon.amount;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_roulette_spin(
  p_user_id TEXT,
  p_mobile TEXT,
  p_bet NUMERIC,
  p_outcome TEXT,
  p_multiplier NUMERIC,
  p_payout NUMERIC,
  p_player_profit NUMERIC,
  p_house_profit NUMERIC
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_balance NUMERIC(14, 2);
  v_log_id UUID;
BEGIN
  SELECT balance INTO v_balance FROM public.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;
  IF v_balance < p_bet THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE';
  END IF;

  UPDATE public.users
  SET balance = GREATEST(0, ROUND(balance + p_player_profit, 2))
  WHERE id = p_user_id;

  INSERT INTO public.roulette_logs (
    user_id, mobile_number, bet_amount, outcome, multiplier, payout, player_profit, house_profit, created_at
  ) VALUES (
    p_user_id, p_mobile, p_bet, p_outcome, p_multiplier, p_payout, p_player_profit, p_house_profit, now()
  )
  RETURNING id INTO v_log_id;

  RETURN v_log_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_approve_deposit(p_deposit_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_dep RECORD;
BEGIN
  SELECT * INTO v_dep FROM public.deposits WHERE id = p_deposit_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;
  IF v_dep.status <> 'pending' THEN
    RAISE EXCEPTION 'NOT_PENDING';
  END IF;

  UPDATE public.users SET balance = ROUND(balance + v_dep.amount, 2) WHERE id = v_dep.user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;

  UPDATE public.deposits SET status = 'approved' WHERE id = p_deposit_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reject_deposit(p_deposit_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_dep RECORD;
BEGIN
  SELECT * INTO v_dep FROM public.deposits WHERE id = p_deposit_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;
  IF v_dep.status <> 'pending' THEN
    RAISE EXCEPTION 'NOT_PENDING';
  END IF;

  UPDATE public.deposits SET status = 'rejected' WHERE id = p_deposit_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_approve_withdrawal(p_withdrawal_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_wd RECORD;
BEGIN
  SELECT * INTO v_wd FROM public.withdrawals WHERE id = p_withdrawal_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;
  IF v_wd.status <> 'pending' THEN
    RAISE EXCEPTION 'NOT_PENDING';
  END IF;

  UPDATE public.withdrawals SET status = 'approved' WHERE id = p_withdrawal_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_reject_withdrawal(p_withdrawal_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_wd RECORD;
BEGIN
  SELECT * INTO v_wd FROM public.withdrawals WHERE id = p_withdrawal_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;
  IF v_wd.status <> 'pending' THEN
    RAISE EXCEPTION 'NOT_PENDING';
  END IF;

  UPDATE public.users SET balance = ROUND(balance + v_wd.amount, 2) WHERE id = v_wd.user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;

  UPDATE public.withdrawals SET status = 'rejected' WHERE id = p_withdrawal_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_mark_withdrawal_paid(p_withdrawal_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_wd RECORD;
BEGIN
  SELECT * INTO v_wd FROM public.withdrawals WHERE id = p_withdrawal_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'NOT_FOUND';
  END IF;
  IF v_wd.status <> 'approved' THEN
    RAISE EXCEPTION 'NOT_APPROVED';
  END IF;

  UPDATE public.withdrawals SET status = 'paid' WHERE id = p_withdrawal_id;
END;
$$;

-- Restrict RPC execution to service role only (never anonymous/public browser keys)
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
