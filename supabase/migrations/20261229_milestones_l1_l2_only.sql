-- AlphaXInvest Migration: Restrict Downline Investment Milestones Volume to Levels 1 & 2 Only
-- Safe to run multiple times (idempotent) in Supabase Dashboard -> SQL Editor.
-- Note: 3-level first-plan referral bonuses (L1: 25%, L2: 2%, L3: 1%) remain unchanged.

BEGIN;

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
  -- Milestones strictly count active paying members in Levels 1 and 2 only (exclude Level 3)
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

REVOKE EXECUTE ON FUNCTION public.get_downline_plan_volume(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_downline_plan_volume(TEXT) TO service_role;

COMMIT;
