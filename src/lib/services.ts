import { signInWithPopup } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, db, googleProvider, handleFirestoreError, OperationType, storage } from './firebase';
import {
  CouponCodeSchema,
  DAY_MS,
  DepositSchema,
  InvestmentTier,
  isValidMobile,
  normalizeMobile,
  PayoutAccountSchema,
  REF_CODE_REGEX,
  timestampToDate,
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
  createdAt: Timestamp | null;
}

export interface InvestmentRecord {
  id: string;
  userId: string;
  planName: string;
  cost: number;
  dailyReturn: number;
  daysRemaining: number;
  daysCollectedCount: number;
  lastCollectedAt: Timestamp | null;
  createdAt: Timestamp | null;
}

export interface DepositRecord {
  id: string;
  userId: string;
  amount: number;
  referenceNumber: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: Timestamp | null;
}

export interface WithdrawalRecord {
  id: string;
  userId: string;
  amount: number;
  withdrawalMethod: 'GCash' | 'Maya';
  accountName: string;
  accountNumber: string;
  status: 'pending' | 'approved' | 'rejected' | 'paid';
  createdAt: Timestamp | null;
}

export interface CouponRecord {
  code: string;
  amount: number;
  isUsed: boolean;
  usedBy: string | null;
  usedAt: Timestamp | null;
  createdAt: Timestamp | null;
}

export interface AppConfig {
  activeDepositQrUrl: string;
  communityChatLink: string;
  communityQrUrl: string;
}

export interface ReferralEntry {
  code: string;
  userId: string;
  referredBy: string | null;
  maskedMobile: string;
  createdAt: Timestamp | null;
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
  createdAt: Timestamp | null;
}

export interface SettlementSummary {
  cyclesSettled: number;
  amountCredited: number;
}

export function mapUserDoc(id: string, data: Record<string, unknown>): UserProfile {
  let createdAt: Timestamp | null = null;
  if (data.createdAt && typeof (data.createdAt as Timestamp).toDate === 'function') {
    createdAt = data.createdAt as Timestamp;
  } else if (typeof data.createdAtMs === 'number') {
    createdAt = Timestamp.fromMillis(data.createdAtMs);
  }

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
    createdAt,
  };
}

export async function fetchAppConfig(): Promise<AppConfig> {
  const path = 'settings/appConfig';
  try {
    const snap = await getDoc(doc(db, 'settings', 'appConfig'));
    if (!snap.exists()) {
      return {
        activeDepositQrUrl: '',
        communityChatLink: '',
        communityQrUrl: '',
      };
    }
    const d = snap.data();
    return {
      activeDepositQrUrl: typeof d.activeDepositQrUrl === 'string' ? d.activeDepositQrUrl : '',
      communityChatLink: typeof d.communityChatLink === 'string' ? d.communityChatLink : '',
      communityQrUrl: typeof d.communityQrUrl === 'string' ? d.communityQrUrl : '',
    };
  } catch (error) {
    console.warn('AppConfig read notice:', path, error);
    return {
      activeDepositQrUrl: '',
      communityChatLink: '',
      communityQrUrl: '',
    };
  }
}

// ---------- Direct Firestore `users` Collection Authentication (No Firebase Auth) ----------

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

  const response = await fetch('/api/auth/signup', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify({
      mobileNumber: mobile,
      password: params.password,
      referralCode: normalizedRef || undefined,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.user) {
    throw new Error(data.error || 'Unable to create account. Please try again.');
  }

  return mapUserDoc(String(data.user.id), data.user);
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

  const response = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    },
    body: JSON.stringify({
      mobileNumber: mobile,
      password: params.password,
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.user) {
    throw new Error(data.error || 'Invalid mobile number or password.');
  }

  return mapUserDoc(String(data.user.id), data.user);
}

export async function fetchCurrentUserSession(): Promise<UserProfile | null> {
  try {
    const response = await fetch('/api/auth/session', {
      method: 'GET',
      credentials: 'include',
    });
    if (!response.ok) return null;
    const data = await response.json().catch(() => ({}));
    if (!data.authenticated || !data.user) return null;
    return mapUserDoc(String(data.user.id), data.user);
  } catch {
    return null;
  }
}

export async function signOutInvestor(): Promise<void> {
  await fetch('/api/auth/logout', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'X-Requested-With': 'XMLHttpRequest',
    },
  });
}

