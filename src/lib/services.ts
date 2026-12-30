import {
  CouponCodeSchema,
  DepositMethod,
  DepositSchema,
  InvestmentTier,
  isValidMobile,
  normalizeMobile,
  PayoutAccountSchema,
  REF_CODE_REGEX,
  WithdrawalSchema,
} from './constants';

export interface UserProfile {
  id: string;
  mobileNumber: string;
  balance: number;
  referralCode: string;
  referredBy: string | null;
  withdrawalMethod: 'GCash' | 'Maya' | null;
  accountName: string | null;
  accountNumber: string | null;
  createdAt: string | null;
}

export interface InvestmentRecord {
  id: string;
  userId: string;
  planName: string;
  cost: number;
  dailyReturn: number;
  daysRemaining: number;
  daysCollectedCount: number;
  lastCollectedAt: string | null;
  createdAt: string | null;
}

export interface DepositRecord {
  id: string;
  userId: string;
  amount: number;
  referenceNumber: string;
  paymentMethod: DepositMethod | null;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string | null;
}

export interface WithdrawalRecord {
  id: string;
  userId: string;
  amount: number;
  feeAmount: number;
  totalDeducted: number;
  withdrawalMethod: 'GCash' | 'Maya';
  accountName: string;
  accountNumber: string;
  status: 'pending' | 'approved' | 'rejected' | 'paid';
  createdAt: string | null;
}

export interface CouponRecord {
  code: string;
  amount: number;
  isUsed: boolean;
  usedBy: string | null;
  usedAt: string | null;
  createdAt: string | null;
}

export interface AppConfig {
  activeDepositQrUrl: string;
  gcashQrUrl: string;
  mayaQrUrl: string;
  communityChatLink: string;
  communityQrUrl: string;
}

export interface ReferralEntry {
  code: string;
  userId: string;
  referredBy: string | null;
  maskedMobile: string;
  createdAt: string | null;
}

export interface RouletteLogRecord {
  id: string;
  userId: string;
  mobileNumber: string;
  betAmount: number;
  outcome: string;
  multiplier: number;
  payout: number;
  playerProfit: number;
  houseProfit: number;
  createdAt: string | null;
}

export interface SettlementSummary {
  cyclesSettled: number;
  amountCredited: number;
}

export interface PortfolioPayload {
  profile: UserProfile;
  investments: InvestmentRecord[];
  deposits: DepositRecord[];
  withdrawals: WithdrawalRecord[];
  rouletteLogs: RouletteLogRecord[];
  config: AppConfig;
  settlement: SettlementSummary;
}

export interface ReferralBonusRecord {
  id: string;
  uplineUserId: string;
  downlineUserId: string;
  downlineMaskedMobile?: string;
  investmentId: string;
  level: 1 | 2 | 3;
  planCost: number;
  percentage: number;
  bonusAmount: number;
  createdAt: string | null;
}

export interface MilestoneClaimRecord {
  id: string;
  userId: string;
  milestoneThreshold: number;
  rewardAmount: number;
  downlineVolumeAtClaim: number;
  createdAt: string | null;
}

export interface TeamVolumeSummary {
  totalVolume: number;
  payingDownlines: number;
  totalDownlines: number;
  l1Count: number;
  l2Count: number;
  l3Count: number;
}

export interface DownlineMemberRecord {
  userId: string;
  referralCode: string;
  maskedMobile: string;
  level: 1 | 2 | 3;
  ratePercentage: number;
  status: 'paid' | 'registered';
  firstPlanAmount: number | null;
  firstPlanName: string | null;
  rewardEarned: number;
  joinedAt: string | null;
}

export interface NetworkSummary {
  totalDownlines: number;
  l1Count: number;
  l2Count: number;
  l3Count: number;
  l1BonusEarned: number;
  l2BonusEarned: number;
  l3BonusEarned: number;
  totalBonusEarned: number;
}

export interface TeamOverviewPayload {
  referrals: ReferralEntry[];
  downlineMembers: DownlineMemberRecord[];
  networkSummary: NetworkSummary;
  bonuses: ReferralBonusRecord[];
  totalBonusEarned: number;
  teamVolume: TeamVolumeSummary;
  milestoneClaims: MilestoneClaimRecord[];
}

export interface AdminOverviewPayload {
  deposits: DepositRecord[];
  withdrawals: WithdrawalRecord[];
  coupons: CouponRecord[];
  rouletteLogs: RouletteLogRecord[];
  users: UserProfile[];
  referralBonuses: ReferralBonusRecord[];
  milestoneClaims: MilestoneClaimRecord[];
  config: AppConfig;
}

