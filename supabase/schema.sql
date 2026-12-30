-- AlphaXInvest Supabase PostgreSQL Schema & Atomic RPC Transactions
-- Run this script once in your Supabase Dashboard -> SQL Editor.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Core Tables
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  mobile_number TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  balance NUMERIC(14, 2) NOT NULL DEFAULT 0 CONSTRAINT chk_users_balance_non_negative CHECK (balance >= 0),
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
  payment_method TEXT CONSTRAINT chk_deposits_payment_method CHECK (payment_method IS NULL OR payment_method IN ('gcash', 'maya')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_deposits_user_id ON public.deposits(user_id);
CREATE INDEX IF NOT EXISTS idx_deposits_ref ON public.deposits(reference_number);
CREATE INDEX IF NOT EXISTS idx_deposits_payment_method ON public.deposits(payment_method);

CREATE TABLE IF NOT EXISTS public.withdrawals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  amount NUMERIC(14, 2) NOT NULL CONSTRAINT chk_withdrawals_amount_min CHECK (amount >= 150 AND amount <= 10000000),
  fee_amount NUMERIC(14, 2) NOT NULL DEFAULT 0 CONSTRAINT chk_withdrawals_fee_non_negative CHECK (fee_amount >= 0),
  total_deducted NUMERIC(14, 2) NOT NULL DEFAULT 0 CONSTRAINT chk_withdrawals_total_gte_amount CHECK (total_deducted >= amount),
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
  gcash_qr_url TEXT NOT NULL DEFAULT '',
  maya_qr_url TEXT NOT NULL DEFAULT '',
  community_chat_link TEXT NOT NULL DEFAULT '',
  community_qr_url TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.app_config (
  id, active_deposit_qr_url, gcash_qr_url, maya_qr_url, community_chat_link, community_qr_url
)
VALUES ('appConfig', '', '', '', '', '')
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

CREATE TABLE IF NOT EXISTS public.referral_bonuses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  upline_user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  downline_user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  investment_id UUID NOT NULL REFERENCES public.investments(id) ON DELETE CASCADE,
  level SMALLINT NOT NULL CHECK (level IN (1, 2, 3)),
  plan_cost NUMERIC(14, 2) NOT NULL CHECK (plan_cost > 0),
  percentage NUMERIC(5, 2) NOT NULL CHECK (percentage > 0),
  bonus_amount NUMERIC(14, 2) NOT NULL CHECK (bonus_amount > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_referral_bonuses_downline_level UNIQUE (downline_user_id, level)
);
CREATE INDEX IF NOT EXISTS idx_referral_bonuses_upline ON public.referral_bonuses(upline_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_referral_bonuses_downline ON public.referral_bonuses(downline_user_id);
CREATE INDEX IF NOT EXISTS idx_referral_bonuses_investment ON public.referral_bonuses(investment_id);

CREATE TABLE IF NOT EXISTS public.milestone_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  milestone_threshold NUMERIC(14, 2) NOT NULL CHECK (milestone_threshold IN (
    3000, 6000, 10000, 15000, 30000, 50000, 100000
  )),
  reward_amount NUMERIC(14, 2) NOT NULL CHECK (reward_amount > 0),
  downline_volume_at_claim NUMERIC(14, 2) NOT NULL CHECK (downline_volume_at_claim >= milestone_threshold),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_milestone_claims_user_threshold UNIQUE (user_id, milestone_threshold)
);
CREATE INDEX IF NOT EXISTS idx_milestone_claims_user_id ON public.milestone_claims(user_id, created_at DESC);

-- 2. Lock down tables with RLS (all access runs through Express server using SUPABASE_SECRET_KEY)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deposits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.withdrawals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roulette_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.referral_bonuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.milestone_claims ENABLE ROW LEVEL SECURITY;

GRANT ALL PRIVILEGES ON TABLE public.referral_bonuses TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.milestone_claims TO service_role;

-- 3. Storage bucket for deposit & community QR assets
INSERT INTO storage.buckets (id, name, public)
VALUES ('admin-qr', 'admin-qr', true)
ON CONFLICT (id) DO UPDATE SET public = true;

-- 4. Atomic Transactional RPC Functions

CREATE OR REPLACE FUNCTION public.get_downline_plan_volume(p_user_id TEXT)
RETURNS TABLE(
  total_volume NUMERIC(14, 2),
  paying_downlines INT,
  total_downlines INT,
  l1_count INT,
  l2_count INT,
  l3_count INT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  WITH RECURSIVE tree AS (
    SELECT
      u.id,
      u.referral_code,
      1 AS depth,
      ARRAY[p_user_id, u.id] AS path
    FROM public.users root
    JOIN public.users u ON u.referred_by = root.referral_code
    WHERE root.id = p_user_id AND u.id <> p_user_id
    UNION ALL
    SELECT
      c.id,
      c.referral_code,
      t.depth + 1 AS depth,
      t.path || c.id
    FROM tree t
    JOIN public.users c ON c.referred_by = t.referral_code
    WHERE t.depth < 3 AND NOT (c.id = ANY(t.path))
  ),
  dedup AS (
    SELECT id, MIN(depth) AS depth
    FROM tree
    GROUP BY id
  ),
  volume_stats AS (
    SELECT
      COALESCE(SUM(i.cost), 0)::NUMERIC(14, 2) AS total_vol,
      COUNT(DISTINCT i.user_id)::INT AS paying_cnt
    FROM dedup d
    JOIN public.investments i ON i.user_id = d.id
    WHERE d.depth IN (1, 2)
  )
  SELECT
    v.total_vol AS total_volume,
    v.paying_cnt AS paying_downlines,
    (SELECT COUNT(*)::INT FROM dedup WHERE depth IN (1, 2)) AS total_downlines,
    (SELECT COUNT(*)::INT FROM dedup WHERE depth = 1) AS l1_count,
    (SELECT COUNT(*)::INT FROM dedup WHERE depth = 2) AS l2_count,
    (SELECT COUNT(*)::INT FROM dedup WHERE depth = 3) AS l3_count
  FROM volume_stats v;
$$;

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
  v_referred_by TEXT;
  v_prior_count INT;
  v_inv_id UUID;
  v_level INT;
  v_pct NUMERIC(5, 2);
  v_bonus NUMERIC(14, 2);
  v_current_ref TEXT;
  v_upline RECORD;
  v_seen_ids TEXT[] := ARRAY[p_user_id];
  v_bonus_id UUID;
BEGIN
  SELECT balance, referred_by
    INTO v_balance, v_referred_by
    FROM public.users
    WHERE id = p_user_id
    FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;
  IF v_balance < p_cost THEN
    RAISE EXCEPTION 'INSUFFICIENT_BALANCE';
  END IF;

  SELECT COUNT(*)::INT INTO v_prior_count
    FROM public.investments
    WHERE user_id = p_user_id;

  UPDATE public.users SET balance = ROUND(balance - p_cost, 2) WHERE id = p_user_id;

  INSERT INTO public.investments (
    user_id, plan_name, cost, daily_return, days_remaining, days_collected_count, last_collected_at, created_at
  ) VALUES (
    p_user_id, p_plan_name, p_cost, p_daily_return, p_duration_days, 0, now(), now()
  )
  RETURNING id INTO v_inv_id;

  IF v_prior_count = 0 AND v_referred_by IS NOT NULL AND length(trim(v_referred_by)) > 0 THEN
    v_current_ref := v_referred_by;
    FOR v_level IN 1..3 LOOP
      EXIT WHEN v_current_ref IS NULL OR length(trim(v_current_ref)) = 0;
      SELECT id, referred_by
        INTO v_upline
        FROM public.users
        WHERE referral_code = v_current_ref
        LIMIT 1;
      EXIT WHEN NOT FOUND;
      EXIT WHEN v_upline.id = ANY(v_seen_ids);
      v_seen_ids := v_seen_ids || v_upline.id;
      v_pct := CASE v_level
        WHEN 1 THEN 25.00
        WHEN 2 THEN 2.00
        WHEN 3 THEN 1.00
      END;
      v_bonus := ROUND(p_cost * (v_pct / 100.0), 2);
      IF v_bonus > 0 THEN
        v_bonus_id := NULL;
        INSERT INTO public.referral_bonuses (
          upline_user_id, downline_user_id, investment_id, level, plan_cost, percentage, bonus_amount, created_at
        ) VALUES (
          v_upline.id, p_user_id, v_inv_id, v_level, ROUND(p_cost, 2), v_pct, v_bonus, now()
        )
        ON CONFLICT (downline_user_id, level) DO NOTHING
        RETURNING id INTO v_bonus_id;
        IF v_bonus_id IS NOT NULL THEN
          UPDATE public.users SET balance = ROUND(balance + v_bonus, 2) WHERE id = v_upline.id;
        END IF;
      END IF;
      v_current_ref := v_upline.referred_by;
    END LOOP;
  END IF;

  RETURN v_inv_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_milestone_reward(
  p_user_id TEXT,
  p_threshold NUMERIC
) RETURNS TABLE(reward_amount NUMERIC, downline_volume NUMERIC)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_reward NUMERIC(14, 2);
  v_volume NUMERIC(14, 2);
  v_claim_id UUID;
BEGIN
  v_reward := CASE p_threshold
    WHEN 3000 THEN 100.00
    WHEN 6000 THEN 200.00
    WHEN 10000 THEN 500.00
    WHEN 15000 THEN 700.00
    WHEN 30000 THEN 1000.00
    WHEN 50000 THEN 3000.00
    WHEN 100000 THEN 6000.00
    ELSE NULL
  END;

  IF v_reward IS NULL THEN
    RAISE EXCEPTION 'INVALID_MILESTONE';
  END IF;

  PERFORM 1 FROM public.users WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'USER_NOT_FOUND';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.milestone_claims
    WHERE user_id = p_user_id AND milestone_threshold = p_threshold
  ) THEN
    RAISE EXCEPTION 'ALREADY_CLAIMED';
  END IF;

  SELECT g.total_volume INTO v_volume
    FROM public.get_downline_plan_volume(p_user_id) g;
  v_volume := COALESCE(v_volume, 0);

  IF v_volume < p_threshold THEN
    RAISE EXCEPTION 'MILESTONE_NOT_REACHED';
  END IF;

  INSERT INTO public.milestone_claims (
    user_id, milestone_threshold, reward_amount, downline_volume_at_claim, created_at
  ) VALUES (
    p_user_id, p_threshold, v_reward, v_volume, now()
  )
  ON CONFLICT (user_id, milestone_threshold) DO NOTHING
  RETURNING id INTO v_claim_id;

  IF v_claim_id IS NULL THEN
    RAISE EXCEPTION 'ALREADY_CLAIMED';
  END IF;

  UPDATE public.users SET balance = ROUND(balance + v_reward, 2) WHERE id = p_user_id;

  reward_amount := v_reward;
  downline_volume := v_volume;
  RETURN NEXT;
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
    user_id, amount, fee_amount, total_deducted, withdrawal_method, account_name, account_number, status, created_at
  ) VALUES (
    p_user_id, v_amount, v_fee, v_total, p_method, p_account_name, p_account_number, 'pending', now()
  )
  RETURNING id INTO v_wd_id;

  RETURN QUERY SELECT v_wd_id, v_amount, v_fee, v_total;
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

-- Restrict RPC execution to service role only (never anonymous/public browser keys)
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;