// Used solely by the hidden /admin2026 operator console for Firestore/Storage admin rules verification
export async function signInWithGoogleForAdmin(): Promise<string | null> {
  const res = await signInWithPopup(auth, googleProvider);
  return res.user.email;
}

// ---------- Investor Workflows (Firestore Transactions) ----------

export async function settleMaturedInvestments(userId: string): Promise<SettlementSummary> {
  const path = 'investments';
  let snapshot;
  try {
    const q = query(
      collection(db, path),
      where('userId', '==', userId),
      where('daysRemaining', '>', 0),
      limit(50)
    );
    snapshot = await getDocs(q);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }

  if (snapshot.empty) {
    return { cyclesSettled: 0, amountCredited: 0 };
  }

  const nowMs = Date.now();
  let totalCycles = 0;
  let totalCredit = 0;

  try {
    await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', userId);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) return;

      const updates: {
        ref: ReturnType<typeof doc>;
        daysRemaining: number;
        daysCollectedCount: number;
        lastCollectedAt: Timestamp;
        credit: number;
        cycles: number;
      }[] = [];

      for (const invDoc of snapshot.docs) {
        const freshInv = await tx.get(invDoc.ref);
        if (!freshInv.exists()) continue;
        const d = freshInv.data();
        const remaining = Number(d.daysRemaining ?? 0);
        const collected = Number(d.daysCollectedCount ?? 0);
        const dailyReturn = Number(d.dailyReturn ?? 0);
        if (remaining <= 0 || dailyReturn <= 0) continue;

        const baseDate = timestampToDate(d.lastCollectedAt) || timestampToDate(d.createdAt);
        if (!baseDate) continue;

        const elapsedMs = nowMs - baseDate.getTime();
        const dueCycles = Math.floor(elapsedMs / DAY_MS);
        const settleCycles = Math.min(dueCycles, remaining);

        if (settleCycles > 0) {
          const newLastCollectedMs = baseDate.getTime() + settleCycles * DAY_MS;
          updates.push({
            ref: invDoc.ref,
            daysRemaining: remaining - settleCycles,
            daysCollectedCount: collected + settleCycles,
            lastCollectedAt: Timestamp.fromMillis(newLastCollectedMs),
            credit: settleCycles * dailyReturn,
            cycles: settleCycles,
          });
        }
      }

      if (updates.length === 0) return;

      const creditSum = updates.reduce((s, u) => s + u.credit, 0);
      const cyclesSum = updates.reduce((s, u) => s + u.cycles, 0);
      const currentBalance = Number(userSnap.data().balance ?? 0);

      tx.update(userRef, {
        balance: Math.round((currentBalance + creditSum) * 100) / 100,
      });

      for (const u of updates) {
        tx.update(u.ref, {
          daysRemaining: u.daysRemaining,
          daysCollectedCount: u.daysCollectedCount,
          lastCollectedAt: u.lastCollectedAt,
        });
      }

      totalCycles = cyclesSum;
      totalCredit = creditSum;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'investments');
  }

  return { cyclesSettled: totalCycles, amountCredited: totalCredit };
}