async function apiJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      'X-Requested-With': 'XMLHttpRequest',
      ...(init.headers || {}),
    },
  });
  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await response.json().catch(() => ({})) : {};
  if (!response.ok) {
    if (!isJson) {
      throw new Error(
        `API endpoint returned HTTP ${response.status}. Verify /api routes and environment variables are deployed.`
      );
    }
    throw new Error((data as { error?: string }).error || `Request failed (HTTP ${response.status}).`);
  }
  if (!isJson) {
    throw new Error(
      'API endpoint did not return JSON. Verify /api routing is configured on your host.'
    );
  }
  return data as T;
}

// ---------- Investor Auth ----------

export async function registerWithMobile(params: {
  mobileNumber: string;
  password: string;
  referralCodeInput?: string;
}): Promise<UserProfile> {
  const mobile = normalizeMobile(params.mobileNumber);
  if (!isValidMobile(mobile)) {
    throw new Error('Enter a valid Philippine mobile number (10 to 15 digits).');
  }
  if (params.password.length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }
  const normalizedRef = (params.referralCodeInput || '').trim().toUpperCase();
  if (normalizedRef && (!REF_CODE_REGEX.test(normalizedRef) || normalizedRef.length < 4)) {
    throw new Error('Referral code format is invalid.');
  }

  const data = await apiJson<{ user: UserProfile }>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({
      mobileNumber: mobile,
      password: params.password,
      referralCode: normalizedRef || undefined,
    }),
  });
  return data.user;
}

export async function signInWithMobile(params: {
  mobileNumber: string;
  password: string;
}): Promise<UserProfile> {
  const mobile = normalizeMobile(params.mobileNumber);
  if (!isValidMobile(mobile)) {
    throw new Error('Enter a valid Philippine mobile number.');
  }
  if (!params.password) {
    throw new Error('Enter your password.');
  }
  const data = await apiJson<{ user: UserProfile }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ mobileNumber: mobile, password: params.password }),
  });
  return data.user;
}

export async function fetchCurrentUserSession(): Promise<UserProfile | null> {
  try {
    const data = await apiJson<{ authenticated: boolean; user?: UserProfile }>('/api/auth/session', {
      method: 'GET',
    });
    return data.authenticated && data.user ? data.user : null;
  } catch {
    return null;
  }
}

export async function signOutInvestor(): Promise<void> {
  await apiJson('/api/auth/logout', { method: 'POST' });
}

// ---------- Investor Portfolio & Workflows ----------

export async function fetchPortfolio(settle = false): Promise<PortfolioPayload> {
  return apiJson<PortfolioPayload>(`/api/portfolio${settle ? '?settle=1' : ''}`, {
    method: 'GET',
  });
}

export async function purchaseInvestment(tier: InvestmentTier): Promise<void> {
  await apiJson('/api/investments', {
    method: 'POST',
    body: JSON.stringify({ planName: tier.name }),
  });
}

export async function submitDeposit(
  rawAmount: number,
  rawReferenceNumber: string,
  rawPaymentMethod: DepositMethod | null
): Promise<void> {
  const parsed = DepositSchema.safeParse({
    amount: rawAmount,
    referenceNumber: rawReferenceNumber,
    paymentMethod: rawPaymentMethod,
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || 'Invalid deposit request.');
  }
  await apiJson('/api/deposits', {
    method: 'POST',
    body: JSON.stringify(parsed.data),
  });
}

export async function savePayoutAccount(payload: {
  withdrawalMethod: 'GCash' | 'Maya';
  accountName: string;
  accountNumber: string;
}): Promise<void> {
  const parsed = PayoutAccountSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || 'Invalid payout details.');
  }
  await apiJson('/api/payout-account', {
    method: 'PUT',
    body: JSON.stringify(parsed.data),
  });
}

export interface SubmitWithdrawalResult {
  amount: number;
  feeAmount: number;
  totalDeducted: number;
}

export async function submitWithdrawal(payload: {
  amount: number;
  withdrawalMethod: 'GCash' | 'Maya';
  accountName: string;
  accountNumber: string;
}): Promise<SubmitWithdrawalResult> {
  const parsed = WithdrawalSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || 'Invalid withdrawal request.');
  }
  const data = await apiJson<SubmitWithdrawalResult>('/api/withdrawals', {
    method: 'POST',
    body: JSON.stringify(parsed.data),
  });
  return {
    amount: Number(data.amount ?? parsed.data.amount),
    feeAmount: Number(data.feeAmount ?? 0),
    totalDeducted: Number(data.totalDeducted ?? parsed.data.amount),
  };
}

export async function redeemCoupon(rawCode: string): Promise<number> {
  const parsed = CouponCodeSchema.safeParse(rawCode);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || 'Invalid coupon code.');
  }
  const data = await apiJson<{ amount: number }>('/api/coupons/redeem', {
    method: 'POST',
    body: JSON.stringify({ code: parsed.data }),
  });
  return Number(data.amount ?? 0);
}

