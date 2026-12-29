import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  Copy,
  Dices,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  formatPhp,
  formatShortDate,
  INVESTMENT_TIERS,
  InvestmentTier,
  isSafeHttpUrl,
  REFERRAL_SIGNUP_BONUS,
} from '../lib/constants';
import {
  AppConfig,
  DepositRecord,
  fetchAppConfig,
  fetchUserReferrals,
  InvestmentRecord,
  mapUserDoc,
  purchaseInvestment,
  redeemCoupon,
  ReferralEntry,
  RouletteLogRecord,
  savePayoutAccount,
  settleMaturedInvestments,
  SettlementSummary,
  signOutInvestor,
  submitDeposit,
  submitWithdrawal,
  UserProfile,
  WithdrawalRecord,
} from '../lib/services';
import { ConfirmDialog } from './ConfirmDialog';
import { CommunityModal } from './CommunityModal';
import { CommunityPanel } from './CommunityPanel';
import { RoulettePanel } from './RoulettePanel';

type NavTab =
  | 'overview'
  | 'plans'
  | 'deposit'
  | 'withdraw'
  | 'team'
  | 'coupons'
  | 'roulette';

interface DashboardProps {
  initialProfile: UserProfile;
  showWelcomeCommunityModal: boolean;
  onSignedOut: () => void;
}

const WEALTH_BANNER_PATH = '/src/assets/images/alphax_wealth_banner_1798534383845.jpg';

const STATUS_STYLE: Record<string, string> = {
  pending: 'text-[#92400e]',
  approved: 'text-[#166534]',
  paid: 'text-[#166534]',
  rejected: 'text-[#991b1b]',
};

