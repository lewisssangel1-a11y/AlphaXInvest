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

export const REFERRAL_SIGNUP_BONUS = 30;

export interface ReferralBonusLevel {
  level: 1 | 2 | 3;
  label: string;
  percentage: number;
  description: string;
}

export const REFERRAL_BONUS_RATES: ReferralBonusLevel[] = [
  { level: 1, label: 'Level 1', percentage: 25, description: 'Direct invite' },
  { level: 2, label: 'Level 2', percentage: 2, description: 'Inviter of Level 1' },
  { level: 3, label: 'Level 3', percentage: 1, description: 'Inviter of Level 2' },
];

export interface MilestoneTier {
  threshold: number;
  reward: number;
}

export const MILESTONE_TIERS: MilestoneTier[] = [
  { threshold: 3000, reward: 100 },
  { threshold: 6000, reward: 200 },
  { threshold: 10000, reward: 500 },
  { threshold: 15000, reward: 700 },
  { threshold: 30000, reward: 1000 },
  { threshold: 50000, reward: 3000 },
  { threshold: 100000, reward: 6000 },
];

export const MOBILE_REGEX = /^[0-9+]+$/;
export const REF_CODE_REGEX = /^[A-Z0-9_-]+$/;
export const REF_NUM_REGEX = /^[a-zA-Z0-9_-]+$/;
export const ACCOUNT_NUM_REGEX = /^[0-9+ -]+$/;

export type DepositMethod = 'gcash' | 'maya';

export function formatDepositMethodLabel(method: DepositMethod | null | undefined): string {
  if (method === 'gcash') return 'GCash';
  if (method === 'maya') return 'Maya';
  return 'N/A';
}

export const DepositSchema = z.object({
  amount: z.number().min(50, 'Minimum deposit is ₱50.').max(10_000_000),
  referenceNumber: z
    .string()
    .trim()
    .min(4, 'Reference number must be at least 4 characters.')
    .max(64, 'Reference number must be at most 64 characters.')
    .regex(REF_NUM_REGEX, 'Use letters, numbers, hyphens, or underscores only.'),
  paymentMethod: z.enum(['gcash', 'maya'], {
    message: 'Select GCash or Maya before submitting your deposit.',
  }),
});

export const WITHDRAWAL_MIN_AMOUNT = 150;
export const WITHDRAWAL_FEE_RATE = 0.05;

export interface WithdrawalBreakdown {
  amount: number;
  feeAmount: number;
  totalDeducted: number;
}

export function calculateWithdrawalBreakdown(rawAmount: number): WithdrawalBreakdown {
  const safe = Number.isFinite(rawAmount) && rawAmount > 0 ? Math.round(rawAmount * 100) / 100 : 0;
  const feeAmount = Math.round(safe * WITHDRAWAL_FEE_RATE * 100) / 100;
  const totalDeducted = Math.round((safe + feeAmount) * 100) / 100;
  return { amount: safe, feeAmount, totalDeducted };
}

export const WithdrawalSchema = z.object({
  amount: z
    .number()
    .min(WITHDRAWAL_MIN_AMOUNT, 'Minimum withdrawal is ₱150.00.')
    .max(10_000_000),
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
  if (cleaned.startsWith('+639') && cleaned.length === 13) return '0' + cleaned.slice(3);
  if (cleaned.startsWith('639') && cleaned.length === 12) return '0' + cleaned.slice(2);
  return cleaned;
}

export function isValidMobile(mobile: string): boolean {
  return mobile.length >= 10 && mobile.length <= 15 && MOBILE_REGEX.test(mobile);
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

export function formatShortDate(val: unknown): string {
  if (!val) return '—';
  const d = val instanceof Date ? val : new Date(String(val));
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