export async function fetchUserTeamOverview(): Promise<TeamOverviewPayload> {
  return apiJson<TeamOverviewPayload>('/api/referrals', { method: 'GET' });
}

export async function claimMilestoneReward(
  threshold: number
): Promise<{ rewardAmount: number; threshold: number; downlineVolume: number }> {
  return apiJson<{ rewardAmount: number; threshold: number; downlineVolume: number }>(
    '/api/milestones/claim',
    {
      method: 'POST',
      body: JSON.stringify({ threshold }),
    }
  );
}

export interface RouletteSpinResult {
  segmentIndex: number;
  outcome: string;
  multiplier: number;
  betAmount: number;
  payout: number;
  playerProfit: number;
  houseProfit: number;
}

export async function executeRouletteSpin(betAmount: number): Promise<RouletteSpinResult> {
  if (!Number.isFinite(betAmount) || betAmount < 10 || betAmount > 50000) {
    throw new Error('Bet amount must be between ₱10 and ₱50,000.');
  }
  return apiJson<RouletteSpinResult>('/api/roulette/spin', {
    method: 'POST',
    body: JSON.stringify({ betAmount }),
  });
}

// ---------- Admin Endpoints ----------

export async function fetchAdminOverview(): Promise<AdminOverviewPayload> {
  return apiJson<AdminOverviewPayload>('/api/admin/overview', { method: 'GET' });
}

export async function adminApproveDeposit(depositId: string): Promise<void> {
  await apiJson(`/api/admin/deposits/${encodeURIComponent(depositId)}/approve`, { method: 'POST' });
}

export async function adminRejectDeposit(depositId: string): Promise<void> {
  await apiJson(`/api/admin/deposits/${encodeURIComponent(depositId)}/reject`, { method: 'POST' });
}

export async function adminApproveWithdrawal(withdrawalId: string): Promise<void> {
  await apiJson(`/api/admin/withdrawals/${encodeURIComponent(withdrawalId)}/approve`, { method: 'POST' });
}

export async function adminRejectWithdrawal(withdrawalId: string): Promise<void> {
  await apiJson(`/api/admin/withdrawals/${encodeURIComponent(withdrawalId)}/reject`, { method: 'POST' });
}

export async function adminMarkWithdrawalPaid(withdrawalId: string): Promise<void> {
  await apiJson(`/api/admin/withdrawals/${encodeURIComponent(withdrawalId)}/paid`, { method: 'POST' });
}

export async function adminCreateCoupon(rawCode: string, amount: number): Promise<string> {
  const parsed = CouponCodeSchema.safeParse(rawCode);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || 'Invalid coupon code.');
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) {
    throw new Error('Coupon amount must be between ₱1 and ₱100,000.');
  }
  const data = await apiJson<{ code: string }>('/api/admin/coupons', {
    method: 'POST',
    body: JSON.stringify({ code: parsed.data, amount }),
  });
  return data.code;
}

export async function adminDeleteCoupon(code: string): Promise<void> {
  await apiJson(`/api/admin/coupons/${encodeURIComponent(code)}`, { method: 'DELETE' });
}

export interface DeleteUserResult {
  deletedUserId: string;
  deletedMobile: string;
  clearedDownlines: number;
}

export async function adminDeleteUser(userId: string): Promise<DeleteUserResult> {
  const data = await apiJson<DeleteUserResult>(
    `/api/admin/users/${encodeURIComponent(userId)}`,
    { method: 'DELETE' }
  );
  return {
    deletedUserId: String(data.deletedUserId ?? userId),
    deletedMobile: String(data.deletedMobile ?? ''),
    clearedDownlines: Number(data.clearedDownlines ?? 0),
  };
}

export async function adminUploadQrAsset(
  file: File,
  kind: 'gcash' | 'maya' | 'community'
): Promise<{ url: string; config: AppConfig }> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Only image files are allowed for QR uploads.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('QR image must be under 5 MB.');
  }
  const form = new FormData();
  form.append('kind', kind);
  form.append('file', file);
  return apiJson<{ url: string; config: AppConfig }>('/api/admin/upload-qr', {
    method: 'POST',
    body: form,
  });
}

export async function adminSaveConfigField(
  field: 'gcashQrUrl' | 'mayaQrUrl' | 'communityQrUrl' | 'communityChatLink',
  value: string
): Promise<AppConfig> {
  const trimmed = value.trim();
  if (trimmed && !trimmed.startsWith('https://')) {
    throw new Error('URL must start with https://');
  }
  const data = await apiJson<{ config: AppConfig }>('/api/admin/config', {
    method: 'PATCH',
    body: JSON.stringify({ field, value: trimmed }),
  });
  return data.config;
}

export async function adminSaveCommunityChatLink(link: string): Promise<AppConfig> {
  return adminSaveConfigField('communityChatLink', link);
}
