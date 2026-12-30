import express from 'express';
import crypto from 'crypto';
import path from 'path';
import dotenv from 'dotenv';
import multer from 'multer';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

dotenv.config();

const USER_COOKIE_NAME = 'alphax_session';
const USER_SESSION_MAX_AGE_SEC = 7 * 24 * 60 * 60;
const ADMIN_COOKIE_NAME = 'alphax_admin_session';
const ADMIN_SESSION_MAX_AGE_SEC = 8 * 60 * 60;

const REFERRAL_SIGNUP_BONUS = 30;
const WITHDRAWAL_MIN_AMOUNT = 150;
const WITHDRAWAL_FEE_RATE = 0.05;
const MOBILE_REGEX = /^[0-9+]+$/;
const REF_CODE_REGEX = /^[A-Z0-9_-]+$/;
const REF_NUM_REGEX = /^[a-zA-Z0-9_-]+$/;
const ACCOUNT_NUM_REGEX = /^[0-9+ -]+$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const USER_ID_REGEX = /^[a-zA-Z0-9_-]{3,128}$/;
const VALID_MILESTONE_THRESHOLDS = new Set([3000, 6000, 10000, 15000, 30000, 50000, 100000]);

const INVESTMENT_TIER_MAP: Record<string, { cost: number; dailyReturn: number; durationDays: number }> = {
  'Spark 150': { cost: 150, dailyReturn: 25, durationDays: 28 },
  'Vertex 300': { cost: 300, dailyReturn: 50, durationDays: 29 },
  'Apex 600': { cost: 600, dailyReturn: 100, durationDays: 30 },
  'Zenith 1200': { cost: 1200, dailyReturn: 200, durationDays: 31 },
  'Sovereign 2400': { cost: 2400, dailyReturn: 400, durationDays: 32 },
  'Obsidian 4800': { cost: 4800, dailyReturn: 800, durationDays: 33 },
};

const ROULETTE_SEGMENTS = [
  { label: 'No Return', multiplier: 0, weight: 4200 },
  { label: 'Half Return', multiplier: 0.5, weight: 2400 },
  { label: 'Break Even', multiplier: 1, weight: 1600 },
  { label: 'Gold Bonus', multiplier: 1.5, weight: 1000 },
  { label: 'Double Gold', multiplier: 2, weight: 500 },
  { label: 'Sovereign Hit', multiplier: 3, weight: 200 },
  { label: 'Crown Jackpot', multiplier: 5, weight: 100 },
];

const sessionSecret = (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
const revokedTokens = new Set<string>();

let supabaseClient: SupabaseClient | null = null;
let cachedSupabaseKey = '';

function readSupabaseEnv(): { url: string; key: string } {
  const url = (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    ''
  ).trim();
  const key = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''
  ).trim();
  return { url, key };
}

function getSupabase(): SupabaseClient {
  const { url, key } = readSupabaseEnv();
  if (!url || !key) {
    throw new Error('SUPABASE_NOT_CONFIGURED');
  }
  const cacheSig = `${url}|${key}`;
  if (!supabaseClient || cachedSupabaseKey !== cacheSig) {
    supabaseClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    cachedSupabaseKey = cacheSig;
  }
  return supabaseClient;
}

function getAdminCredentials(): { username: string; password: string } {
  const username = (process.env.ADMIN_USERNAME || '').trim() || 'nexora2026';
  const password = (process.env.ADMIN_PASSWORD || '').trim() || 'nexora2026';
  return { username, password };
}

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashPasswordScrypt(password: string, salt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey.toString('hex'));
    });
  });
}

function hashPasswordPbkdf2Node(password: string, saltHex: string): Promise<string> {
  return new Promise((resolve, reject) => {
    crypto.pbkdf2(password, Buffer.from(saltHex, 'hex'), 100_000, 32, 'sha256', (err, key) => {
      if (err) reject(err);
      else resolve(key.toString('hex'));
    });
  });
}

async function verifyStoredPassword(password: string, stored: string): Promise<boolean> {
  if (!stored || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length === 3 && parts[0] === 'scrypt') {
    const derived = await hashPasswordScrypt(password, parts[1]);
    return safeEqualString(derived, parts[2]);
  }
  if (parts.length === 3 && parts[0] === 'pbkdf2') {
    const derived = await hashPasswordPbkdf2Node(password, parts[1]);
    return safeEqualString(derived, parts[2]);
  }
  return false;
}

function normalizeMobile(input: string): string {
  const cleaned = input.replace(/[^0-9+]/g, '').trim();
  if (cleaned.startsWith('+639') && cleaned.length === 13) return '0' + cleaned.slice(3);
  if (cleaned.startsWith('639') && cleaned.length === 12) return '0' + cleaned.slice(2);
  return cleaned;
}

function isValidMobile(mobile: string): boolean {
  return mobile.length >= 10 && mobile.length <= 15 && MOBILE_REGEX.test(mobile);
}

function maskMobile(mobile: string): string {
  if (mobile.length < 7) return mobile;
  return `${mobile.slice(0, 4)}****${mobile.slice(-3)}`;
}

function generateReferralCode(seed?: string): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  const rand = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  const prefix = seed ? seed.replace(/\D/g, '').slice(-2) : 'AX';
  return `AX${prefix}${rand}`.slice(0, 10).toUpperCase();
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  cookieHeader.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx <= 0) return;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  });
  return out;
}

function verifyCsrf(req: express.Request): boolean {
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') return true;
  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string | undefined) || req.headers.host;
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host.split(',')[0].trim();
  } catch {
    return false;
  }
}

