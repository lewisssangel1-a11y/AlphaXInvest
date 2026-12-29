import { z } from 'zod';

export type PlanName =
  | 'Spark 150'
  | 'Vertex 300'
  | 'Apex 600'
  | 'Zenith 1200'
  | 'Sovereign 2400'
  | 'Obsidian 4800';

export interface InvestmentTier {
  name: PlanName;
  cost: number;
  dailyReturn: number;
  durationDays: number;
  totalReturn: number;
  netProfit: number;
  tagline: string;
}

export const INVESTMENT_TIERS: InvestmentTier[] = [
  {
    name: 'Spark 150',
    cost: 150,
    dailyReturn: 25,
    durationDays: 28,
    totalReturn: 25 * 28,
    netProfit: 25 * 28 - 150,
    tagline: 'Entry allocation for new portfolios',
  },
  {
    name: 'Vertex 300',
    cost: 300,
    dailyReturn: 50,
    durationDays: 29,
    totalReturn: 50 * 29,
    netProfit: 50 * 29 - 300,
    tagline: 'Balanced daily cashflow tier',
  },
  {
    name: 'Apex 600',
    cost: 600,
    dailyReturn: 100,
    durationDays: 30,
    totalReturn: 100 * 30,
    netProfit: 100 * 30 - 600,
    tagline: 'Standard 30-day compounding seat',
  },
  {
    name: 'Zenith 1200',
    cost: 1200,
    dailyReturn: 200,
    durationDays: 31,
    totalReturn: 200 * 31,
    netProfit: 200 * 31 - 1200,
    tagline: 'Expanded yield horizon',
  },
  {
    name: 'Sovereign 2400',
    cost: 2400,
    dailyReturn: 400,
    durationDays: 32,
    totalReturn: 400 * 32,
    netProfit: 400 * 32 - 2400,
    tagline: 'High-conviction reserve mandate',
  },
  {
    name: 'Obsidian 4800',
    cost: 4800,
    dailyReturn: 800,
    durationDays: 33,
    totalReturn: 800 * 33,
    netProfit: 800 * 33 - 4800,
    tagline: 'Flagship private desk allocation',
  },
];

export const ROULETTE_DISPLAY_SEGMENTS = [
  { label: '0×', name: 'No Return', multiplier: 0, fill: '#F4EFE4', text: '#524C41' },
  { label: '0.5×', name: 'Half Return', multiplier: 0.5, fill: '#FFFFFF', text: '#1A1814' },
  { label: '1×', name: 'Break Even', multiplier: 1, fill: '#EFE7D2', text: '#1A1814' },
  { label: '1.5×', name: 'Gold Bonus', multiplier: 1.5, fill: '#FCFBF7', text: '#8C670D' },
  { label: '2×', name: 'Double Gold', multiplier: 2, fill: '#D9BC6B', text: '#1A1814' },
  { label: '3×', name: 'Sovereign Hit', multiplier: 3, fill: '#B68A1C', text: '#FFFFFF' },
  { label: '5×', name: 'Crown Jackpot', multiplier: 5, fill: '#1A1814', text: '#E7CB78' },
];

export const DAY_MS = 24 * 60 * 60 * 1000;
export const REFERRAL_SIGNUP_BONUS = 30;

// Blueprint-synchronized regex patterns and constraints
export const MOBILE_REGEX = /^[0-9+]+$/;
export const REF_CODE_REGEX = /^[A-Z0-9_-]+$/;
export const REF_NUM_REGEX = /^[a-zA-Z0-9_-]+$/;
export const ACCOUNT_NUM_REGEX = /^[0-9+ -]+$/;

export const DepositSchema = z.object({
  amount: z.number().min(50, 'Minimum deposit is ₱50.').max(10_000_000),
  referenceNumber: z
    .string()
    .trim()
    .min(4, 'Reference number must be at least 4 characters.')
    .max(64, 'Reference number must be at most 64 characters.')
    .regex(REF_NUM_REGEX, 'Use letters, numbers, hyphens, or underscores only.'),
});