export function Dashboard({
  initialProfile,
  showWelcomeCommunityModal,
  onSignedOut,
}: DashboardProps) {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [profile, setProfile] = useState<UserProfile>(initialProfile);
  const [investments, setInvestments] = useState<InvestmentRecord[]>([]);
  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [rouletteLogs, setRouletteLogs] = useState<RouletteLogRecord[]>([]);
  const [referrals, setReferrals] = useState<ReferralEntry[]>([]);
  const [config, setConfig] = useState<AppConfig>({
    activeDepositQrUrl: '',
    communityChatLink: '',
    communityQrUrl: '',
  });
  const [communityModalOpen, setCommunityModalOpen] = useState(showWelcomeCommunityModal);
  const [settlementNotice, setSettlementNotice] = useState<SettlementSummary | null>(null);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const [depositQrFailed, setDepositQrFailed] = useState(false);

  // Plans state
  const [pendingTier, setPendingTier] = useState<InvestmentTier | null>(null);
  const [planBusy, setPlanBusy] = useState(false);
  const [planMessage, setPlanMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Deposit state
  const [depositAmount, setDepositAmount] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [depositBusy, setDepositBusy] = useState(false);
  const [depositMsg, setDepositMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Withdraw state
  const [payoutMethod, setPayoutMethod] = useState<'GCash' | 'Maya'>(
    initialProfile.withdrawalMethod || 'GCash'
  );
  const [accountName, setAccountName] = useState(initialProfile.accountName || '');
  const [accountNumber, setAccountNumber] = useState(initialProfile.accountNumber || '');
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [withdrawBusy, setWithdrawBusy] = useState(false);
  const [withdrawMsg, setWithdrawMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [payoutSaveMsg, setPayoutSaveMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Coupons state
  const [couponInput, setCouponInput] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponMsg, setCouponMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Referral copy state
  const [copiedRef, setCopiedRef] = useState(false);

  const uid = initialProfile.id;

  // Live Firestore subscriptions (strictly scoped by UID + bounded limits)
  useEffect(() => {
    const unsubUser = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const mapped = mapUserDoc(snap.id, snap.data());
          setProfile(mapped);
          if (mapped.withdrawalMethod) setPayoutMethod(mapped.withdrawalMethod);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );

    const invQ = query(
      collection(db, 'investments'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const unsubInv = onSnapshot(
      invQ,
      (snap) => {
        setInvestments(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              userId: String(x.userId ?? ''),
              planName: String(x.planName ?? ''),
              cost: Number(x.cost ?? 0),
              dailyReturn: Number(x.dailyReturn ?? 0),
              daysRemaining: Number(x.daysRemaining ?? 0),
              daysCollectedCount: Number(x.daysCollectedCount ?? 0),
              lastCollectedAt: x.lastCollectedAt ?? null,
              createdAt: x.createdAt ?? null,
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'investments')
    );

    const depQ = query(
      collection(db, 'deposits'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const unsubDep = onSnapshot(
      depQ,
      (snap) => {
        setDeposits(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              userId: String(x.userId ?? ''),
              amount: Number(x.amount ?? 0),
              referenceNumber: String(x.referenceNumber ?? ''),
              status: x.status as DepositRecord['status'],
              createdAt: x.createdAt ?? null,
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'deposits')
    );

    const wdQ = query(
      collection(db, 'withdrawals'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const unsubWd = onSnapshot(
      wdQ,
      (snap) => {
        setWithdrawals(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              userId: String(x.userId ?? ''),
              amount: Number(x.amount ?? 0),
              withdrawalMethod: x.withdrawalMethod as 'GCash' | 'Maya',
              accountName: String(x.accountName ?? ''),
              accountNumber: String(x.accountNumber ?? ''),
              status: x.status as WithdrawalRecord['status'],
              createdAt: x.createdAt ?? null,
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'withdrawals')
    );

    const logQ = query(
      collection(db, 'roulette_logs'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const unsubLogs = onSnapshot(
      logQ,
      (snap) => {
        setRouletteLogs(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              userId: String(x.userId ?? ''),
              mobileNumber: String(x.mobileNumber ?? ''),
              betAmount: Number(x.betAmount ?? 0),
              outcome: String(x.outcome ?? ''),
              multiplier: Number(x.multiplier ?? 0),
              payout: Number(x.payout ?? 0),
              playerProfit: Number(x.playerProfit ?? 0),
              houseProfit: Number(x.houseProfit ?? 0),
              createdAt: x.createdAt ?? null,
            };
          })
        );
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'roulette_logs')
    );

    const unsubConfig = onSnapshot(
      doc(db, 'settings', 'appConfig'),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data();
          setConfig({
            activeDepositQrUrl: typeof d.activeDepositQrUrl === 'string' ? d.activeDepositQrUrl : '',
            communityChatLink: typeof d.communityChatLink === 'string' ? d.communityChatLink : '',
            communityQrUrl: typeof d.communityQrUrl === 'string' ? d.communityQrUrl : '',
          });
          setDepositQrFailed(false);
        }
      },
      () => {
        // Fallback read handled gracefully if snapshot unavailable
      }
    );

    // Trigger initial config read & 24-hour auto-settlement
    void fetchAppConfig().then((cfg) => setConfig(cfg));
    void settleMaturedInvestments(uid)
      .then((summary) => {
        if (summary.cyclesSettled > 0) {
          setSettlementNotice(summary);
        }
      })
      .catch((err) => console.error('Auto-settlement notice:', err));

    return () => {
      unsubUser();
      unsubInv();
      unsubDep();
      unsubWd();
      unsubLogs();
      unsubConfig();
    };
  }, [uid]);

  useEffect(() => {
    if (activeTab === 'team' && profile.referralCode) {
      void fetchUserReferrals(profile.referralCode)
        .then(setReferrals)
        .catch(() => setReferrals([]));
    }
  }, [activeTab, profile.referralCode]);

  const activeInvestments = useMemo(
    () => investments.filter((inv) => inv.daysRemaining > 0),
    [investments]
  );

  const activeDailyYield = useMemo(
    () => activeInvestments.reduce((sum, inv) => sum + inv.dailyReturn, 0),
    [activeInvestments]
  );

  const approvedDepositedTotal = useMemo(
    () =>
      deposits
        .filter((d) => d.status === 'approved')
        .reduce((sum, d) => sum + d.amount, 0),
    [deposits]
  );

  const referralUrl = `${window.location.origin}/?ref=${profile.referralCode}`;

  const navItems: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'plans', label: 'Plans', icon: Layers },
    { id: 'deposit', label: 'Deposit', icon: ArrowDownToLine },
    { id: 'withdraw', label: 'Withdraw', icon: ArrowUpFromLine },
    { id: 'team', label: 'Team & MLM', icon: Users },
    { id: 'coupons', label: 'Coupons', icon: Ticket },
    { id: 'roulette', label: 'Roulette', icon: Dices },
  ];

  async function handleConfirmInvest() {
    if (!pendingTier) return;
    setPlanBusy(true);
    setPlanMessage(null);
    try {
      await purchaseInvestment(uid, pendingTier);
      setPlanMessage({
        type: 'ok',
        text: `Allocated ${pendingTier.name} (${formatPhp(pendingTier.cost)}). Daily yield begins after 24 hours.`,
      });
      setPendingTier(null);
    } catch (err) {
      setPlanMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to allocate plan.',
      });
    } finally {
      setPlanBusy(false);
    }
  }

  async function handleDepositSubmit(e: React.FormEvent) {
    e.preventDefault();
    setDepositMsg(null);
    setDepositBusy(true);
    try {
      const amount = Number(depositAmount);
      await submitDeposit(uid, amount, referenceNumber);
      setDepositAmount('');
      setReferenceNumber('');
      setDepositMsg({
        type: 'ok',
        text: 'Deposit reference submitted. Balance updates once an administrator approves your transaction.',
      });
    } catch (err) {
      setDepositMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Deposit submission failed.',
      });
    } finally {
      setDepositBusy(false);
    }
  }

  async function handleSavePayoutAccount(e: React.FormEvent) {
    e.preventDefault();
    setPayoutSaveMsg(null);
    try {
      await savePayoutAccount(uid, {
        withdrawalMethod: payoutMethod,
        accountName,
        accountNumber,
      });
      setPayoutSaveMsg({ type: 'ok', text: 'Default payout account updated.' });
    } catch (err) {
      setPayoutSaveMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not save payout account.',
      });
    }
  }

  async function handleWithdrawSubmit(e: React.FormEvent) {
    e.preventDefault();
    setWithdrawMsg(null);
    setWithdrawBusy(true);
    try {
      await submitWithdrawal(uid, {
        amount: Number(withdrawAmount),
        withdrawalMethod: payoutMethod,
        accountName,
        accountNumber,
      });
      setWithdrawAmount('');
      setWithdrawMsg({
        type: 'ok',
        text: 'Withdrawal submitted and reserved from your wallet balance pending review.',
      });
    } catch (err) {
      setWithdrawMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Withdrawal failed.',
      });
    } finally {
      setWithdrawBusy(false);
    }
  }

  async function handleCouponRedeem(e: React.FormEvent) {
    e.preventDefault();
    setCouponMsg(null);
    setCouponBusy(true);
    try {
      const credited = await redeemCoupon(uid, couponInput);
      setCouponInput('');
      setCouponMsg({
        type: 'ok',
        text: `Coupon redeemed. ${formatPhp(credited)} has been credited to your wallet balance.`,
      });
    } catch (err) {
      setCouponMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Coupon redemption failed.',
      });
    } finally {
      setCouponBusy(false);
    }
  }

  async function handleCopyReferral() {
    try {
      await navigator.clipboard.writeText(referralUrl);
      setCopiedRef(true);
      window.setTimeout(() => setCopiedRef(false), 2000);
    } catch {
      setCopiedRef(false);
    }
  }

  async function handleSignOut() {
    await signOutInvestor();
    onSignedOut();
  }

  const hasDepositQr = isSafeHttpUrl(config.activeDepositQrUrl) && !depositQrFailed;

  return (
    <div className="min-h-screen bg-[#faf8f3] flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 shrink-0 bg-white border-r border-[#e7e0d0] flex-col justify-between">
        <div>
          <div className="h-16 px-6 flex items-center border-b border-[#e7e0d0]">
            <span className="font-display text-2xl font-semibold tracking-tight text-[#1a1814] whitespace-nowrap">
              AlphaXInvest
            </span>
          </div>

          <nav className="p-4 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#f9f3e3] text-[#8c670d]'
                      : 'text-[#524c41] hover:bg-[#faf8f3] hover:text-[#1a1814]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-[#e7e0d0]">
          <div className="px-3 py-2 mb-2">
            <p className="text-xs text-[#787061]">Signed in as</p>
            <p className="text-sm font-mono font-medium text-[#1a1814] tabular-nums truncate">
              {profile.mobileNumber}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium text-[#524c41] hover:text-[#991b1b] hover:bg-[#fef2f2] rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[82vw] bg-white h-full border-r border-[#e7e0d0] flex flex-col justify-between p-4">
            <div>
              <div className="flex items-center justify-between px-2 pb-4 border-b border-[#e7e0d0]">
                <span className="font-display text-2xl font-semibold text-[#1a1814]">
                  AlphaXInvest
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation"
                  className="p-2 rounded-lg text-[#524c41] hover:bg-[#f5efe0]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <nav className="mt-4 space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg whitespace-nowrap ${
                        isActive
                          ? 'bg-[#f9f3e3] text-[#8c670d]'
                          : 'text-[#524c41] hover:bg-[#faf8f3]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="flex items-center gap-2.5 px-3.5 py-2.5 text-sm font-medium text-[#991b1b] hover:bg-[#fef2f2] rounded-lg"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract */}
        <header className="h-16 bg-white border-b border-[#e7e0d0] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 rounded-lg text-[#524c41] hover:bg-[#f5efe0]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-semibold text-[#1a1814] whitespace-nowrap truncate">
              {navItems.find((n) => n.id === activeTab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="hidden sm:block text-right">
              <p className="text-[11px] text-[#787061]">Wallet Balance</p>
              <p className="font-mono text-sm font-semibold text-[#1a1814] tabular-nums">
                {formatPhp(profile.balance)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('deposit')}
              className="px-4 py-2 bg-[#8c670d] hover:bg-[#735309] text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Deposit Funds
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1240px] w-full mx-auto space-y-6">
          {settlementNotice && settlementNotice.cyclesSettled > 0 && (
            <div className="bg-[#f9f3e3] border border-[#d5c8ad] rounded-xl px-5 py-3.5 flex items-center justify-between gap-4">
              <p className="text-sm text-[#1a1814]">
                <span className="font-semibold">Automated 24h settlement completed:</span>{' '}
                {settlementNotice.cyclesSettled}{' '}
                {settlementNotice.cyclesSettled === 1 ? 'cycle' : 'cycles'} credited (
                <span className="font-mono font-semibold tabular-nums">
                  +{formatPhp(settlementNotice.amountCredited)}
                </span>
                ).
              </p>
              <button
                type="button"
                onClick={() => setSettlementNotice(null)}
                aria-label="Dismiss settlement notice"
                className="p-1 text-[#524c41] hover:text-[#1a1814]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Luxury Hero Banner */}
              <div className="relative bg-white border border-[#e7e0d0] rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch">
                <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-medium text-[#8c670d] mb-2">
                      Private Investor Wallet
                    </p>
                    <h2 className="font-mono text-3xl sm:text-4xl font-semibold text-[#1a1814] tabular-nums tracking-tight">
                      {formatPhp(profile.balance)}
                    </h2>
                    <p className="text-sm text-[#524c41] mt-2 max-w-md leading-relaxed">
                      Live balance verified in Cloud Firestore. Completed 24-hour cycles credit automatically whenever you open your account.
                    </p>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setActiveTab('plans')}
                      className="px-5 py-2.5 bg-[#8c670d] hover:bg-[#735309] text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
                    >
                      Explore Plans
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('withdraw')}
                      className="px-5 py-2.5 bg-[#fcfbf7] border border-[#e7e0d0] hover:bg-[#f5efe0] text-[#1a1814] text-sm font-medium rounded-lg transition-colors whitespace-nowrap"
                    >
                      Request Withdrawal
                    </button>
                  </div>
                </div>

                <div className="md:col-span-5 relative min-h-[180px] bg-[#f5efe0]">
                  {!bannerImgFailed && (
                    <img
                      src={WEALTH_BANNER_PATH}
                      alt="Sculpted brushed gold metallic bars on travertine stone"
                      referrerPolicy="no-referrer"
                      onError={() => setBannerImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
              </div>

              {/* 4-Column Tabular KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-[#e7e0d0] rounded-xl p-5">
                  <p className="text-xs text-[#787061] mb-1">Active Daily Yield</p>
                  <p className="font-mono text-2xl font-semibold text-[#1a1814] tabular-nums">
                    {formatPhp(activeDailyYield)}
                  </p>
                </div>
                <div className="bg-white border border-[#e7e0d0] rounded-xl p-5">
                  <p className="text-xs text-[#787061] mb-1">Active Mandates</p>
                  <p className="font-mono text-2xl font-semibold text-[#1a1814] tabular-nums">
                    {activeInvestments.length}
                  </p>
                </div>
                <div className="bg-white border border-[#e7e0d0] rounded-xl p-5">
                  <p className="text-xs text-[#787061] mb-1">Approved Deposits</p>
                  <p className="font-mono text-2xl font-semibold text-[#1a1814] tabular-nums">
                    {formatPhp(approvedDepositedTotal)}
                  </p>
                </div>
                <div className="bg-white border border-[#e7e0d0] rounded-xl p-5">
                  <p className="text-xs text-[#787061] mb-1">Referral Code</p>
                  <p className="font-mono text-xl font-semibold text-[#8c670d]">
                    {profile.referralCode}
                  </p>
                </div>
              </div>

              {/* Active Investments Table */}
              <div className="bg-white border border-[#e7e0d0] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[#e7e0d0] flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#1a1814]">Investment Positions</h3>
                  <span className="text-xs text-[#787061] tabular-nums">
                    {investments.length} total
                  </span>
                </div>
                {investments.length === 0 ? (
                  <div className="px-6 py-12 text-center">
                    <p className="text-sm text-[#524c41] mb-4">
                      No active investment positions yet. Allocate a fixed tier to start earning daily cycles.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab('plans')}
                      className="px-4 py-2 bg-[#8c670d] hover:bg-[#735309] text-white text-xs font-semibold rounded-lg"
                    >
                      View Investment Tiers
                    </button>
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-[#fcfbf7] border-b border-[#e7e0d0] text-xs font-medium text-[#787061]">
                          <th className="text-left px-6 py-3">Plan</th>
                          <th className="text-right px-4 py-3">Cost</th>
                          <th className="text-right px-4 py-3">Daily Return</th>
                          <th className="text-right px-4 py-3">Collected</th>
                          <th className="text-right px-4 py-3">Remaining</th>
                          <th className="text-right px-6 py-3">Last Settled</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e7e0d0]">
                        {investments.map((inv) => (
                          <tr key={inv.id} className="hover:bg-[#faf8f3]">
                            <td className="px-6 py-3 font-medium text-[#1a1814] whitespace-nowrap">
                              {inv.planName}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-[#524c41]">
                              {formatPhp(inv.cost)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-[#8c670d] font-medium">
                              {formatPhp(inv.dailyReturn)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-[#1a1814]">
                              {inv.daysCollectedCount}d
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-[#524c41]">
                              {inv.daysRemaining === 0 ? 'Completed' : `${inv.daysRemaining}d`}
                            </td>
                            <td className="px-6 py-3 text-right text-xs text-[#787061] whitespace-nowrap">
                              {formatShortDate(inv.lastCollectedAt || inv.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PLANS TAB */}
          {activeTab === 'plans' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="font-display text-3xl font-semibold text-[#1a1814]">
                    Fixed Investment Tiers
                  </h2>
                  <p className="text-sm text-[#524c41] mt-1">
                    Six structured Philippine Peso mandates with daily 24-hour cycle payouts.
                  </p>
                </div>
                <p className="text-xs text-[#787061] font-mono tabular-nums">
                  Wallet: {formatPhp(profile.balance)}
                </p>
              </div>

              {planMessage && (
                <div
                  className={`p-3.5 rounded-lg border text-sm ${
                    planMessage.type === 'ok'
                      ? 'bg-[#f0fdf4] border-[#bbf7d0] text-[#166534]'
                      : 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
                  }`}
                >
                  {planMessage.text}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {INVESTMENT_TIERS.map((tier) => {
                  const canAfford = profile.balance >= tier.cost;
                  return (
                    <div
                      key={tier.name}
                      className="bg-white border border-[#e7e0d0] rounded-xl p-6 flex flex-col justify-between hover:border-[#d5c8ad] transition-colors"
                    >
                      <div>
                        <p className="text-xs text-[#787061] mb-1">
                          {tier.durationDays} days · Daily settlement
                        </p>
                        <h3 className="font-display text-2xl font-semibold text-[#1a1814]">
                          {tier.name}
                        </h3>
                        <p className="text-xs text-[#524c41] mt-1 mb-5">{tier.tagline}</p>

                        <div className="border-t border-[#e7e0d0] pt-4 space-y-2.5 text-sm">
                          <div className="flex items-center justify-between">
                            <span className="text-[#524c41]">Allocation Cost</span>
                            <span className="font-mono font-semibold text-[#1a1814] tabular-nums">
                              {formatPhp(tier.cost)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-[#524c41]">Daily Return</span>
                            <span className="font-mono font-semibold text-[#8c670d] tabular-nums">
                              {formatPhp(tier.dailyReturn)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-[#524c41]">Total Payout</span>
                            <span className="font-mono font-medium text-[#1a1814] tabular-nums">
                              {formatPhp(tier.totalReturn)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-[#524c41]">Net Profit</span>
                            <span className="font-mono font-medium text-[#166534] tabular-nums">
                              +{formatPhp(tier.netProfit)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setPlanMessage(null);
                          setPendingTier(tier);
                        }}
                        className={`mt-6 w-full py-2.5 px-4 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                          canAfford
                            ? 'bg-[#8c670d] hover:bg-[#735309] text-white'
                            : 'bg-[#fcfbf7] border border-[#e7e0d0] text-[#787061] hover:bg-[#f5efe0]'
                        }`}
                      >
                        {canAfford ? `Allocate ${formatPhp(tier.cost)}` : 'Insufficient Balance'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* DEPOSIT TAB */}
          {activeTab === 'deposit' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-3xl font-semibold text-[#1a1814]">
                  Deposit by Reference Number
                </h2>
                <p className="text-sm text-[#524c41] mt-1">
                  Scan the official deposit QR code below, complete your transfer, and submit the amount with your payment reference number.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-5 bg-white border border-[#e7e0d0] rounded-xl p-6 flex flex-col items-center text-center">
                  <p className="text-xs font-medium text-[#8c670d] mb-3">
                    Official Deposit QR
                  </p>
                  {hasDepositQr ? (
                    <img
                      src={config.activeDepositQrUrl}
                      alt="Official AlphaXInvest Deposit QR Code"
                      referrerPolicy="no-referrer"
                      onError={() => setDepositQrFailed(true)}
                      className="w-60 h-60 object-contain rounded-lg border border-[#e7e0d0] bg-[#fcfbf7] p-2"
                    />
                  ) : (
                    <div className="w-60 h-60 rounded-lg border border-[#e7e0d0] bg-[#fcfbf7] flex flex-col items-center justify-center px-4">
                      <QrCode className="w-10 h-10 text-[#c29523] mb-2" />
                      <p className="text-xs font-medium text-[#524c41]">
                        Deposit QR Unavailable
                      </p>
                      <p className="text-xs text-[#787061] mt-1">
                        Wait for an administrator to publish the active deposit QR code before sending funds.
                      </p>
                    </div>
                  )}
                  <ol className="mt-5 text-left text-xs text-[#524c41] space-y-1.5 list-decimal list-inside w-full">
                    <li>Scan the QR code in your GCash, Maya, or banking app.</li>
                    <li>Send your exact deposit amount (minimum ₱50).</li>
                    <li>Copy the official transaction reference number.</li>
                    <li>Submit the form—no screenshot upload required.</li>
                  </ol>
                </div>

                <div className="lg:col-span-7 bg-white border border-[#e7e0d0] rounded-xl p-6">
                  <h3 className="text-base font-semibold text-[#1a1814] mb-4">
                    Submit Reference Record
                  </h3>
                  <form onSubmit={handleDepositSubmit} className="space-y-4">
                    <div>
                      <label
                        htmlFor="dep-amount"
                        className="block text-xs font-medium text-[#524c41] mb-1.5"
                      >
                        Deposit Amount (PHP)
                      </label>
                      <input
                        id="dep-amount"
                        type="number"
                        min={50}
                        step="0.01"
                        required
                        placeholder="500.00"
                        value={depositAmount}
                        onChange={(e) => setDepositAmount(e.target.value)}
                        className="w-full px-4 py-2.5 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg text-sm font-mono tabular-nums text-[#1a1814] focus:bg-white focus:border-[#c29523]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="dep-ref"
                        className="block text-xs font-medium text-[#524c41] mb-1.5"
                      >
                        Transaction Reference Number
                      </label>
                      <input
                        id="dep-ref"
                        type="text"
                        required
                        minLength={4}
                        maxLength={64}
                        placeholder="e.g. 901284756321"
                        value={referenceNumber}
                        onChange={(e) => setReferenceNumber(e.target.value)}
                        className="w-full px-4 py-2.5 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg text-sm font-mono text-[#1a1814] focus:bg-white focus:border-[#c29523]"
                      />
                    </div>

                    {depositMsg && (
                      <div
                        className={`p-3 rounded-lg border text-xs ${
                          depositMsg.type === 'ok'
                            ? 'bg-[#f0fdf4] border-[#bbf7d0] text-[#166534]'
                            : 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
                        }`}
                      >
                        {depositMsg.text}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={depositBusy}
                      className="w-full py-3 px-5 bg-[#8c670d] hover:bg-[#735309] text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
                    >
                      {depositBusy ? 'Submitting...' : 'Submit Deposit Request'}
                    </button>
                  </form>
                </div>
              </div>

              <div className="bg-white border border-[#e7e0d0] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[#e7e0d0] flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#1a1814]">Deposit History</h3>
                  <span className="text-xs text-[#787061] tabular-nums">{deposits.length} records</span>
                </div>
                {deposits.length === 0 ? (
                  <div className="px-6 py-10 text-center text-sm text-[#787061]">
                    No deposits submitted yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-[#fcfbf7] border-b border-[#e7e0d0] text-xs font-medium text-[#787061]">
                          <th className="text-left px-6 py-3">Date</th>
                          <th className="text-left px-4 py-3">Reference Number</th>
                          <th className="text-right px-4 py-3">Amount</th>
                          <th className="text-right px-6 py-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e7e0d0]">
                        {deposits.map((dep) => (
                          <tr key={dep.id} className="hover:bg-[#faf8f3]">
                            <td className="px-6 py-3 text-xs text-[#524c41] whitespace-nowrap">
                              {formatShortDate(dep.createdAt)}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-[#1a1814]">
                              {dep.referenceNumber}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-[#1a1814]">
                              {formatPhp(dep.amount)}
                            </td>
                            <td
                              className={`px-6 py-3 text-right text-xs font-medium capitalize ${
                                STATUS_STYLE[dep.status] || 'text-[#524c41]'
                              }`}
                            >
                              {dep.status}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* WITHDRAW TAB */}
          {activeTab === 'withdraw' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-3xl font-semibold text-[#1a1814]">
                  Withdraw Funds
                </h2>
                <p className="text-sm text-[#524c41] mt-1">
                  Requested withdrawals are reserved immediately from your balance. Rejected requests refund automatically.
                </p>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-5 bg-white border border-[#e7e0d0] rounded-xl p-6">
                  <h3 className="text-base font-semibold text-[#1a1814] mb-4">
                    Payout Account Settings
                  </h3>
                  <form onSubmit={handleSavePayoutAccount} className="space-y-4">
                    <div>
                      <span className="block text-xs font-medium text-[#524c41] mb-1.5">
                        Method
                      </span>
                      <div className="grid grid-cols-2 gap-1 p-1 bg-[#f5efe0] rounded-lg">
                        {(['GCash', 'Maya'] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setPayoutMethod(m)}
                            className={`py-2 text-sm font-medium rounded-md transition-colors ${
                              payoutMethod === m
                                ? 'bg-white text-[#1a1814] shadow-sm'
                                : 'text-[#524c41] hover:text-[#1a1814]'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="wd-acct-name"
                        className="block text-xs font-medium text-[#524c41] mb-1.5"
                      >
                        Account Name
                      </label>
                      <input
                        id="wd-acct-name"
                        type="text"
                        required
                        value={accountName}
                        onChange={(e) => setAccountName(e.target.value)}
                        placeholder="Juan Dela Cruz"
                        className="w-full px-4 py-2.5 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg text-sm text-[#1a1814] focus:bg-white focus:border-[#c29523]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="wd-acct-num"
                        className="block text-xs font-medium text-[#524c41] mb-1.5"
                      >
                        Account Number
                      </label>
                      <input
                        id="wd-acct-num"
                        type="tel"
                        required
                        value={accountNumber}
                        onChange={(e) => setAccountNumber(e.target.value)}
                        placeholder="09171234567"
                        className="w-full px-4 py-2.5 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg text-sm font-mono tabular-nums text-[#1a1814] focus:bg-white focus:border-[#c29523]"
                      />
                    </div>

                    {payoutSaveMsg && (
                      <p
                        className={`text-xs ${
                          payoutSaveMsg.type === 'ok' ? 'text-[#166534]' : 'text-[#991b1b]'
                        }`}
                      >
                        {payoutSaveMsg.text}
                      </p>
                    )}

                    <button
                      type="submit"
                      className="w-full py-2.5 px-4 bg-[#fcfbf7] border border-[#e7e0d0] hover:bg-[#f5efe0] text-[#1a1814] text-sm font-medium rounded-lg transition-colors"
                    >
                      Save Default Account
                    </button>
                  </form>
                </div>

                <div className="lg:col-span-7 bg-white border border-[#e7e0d0] rounded-xl p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-base font-semibold text-[#1a1814]">
                      New Withdrawal Request
                    </h3>
                    <span className="font-mono text-xs text-[#787061] tabular-nums">
                      Available: {formatPhp(profile.balance)}
                    </span>
                  </div>

                  <form onSubmit={handleWithdrawSubmit} className="space-y-4">
                    <div>
                      <label
                        htmlFor="wd-amount"
                        className="block text-xs font-medium text-[#524c41] mb-1.5"
                      >
                        Amount (PHP)
                      </label>
                      <input
                        id="wd-amount"
                        type="number"
                        min={100}
                        step="0.01"
                        required
                        placeholder="100.00"
                        value={withdrawAmount}
                        onChange={(e) => setWithdrawAmount(e.target.value)}
                        className="w-full px-4 py-2.5 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg text-sm font-mono tabular-nums text-[#1a1814] focus:bg-white focus:border-[#c29523]"
                      />
                    </div>

                    <div className="text-xs text-[#524c41] bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg px-4 py-3">
                      Payout destination:{' '}
                      <span className="font-medium text-[#1a1814]">
                        {payoutMethod} · {accountName || 'Not set'} ·{' '}
                        <span className="font-mono">{accountNumber || 'Not set'}</span>
                      </span>
                    </div>

                    {withdrawMsg && (
                      <div
                        className={`p-3 rounded-lg border text-xs ${
                          withdrawMsg.type === 'ok'
                            ? 'bg-[#f0fdf4] border-[#bbf7d0] text-[#166534]'
                            : 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
                        }`}
                      >
                        {withdrawMsg.text}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={withdrawBusy}
                      className="w-full py-3 px-5 bg-[#8c670d] hover:bg-[#735309] text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
                    >
                      {withdrawBusy ? 'Submitting...' : 'Submit Withdrawal Request'}
                    </button>
                  </form>
                </div>
              </div>

              <div className="bg-white border border-[#e7e0d0] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[#e7e0d0] flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#1a1814]">Withdrawal Ledger</h3>
                  <span className="text-xs text-[#787061] tabular-nums">
                    {withdrawals.length} records
                  </span>
                </div>
                {withdrawals.length === 0 ? (
                  <div className="px-6 py-10 text-center text-sm text-[#787061]">
                    No withdrawal requests yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-[#fcfbf7] border-b border-[#e7e0d0] text-xs font-medium text-[#787061]">
                          <th className="text-left px-6 py-3">Date</th>
                          <th className="text-left px-4 py-3">Method & Account</th>
                          <th className="text-right px-4 py-3">Amount</th>
                          <th className="text-right px-6 py-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e7e0d0]">
                        {withdrawals.map((wd) => (
                          <tr key={wd.id} className="hover:bg-[#faf8f3]">
                            <td className="px-6 py-3 text-xs text-[#524c41] whitespace-nowrap">
                              {formatShortDate(wd.createdAt)}
                            </td>
                            <td className="px-4 py-3 text-xs text-[#1a1814]">
                              {wd.withdrawalMethod} · {wd.accountName} ·{' '}
                              <span className="font-mono text-[#524c41]">{wd.accountNumber}</span>
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-[#1a1814]">
                              {formatPhp(wd.amount)}
                            </td>
                            <td
                              className={`px-6 py-3 text-right text-xs font-medium capitalize ${
                                STATUS_STYLE[wd.status] || 'text-[#524c41]'
                              }`}
                            >
                              {wd.status}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TEAM & MLM TAB */}
          {activeTab === 'team' && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-3xl font-semibold text-[#1a1814]">
                  Team & Referral Network
                </h2>
                <p className="text-sm text-[#524c41] mt-1">
                  Share your personal referral link. New investors joining through your link start with ₱{REFERRAL_SIGNUP_BONUS}.00 opening credit.
                </p>
              </div>

              <div className="bg-white border border-[#e7e0d0] rounded-xl p-6">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs text-[#787061] mb-1">Your Invite Link</p>
                    <p className="font-mono text-sm text-[#1a1814] break-all">{referralUrl}</p>
                    <p className="text-xs text-[#524c41] mt-2">
                      Code: <span className="font-mono font-semibold text-[#8c670d]">{profile.referralCode}</span>
                      {profile.referredBy ? ` · Referred by ${profile.referredBy}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyReferral}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#8c670d] hover:bg-[#735309] text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    {copiedRef ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    {copiedRef ? 'Copied Link' : 'Copy Invite Link'}
                  </button>
                </div>
              </div>

              {/* Permanently Embedded Community Assets (Independent Fields) */}
              <CommunityPanel config={config} />

              <div className="bg-white border border-[#e7e0d0] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[#e7e0d0] flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#1a1814]">Direct Referrals</h3>
                  <span className="text-xs text-[#787061] tabular-nums">
                    {referrals.length} members
                  </span>
                </div>
                {referrals.length === 0 ? (
                  <div className="px-6 py-10 text-center text-sm text-[#787061]">
                    No direct referrals yet. Share your link above to grow your network.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-[#fcfbf7] border-b border-[#e7e0d0] text-xs font-medium text-[#787061]">
                          <th className="text-left px-6 py-3">Member</th>
                          <th className="text-left px-4 py-3">Code</th>
                          <th className="text-right px-6 py-3">Joined</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e7e0d0]">
                        {referrals.map((r) => (
                          <tr key={r.code} className="hover:bg-[#faf8f3]">
                            <td className="px-6 py-3 font-mono text-xs text-[#1a1814]">
                              {r.maskedMobile}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-[#8c670d]">
                              {r.code}
                            </td>
                            <td className="px-6 py-3 text-right text-xs text-[#787061] whitespace-nowrap">
                              {formatShortDate(r.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* COUPONS TAB */}
          {activeTab === 'coupons' && (
            <div className="max-w-xl space-y-6">
              <div>
                <h2 className="font-display text-3xl font-semibold text-[#1a1814]">
                  Redeem Credit Coupon
                </h2>
                <p className="text-sm text-[#524c41] mt-1">
                  Enter an official single-use AlphaXInvest coupon code to credit your wallet balance instantly via Firestore transaction.
                </p>
              </div>

              <div className="bg-white border border-[#e7e0d0] rounded-xl p-6">
                <form onSubmit={handleCouponRedeem} className="space-y-4">
                  <div>
                    <label
                      htmlFor="coupon-code"
                      className="block text-xs font-medium text-[#524c41] mb-1.5"
                    >
                      Coupon Code
                    </label>
                    <input
                      id="coupon-code"
                      type="text"
                      required
                      placeholder="ENTER CODE"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      className="w-full px-4 py-3 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg text-sm font-mono uppercase tracking-wider text-[#1a1814] focus:bg-white focus:border-[#c29523]"
                    />
                  </div>

                  {couponMsg && (
                    <div
                      className={`p-3 rounded-lg border text-xs ${
                        couponMsg.type === 'ok'
                          ? 'bg-[#f0fdf4] border-[#bbf7d0] text-[#166534]'
                          : 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
                      }`}
                    >
                      {couponMsg.text}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={couponBusy}
                    className="w-full py-3 px-5 bg-[#8c670d] hover:bg-[#735309] text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
                  >
                    {couponBusy ? 'Verifying...' : 'Redeem Coupon'}
                  </button>
                </form>
              </div>
            </div>
          )}

          {/* ROULETTE TAB */}
          {activeTab === 'roulette' && (
            <RoulettePanel profile={profile} logs={rouletteLogs} />
          )}
        </main>
      </div>

      {/* Confirm Investment Modal */}
      <ConfirmDialog
        open={Boolean(pendingTier)}
        title={pendingTier ? `Allocate ${pendingTier.name}` : 'Confirm Allocation'}
        description={
          pendingTier
            ? `This deducts ${formatPhp(pendingTier.cost)} from your wallet balance and activates ${formatPhp(pendingTier.dailyReturn)} daily payouts for ${pendingTier.durationDays} days.`
            : ''
        }
        confirmLabel="Confirm Allocation"
        loading={planBusy}
        onConfirm={handleConfirmInvest}
        onCancel={() => setPendingTier(null)}
      />

      {/* Post-Login Community Modal */}
      <CommunityModal
        open={communityModalOpen}
        config={config}
        onClose={() => setCommunityModalOpen(false)}
      />
    </div>
  );
}