function signToken(sub: string, role: 'user' | 'admin', ttlMs: number): string {
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      role,
      exp: Date.now() + ttlMs,
      jti: crypto.randomBytes(12).toString('hex'),
    })
  ).toString('base64url');
  const signature = crypto
    .createHmac('sha256', sessionSecret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${signature}`;
}

function verifyToken(token: string, expectedRole: 'user' | 'admin'): { sub: string; exp: number } | null {
  if (!token || revokedTokens.has(token)) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  const expectedSig = crypto
    .createHmac('sha256', sessionSecret)
    .update(payload)
    .digest('base64url');
  if (!safeEqualString(signature, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (parsed.role !== expectedRole || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return { sub: String(parsed.sub), exp: parsed.exp };
  } catch {
    return null;
  }
}

function setCookieHeader(res: express.Response, name: string, value: string, maxAgeSec: number) {
  res.setHeader(
    'Set-Cookie',
    `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${maxAgeSec}`
  );
}

function handleServerError(res: express.Response, err: unknown, fallbackMessage: string) {
  if (err instanceof Error && err.message === 'SUPABASE_NOT_CONFIGURED') {
    res.status(503).json({
      error:
        'Supabase is not configured on this server. Set SUPABASE_URL and SUPABASE_SECRET_KEY in your environment variables (Settings → Secrets or Vercel Project Settings → Environment Variables) and redeploy.',
    });
    return;
  }
  console.error(fallbackMessage, err);
  res.status(500).json({ error: fallbackMessage });
}

interface AuthedUserRequest extends express.Request {
  userId?: string;
}

function requireUserSession(req: AuthedUserRequest, res: express.Response, next: express.NextFunction) {
  if (req.method !== 'GET' && !verifyCsrf(req)) {
    res.status(403).json({ error: 'Invalid request origin.' });
    return;
  }
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[USER_COOKIE_NAME] || '';
  const verified = verifyToken(token, 'user');
  if (!verified) {
    res.status(401).json({ error: 'Please sign in to continue.' });
    return;
  }
  req.userId = verified.sub;
  next();
}

interface AuthedAdminRequest extends express.Request {
  adminUsername?: string;
}

function requireAdminSession(
  req: AuthedAdminRequest,
  res: express.Response,
  next: express.NextFunction
) {
  if (req.method !== 'GET' && !verifyCsrf(req)) {
    res.status(403).json({ error: 'Invalid request origin.' });
    return;
  }
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[ADMIN_COOKIE_NAME] || '';
  const verified = verifyToken(token, 'admin');
  if (!verified) {
    res.status(401).json({ error: 'Administrator session required.' });
    return;
  }
  req.adminUsername = verified.sub;
  next();
}

function mapUser(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    mobileNumber: String(row.mobile_number ?? ''),
    balance: Number(row.balance ?? 0),
    referralCode: String(row.referral_code ?? ''),
    referredBy: typeof row.referred_by === 'string' && row.referred_by ? row.referred_by : null,
    withdrawalMethod:
      row.withdrawal_method === 'GCash' || row.withdrawal_method === 'Maya'
        ? row.withdrawal_method
        : null,
    accountName: typeof row.account_name === 'string' ? row.account_name : null,
    accountNumber: typeof row.account_number === 'string' ? row.account_number : null,
    createdAt: row.created_at ? String(row.created_at) : null,
  };
}

function mapInvestment(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    planName: String(row.plan_name),
    cost: Number(row.cost ?? 0),
    dailyReturn: Number(row.daily_return ?? 0),
    daysRemaining: Number(row.days_remaining ?? 0),
    daysCollectedCount: Number(row.days_collected_count ?? 0),
    lastCollectedAt: row.last_collected_at ? String(row.last_collected_at) : null,
    createdAt: row.created_at ? String(row.created_at) : null,
  };
}

function mapDeposit(row: Record<string, unknown>) {
  const rawMethod =
    typeof row.payment_method === 'string' ? row.payment_method.trim().toLowerCase() : '';
  const paymentMethod: 'gcash' | 'maya' | null =
    rawMethod === 'gcash' || rawMethod === 'maya' ? rawMethod : null;
  return {
    id: String(row.id),
    userId: String(row.user_id),
    amount: Number(row.amount ?? 0),
    referenceNumber: String(row.reference_number ?? ''),
    paymentMethod,
    status: String(row.status) as 'pending' | 'approved' | 'rejected',
    createdAt: row.created_at ? String(row.created_at) : null,
  };
}

function mapWithdrawal(row: Record<string, unknown>) {
  const amount = Number(row.amount ?? 0);
  const feeAmount = Number(row.fee_amount ?? 0);
  const rawTotal = row.total_deducted != null ? Number(row.total_deducted) : 0;
  const totalDeducted =
    rawTotal > 0 ? rawTotal : Math.round((amount + feeAmount) * 100) / 100;
  return {
    id: String(row.id),
    userId: String(row.user_id),
    amount,
    feeAmount,
    totalDeducted,
    withdrawalMethod: String(row.withdrawal_method) as 'GCash' | 'Maya',
    accountName: String(row.account_name ?? ''),
    accountNumber: String(row.account_number ?? ''),
    status: String(row.status) as 'pending' | 'approved' | 'rejected' | 'paid',
    createdAt: row.created_at ? String(row.created_at) : null,
  };
}

function mapCoupon(row: Record<string, unknown>) {
  return {
    code: String(row.code),
    amount: Number(row.amount ?? 0),
    isUsed: Boolean(row.is_used),
    usedBy: typeof row.used_by === 'string' ? row.used_by : null,
    usedAt: row.used_at ? String(row.used_at) : null,
    createdAt: row.created_at ? String(row.created_at) : null,
  };
}

function mapRouletteLog(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    mobileNumber: String(row.mobile_number ?? ''),
    betAmount: Number(row.bet_amount ?? 0),
    outcome: String(row.outcome ?? ''),
    multiplier: Number(row.multiplier ?? 0),
    payout: Number(row.payout ?? 0),
    playerProfit: Number(row.player_profit ?? 0),
    houseProfit: Number(row.house_profit ?? 0),
    createdAt: row.created_at ? String(row.created_at) : null,
  };
}

function mapReferralBonus(row: Record<string, unknown>, downlineMaskedMobile?: string) {
  return {
    id: String(row.id),
    uplineUserId: String(row.upline_user_id),
    downlineUserId: String(row.downline_user_id),
    ...(downlineMaskedMobile ? { downlineMaskedMobile } : {}),
    investmentId: String(row.investment_id),
    level: Number(row.level) as 1 | 2 | 3,
    planCost: Number(row.plan_cost ?? 0),
    percentage: Number(row.percentage ?? 0),
    bonusAmount: Number(row.bonus_amount ?? 0),
    createdAt: row.created_at ? String(row.created_at) : null,
  };
}

function mapMilestoneClaim(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    milestoneThreshold: Number(row.milestone_threshold ?? 0),
    rewardAmount: Number(row.reward_amount ?? 0),
    downlineVolumeAtClaim: Number(row.downline_volume_at_claim ?? 0),
    createdAt: row.created_at ? String(row.created_at) : null,
  };
}

const CONFIG_SELECT_FIELDS =
  'active_deposit_qr_url, gcash_qr_url, maya_qr_url, community_chat_link, community_qr_url';
const CONFIG_SELECT_LEGACY =
  'active_deposit_qr_url, community_chat_link, community_qr_url';

function isMissingColumnError(err: unknown, columnName?: string): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  if (columnName) {
    return (
      e.code === '42703' ||
      e.code === 'PGRST204' ||
      Boolean(e.message && e.message.includes(columnName))
    );
  }
  return (
    e.code === '42703' ||
    e.code === 'PGRST204' ||
    Boolean(e.message && /gcash_qr_url|maya_qr_url/.test(e.message))
  );
}

async function fetchAppConfigRow(sb: SupabaseClient): Promise<Record<string, unknown> | null> {
  const { data, error } = await sb
    .from('app_config')
    .select(CONFIG_SELECT_FIELDS)
    .eq('id', 'appConfig')
    .maybeSingle();
  if (!error) return (data as Record<string, unknown> | null) ?? null;
  if (!isMissingColumnError(error)) throw error;

  const { data: legacy, error: legacyErr } = await sb
    .from('app_config')
    .select(CONFIG_SELECT_LEGACY)
    .eq('id', 'appConfig')
    .maybeSingle();
  if (legacyErr) throw legacyErr;
  return (legacy as Record<string, unknown> | null) ?? null;
}

function mapConfig(row: Record<string, unknown> | null) {
  const legacyDeposit =
    typeof row?.active_deposit_qr_url === 'string' ? row.active_deposit_qr_url : '';
  const hasGcashColumn = row != null && Object.prototype.hasOwnProperty.call(row, 'gcash_qr_url');
  const gcashQrUrl = hasGcashColumn
    ? typeof row?.gcash_qr_url === 'string'
      ? row.gcash_qr_url
      : ''
    : legacyDeposit;
  const mayaQrUrl = typeof row?.maya_qr_url === 'string' ? row.maya_qr_url : '';
  return {
    activeDepositQrUrl: legacyDeposit,
    gcashQrUrl,
    mayaQrUrl,
    gcash_qr_url: gcashQrUrl,
    maya_qr_url: mayaQrUrl,
    communityChatLink: typeof row?.community_chat_link === 'string' ? row.community_chat_link : '',
    communityQrUrl: typeof row?.community_qr_url === 'string' ? row.community_qr_url : '',
  };
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    const { url, key } = readSupabaseEnv();
    res.json({
      ok: true,
      supabaseConfigured: Boolean(url && key),
      sessionSecretConfigured: Boolean((process.env.SESSION_SECRET || '').trim()),
      runtime: process.env.VERCEL ? 'vercel' : 'node',
    });
  });

  app.get('/api/config', async (_req, res) => {
    try {
      const sb = getSupabase();
      const data = await fetchAppConfigRow(sb);
      res.json(mapConfig(data));
    } catch (err) {
      if (err instanceof Error && err.message === 'SUPABASE_NOT_CONFIGURED') {
        res.json(mapConfig(null));
        return;
      }
      console.error('Config read error:', err);
      res.json(mapConfig(null));
    }
  });

  // ---------- Investor Auth (Supabase PostgreSQL `users` table + HttpOnly Cookie) ----------

  app.post('/api/auth/signup', async (req, res) => {
    if (!verifyCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    try {
      const sb = getSupabase();
      const mobile = normalizeMobile(String(req.body?.mobileNumber ?? ''));
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const rawRef = typeof req.body?.referralCode === 'string' ? req.body.referralCode : '';
      const normalizedRef = rawRef.trim().toUpperCase();

      if (!isValidMobile(mobile)) {
        res.status(400).json({ error: 'Enter a valid Philippine mobile number (10 to 15 digits).' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
        return;
      }
      if (
        normalizedRef &&
        (!REF_CODE_REGEX.test(normalizedRef) || normalizedRef.length < 4 || normalizedRef.length > 24)
      ) {
        res.status(400).json({ error: 'Referral code format is invalid.' });
        return;
      }

      const { data: existingUser, error: dupErr } = await sb
        .from('users')
        .select('id')
        .eq('mobile_number', mobile)
        .maybeSingle();
      if (dupErr) throw dupErr;
      if (existingUser) {
        res.status(409).json({ error: 'This mobile number is already registered. Please sign in instead.' });
        return;
      }

      let validSponsor: string | null = null;
      if (normalizedRef) {
        const { data: refRow, error: refErr } = await sb
          .from('referral_codes')
          .select('code')
          .eq('code', normalizedRef)
          .maybeSingle();
        if (refErr) throw refErr;
        if (!refRow) {
          res.status(400).json({ error: 'Referral code was not found. Leave it blank or check the code.' });
          return;
        }
        validSponsor = normalizedRef;
      }

      const uid = `u_${crypto.randomBytes(12).toString('hex')}`;
      const myCode = generateReferralCode(mobile);
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = await hashPasswordScrypt(password, salt);
      const storedPassword = `scrypt$${salt}$${hash}`;
      const openingBalance = validSponsor ? REFERRAL_SIGNUP_BONUS : 0;

      const { data: insertedUser, error: insErr } = await sb
        .from('users')
        .insert({
          id: uid,
          mobile_number: mobile,
          password: storedPassword,
          balance: openingBalance,
          referral_code: myCode,
          referred_by: validSponsor,
          withdrawal_method: null,
          account_name: null,
          account_number: null,
        })
        .select(
          'id, mobile_number, balance, referral_code, referred_by, withdrawal_method, account_name, account_number, created_at'
        )
        .single();
      if (insErr) throw insErr;

      const { error: refInsErr } = await sb.from('referral_codes').insert({
        code: myCode,
        user_id: uid,
        referred_by: validSponsor,
        masked_mobile: maskMobile(mobile),
      });
      if (refInsErr) throw refInsErr;

      const token = signToken(uid, 'user', USER_SESSION_MAX_AGE_SEC * 1000);
      setCookieHeader(res, USER_COOKIE_NAME, token, USER_SESSION_MAX_AGE_SEC);
      res.status(201).json({ user: mapUser(insertedUser) });
    } catch (err) {
      handleServerError(res, err, 'Unable to create account right now.');
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    if (!verifyCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    try {
      const sb = getSupabase();
      const mobile = normalizeMobile(String(req.body?.mobileNumber ?? ''));
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!isValidMobile(mobile) || !password) {
        res.status(400).json({ error: 'Enter a valid mobile number and password.' });
        return;
      }

      const { data: userRow, error } = await sb
        .from('users')
        .select(
          'id, mobile_number, password, balance, referral_code, referred_by, withdrawal_method, account_name, account_number, created_at'
        )
        .eq('mobile_number', mobile)
        .maybeSingle();
      if (error) throw error;
      if (!userRow) {
        res.status(401).json({ error: 'Invalid mobile number or password.' });
        return;
      }

      const valid = await verifyStoredPassword(password, String(userRow.password || ''));
      if (!valid) {
        res.status(401).json({ error: 'Invalid mobile number or password.' });
        return;
      }

      const token = signToken(String(userRow.id), 'user', USER_SESSION_MAX_AGE_SEC * 1000);
      setCookieHeader(res, USER_COOKIE_NAME, token, USER_SESSION_MAX_AGE_SEC);
      res.json({ user: mapUser(userRow) });
    } catch (err) {
      handleServerError(res, err, 'Unable to sign in right now.');
    }
  });

  app.get('/api/auth/session', async (req, res) => {
    try {
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies[USER_COOKIE_NAME] || '';
      const verified = verifyToken(token, 'user');
      if (!verified) {
        res.status(401).json({ authenticated: false });
        return;
      }

      const sb = getSupabase();
      const { data, error } = await sb
        .from('users')
        .select(
          'id, mobile_number, balance, referral_code, referred_by, withdrawal_method, account_name, account_number, created_at'
        )
        .eq('id', verified.sub)
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        setCookieHeader(res, USER_COOKIE_NAME, '', 0);
        res.status(401).json({ authenticated: false });
        return;
      }

      res.json({ authenticated: true, user: mapUser(data) });
    } catch {
      res.status(401).json({ authenticated: false });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    if (!verifyCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[USER_COOKIE_NAME];
    if (token) revokedTokens.add(token);
    setCookieHeader(res, USER_COOKIE_NAME, '', 0);
    res.json({ ok: true });
  });

  // ---------- Investor Portfolio & Workflows ----------

  app.get('/api/portfolio', requireUserSession, async (req: AuthedUserRequest, res) => {
    try {
      const sb = getSupabase();
      const userId = req.userId!;

      let settlement = { cyclesSettled: 0, amountCredited: 0 };
      if (req.query.settle === '1') {
        const { data: settleRows, error: settleErr } = await sb.rpc('settle_matured_investments', {
          p_user_id: userId,
        });
        if (!settleErr && Array.isArray(settleRows) && settleRows[0]) {
          settlement = {
            cyclesSettled: Number(settleRows[0].cycles_settled ?? 0),
            amountCredited: Number(settleRows[0].amount_credited ?? 0),
          };
        }
      }

      const [userRes, invRes, depRes, wdRes, logRes, cfgRes] = await Promise.all([
        sb
          .from('users')
          .select(
            'id, mobile_number, balance, referral_code, referred_by, withdrawal_method, account_name, account_number, created_at'
          )
          .eq('id', userId)
          .single(),
        sb
          .from('investments')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(50),
        sb
          .from('deposits')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(50),
        sb
          .from('withdrawals')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(50),
        sb
          .from('roulette_logs')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false })
          .limit(40),
        fetchAppConfigRow(sb),
      ]);

      if (userRes.error) throw userRes.error;
      if (invRes.error) throw invRes.error;
      if (depRes.error) throw depRes.error;
      if (wdRes.error) throw wdRes.error;
      if (logRes.error) throw logRes.error;

      res.json({
        profile: mapUser(userRes.data),
        investments: (invRes.data || []).map(mapInvestment),
        deposits: (depRes.data || []).map(mapDeposit),
        withdrawals: (wdRes.data || []).map(mapWithdrawal),
        rouletteLogs: (logRes.data || []).map(mapRouletteLog),
        config: mapConfig(cfgRes),
        settlement,
      });
    } catch (err) {
      handleServerError(res, err, 'Unable to load portfolio data.');
    }
  });

  app.post('/api/investments', requireUserSession, async (req: AuthedUserRequest, res) => {
    try {
      const sb = getSupabase();
      const planName = typeof req.body?.planName === 'string' ? req.body.planName : '';
      const spec = INVESTMENT_TIER_MAP[planName];
      if (!spec) {
        res.status(400).json({ error: 'Invalid investment plan selected.' });
        return;
      }

      const { error } = await sb.rpc('purchase_investment', {
        p_user_id: req.userId!,
        p_plan_name: planName,
        p_cost: spec.cost,
        p_daily_return: spec.dailyReturn,
        p_duration_days: spec.durationDays,
      });

      if (error) {
        if (error.message.includes('INSUFFICIENT_BALANCE')) {
          res.status(400).json({ error: 'Insufficient wallet balance for this investment tier.' });
          return;
        }
        throw error;
      }

      res.status(201).json({ ok: true });
    } catch (err) {
      handleServerError(res, err, 'Unable to allocate investment plan.');
    }
  });

  app.post('/api/deposits', requireUserSession, async (req: AuthedUserRequest, res) => {
    try {
      const sb = getSupabase();
      const amount = Number(req.body?.amount);
      const refNum = typeof req.body?.referenceNumber === 'string' ? req.body.referenceNumber.trim() : '';
      const rawMethodSource =
        req.body?.paymentMethod ??
        req.body?.payment_method ??
        req.body?.depositType ??
        req.body?.deposit_type;
      const normalizedMethod =
        typeof rawMethodSource === 'string' ? rawMethodSource.trim().toLowerCase() : '';

      if (!Number.isFinite(amount) || amount < 50 || amount > 10_000_000) {
        res.status(400).json({ error: 'Deposit amount must be at least ₱50.' });
        return;
      }
      if (refNum.length < 4 || refNum.length > 64 || !REF_NUM_REGEX.test(refNum)) {
        res.status(400).json({ error: 'Reference number must be 4–64 letters, numbers, hyphens, or underscores.' });
        return;
      }
      if (normalizedMethod !== 'gcash' && normalizedMethod !== 'maya') {
        res.status(400).json({ error: 'Select GCash or Maya as the deposit payment method.' });
        return;
      }

      const { error } = await sb.from('deposits').insert({
        user_id: req.userId!,
        amount: Math.round(amount * 100) / 100,
        reference_number: refNum,
        payment_method: normalizedMethod,
        status: 'pending',
      });
      if (error) {
        if (isMissingColumnError(error, 'payment_method')) {
          res.status(500).json({
            error:
              'Database schema is missing deposits.payment_method. Run supabase/migrations/20261229_deposit_payment_method.sql in Supabase SQL Editor.',
          });
          return;
        }
        throw error;
      }

      res.status(201).json({ ok: true, paymentMethod: normalizedMethod });
    } catch (err) {
      handleServerError(res, err, 'Unable to submit deposit request.');
    }
  });

  app.put('/api/payout-account', requireUserSession, async (req: AuthedUserRequest, res) => {
    try {
      const sb = getSupabase();
      const method = req.body?.withdrawalMethod;
      const accountName = typeof req.body?.accountName === 'string' ? req.body.accountName.trim() : '';
      const accountNumber = typeof req.body?.accountNumber === 'string' ? req.body.accountNumber.trim() : '';

      if (method !== 'GCash' && method !== 'Maya') {
        res.status(400).json({ error: 'Select GCash or Maya as the payout method.' });
        return;
      }
      if (accountName.length < 2 || accountName.length > 120) {
        res.status(400).json({ error: 'Enter a valid account name.' });
        return;
      }
      if (accountNumber.length < 7 || accountNumber.length > 32 || !ACCOUNT_NUM_REGEX.test(accountNumber)) {
        res.status(400).json({ error: 'Enter a valid account number.' });
        return;
      }

      const { error } = await sb
        .from('users')
        .update({
          withdrawal_method: method,
          account_name: accountName,
          account_number: accountNumber,
        })
        .eq('id', req.userId!);
      if (error) throw error;

      res.json({ ok: true });
    } catch (err) {
      handleServerError(res, err, 'Unable to save payout account.');
    }
  });

  app.post('/api/withdrawals', requireUserSession, async (req: AuthedUserRequest, res) => {
    try {
      const sb = getSupabase();
      const rawAmount = Number(req.body?.amount);
      const method = req.body?.withdrawalMethod;
      const accountName = typeof req.body?.accountName === 'string' ? req.body.accountName.trim() : '';
      const accountNumber = typeof req.body?.accountNumber === 'string' ? req.body.accountNumber.trim() : '';

      // Strictly ignore any client-supplied fee or total values; recompute authoritatively on server + DB.
      if (!Number.isFinite(rawAmount) || rawAmount < WITHDRAWAL_MIN_AMOUNT || rawAmount > 10_000_000) {
        res.status(400).json({ error: 'Minimum withdrawal is ₱150.00.' });
        return;
      }
      if (method !== 'GCash' && method !== 'Maya') {
        res.status(400).json({ error: 'Select GCash or Maya.' });
        return;
      }
      if (accountName.length < 2 || accountName.length > 120) {
        res.status(400).json({ error: 'Enter a valid account name.' });
        return;
      }
      if (accountNumber.length < 7 || accountNumber.length > 32 || !ACCOUNT_NUM_REGEX.test(accountNumber)) {
        res.status(400).json({ error: 'Enter a valid account number.' });
        return;
      }

      const amount = Math.round(rawAmount * 100) / 100;
      const expectedFee = Math.round(amount * WITHDRAWAL_FEE_RATE * 100) / 100;
      const expectedTotal = Math.round((amount + expectedFee) * 100) / 100;

      const { data: rpcRows, error } = await sb.rpc('submit_withdrawal', {
        p_user_id: req.userId!,
        p_amount: amount,
        p_method: method,
        p_account_name: accountName,
        p_account_number: accountNumber,
      });
      if (error) {
        if (error.message.includes('MIN_WITHDRAWAL')) {
          res.status(400).json({ error: 'Minimum withdrawal is ₱150.00.' });
          return;
        }
        if (error.message.includes('USER_NOT_FOUND')) {
          res.status(404).json({ error: 'Account not found.' });
          return;
        }
        if (
          error.message.includes('INSUFFICIENT_BALANCE') ||
          error.code === '23514' ||
          error.message.includes('chk_users_balance_non_negative')
        ) {
          res.status(400).json({
            error: `Insufficient wallet balance. Withdrawing ₱${amount.toFixed(2)} requires at least ₱${expectedTotal.toFixed(2)} (includes ₱${expectedFee.toFixed(2)} 5% processing fee).`,
          });
          return;
        }
        throw error;
      }

      const row = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
      const finalAmount = Number(row?.amount ?? amount);
      const finalFee = Number(row?.fee_amount ?? expectedFee);
      const finalTotal = Number(row?.total_deducted ?? expectedTotal);

      res.status(201).json({
        ok: true,
        id: row?.withdrawal_id ? String(row.withdrawal_id) : undefined,
        amount: finalAmount,
        feeAmount: finalFee,
        totalDeducted: finalTotal,
      });
    } catch (err) {
      handleServerError(res, err, 'Unable to submit withdrawal request.');
    }
  });

  app.post('/api/coupons/redeem', requireUserSession, async (req: AuthedUserRequest, res) => {
    try {
      const sb = getSupabase();
      const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
      if (code.length < 4 || code.length > 32 || !REF_CODE_REGEX.test(code)) {
        res.status(400).json({ error: 'Enter a valid coupon code.' });
        return;
      }

      const { data: creditedAmount, error } = await sb.rpc('redeem_coupon', {
        p_user_id: req.userId!,
        p_code: code,
      });
      if (error) {
        if (error.message.includes('COUPON_NOT_FOUND')) {
          res.status(404).json({ error: 'Coupon code does not exist.' });
          return;
        }
        if (error.message.includes('COUPON_USED')) {
          res.status(409).json({ error: 'This coupon code has already been redeemed.' });
          return;
        }
        throw error;
      }

      res.json({ ok: true, amount: Number(creditedAmount ?? 0) });
    } catch (err) {
      handleServerError(res, err, 'Unable to redeem coupon.');
    }
  });

  app.get('/api/referrals', requireUserSession, async (req: AuthedUserRequest, res) => {
    try {
      const sb = getSupabase();
      const userId = req.userId!;
      const { data: me, error: meErr } = await sb
        .from('users')
        .select('referral_code')
        .eq('id', userId)
        .single();
      if (meErr) throw meErr;

      const myRefCode = String(me.referral_code);

      const chunk = <T,>(items: T[], size = 150): T[][] => {
        const out: T[][] = [];
        for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
        return out;
      };

      const fetchUsersBySponsorCodes = async (codes: string[]) => {
        const rows: Record<string, unknown>[] = [];
        for (const batch of chunk(codes)) {
          const { data, error } = await sb
            .from('users')
            .select('id, mobile_number, referral_code, referred_by, created_at')
            .in('referred_by', batch)
            .order('created_at', { ascending: false });
          if (error) throw error;
          if (data) rows.push(...data);
        }
        return rows;
      };

      const fetchFirstInvestmentsByUserIds = async (userIds: string[]) => {
        const firstMap = new Map<string, { cost: number; planName: string }>();
        for (const batch of chunk(userIds)) {
          const { data, error } = await sb
            .from('investments')
            .select('user_id, cost, plan_name, created_at')
            .in('user_id', batch)
            .order('created_at', { ascending: true });
          if (error) throw error;
          (data || []).forEach((inv) => {
            const uid = String(inv.user_id);
            if (!firstMap.has(uid)) {
              firstMap.set(uid, {
                cost: Number(inv.cost ?? 0),
                planName: String(inv.plan_name ?? ''),
              });
            }
          });
        }
        return firstMap;
      };

      // Traverse 3-level downline tree strictly server-side with cycle protection
      const visitedIds = new Set<string>([userId]);
      const levelRows: { row: Record<string, unknown>; level: 1 | 2 | 3 }[] = [];

      const l1Users = (await fetchUsersBySponsorCodes([myRefCode])).filter((u) => {
        const id = String(u.id);
        if (visitedIds.has(id)) return false;
        visitedIds.add(id);
        return true;
      });
      l1Users.forEach((row) => levelRows.push({ row, level: 1 }));

      const l1Codes = l1Users.map((u) => String(u.referral_code)).filter(Boolean);
      const l2Users =
        l1Codes.length > 0
          ? (await fetchUsersBySponsorCodes(l1Codes)).filter((u) => {
              const id = String(u.id);
              if (visitedIds.has(id)) return false;
              visitedIds.add(id);
              return true;
            })
          : [];
      l2Users.forEach((row) => levelRows.push({ row, level: 2 }));

      const l2Codes = l2Users.map((u) => String(u.referral_code)).filter(Boolean);
      const l3Users =
        l2Codes.length > 0
          ? (await fetchUsersBySponsorCodes(l2Codes)).filter((u) => {
              const id = String(u.id);
              if (visitedIds.has(id)) return false;
              visitedIds.add(id);
              return true;
            })
          : [];
      l3Users.forEach((row) => levelRows.push({ row, level: 3 }));

      const allDownlineIds = levelRows.map(({ row }) => String(row.id));
      const l1AndL2Ids = [...l1Users, ...l2Users].map((u) => String(u.id));

      // Calculate milestone plan volume strictly across Levels 1 & 2 (exclude Level 3)
      const fetchL1L2VolumeStats = async (ids: string[]) => {
        if (ids.length === 0) return { totalVolume: 0, payingDownlines: 0 };
        let sum = 0;
        const payingSet = new Set<string>();
        for (const batch of chunk(ids)) {
          const { data, error } = await sb
            .from('investments')
            .select('user_id, cost')
            .in('user_id', batch);
          if (error) throw error;
          (data || []).forEach((inv) => {
            const cost = Number(inv.cost ?? 0);
            if (Number.isFinite(cost) && cost > 0) {
              sum += cost;
              payingSet.add(String(inv.user_id));
            }
          });
        }
        return {
          totalVolume: Math.round(sum * 100) / 100,
          payingDownlines: payingSet.size,
        };
      };

      const [refRes, bonusRes, claimRes, l1L2Stats, firstPlanMap] = await Promise.all([
        sb
          .from('referral_codes')
          .select('code, user_id, referred_by, masked_mobile, created_at')
          .eq('referred_by', myRefCode)
          .order('created_at', { ascending: false })
          .limit(100),
        sb
          .from('referral_bonuses')
          .select('*')
          .eq('upline_user_id', userId)
          .order('created_at', { ascending: false })
          .limit(500),
        sb
          .from('milestone_claims')
          .select('*')
          .eq('user_id', userId)
          .order('milestone_threshold', { ascending: true }),
        fetchL1L2VolumeStats(l1AndL2Ids),
        allDownlineIds.length > 0
          ? fetchFirstInvestmentsByUserIds(allDownlineIds)
          : Promise.resolve(new Map<string, { cost: number; planName: string }>()),
      ]);

      if (refRes.error) throw refRes.error;
      if (bonusRes.error) throw bonusRes.error;
      if (claimRes.error) throw claimRes.error;

      const bonusRows = bonusRes.data || [];
      const maskedMap = new Map<string, string>();
      levelRows.forEach(({ row }) => {
        maskedMap.set(String(row.id), maskMobile(String(row.mobile_number ?? '')));
      });

      const missingMaskIds = Array.from(
        new Set(
          bonusRows
            .map((b) => String(b.downline_user_id))
            .filter((id) => !maskedMap.has(id))
        )
      );
      if (missingMaskIds.length > 0) {
        for (const batch of chunk(missingMaskIds)) {
          const { data: dlRows } = await sb
            .from('referral_codes')
            .select('user_id, masked_mobile')
            .in('user_id', batch);
          (dlRows || []).forEach((r) => {
            maskedMap.set(String(r.user_id), String(r.masked_mobile ?? ''));
          });
        }
      }

      // Map exact referral bonus earned per downline member from referral_bonuses
      const rewardByDownline = new Map<string, number>();
      bonusRows.forEach((b) => {
        const dlId = String(b.downline_user_id);
        const amt = Number(b.bonus_amount ?? 0);
        rewardByDownline.set(dlId, Math.round(((rewardByDownline.get(dlId) ?? 0) + amt) * 100) / 100);
      });

      const bonuses = bonusRows.map((b) =>
        mapReferralBonus(b, maskedMap.get(String(b.downline_user_id)))
      );

      const round2 = (n: number) => Math.round(n * 100) / 100;
      const l1BonusEarned = round2(
        bonuses.filter((b) => b.level === 1).reduce((s, b) => s + b.bonusAmount, 0)
      );
      const l2BonusEarned = round2(
        bonuses.filter((b) => b.level === 2).reduce((s, b) => s + b.bonusAmount, 0)
      );
      const l3BonusEarned = round2(
        bonuses.filter((b) => b.level === 3).reduce((s, b) => s + b.bonusAmount, 0)
      );
      const totalBonusEarned = round2(bonuses.reduce((sum, b) => sum + b.bonusAmount, 0));

      const RATE_BY_LEVEL: Record<1 | 2 | 3, number> = { 1: 25, 2: 2, 3: 1 };
      const downlineMembers = levelRows
        .map(({ row, level }) => {
          const id = String(row.id);
          const firstPlan = firstPlanMap.get(id);
          return {
            userId: id,
            referralCode: String(row.referral_code ?? ''),
            maskedMobile: maskMobile(String(row.mobile_number ?? '')),
            level,
            ratePercentage: RATE_BY_LEVEL[level],
            status: firstPlan ? ('paid' as const) : ('registered' as const),
            firstPlanAmount: firstPlan ? firstPlan.cost : null,
            firstPlanName: firstPlan ? firstPlan.planName : null,
            rewardEarned: rewardByDownline.get(id) ?? 0,
            joinedAt: row.created_at ? String(row.created_at) : null,
          };
        })
        .sort((a, b) => {
          if (a.level !== b.level) return a.level - b.level;
          const tA = a.joinedAt ? new Date(a.joinedAt).getTime() : 0;
          const tB = b.joinedAt ? new Date(b.joinedAt).getTime() : 0;
          return tB - tA;
        });

      const networkSummary = {
        totalDownlines: downlineMembers.length,
        l1Count: l1Users.length,
        l2Count: l2Users.length,
        l3Count: l3Users.length,
        l1BonusEarned,
        l2BonusEarned,
        l3BonusEarned,
        totalBonusEarned,
      };

      // Strictly Levels 1 & 2 for Downline Investment Milestones
      const teamVolume = {
        totalVolume: l1L2Stats.totalVolume,
        payingDownlines: l1L2Stats.payingDownlines,
        totalDownlines: l1Users.length + l2Users.length,
        l1Count: l1Users.length,
        l2Count: l2Users.length,
        l3Count: l3Users.length,
      };

      res.json({
        referrals: (refRes.data || []).map((r) => ({
          code: String(r.code),
          userId: String(r.user_id),
          referredBy: typeof r.referred_by === 'string' ? r.referred_by : null,
          maskedMobile: String(r.masked_mobile ?? ''),
          createdAt: r.created_at ? String(r.created_at) : null,
        })),
        downlineMembers,
        networkSummary,
        bonuses,
        totalBonusEarned,
        teamVolume,
        milestoneClaims: (claimRes.data || []).map(mapMilestoneClaim),
      });
    } catch (err) {
      handleServerError(
        res,
        err,
        'Unable to load referrals and milestones. Ensure the latest SQL migration has been run in Supabase.'
      );
    }
  });

  app.post('/api/milestones/claim', requireUserSession, async (req: AuthedUserRequest, res) => {
    try {
      const threshold = Number(req.body?.threshold);
      if (!Number.isFinite(threshold) || !VALID_MILESTONE_THRESHOLDS.has(threshold)) {
        res.status(400).json({ error: 'Invalid milestone threshold selected.' });
        return;
      }

      const sb = getSupabase();
      const userId = req.userId!;

      // Server-side defense-in-depth check: verify volume strictly from Levels 1 & 2 (exclude Level 3)
      const { data: me, error: meErr } = await sb
        .from('users')
        .select('referral_code')
        .eq('id', userId)
        .single();
      if (meErr) throw meErr;

      const myRefCode = String(me.referral_code);
      const chunkIds = <T,>(items: T[], size = 150): T[][] => {
        const out: T[][] = [];
        for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
        return out;
      };
      const visited = new Set<string>([userId]);
      const { data: l1Rows, error: l1Err } = await sb
        .from('users')
        .select('id, referral_code')
        .eq('referred_by', myRefCode);
      if (l1Err) throw l1Err;

      const l1 = (l1Rows || []).filter((u) => {
        const id = String(u.id);
        if (visited.has(id)) return false;
        visited.add(id);
        return true;
      });
      const l1Codes = l1.map((u) => String(u.referral_code)).filter(Boolean);
      const l2: Record<string, unknown>[] = [];
      for (const batch of chunkIds(l1Codes)) {
        const { data: l2Rows, error: l2Err } = await sb
          .from('users')
          .select('id, referral_code')
          .in('referred_by', batch);
        if (l2Err) throw l2Err;
        (l2Rows || []).forEach((u) => {
          const id = String(u.id);
          if (!visited.has(id)) {
            visited.add(id);
            l2.push(u);
          }
        });
      }

      const l1L2Ids = [...l1.map((u) => String(u.id)), ...l2.map((u) => String(u.id))];
      let l1L2Volume = 0;
      for (const batch of chunkIds(l1L2Ids)) {
        const { data: invRows, error: invErr } = await sb
          .from('investments')
          .select('cost')
          .in('user_id', batch);
        if (invErr) throw invErr;
        (invRows || []).forEach((inv) => {
          const cost = Number(inv.cost ?? 0);
          if (Number.isFinite(cost) && cost > 0) l1L2Volume += cost;
        });
      }
      l1L2Volume = Math.round(l1L2Volume * 100) / 100;

      if (l1L2Volume < threshold) {
        res.status(400).json({
          error: 'Your paying Level 1–2 downline plan volume has not reached this milestone yet.',
        });
        return;
      }

      const { data, error } = await sb.rpc('claim_milestone_reward', {
        p_user_id: userId,
        p_threshold: threshold,
      });

      if (error) {
        if (error.message.includes('INVALID_MILESTONE')) {
          res.status(400).json({ error: 'Invalid milestone threshold selected.' });
          return;
        }
        if (error.message.includes('ALREADY_CLAIMED')) {
          res.status(409).json({ error: 'You have already claimed this milestone reward.' });
          return;
        }
        if (error.message.includes('MILESTONE_NOT_REACHED')) {
          res.status(400).json({
            error: 'Your paying Level 1–2 downline plan volume has not reached this milestone yet.',
          });
          return;
        }
        throw error;
      }

      const row = Array.isArray(data) ? data[0] : data;
      res.status(201).json({
        ok: true,
        threshold,
        rewardAmount: Number(row?.reward_amount ?? 0),
        downlineVolume: l1L2Volume,
      });
    } catch (err) {
      handleServerError(res, err, 'Unable to claim milestone reward.');
    }
  });

  app.post('/api/roulette/spin', requireUserSession, async (req: AuthedUserRequest, res) => {
    try {
      const sb = getSupabase();
      const rawBet = Number(req.body?.betAmount);
      if (!Number.isFinite(rawBet) || rawBet < 10 || rawBet > 50000) {
        res.status(400).json({ error: 'Bet amount must be between ₱10 and ₱50,000.' });
        return;
      }

      const { data: userRow, error: userErr } = await sb
        .from('users')
        .select('mobile_number, balance')
        .eq('id', req.userId!)
        .single();
      if (userErr) throw userErr;

      const betAmount = Math.round(rawBet * 100) / 100;
      if (Number(userRow.balance ?? 0) < betAmount) {
        res.status(400).json({ error: 'Insufficient wallet balance for this spin.' });
        return;
      }

      const totalWeight = ROULETTE_SEGMENTS.reduce((sum, s) => sum + s.weight, 0);
      const roll = crypto.randomInt(totalWeight);
      let cursor = 0;
      let selectedIndex = 0;
      for (let i = 0; i < ROULETTE_SEGMENTS.length; i++) {
        cursor += ROULETTE_SEGMENTS[i].weight;
        if (roll < cursor) {
          selectedIndex = i;
          break;
        }
      }
      const segment = ROULETTE_SEGMENTS[selectedIndex];
      const payout = Math.round(betAmount * segment.multiplier * 100) / 100;
      const playerProfit = Math.round((payout - betAmount) * 100) / 100;
      const houseProfit = Math.round((betAmount - payout) * 100) / 100;

      const { error: spinErr } = await sb.rpc('record_roulette_spin', {
        p_user_id: req.userId!,
        p_mobile: String(userRow.mobile_number ?? ''),
        p_bet: betAmount,
        p_outcome: segment.label,
        p_multiplier: segment.multiplier,
        p_payout: payout,
        p_player_profit: playerProfit,
        p_house_profit: houseProfit,
      });
      if (spinErr) {
        if (spinErr.message.includes('INSUFFICIENT_BALANCE')) {
          res.status(400).json({ error: 'Insufficient wallet balance for this spin.' });
          return;
        }
        throw spinErr;
      }

      res.json({
        segmentIndex: selectedIndex,
        outcome: segment.label,
        multiplier: segment.multiplier,
        betAmount,
        payout,
        playerProfit,
        houseProfit,
      });
    } catch (err) {
      handleServerError(res, err, 'Unable to execute roulette spin.');
    }
  });

  // ---------- Hidden Operator Admin Routes (/admin2026, isolated cookie) ----------

  app.post('/api/admin/login', (req, res) => {
    if (!verifyCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const creds = getAdminCredentials();
    const valid =
      safeEqualString(username, creds.username) && safeEqualString(password, creds.password);

    if (!valid) {
      res.status(401).json({ error: 'Invalid administrator credentials.' });
      return;
    }

    const token = signToken(username, 'admin', ADMIN_SESSION_MAX_AGE_SEC * 1000);
    setCookieHeader(res, ADMIN_COOKIE_NAME, token, ADMIN_SESSION_MAX_AGE_SEC);
    res.json({ authenticated: true, username });
  });

  app.get('/api/admin/session', (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[ADMIN_COOKIE_NAME] || '';
    const verified = verifyToken(token, 'admin');
    if (!verified) {
      res.status(401).json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true, username: verified.sub });
  });

  app.post('/api/admin/logout', (req, res) => {
    if (!verifyCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies[ADMIN_COOKIE_NAME];
    if (token) revokedTokens.add(token);
    setCookieHeader(res, ADMIN_COOKIE_NAME, '', 0);
    res.json({ ok: true });
  });

  app.get('/api/admin/overview', requireAdminSession, async (_req, res) => {
    try {
      const sb = getSupabase();
      const [depRes, wdRes, coupRes, logRes, usrRes, cfgRes, refBonusRes, milestoneRes] =
        await Promise.all([
          sb.from('deposits').select('*').order('created_at', { ascending: false }).limit(200),
          sb.from('withdrawals').select('*').order('created_at', { ascending: false }).limit(200),
          sb.from('coupons').select('*').order('created_at', { ascending: false }).limit(200),
          sb.from('roulette_logs').select('*').order('created_at', { ascending: false }).limit(200),
          sb
            .from('users')
            .select(
              'id, mobile_number, balance, referral_code, referred_by, withdrawal_method, account_name, account_number, created_at'
            )
            .order('created_at', { ascending: false })
            .limit(200),
          fetchAppConfigRow(sb),
          sb
            .from('referral_bonuses')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(200),
          sb
            .from('milestone_claims')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(200),
        ]);

      if (depRes.error) throw depRes.error;
      if (wdRes.error) throw wdRes.error;
      if (coupRes.error) throw coupRes.error;
      if (logRes.error) throw logRes.error;
      if (usrRes.error) throw usrRes.error;
      if (refBonusRes.error) throw refBonusRes.error;
      if (milestoneRes.error) throw milestoneRes.error;

      res.json({
        deposits: (depRes.data || []).map(mapDeposit),
        withdrawals: (wdRes.data || []).map(mapWithdrawal),
        coupons: (coupRes.data || []).map(mapCoupon),
        rouletteLogs: (logRes.data || []).map(mapRouletteLog),
        users: (usrRes.data || []).map(mapUser),
        referralBonuses: (refBonusRes.data || []).map((r) => mapReferralBonus(r)),
        milestoneClaims: (milestoneRes.data || []).map(mapMilestoneClaim),
        config: mapConfig(cfgRes),
      });
    } catch (err) {
      handleServerError(res, err, 'Unable to load admin queues from Supabase.');
    }
  });

  app.post('/api/admin/deposits/:id/approve', requireAdminSession, async (req, res) => {
    const id = req.params.id;
    if (!UUID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid deposit ID.' });
      return;
    }
    try {
      const sb = getSupabase();
      const { error } = await sb.rpc('admin_approve_deposit', { p_deposit_id: id });
      if (error) {
        if (error.message.includes('NOT_FOUND')) res.status(404).json({ error: 'Deposit not found.' });
        else if (error.message.includes('NOT_PENDING')) res.status(409).json({ error: 'Deposit is no longer pending.' });
        else throw error;
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      handleServerError(res, err, 'Unable to approve deposit.');
    }
  });

  app.post('/api/admin/deposits/:id/reject', requireAdminSession, async (req, res) => {
    const id = req.params.id;
    if (!UUID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid deposit ID.' });
      return;
    }
    try {
      const sb = getSupabase();
      const { error } = await sb.rpc('admin_reject_deposit', { p_deposit_id: id });
      if (error) {
        if (error.message.includes('NOT_FOUND')) res.status(404).json({ error: 'Deposit not found.' });
        else if (error.message.includes('NOT_PENDING')) res.status(409).json({ error: 'Deposit is no longer pending.' });
        else throw error;
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      handleServerError(res, err, 'Unable to reject deposit.');
    }
  });

  app.post('/api/admin/withdrawals/:id/approve', requireAdminSession, async (req, res) => {
    const id = req.params.id;
    if (!UUID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid withdrawal ID.' });
      return;
    }
    try {
      const sb = getSupabase();
      const { error } = await sb.rpc('admin_approve_withdrawal', { p_withdrawal_id: id });
      if (error) {
        if (error.message.includes('NOT_FOUND')) res.status(404).json({ error: 'Withdrawal not found.' });
        else if (error.message.includes('NOT_PENDING')) res.status(409).json({ error: 'Withdrawal is no longer pending.' });
        else throw error;
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      handleServerError(res, err, 'Unable to approve withdrawal.');
    }
  });

  app.post('/api/admin/withdrawals/:id/reject', requireAdminSession, async (req, res) => {
    const id = req.params.id;
    if (!UUID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid withdrawal ID.' });
      return;
    }
    try {
      const sb = getSupabase();
      const { error } = await sb.rpc('admin_reject_withdrawal', { p_withdrawal_id: id });
      if (error) {
        if (error.message.includes('NOT_FOUND')) res.status(404).json({ error: 'Withdrawal not found.' });
        else if (error.message.includes('NOT_PENDING')) res.status(409).json({ error: 'Only pending withdrawals can be rejected and refunded.' });
        else throw error;
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      handleServerError(res, err, 'Unable to reject withdrawal.');
    }
  });

  app.post('/api/admin/withdrawals/:id/paid', requireAdminSession, async (req, res) => {
    const id = req.params.id;
    if (!UUID_REGEX.test(id)) {
      res.status(400).json({ error: 'Invalid withdrawal ID.' });
      return;
    }
    try {
      const sb = getSupabase();
      const { error } = await sb.rpc('admin_mark_withdrawal_paid', { p_withdrawal_id: id });
      if (error) {
        if (error.message.includes('NOT_FOUND')) res.status(404).json({ error: 'Withdrawal not found.' });
        else if (error.message.includes('NOT_APPROVED')) res.status(409).json({ error: 'Only approved withdrawals can be marked as paid.' });
        else throw error;
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      handleServerError(res, err, 'Unable to mark withdrawal as paid.');
    }
  });

  app.post('/api/admin/coupons', requireAdminSession, async (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim().toUpperCase() : '';
    const amount = Number(req.body?.amount);
    if (code.length < 4 || code.length > 32 || !REF_CODE_REGEX.test(code)) {
      res.status(400).json({ error: 'Coupon code must be 4–32 uppercase alphanumeric characters.' });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) {
      res.status(400).json({ error: 'Coupon amount must be between ₱1 and ₱100,000.' });
      return;
    }
    try {
      const sb = getSupabase();
      const { error } = await sb.from('coupons').insert({
        code,
        amount: Math.round(amount * 100) / 100,
        is_used: false,
        used_by: null,
        used_at: null,
      });
      if (error) {
        if (error.code === '23505') {
          res.status(409).json({ error: 'A coupon with that code already exists.' });
          return;
        }
        throw error;
      }
      res.status(201).json({ ok: true, code });
    } catch (err) {
      handleServerError(res, err, 'Unable to create coupon.');
    }
  });

  app.delete('/api/admin/coupons/:code', requireAdminSession, async (req, res) => {
    const code = req.params.code.trim().toUpperCase();
    if (!REF_CODE_REGEX.test(code) || code.length < 4 || code.length > 32) {
      res.status(400).json({ error: 'Invalid coupon code.' });
      return;
    }
    try {
      const sb = getSupabase();
      const { error } = await sb.from('coupons').delete().eq('code', code);
      if (error) throw error;
      res.json({ ok: true });
    } catch (err) {
      handleServerError(res, err, 'Unable to delete coupon.');
    }
  });

  app.delete(
    '/api/admin/users/:id',
    requireAdminSession,
    async (req: AuthedAdminRequest, res) => {
      const id = String(req.params.id || '').trim();
      if (!USER_ID_REGEX.test(id)) {
        res.status(400).json({ error: 'Invalid user ID format.' });
        return;
      }

      const adminCreds = getAdminCredentials();
      const sessionAdmin = (req.adminUsername || '').trim().toLowerCase();
      const envAdmin = adminCreds.username.trim().toLowerCase();
      if (id.toLowerCase() === sessionAdmin || id.toLowerCase() === envAdmin) {
        res.status(403).json({ error: 'Cannot delete an administrator account.' });
        return;
      }

      try {
        const sb = getSupabase();

        // Confirm target user exists before running atomic deletion
        const { data: targetUser, error: findErr } = await sb
          .from('users')
          .select('id, mobile_number, referral_code')
          .eq('id', id)
          .maybeSingle();

        if (findErr) {
          res.status(500).json({ error: `Failed to look up user: ${findErr.message}` });
          return;
        }
        if (!targetUser) {
          res.status(404).json({ error: 'User account not found.' });
          return;
        }

        const targetMobile = String(targetUser.mobile_number ?? '').trim().toLowerCase();
        if (targetMobile && (targetMobile === sessionAdmin || targetMobile === envAdmin)) {
          res.status(403).json({ error: 'Cannot delete the active administrator account.' });
          return;
        }

        // AlphaXInvest authenticates investors strictly against public.users (not Supabase auth.users).
        // Execute atomic deletion RPC: preserves downlines (sets referred_by = NULL),
        // clears coupons.used_by, removes owned records, and deletes the public.users row.
        const { data: rpcRows, error: rpcErr } = await sb.rpc('admin_delete_user', {
          p_user_id: id,
        });

        if (rpcErr) {
          if (rpcErr.message.includes('USER_NOT_FOUND')) {
            res.status(404).json({ error: 'User account not found.' });
            return;
          }
          if (rpcErr.code === 'PGRST202' || rpcErr.message.includes('admin_delete_user')) {
            res.status(500).json({
              error:
                'Database RPC admin_delete_user is missing. Run supabase/migrations/20261229_admin_delete_user.sql in Supabase SQL Editor.',
            });
            return;
          }
          if (rpcErr.code === '23503') {
            res.status(409).json({
              error: `Foreign key constraint blocked deletion: ${rpcErr.message}`,
            });
            return;
          }
          res.status(500).json({ error: `Database error deleting user: ${rpcErr.message}` });
          return;
        }

        const row = Array.isArray(rpcRows) ? rpcRows[0] : rpcRows;
        res.json({
          ok: true,
          deletedUserId: String(row?.deleted_user_id ?? id),
          deletedMobile: String(row?.deleted_mobile ?? targetUser.mobile_number ?? ''),
          clearedDownlines: Number(row?.cleared_downlines ?? 0),
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to delete user account.';
        handleServerError(res, err, msg);
      }
    }
  );

  app.patch('/api/admin/config', requireAdminSession, async (req, res) => {
    try {
      const sb = getSupabase();
      const field = typeof req.body?.field === 'string' ? req.body.field : '';
      const value = typeof req.body?.value === 'string' ? req.body.value.trim() : '';

      if (value) {
        let isValidHttps = false;
        try {
          isValidHttps = new URL(value).protocol === 'https:';
        } catch {
          isValidHttps = false;
        }
        if (!isValidHttps) {
          res.status(400).json({ error: 'URL must be a valid https:// address.' });
          return;
        }
      }

      const columnMap: Record<string, string> = {
        gcashQrUrl: 'gcash_qr_url',
        gcash_qr_url: 'gcash_qr_url',
        mayaQrUrl: 'maya_qr_url',
        maya_qr_url: 'maya_qr_url',
        activeDepositQrUrl: 'active_deposit_qr_url',
        communityQrUrl: 'community_qr_url',
        communityChatLink: 'community_chat_link',
      };
      const column = columnMap[field];
      if (!column) {
        res.status(400).json({ error: 'Invalid configuration field.' });
        return;
      }

      const { data, error } = await sb
        .from('app_config')
        .update({ [column]: value, updated_at: new Date().toISOString() })
        .eq('id', 'appConfig')
        .select(CONFIG_SELECT_FIELDS)
        .single();
      if (error) {
        if (isMissingColumnError(error)) {
          res.status(500).json({
            error:
              'Database columns gcash_qr_url / maya_qr_url are missing. Run supabase/migrations/20261229_dual_deposit_qr.sql in Supabase SQL Editor.',
          });
          return;
        }
        throw error;
      }

      res.json({ ok: true, config: mapConfig(data as Record<string, unknown>) });
    } catch (err) {
      handleServerError(res, err, 'Unable to update configuration.');
    }
  });

  app.post(
    '/api/admin/upload-qr',
    requireAdminSession,
    upload.single('file'),
    async (req, res) => {
      try {
        const sb = getSupabase();
        const rawKind = typeof req.body?.kind === 'string' ? req.body.kind.trim().toLowerCase() : '';
        const kindMap: Record<string, { prefix: string; column: string }> = {
          gcash: { prefix: 'gcash', column: 'gcash_qr_url' },
          deposit: { prefix: 'gcash', column: 'gcash_qr_url' },
          maya: { prefix: 'maya', column: 'maya_qr_url' },
          community: { prefix: 'community', column: 'community_qr_url' },
        };
        const target = kindMap[rawKind];
        if (!target) {
          res.status(400).json({ error: 'Specify gcash, maya, or community QR type.' });
          return;
        }
        const file = req.file;
        if (!file) {
          res.status(400).json({ error: 'Select an image file to upload.' });
          return;
        }
        const allowedMimes: Record<string, string> = {
          'image/png': 'png',
          'image/jpeg': 'jpg',
          'image/webp': 'webp',
          'image/gif': 'gif',
        };
        const mappedExt = allowedMimes[file.mimetype.toLowerCase()];
        if (!mappedExt) {
          res.status(400).json({ error: 'Only PNG, JPG, WEBP, or GIF images are allowed.' });
          return;
        }

        const safeExt =
          mappedExt ||
          path.extname(file.originalname).replace(/[^a-zA-Z0-9]/g, '').toLowerCase() ||
          'png';
        const objectPath = `${target.prefix}-${Date.now()}.${safeExt}`;

        const { error: uploadErr } = await sb.storage
          .from('admin-qr')
          .upload(objectPath, file.buffer, {
            contentType: file.mimetype,
            upsert: false,
          });
        if (uploadErr) throw uploadErr;

        const { data: pubData } = sb.storage.from('admin-qr').getPublicUrl(objectPath);
        const publicUrl = pubData.publicUrl;

        const { data: cfgData, error: cfgErr } = await sb
          .from('app_config')
          .update({ [target.column]: publicUrl, updated_at: new Date().toISOString() })
          .eq('id', 'appConfig')
          .select(CONFIG_SELECT_FIELDS)
          .single();
        if (cfgErr) {
          if (isMissingColumnError(cfgErr)) {
            res.status(500).json({
              error:
                'Database columns gcash_qr_url / maya_qr_url are missing. Run supabase/migrations/20261229_dual_deposit_qr.sql in Supabase SQL Editor.',
            });
            return;
          }
          throw cfgErr;
        }

        res.json({ ok: true, url: publicUrl, config: mapConfig(cfgData as Record<string, unknown>) });
      } catch (err) {
        handleServerError(res, err, 'Storage upload failed. Ensure the admin-qr bucket exists in Supabase.');
      }
    }
  );

  return app;
}