export const WithdrawalSchema = z.object({
  amount: z.number().min(100, 'Minimum withdrawal is ₱100.').max(10_000_000),
  withdrawalMethod: z.enum(['GCash', 'Maya']),
  accountName: z.string().trim().min(2, 'Enter the recipient account name.').max(120),
  accountNumber: z
    .string()
    .trim()
    .min(7, 'Enter a valid account number.')
    .max(32)
    .regex(ACCOUNT_NUM_REGEX, 'Account number may only contain digits, +, spaces, or hyphens.'),
});

export const PayoutAccountSchema = z.object({
  withdrawalMethod: z.enum(['GCash', 'Maya']),
  accountName: z.string().trim().min(2, 'Enter the account name.').max(120),
  accountNumber: z
    .string()
    .trim()
    .min(7, 'Enter a valid account number.')
    .max(32)
    .regex(ACCOUNT_NUM_REGEX, 'Account number may only contain digits, +, spaces, or hyphens.'),
});

export const CouponCodeSchema = z
  .string()
  .trim()
  .transform((v) => v.toUpperCase())
  .pipe(
    z
      .string()
      .min(4, 'Coupon code must be at least 4 characters.')
      .max(32, 'Coupon code must be at most 32 characters.')
      .regex(REF_CODE_REGEX, 'Use uppercase letters, numbers, hyphens, or underscores.')
  );

export function formatPhp(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-PH', {
    style: 'currency',
    currency: 'PHP',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function normalizeMobile(input: string): string {
  const cleaned = input.replace(/[^0-9+]/g, '').trim();
  if (cleaned.startsWith('+639') && cleaned.length === 13) {
    return '0' + cleaned.slice(3);
  }
  if (cleaned.startsWith('639') && cleaned.length === 12) {
    return '0' + cleaned.slice(2);
  }
  return cleaned;
}

export function isValidMobile(mobile: string): boolean {
  return mobile.length >= 10 && mobile.length <= 15 && MOBILE_REGEX.test(mobile);
}

export function maskMobile(mobile: string): string {
  if (mobile.length < 7) return mobile;
  return `${mobile.slice(0, 4)}****${mobile.slice(-3)}`;
}

export function mobileToAuthEmail(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  return `${digits}@investors.alphaxinvest.ph`;
}

export function generateReferralCode(seed?: string): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  const rand = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  const prefix = seed ? seed.replace(/\D/g, '').slice(-2) : 'AX';
  return `AX${prefix}${rand}`.slice(0, 10).toUpperCase();
}

export function isSafeHttpUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export async function hashPasswordPbkdf2(password: string, existingSaltHex?: string): Promise<string> {
  const enc = new TextEncoder();
  const saltBytes = existingSaltHex
    ? new Uint8Array(existingSaltHex.match(/.{1,2}/g)!.map((byte) => parseInt(byte, 16)))
    : crypto.getRandomValues(new Uint8Array(16));
  const saltHex = Array.from(saltBytes, (b) => b.toString(16).padStart(2, '0')).join('');

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: 100_000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );

  const hashHex = Array.from(new Uint8Array(derivedBits), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');

  return `pbkdf2$${saltHex}$${hashHex}`;
}

export async function verifyPasswordPbkdf2(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  const computed = await hashPasswordPbkdf2(password, parts[1]);
  if (computed.length !== stored.length) return false;
  let diff = 0;
  for (let i = 0; i < computed.length; i++) {
    diff |= computed.charCodeAt(i) ^ stored.charCodeAt(i);
  }
  return diff === 0;
}

export function timestampToDate(val: unknown): Date | null {
  if (!val) return null;
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate();
  }
  if (val instanceof Date) return val;
  return null;
}

export function formatShortDate(val: unknown): string {
  const d = timestampToDate(val);
  if (!d) return '—';
  return d.toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