export async function purchaseInvestment(userId: string, tier: InvestmentTier): Promise<void> {
  const newInvRef = doc(collection(db, 'investments'));
  try {
    await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', userId);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('User account not found.');
      }
      const currentBalance = Number(userSnap.data().balance ?? 0);
      if (currentBalance < tier.cost) {
        throw new Error('Insufficient wallet balance for this investment tier.');
      }

      tx.update(userRef, {
        balance: Math.round((currentBalance - tier.cost) * 100) / 100,
      });

      tx.set(newInvRef, {
        userId,
        planName: tier.name,
        cost: tier.cost,
        dailyReturn: tier.dailyReturn,
        daysRemaining: tier.durationDays,
        daysCollectedCount: 0,
        lastCollectedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Insufficient wallet balance')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, 'investments');
  }
}

export async function submitDeposit(userId: string, rawAmount: number, rawReferenceNumber: string): Promise<void> {
  const parsed = DepositSchema.safeParse({
    amount: rawAmount,
    referenceNumber: rawReferenceNumber,
  });
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || 'Invalid deposit request.');
  }

  const depRef = doc(collection(db, 'deposits'));
  try {
    await setDoc(depRef, {
      userId,
      amount: Math.round(parsed.data.amount * 100) / 100,
      referenceNumber: parsed.data.referenceNumber,
      status: 'pending',
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'deposits');
  }
}

