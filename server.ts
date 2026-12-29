import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';
const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

const USER_COOKIE_NAME = 'alphax_session';
const USER_SESSION_MAX_AGE_SEC = 7 * 24 * 60 * 60;
const REFERRAL_SIGNUP_BONUS = 30;
const MOBILE_REGEX = /^[0-9+]+$/;
const REF_CODE_REGEX = /^[A-Z0-9_-]+$/;

// Initialize Firebase Firestore client SDK for server-side direct users-collection auth
const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8'));
const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);

interface AdminClaim {
  username: string;
  passwordSalt: string;
  passwordHash: string;
}

let claimedAdmin: AdminClaim | null = null;
const revokedTokens = new Set<string>();

function getEnvAdminCreds(): { username: string; password: string } | null {
  const username = (process.env.ADMIN_USERNAME || '').trim();
  const password = (process.env.ADMIN_PASSWORD || '').trim();
  if (username && password) {
    return { username, password };
  }
  return null;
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
  if (cleaned.startsWith('+639') && cleaned.length === 13) {
    return '0' + cleaned.slice(3);
  }
  if (cleaned.startsWith('639') && cleaned.length === 12) {
    return '0' + cleaned.slice(2);
  }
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

function setUserSessionCookie(res: express.Response, token: string) {
  res.setHeader(
    'Set-Cookie',
    `${USER_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=${USER_SESSION_MAX_AGE_SEC}`
  );
}

function clearUserSessionCookie(res: express.Response) {
  res.setHeader(
    'Set-Cookie',
    `${USER_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
  );
}

function sanitizeUserRecord(id: string, data: Record<string, unknown>) {
  const createdAt = data.createdAt as { toMillis?: () => number } | null | undefined;
  return {
    id,
    mobileNumber: String(data.mobileNumber ?? ''),
    balance: Number(data.balance ?? 0),
    referralCode: String(data.referralCode ?? ''),
    referredBy: typeof data.referredBy === 'string' && data.referredBy ? data.referredBy : null,
    withdrawalMethod:
      data.withdrawalMethod === 'GCash' || data.withdrawalMethod === 'Maya'
        ? data.withdrawalMethod
        : null,
    accountName: typeof data.accountName === 'string' ? data.accountName : null,
    accountNumber: typeof data.accountNumber === 'string' ? data.accountNumber : null,
    createdAtMs: createdAt && typeof createdAt.toMillis === 'function' ? createdAt.toMillis() : null,
  };
}

const ROULETTE_SEGMENTS = [
  { label: 'No Return', multiplier: 0, weight: 4200 },
  { label: 'Half Return', multiplier: 0.5, weight: 2400 },
  { label: 'Break Even', multiplier: 1, weight: 1600 },
  { label: 'Gold Bonus', multiplier: 1.5, weight: 1000 },
  { label: 'Double Gold', multiplier: 2, weight: 500 },
  { label: 'Sovereign Hit', multiplier: 3, weight: 200 },
  { label: 'Crown Jackpot', multiplier: 5, weight: 100 },
];

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // ---------- Investor Authentication (Direct Firestore `users` Collection + Session Cookie) ----------

  app.post('/api/auth/signup', async (req, res) => {
    if (!verifyCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    try {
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
      if (normalizedRef && (!REF_CODE_REGEX.test(normalizedRef) || normalizedRef.length < 4 || normalizedRef.length > 24)) {
        res.status(400).json({ error: 'Referral code format is invalid.' });
        return;
      }

      // Check duplicate mobileNumber in Firestore users collection
      const dupSnap = await getDocs(
        query(collection(db, 'users'), where('mobileNumber', '==', mobile), limit(1))
      );
      if (!dupSnap.empty) {
        res.status(409).json({ error: 'This mobile number is already registered. Please sign in instead.' });
        return;
      }

      const uid = `u_${crypto.randomBytes(12).toString('hex')}`;
      const myCode = generateReferralCode(mobile);
      const salt = crypto.randomBytes(16).toString('hex');
      const hash = await hashPasswordScrypt(password, salt);
      const storedPassword = `scrypt$${salt}$${hash}`;

      await runTransaction(db, async (tx) => {
        let validSponsor: string | null = null;
        if (normalizedRef) {
          const refSnap = await tx.get(doc(db, 'referral_codes', normalizedRef));
          if (!refSnap.exists()) {
            throw new Error('REF_NOT_FOUND');
          }
          validSponsor = normalizedRef;
        }

        const openingBalance = validSponsor ? REFERRAL_SIGNUP_BONUS : 0;

        tx.set(doc(db, 'users', uid), {
          mobileNumber: mobile,
          password: storedPassword,
          balance: openingBalance,
          referralCode: myCode,
          referredBy: validSponsor,
          withdrawalMethod: null,
          accountName: null,
          accountNumber: null,
          createdAt: serverTimestamp(),
        });

        tx.set(doc(db, 'referral_codes', myCode), {
          code: myCode,
          userId: uid,
          referredBy: validSponsor,
          maskedMobile: maskMobile(mobile),
          createdAt: serverTimestamp(),
        });
      });

      const createdSnap = await getDoc(doc(db, 'users', uid));
      const user = sanitizeUserRecord(uid, createdSnap.data() || {});
      const token = signToken(uid, 'user', USER_SESSION_MAX_AGE_SEC * 1000);
      setUserSessionCookie(res, token);
      res.status(201).json({ user });
    } catch (err) {
      if (err instanceof Error && err.message === 'REF_NOT_FOUND') {
        res.status(400).json({ error: 'Referral code was not found. Leave it blank or check the code.' });
        return;
      }
      console.error('Signup error:', err);
      res.status(500).json({ error: 'Unable to create account right now. Please try again.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    if (!verifyCsrf(req)) {
      res.status(403).json({ error: 'Invalid request origin.' });
      return;
    }

    try {
      const mobile = normalizeMobile(String(req.body?.mobileNumber ?? ''));
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!isValidMobile(mobile) || !password) {
        res.status(400).json({ error: 'Enter a valid mobile number and password.' });
        return;
      }

      const snap = await getDocs(
        query(collection(db, 'users'), where('mobileNumber', '==', mobile), limit(1))
      );
      if (snap.empty) {
        res.status(401).json({ error: 'Invalid mobile number or password.' });
        return;
      }

      const userDoc = snap.docs[0];
      const data = userDoc.data();
      const storedPassword = typeof data.password === 'string' ? data.password : '';
      const valid = await verifyStoredPassword(password, storedPassword);

      if (!valid) {
        res.status(401).json({ error: 'Invalid mobile number or password.' });
        return;
      }

      const user = sanitizeUserRecord(userDoc.id, data);
      const token = signToken(userDoc.id, 'user', USER_SESSION_MAX_AGE_SEC * 1000);
      setUserSessionCookie(res, token);
      res.json({ user });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Unable to sign in right now. Please try again.' });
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

      const userSnap = await getDoc(doc(db, 'users', verified.sub));
      if (!userSnap.exists()) {
        clearUserSessionCookie(res);
        res.status(401).json({ authenticated: false });
        return;
      }

      res.json({
        authenticated: true,
        user: sanitizeUserRecord(userSnap.id, userSnap.data()),
      });
    } catch (err) {
      console.error('Session check error:', err);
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
    clearUserSessionCookie(res);
    res.json({ ok: true });
  });

  // ---------- Hidden Operator Admin Auth (/admin2026) ----------

  app.get('/api/admin/status', (_req, res) => {
    const envCreds = getEnvAdminCreds();
    res.json({
      configuredViaEnv: Boolean(envCreds),
      needsSetup: !envCreds && !claimedAdmin,
    });
  });

  app.post('/api/admin/setup', async (req, res) => {
    try {
      if (getEnvAdminCreds()) {
        res.status(409).json({ error: 'Admin credentials are already configured.' });
        return;
      }
      if (claimedAdmin) {
        res.status(409).json({ error: 'Admin account has already been claimed.' });
        return;
      }
      const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (username.length < 4 || username.length > 64) {
        res.status(400).json({ error: 'Username must be between 4 and 64 characters.' });
        return;
      }
      if (password.length < 6 || password.length > 128) {
        res.status(400).json({ error: 'Password must be between 6 and 128 characters.' });
        return;
      }
      const salt = crypto.randomBytes(16).toString('hex');
      const passwordHash = await hashPasswordScrypt(password, salt);
      claimedAdmin = { username, passwordSalt: salt, passwordHash };
      const token = signToken(username, 'admin', 8 * 60 * 60 * 1000);
      res.status(201).json({ token, username });
    } catch {
      res.status(500).json({ error: 'Unable to complete setup.' });
    }
  });

  app.post('/api/admin/login', async (req, res) => {
    try {
      const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!username || !password) {
        res.status(400).json({ error: 'Username and password are required.' });
        return;
      }

      const envCreds = getEnvAdminCreds();
      let valid = false;

      if (envCreds) {
        valid = safeEqualString(username, envCreds.username) && safeEqualString(password, envCreds.password);
      } else if (claimedAdmin) {
        const derived = await hashPasswordScrypt(password, claimedAdmin.passwordSalt);
        valid =
          safeEqualString(username, claimedAdmin.username) &&
          safeEqualString(derived, claimedAdmin.passwordHash);
      } else {
        res.status(412).json({ error: 'Admin setup required.', needsSetup: true });
        return;
      }

      if (!valid) {
        res.status(401).json({ error: 'Invalid administrator credentials.' });
        return;
      }

      const token = signToken(username, 'admin', 8 * 60 * 60 * 1000);
      res.json({ token, username });
    } catch {
      res.status(500).json({ error: 'Authentication service error.' });
    }
  });

  app.get('/api/admin/session', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const verified = verifyToken(token, 'admin');
    if (!verified) {
      res.status(401).json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true, username: verified.sub });
  });

  app.post('/api/admin/logout', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (token) revokedTokens.add(token);
    res.json({ ok: true });
  });

  // ---------- Server-side Fair Roulette RNG ----------

  app.post('/api/roulette/spin', (req, res) => {
    const rawBet = Number(req.body?.betAmount);
    if (!Number.isFinite(rawBet) || rawBet < 10 || rawBet > 50000) {
      res.status(400).json({ error: 'Bet amount must be between ₱10 and ₱50,000.' });
      return;
    }
    const betAmount = Math.round(rawBet * 100) / 100;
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

    res.json({
      segmentIndex: selectedIndex,
      outcome: segment.label,
      multiplier: segment.multiplier,
      betAmount,
      payout,
      playerProfit,
      houseProfit,
    });
  });

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AlphaXInvest server running on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