export async function savePayoutAccount(
  userId: string,
  payload: { withdrawalMethod: 'GCash' | 'Maya'; accountName: string; accountNumber: string }
): Promise<void> {
  const parsed = PayoutAccountSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || 'Invalid payout details.');
  }

  try {
    await updateDoc(doc(db, 'users', userId), {
      withdrawalMethod: parsed.data.withdrawalMethod,
      accountName: parsed.data.accountName,
      accountNumber: parsed.data.accountNumber,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${userId}`);
  }
}

export async function submitWithdrawal(
  userId: string,
  payload: {
    amount: number;
    withdrawalMethod: 'GCash' | 'Maya';
    accountName: string;
    accountNumber: string;
  }
): Promise<void> {
  const parsed = WithdrawalSchema.safeParse(payload);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || 'Invalid withdrawal request.');
  }

  const wdRef = doc(collection(db, 'withdrawals'));
  try {
    await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', userId);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('User account not found.');
      }
      const currentBalance = Number(userSnap.data().balance ?? 0);
      const amount = Math.round(parsed.data.amount * 100) / 100;
      if (currentBalance < amount) {
        throw new Error('Insufficient wallet balance for this withdrawal.');
      }

      tx.update(userRef, {
        balance: Math.round((currentBalance - amount) * 100) / 100,
      });

      tx.set(wdRef, {
        userId,
        amount,
        withdrawalMethod: parsed.data.withdrawalMethod,
        accountName: parsed.data.accountName,
        accountNumber: parsed.data.accountNumber,
        status: 'pending',
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Insufficient wallet balance')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, 'withdrawals');
  }
}

export async function redeemCoupon(userId: string, rawCode: string): Promise<number> {
  const parsed = CouponCodeSchema.safeParse(rawCode);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || 'Invalid coupon code.');
  }
  const code = parsed.data;
  let creditedAmount = 0;

  try {
    await runTransaction(db, async (tx) => {
      const couponRef = doc(db, 'coupons', code);
      const userRef = doc(db, 'users', userId);
      const couponSnap = await tx.get(couponRef);
      const userSnap = await tx.get(userRef);

      if (!couponSnap.exists()) {
        throw new Error('Coupon code does not exist.');
      }
      if (!userSnap.exists()) {
        throw new Error('User account not found.');
      }
      const cData = couponSnap.data();
      if (cData.isUsed) {
        throw new Error('This coupon code has already been redeemed.');
      }

      const amount = Number(cData.amount ?? 0);
      if (amount <= 0) {
        throw new Error('Coupon has an invalid value.');
      }

      const currentBalance = Number(userSnap.data().balance ?? 0);

      tx.update(couponRef, {
        isUsed: true,
        usedBy: userId,
        usedAt: serverTimestamp(),
      });

      tx.update(userRef, {
        balance: Math.round((currentBalance + amount) * 100) / 100,
      });

      creditedAmount = amount;
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('does not exist') ||
        error.message.includes('already been redeemed') ||
        error.message.includes('invalid value'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `coupons/${code}`);
  }

  return creditedAmount;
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

export async function executeRouletteSpin(
  userId: string,
  mobileNumber: string,
  betAmount: number
): Promise<RouletteSpinResult> {
  if (!Number.isFinite(betAmount) || betAmount < 10 || betAmount > 50000) {
    throw new Error('Bet amount must be between ₱10 and ₱50,000.');
  }

  const response = await fetch('/api/roulette/spin', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ betAmount }),
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error || 'Unable to execute roulette spin.');
  }

  const result: RouletteSpinResult = await response.json();
  const logRef = doc(collection(db, 'roulette_logs'));

  try {
    await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', userId);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('User account not found.');
      }
      const currentBalance = Number(userSnap.data().balance ?? 0);
      if (currentBalance < result.betAmount) {
        throw new Error('Insufficient wallet balance for this spin.');
      }

      const nextBalance = Math.round((currentBalance + result.playerProfit) * 100) / 100;
      tx.update(userRef, { balance: Math.max(0, nextBalance) });

      tx.set(logRef, {
        userId,
        mobileNumber,
        betAmount: result.betAmount,
        outcome: result.outcome,
        multiplier: result.multiplier,
        payout: result.payout,
        playerProfit: result.playerProfit,
        houseProfit: result.houseProfit,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Insufficient wallet balance')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.CREATE, 'roulette_logs');
  }

  return result;
}

// ---------- Admin Services (Idempotent Firestore Transactions) ----------

export async function adminApproveDeposit(depositId: string): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const depRef = doc(db, 'deposits', depositId);
      const depSnap = await tx.get(depRef);
      if (!depSnap.exists()) {
        throw new Error('Deposit record not found.');
      }
      const depData = depSnap.data();
      if (depData.status !== 'pending') {
        throw new Error('Deposit is no longer pending.');
      }
      const userRef = doc(db, 'users', String(depData.userId));
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('Investor account not found.');
      }
      const currentBalance = Number(userSnap.data().balance ?? 0);
      const credit = Number(depData.amount ?? 0);

      tx.update(userRef, {
        balance: Math.round((currentBalance + credit) * 100) / 100,
      });
      tx.update(depRef, { status: 'approved' });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('no longer pending')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `deposits/${depositId}`);
  }
}

export async function adminRejectDeposit(depositId: string): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const depRef = doc(db, 'deposits', depositId);
      const depSnap = await tx.get(depRef);
      if (!depSnap.exists()) {
        throw new Error('Deposit record not found.');
      }
      if (depSnap.data().status !== 'pending') {
        throw new Error('Deposit is no longer pending.');
      }
      tx.update(depRef, { status: 'rejected' });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('no longer pending')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `deposits/${depositId}`);
  }
}

export async function adminApproveWithdrawal(withdrawalId: string): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const wdRef = doc(db, 'withdrawals', withdrawalId);
      const wdSnap = await tx.get(wdRef);
      if (!wdSnap.exists()) {
        throw new Error('Withdrawal record not found.');
      }
      if (wdSnap.data().status !== 'pending') {
        throw new Error('Withdrawal is no longer pending.');
      }
      tx.update(wdRef, { status: 'approved' });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('no longer pending')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `withdrawals/${withdrawalId}`);
  }
}

export async function adminRejectWithdrawal(withdrawalId: string): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const wdRef = doc(db, 'withdrawals', withdrawalId);
      const wdSnap = await tx.get(wdRef);
      if (!wdSnap.exists()) {
        throw new Error('Withdrawal record not found.');
      }
      const wdData = wdSnap.data();
      if (wdData.status !== 'pending') {
        throw new Error('Only pending withdrawals can be rejected and refunded.');
      }
      const userRef = doc(db, 'users', String(wdData.userId));
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) {
        throw new Error('Investor account not found.');
      }
      const currentBalance = Number(userSnap.data().balance ?? 0);
      const refund = Number(wdData.amount ?? 0);

      tx.update(userRef, {
        balance: Math.round((currentBalance + refund) * 100) / 100,
      });
      tx.update(wdRef, { status: 'rejected' });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Only pending withdrawals')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `withdrawals/${withdrawalId}`);
  }
}

export async function adminMarkWithdrawalPaid(withdrawalId: string): Promise<void> {
  try {
    await runTransaction(db, async (tx) => {
      const wdRef = doc(db, 'withdrawals', withdrawalId);
      const wdSnap = await tx.get(wdRef);
      if (!wdSnap.exists()) {
        throw new Error('Withdrawal record not found.');
      }
      if (wdSnap.data().status !== 'approved') {
        throw new Error('Only approved withdrawals can be marked as paid.');
      }
      tx.update(wdRef, { status: 'paid' });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('Only approved withdrawals')) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `withdrawals/${withdrawalId}`);
  }
}

export async function adminCreateCoupon(rawCode: string, amount: number): Promise<string> {
  const parsed = CouponCodeSchema.safeParse(rawCode);
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message || 'Invalid coupon code.');
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) {
    throw new Error('Coupon amount must be between ₱1 and ₱100,000.');
  }
  const code = parsed.data;
  try {
    await runTransaction(db, async (tx) => {
      const refDoc = doc(db, 'coupons', code);
      const snap = await tx.get(refDoc);
      if (snap.exists()) {
        throw new Error('A coupon with that code already exists.');
      }
      tx.set(refDoc, {
        code,
        amount: Math.round(amount * 100) / 100,
        isUsed: false,
        usedBy: null,
        usedAt: null,
        createdAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes('already exists')) throw error;
    handleFirestoreError(error, OperationType.CREATE, `coupons/${code}`);
  }
  return code;
}

export async function adminDeleteCoupon(code: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'coupons', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `coupons/${code}`);
  }
}

export async function adminUploadQrAsset(
  file: File,
  kind: 'deposit' | 'community'
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Only image files are allowed for QR uploads.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('QR image must be under 5 MB.');
  }

  const safeExt = file.name.split('.').pop()?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'png';
  const objectPath = `admin-qr/${kind}-${Date.now()}.${safeExt}`;
  const storageRef = ref(storage, objectPath);

  await uploadBytes(storageRef, file, { contentType: file.type });
  const url = await getDownloadURL(storageRef);

  const configRef = doc(db, 'settings', 'appConfig');
  const current = await fetchAppConfig();
  const updated: AppConfig = {
    activeDepositQrUrl: kind === 'deposit' ? url : current.activeDepositQrUrl,
    communityQrUrl: kind === 'community' ? url : current.communityQrUrl,
    communityChatLink: current.communityChatLink,
  };

  try {
    await setDoc(configRef, updated);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/appConfig');
  }

  return url;
}

export async function adminSaveCommunityChatLink(link: string): Promise<void> {
  const trimmed = link.trim();
  if (trimmed && !trimmed.startsWith('https://')) {
    throw new Error('Community chat link must start with https://');
  }
  const configRef = doc(db, 'settings', 'appConfig');
  const current = await fetchAppConfig();
  const updated: AppConfig = {
    activeDepositQrUrl: current.activeDepositQrUrl,
    communityQrUrl: current.communityQrUrl,
    communityChatLink: trimmed,
  };
  try {
    await setDoc(configRef, updated);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/appConfig');
  }
}

export async function fetchUserReferrals(referralCode: string): Promise<ReferralEntry[]> {
  try {
    const q = query(
      collection(db, 'referral_codes'),
      where('referredBy', '==', referralCode),
      orderBy('createdAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        code: String(data.code ?? d.id),
        userId: String(data.userId ?? ''),
        referredBy: typeof data.referredBy === 'string' ? data.referredBy : null,
        maskedMobile: String(data.maskedMobile ?? ''),
        createdAt: (data.createdAt as Timestamp) ?? null,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'referral_codes');
  }
}
