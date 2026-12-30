import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Award,
  Check,
  Copy,
  Dices,
  Download,
  Layers,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  QrCode,
  RefreshCw,
  Ticket,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  calculateWithdrawalBreakdown,
  DepositMethod,
  formatDepositMethodLabel,
  formatPhp,
  formatShortDate,
  INVESTMENT_TIERS,
  InvestmentTier,
  isSafeHttpUrl,
  MILESTONE_TIERS,
  REFERRAL_BONUS_RATES,
  REFERRAL_SIGNUP_BONUS,
  WITHDRAWAL_FEE_RATE,
  WITHDRAWAL_MIN_AMOUNT,
} from '../lib/constants';
import {
  AppConfig,
  claimMilestoneReward,
  DepositRecord,
  DownlineMemberRecord,
  fetchPortfolio,
  fetchUserTeamOverview,
  InvestmentRecord,
  MilestoneClaimRecord,
  NetworkSummary,
  purchaseInvestment,
  redeemCoupon,
  ReferralBonusRecord,
  RouletteLogRecord,
  savePayoutAccount,
  SettlementSummary,
  signOutInvestor,
  submitDeposit,
  submitWithdrawal,
  TeamVolumeSummary,
  UserProfile,
  WithdrawalRecord,
} from '../lib/services';
import { ConfirmDialog } from './ConfirmDialog';
import { CommunityModal } from './CommunityModal';
import { CommunityPanel } from './CommunityPanel';
import { DepositMethodBadge } from './DepositMethodBadge';
import { RoulettePanel } from './RoulettePanel';

type NavTab =
  | 'overview'
  | 'plans'
  | 'deposit'
  | 'withdraw'
  | 'team'
  | 'milestones'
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
  const [downlineMembers, setDownlineMembers] = useState<DownlineMemberRecord[]>([]);
  const [networkSummary, setNetworkSummary] = useState<NetworkSummary>({
    totalDownlines: 0,
    l1Count: 0,
    l2Count: 0,
    l3Count: 0,
    l1BonusEarned: 0,
    l2BonusEarned: 0,
    l3BonusEarned: 0,
    totalBonusEarned: 0,
  });
  const [downlineFilter, setDownlineFilter] = useState<'all' | 1 | 2 | 3>('all');
  const [referralBonuses, setReferralBonuses] = useState<ReferralBonusRecord[]>([]);
  const [totalBonusEarned, setTotalBonusEarned] = useState(0);
  const [teamVolume, setTeamVolume] = useState<TeamVolumeSummary>({
    totalVolume: 0,
    payingDownlines: 0,
    totalDownlines: 0,
    l1Count: 0,
    l2Count: 0,
    l3Count: 0,
  });
  const [milestoneClaims, setMilestoneClaims] = useState<MilestoneClaimRecord[]>([]);
  const [teamError, setTeamError] = useState('');
  const [claimingThreshold, setClaimingThreshold] = useState<number | null>(null);
  const [milestoneMsg, setMilestoneMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [config, setConfig] = useState<AppConfig>({
    activeDepositQrUrl: '',
    gcashQrUrl: '',
    mayaQrUrl: '',
    communityChatLink: '',
    communityQrUrl: '',
  });
  const [communityModalOpen, setCommunityModalOpen] = useState(showWelcomeCommunityModal);
  const [settlementNotice, setSettlementNotice] = useState<SettlementSummary | null>(null);
  const [dataError, setDataError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const [depositQrSlot, setDepositQrSlot] = useState<'gcash' | 'maya'>('gcash');
  const [depositQrFailed, setDepositQrFailed] = useState<{ gcash: boolean; maya: boolean }>({
    gcash: false,
    maya: false,
  });

  // Plans state
  const [pendingTier, setPendingTier] = useState<InvestmentTier | null>(null);
  const [planBusy, setPlanBusy] = useState(false);
  const [planMessage, setPlanMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Deposit state
  const [depositAmount, setDepositAmount] = useState('');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [depositBusy, setDepositBusy] = useState(false);
  const [depositMsg, setDepositMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [lastSubmittedDeposit, setLastSubmittedDeposit] = useState<{
    method: DepositMethod;
    amount: number;
    referenceNumber: string;
  } | null>(null);
  const [qrDownloadStatus, setQrDownloadStatus] = useState<{
    gcash: 'idle' | 'downloading' | 'saved' | 'fallback';
    maya: 'idle' | 'downloading' | 'saved' | 'fallback';
  }>({ gcash: 'idle', maya: 'idle' });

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

  const loadPortfolio = useCallback(async (settle = false) => {
    setRefreshing(true);
    try {
      const payload = await fetchPortfolio(settle);
      setProfile(payload.profile);
      if (payload.profile.withdrawalMethod) {
        setPayoutMethod(payload.profile.withdrawalMethod);
      }
      if (payload.profile.accountName && !accountName) {
        setAccountName(payload.profile.accountName);
      }
      if (payload.profile.accountNumber && !accountNumber) {
        setAccountNumber(payload.profile.accountNumber);
      }
      setInvestments(payload.investments);
      setDeposits(payload.deposits);
      setWithdrawals(payload.withdrawals);
      setRouletteLogs(payload.rouletteLogs);
      setConfig(payload.config);
      setDepositQrFailed({ gcash: false, maya: false });
      setDataError('');
      if (payload.settlement.cyclesSettled > 0) {
        setSettlementNotice(payload.settlement);
      }
    } catch (err) {
      setDataError(
        err instanceof Error
          ? err.message
          : 'Unable to load live portfolio data from Supabase.'
      );
    } finally {
      setRefreshing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadPortfolio(true);
  }, [loadPortfolio]);

  const loadTeamOverview = useCallback(async () => {
    try {
      const overview = await fetchUserTeamOverview();
      setDownlineMembers(overview.downlineMembers || []);
      setNetworkSummary(
        overview.networkSummary || {
          totalDownlines: overview.teamVolume.totalDownlines,
          l1Count: overview.teamVolume.l1Count,
          l2Count: overview.teamVolume.l2Count,
          l3Count: overview.teamVolume.l3Count,
          l1BonusEarned: 0,
          l2BonusEarned: 0,
          l3BonusEarned: 0,
          totalBonusEarned: overview.totalBonusEarned,
        }
      );
      setReferralBonuses(overview.bonuses);
      setTotalBonusEarned(overview.totalBonusEarned);
      setTeamVolume(overview.teamVolume);
      setMilestoneClaims(overview.milestoneClaims);
      setTeamError('');
    } catch (err) {
      setTeamError(
        err instanceof Error
          ? err.message
          : 'Unable to load referral bonuses and milestones.'
      );
    }
  }, []);

  useEffect(() => {
    if ((activeTab === 'team' || activeTab === 'milestones') && profile.referralCode) {
      void loadTeamOverview();
    }
  }, [activeTab, profile.referralCode, loadTeamOverview]);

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

  const filteredDownlines = useMemo(
    () =>
      downlineFilter === 'all'
        ? downlineMembers
        : downlineMembers.filter((m) => m.level === downlineFilter),
    [downlineMembers, downlineFilter]
  );

  const hasWithdrawInput = withdrawAmount.trim().length > 0;
  const parsedWithdrawAmount = hasWithdrawInput ? Number(withdrawAmount) : 0;
  const withdrawBreakdown = useMemo(
    () => calculateWithdrawalBreakdown(parsedWithdrawAmount),
    [parsedWithdrawAmount]
  );
  const withdrawValidationError = useMemo(() => {
    if (!hasWithdrawInput) return null;
    if (!Number.isFinite(parsedWithdrawAmount) || parsedWithdrawAmount < WITHDRAWAL_MIN_AMOUNT) {
      return 'Minimum withdrawal is ₱150.00 (requires at least ₱157.50 balance with 5% fee).';
    }
    if (profile.balance < withdrawBreakdown.totalDeducted) {
      return `Insufficient wallet balance. Withdrawing ${formatPhp(withdrawBreakdown.amount)} requires at least ${formatPhp(withdrawBreakdown.totalDeducted)} (includes ${formatPhp(withdrawBreakdown.feeAmount)} 5% fee).`;
    }
    return null;
  }, [hasWithdrawInput, parsedWithdrawAmount, profile.balance, withdrawBreakdown]);
  const canSubmitWithdraw =
    !withdrawBusy &&
    hasWithdrawInput &&
    Number.isFinite(parsedWithdrawAmount) &&
    parsedWithdrawAmount >= WITHDRAWAL_MIN_AMOUNT &&
    profile.balance >= withdrawBreakdown.totalDeducted;

  const referralUrl = `${window.location.origin}/?ref=${profile.referralCode}`;

  const navItems: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'plans', label: 'Plans', icon: Layers },
    { id: 'deposit', label: 'Deposit', icon: ArrowDownToLine },
    { id: 'withdraw', label: 'Withdraw', icon: ArrowUpFromLine },
    { id: 'team', label: 'Team & MLM', icon: Users },
    { id: 'milestones', label: 'Milestones', icon: Trophy },
    { id: 'coupons', label: 'Coupons', icon: Ticket },
    { id: 'roulette', label: 'Roulette', icon: Dices },
  ];

  async function handleConfirmInvest() {
    if (!pendingTier) return;
    setPlanBusy(true);
    setPlanMessage(null);
    try {
      await purchaseInvestment(pendingTier);
      setPlanMessage({
        type: 'ok',
        text: `Allocated ${pendingTier.name} (${formatPhp(pendingTier.cost)}). Daily yield begins after 24 hours.`,
      });
      setPendingTier(null);
      await loadPortfolio(false);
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
    setLastSubmittedDeposit(null);
    const selectedMethod = depositQrSlot;
    if (selectedMethod !== 'gcash' && selectedMethod !== 'maya') {
      setDepositMsg({
        type: 'err',
        text: 'Select GCash or Maya before submitting your deposit.',
      });
      return;
    }
    setDepositBusy(true);
    try {
      const amount = Number(depositAmount);
      const trimmedRef = referenceNumber.trim();
      await submitDeposit(amount, trimmedRef, selectedMethod);
      const methodLabel = formatDepositMethodLabel(selectedMethod);
      setDepositAmount('');
      setReferenceNumber('');
      setLastSubmittedDeposit({
        method: selectedMethod,
        amount,
        referenceNumber: trimmedRef,
      });
      setDepositMsg({
        type: 'ok',
        text: `${methodLabel} deposit reference submitted. Balance updates once an administrator approves your transaction.`,
      });
      await loadPortfolio(false);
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
      await savePayoutAccount({
        withdrawalMethod: payoutMethod,
        accountName,
        accountNumber,
      });
      setPayoutSaveMsg({ type: 'ok', text: 'Default payout account updated.' });
      await loadPortfolio(false);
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
    if (withdrawValidationError) {
      setWithdrawMsg({ type: 'err', text: withdrawValidationError });
      return;
    }
    setWithdrawBusy(true);
    try {
      const result = await submitWithdrawal({
        amount: Number(withdrawAmount),
        withdrawalMethod: payoutMethod,
        accountName,
        accountNumber,
      });
      setWithdrawAmount('');
      setWithdrawMsg({
        type: 'ok',
        text: `Withdrawal submitted for ${formatPhp(result.amount)} net payout. ${formatPhp(result.totalDeducted)} (${formatPhp(result.amount)} + ${formatPhp(result.feeAmount)} 5% fee) has been reserved from your wallet balance pending review.`,
      });
      await loadPortfolio(false);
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
      const credited = await redeemCoupon(couponInput);
      setCouponInput('');
      setCouponMsg({
        type: 'ok',
        text: `Coupon redeemed. ${formatPhp(credited)} has been credited to your wallet balance.`,
      });
      await loadPortfolio(false);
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

  const activeSlotLabel = depositQrSlot === 'gcash' ? 'GCash' : 'Maya';
  const activeSlotUrl = depositQrSlot === 'gcash' ? config.gcashQrUrl : config.mayaQrUrl;
  const activeSlotHasQr =
    isSafeHttpUrl(activeSlotUrl) && !depositQrFailed[depositQrSlot];
  const activeSlotDownloadStatus = qrDownloadStatus[depositQrSlot];

  async function handleDownloadDepositQr(slot: 'gcash' | 'maya') {
    const url = slot === 'gcash' ? config.gcashQrUrl : config.mayaQrUrl;
    if (!isSafeHttpUrl(url) || qrDownloadStatus[slot] === 'downloading') return;

    setQrDownloadStatus((prev) => ({ ...prev, [slot]: 'downloading' }));
    const getExt = (mime: string, rawUrl: string): string => {
      const m = mime.toLowerCase();
      if (m.includes('png')) return 'png';
      if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
      if (m.includes('webp')) return 'webp';
      if (m.includes('gif')) return 'gif';
      if (m.includes('svg')) return 'svg';
      try {
        const pathname = new URL(rawUrl).pathname.toLowerCase();
        const match = pathname.match(/\.(png|jpe?g|webp|gif|svg)$/);
        if (match) return match[1] === 'jpeg' ? 'jpg' : match[1];
      } catch {
        // ignore URL parse error and default to png
      }
      return 'png';
    };

    try {
      const response = await fetch(url, { mode: 'cors', credentials: 'omit' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.blob();
      if (!blob.type.startsWith('image/')) throw new Error('Invalid image response');

      const ext = getExt(blob.type || response.headers.get('content-type') || '', url);
      const filename = `alphaxinvest-${slot}-qr.${ext}`;
      const objectUrl = URL.createObjectURL(blob);

      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
      setQrDownloadStatus((prev) => ({ ...prev, [slot]: 'saved' }));
      window.setTimeout(() => {
        setQrDownloadStatus((prev) =>
          prev[slot] === 'saved' ? { ...prev, [slot]: 'idle' } : prev
        );
      }, 3000);
    } catch {
      // Cross-origin or restricted mobile webview fallback: open original QR image safely via anchor
      const fallbackLink = document.createElement('a');
      fallbackLink.href = url;
      fallbackLink.target = '_blank';
      fallbackLink.rel = 'noopener noreferrer';
      document.body.appendChild(fallbackLink);
      fallbackLink.click();
      document.body.removeChild(fallbackLink);
      setQrDownloadStatus((prev) => ({ ...prev, [slot]: 'fallback' }));
    }
  }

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

          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <button
              type="button"
              onClick={() => {
                void loadPortfolio(false);
                if (activeTab === 'team') void loadTeamOverview();
              }}
              disabled={refreshing}
              aria-label="Refresh portfolio"
              className="p-2 rounded-lg text-[#524c41] hover:bg-[#f5efe0] disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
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
          {dataError && (
            <div className="bg-[#fef2f2] border border-[#fecaca] rounded-xl px-5 py-3.5 text-sm text-[#991b1b]">
              {dataError}
            </div>
          )}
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
                      Live balance verified in Supabase PostgreSQL. Completed 24-hour cycles credit automatically whenever you open your account.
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

                  {/* GCash / Maya Toggle Tabs */}
                  <div
                    role="tablist"
                    aria-label="Deposit QR payment method"
                    className="w-full max-w-60 grid grid-cols-2 gap-1 p-1 bg-[#f5efe0] rounded-lg mb-4"
                  >
                    {(
                      [
                        { id: 'gcash' as const, label: 'GCash' },
                        { id: 'maya' as const, label: 'Maya' },
                      ]
                    ).map((slot) => (
                      <button
                        key={slot.id}
                        type="button"
                        role="tab"
                        aria-selected={depositQrSlot === slot.id}
                        onClick={() => setDepositQrSlot(slot.id)}
                        className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                          depositQrSlot === slot.id
                            ? 'bg-white text-[#1a1814] shadow-sm'
                            : 'text-[#524c41] hover:text-[#1a1814]'
                        }`}
                      >
                        {slot.label}
                      </button>
                    ))}
                  </div>

                  {activeSlotHasQr ? (
                    <div className="flex flex-col items-center w-60 space-y-3">
                      <img
                        src={activeSlotUrl}
                        alt={`Official AlphaXInvest ${activeSlotLabel} Deposit QR Code`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setDepositQrFailed((prev) => ({ ...prev, [depositQrSlot]: true }))
                        }
                        className="w-60 h-60 object-contain rounded-lg border border-[#e7e0d0] bg-[#fcfbf7] p-2"
                      />
                      <button
                        type="button"
                        onClick={() => void handleDownloadDepositQr(depositQrSlot)}
                        disabled={activeSlotDownloadStatus === 'downloading'}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#8c670d] hover:bg-[#735309] text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-60"
                      >
                        {activeSlotDownloadStatus === 'saved' ? (
                          <Check className="w-4 h-4 shrink-0" />
                        ) : (
                          <Download className="w-4 h-4 shrink-0" />
                        )}
                        {activeSlotDownloadStatus === 'downloading'
                          ? 'Downloading...'
                          : activeSlotDownloadStatus === 'saved'
                          ? 'QR Saved'
                          : 'Download QR Code'}
                      </button>
                      {activeSlotDownloadStatus === 'fallback' && (
                        <p className="text-[11px] text-[#92400e] bg-[#fffbeb] border border-[#fde68a] rounded-lg px-3 py-2 leading-relaxed w-full">
                          Long-press the QR image to save it to your device.{' '}
                          <a
                            href={activeSlotUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="underline font-medium text-[#8c670d] hover:text-[#735309]"
                          >
                            Open QR image
                          </a>
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="w-60 h-60 rounded-lg border border-[#e7e0d0] bg-[#fcfbf7] flex flex-col items-center justify-center px-4">
                      <QrCode className="w-10 h-10 text-[#c29523] mb-2" />
                      <p className="text-xs font-medium text-[#524c41]">
                        {activeSlotLabel}: Not yet configured
                      </p>
                      <p className="text-xs text-[#787061] mt-1">
                        Wait for an administrator to publish the official {activeSlotLabel} deposit QR code before sending funds.
                      </p>
                    </div>
                  )}
                  <ol className="mt-5 text-left text-xs text-[#524c41] space-y-1.5 list-decimal list-inside w-full">
                    <li>Select GCash or Maya and scan or download the QR code.</li>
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
                      <span className="block text-xs font-medium text-[#524c41] mb-1.5">
                        Deposit Type (synced with QR selection)
                      </span>
                      <div
                        role="radiogroup"
                        aria-label="Deposit payment method"
                        className="grid grid-cols-2 gap-2.5"
                      >
                        {(
                          [
                            {
                              id: 'gcash' as const,
                              label: 'GCash',
                              activeCls:
                                'bg-[#eff6ff] border-[#3b82f6] text-[#1d4ed8] ring-1 ring-[#bfdbfe]',
                            },
                            {
                              id: 'maya' as const,
                              label: 'Maya',
                              activeCls:
                                'bg-[#ecfdf5] border-[#10b981] text-[#047857] ring-1 ring-[#a7f3d0]',
                            },
                          ]
                        ).map((opt) => {
                          const selected = depositQrSlot === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              onClick={() => setDepositQrSlot(opt.id)}
                              className={`py-2.5 px-3 rounded-lg border text-xs font-semibold transition-colors ${
                                selected
                                  ? opt.activeCls
                                  : 'bg-[#fcfbf7] border-[#e7e0d0] text-[#524c41] hover:bg-[#faf8f3]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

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

                    {/* Live Confirmation / Receipt Summary */}
                    <div className="p-3.5 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg space-y-2 text-xs">
                      <p className="font-medium text-[#787061]">Submission Summary</p>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#524c41]">Deposit Type</span>
                        <DepositMethodBadge method={depositQrSlot} />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#524c41]">Amount</span>
                        <span className="font-mono font-semibold tabular-nums text-[#1a1814]">
                          {Number(depositAmount) > 0 ? formatPhp(Number(depositAmount)) : '—'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[#524c41]">Reference #</span>
                        <span className="font-mono text-[#1a1814] truncate max-w-[180px]">
                          {referenceNumber.trim() || '—'}
                        </span>
                      </div>
                    </div>

                    {depositMsg && (
                      <div
                        className={`p-3 rounded-lg border text-xs space-y-2 ${
                          depositMsg.type === 'ok'
                            ? 'bg-[#f0fdf4] border-[#bbf7d0] text-[#166534]'
                            : 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
                        }`}
                      >
                        <p>{depositMsg.text}</p>
                        {depositMsg.type === 'ok' && lastSubmittedDeposit && (
                          <div className="pt-2 border-t border-[#bbf7d0] flex flex-wrap items-center justify-between gap-2 text-[#14532d]">
                            <span className="inline-flex items-center gap-2">
                              <DepositMethodBadge method={lastSubmittedDeposit.method} />
                              <span className="font-mono font-semibold tabular-nums">
                                {formatPhp(lastSubmittedDeposit.amount)}
                              </span>
                            </span>
                            <span className="font-mono">
                              Ref: {lastSubmittedDeposit.referenceNumber}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={depositBusy}
                      className="w-full py-3 px-5 bg-[#8c670d] hover:bg-[#735309] text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
                    >
                      {depositBusy
                        ? 'Submitting...'
                        : `Submit ${activeSlotLabel} Deposit Request`}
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
                          <th className="text-left px-4 py-3">Deposit Type</th>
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
                            <td className="px-4 py-3 whitespace-nowrap">
                              <DepositMethodBadge method={dep.paymentMethod} />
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
                  A {Math.round(WITHDRAWAL_FEE_RATE * 100)}% processing fee is added on top of your requested payout. Rejected requests refund the full total deducted automatically.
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
                        Withdrawal Amount (PHP)
                      </label>
                      <input
                        id="wd-amount"
                        type="number"
                        min={WITHDRAWAL_MIN_AMOUNT}
                        step="0.01"
                        required
                        placeholder="150.00"
                        value={withdrawAmount}
                        onChange={(e) => {
                          setWithdrawAmount(e.target.value);
                          if (withdrawMsg) setWithdrawMsg(null);
                        }}
                        className={`w-full px-4 py-2.5 bg-[#fcfbf7] border rounded-lg text-sm font-mono tabular-nums text-[#1a1814] focus:bg-white ${
                          withdrawValidationError
                            ? 'border-[#dc2626] focus:border-[#dc2626]'
                            : 'border-[#e7e0d0] focus:border-[#c29523]'
                        }`}
                      />
                      <p className="text-xs text-[#787061] mt-1.5">
                        Minimum withdrawal: ₱150.00 (requires at least ₱157.50 balance with 5% fee).
                      </p>
                    </div>

                    {withdrawBreakdown.amount > 0 && (
                      <div className="bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg px-4 py-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between text-[#524c41]">
                          <span>Withdrawal Amount (You Receive)</span>
                          <span className="font-mono tabular-nums font-medium text-[#1a1814]">
                            {formatPhp(withdrawBreakdown.amount)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[#524c41]">
                          <span>5% Processing Fee</span>
                          <span className="font-mono tabular-nums font-medium text-[#1a1814]">
                            {formatPhp(withdrawBreakdown.feeAmount)}
                          </span>
                        </div>
                        <div className="pt-2 border-t border-[#e7e0d0] flex items-center justify-between font-semibold">
                          <span className="text-[#1a1814]">Total Deducted from Wallet</span>
                          <span
                            className={`font-mono tabular-nums ${
                              profile.balance < withdrawBreakdown.totalDeducted
                                ? 'text-[#991b1b]'
                                : 'text-[#8c670d]'
                            }`}
                          >
                            {formatPhp(withdrawBreakdown.totalDeducted)}
                          </span>
                        </div>
                      </div>
                    )}

                    {withdrawValidationError && (
                      <div className="p-3 rounded-lg border bg-[#fef2f2] border-[#fecaca] text-xs text-[#991b1b]">
                        {withdrawValidationError}
                      </div>
                    )}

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
                      disabled={!canSubmitWithdraw}
                      className="w-full py-3 px-5 bg-[#8c670d] hover:bg-[#735309] text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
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
                          <th className="text-right px-4 py-3">Requested Payout</th>
                          <th className="text-right px-4 py-3">5% Fee</th>
                          <th className="text-right px-4 py-3">Total Deducted</th>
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
                            <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-[#1a1814] whitespace-nowrap">
                              {formatPhp(wd.amount)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-[#524c41] whitespace-nowrap">
                              {formatPhp(wd.feeAmount)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-[#8c670d] whitespace-nowrap">
                              {formatPhp(wd.totalDeducted)}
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
                <p className="text-xs text-[#8c670d] mt-1.5 font-medium">
                  Note: Referral rewards (L1: 25% · L2: 2% · L3: 1%) apply strictly to each downline member&apos;s very first plan purchase only.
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

              {teamError && (
                <div className="p-3.5 bg-[#fef2f2] border border-[#fecaca] rounded-xl text-xs text-[#991b1b]">
                  {teamError}
                </div>
              )}

              {/* 3-Level First-Plan Referral Bonus Breakdown */}
              <div className="bg-white border border-[#e7e0d0] rounded-xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                  <div>
                    <h3 className="font-display text-2xl font-semibold text-[#1a1814]">
                      3-Level First-Plan Referral Bonus
                    </h3>
                    <p className="text-xs text-[#524c41] mt-1">
                      Bonuses apply strictly to each downline member&apos;s very first investment plan purchase only. Subsequent plan purchases do not generate referral commissions.
                    </p>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <p className="text-[11px] text-[#787061]">Total Bonus Earned</p>
                    <p className="font-mono text-xl font-semibold text-[#8c670d] tabular-nums">
                      {formatPhp(totalBonusEarned)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {REFERRAL_BONUS_RATES.map((tier) => {
                    const count =
                      tier.level === 1
                        ? networkSummary.l1Count
                        : tier.level === 2
                        ? networkSummary.l2Count
                        : networkSummary.l3Count;
                    return (
                      <div
                        key={tier.level}
                        className="bg-[#fcfbf7] border border-[#e7e0d0] rounded-xl p-5 flex items-start justify-between gap-3"
                      >
                        <div>
                          <p className="text-xs font-medium text-[#787061]">{tier.label}</p>
                          <p className="font-mono text-3xl font-semibold text-[#1a1814] tabular-nums mt-1">
                            {tier.percentage}%
                          </p>
                          <p className="text-xs text-[#524c41] mt-1">{tier.description}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-[11px] text-[#787061]">Members</p>
                          <p className="font-mono text-sm font-semibold text-[#8c670d] tabular-nums">
                            {count}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Live Referral Bonus History */}
              <div className="bg-white border border-[#e7e0d0] rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-[#e7e0d0] flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-[#1a1814]">Referral Bonus History</h3>
                  <span className="text-xs text-[#787061] tabular-nums">
                    {referralBonuses.length} payouts
                  </span>
                </div>
                {referralBonuses.length === 0 ? (
                  <div className="px-6 py-10 text-center text-sm text-[#787061]">
                    No first-plan referral bonuses earned yet. Bonuses credit automatically when your downlines purchase their first plan.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-[#fcfbf7] border-b border-[#e7e0d0] text-xs font-medium text-[#787061]">
                          <th className="text-left px-6 py-3">Date</th>
                          <th className="text-left px-4 py-3">Level</th>
                          <th className="text-left px-4 py-3">Downline</th>
                          <th className="text-right px-4 py-3">First Plan</th>
                          <th className="text-right px-4 py-3">Rate</th>
                          <th className="text-right px-6 py-3">Bonus Credited</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e7e0d0]">
                        {referralBonuses.map((b) => (
                          <tr key={b.id} className="hover:bg-[#faf8f3]">
                            <td className="px-6 py-3 text-xs text-[#524c41] whitespace-nowrap">
                              {formatShortDate(b.createdAt)}
                            </td>
                            <td className="px-4 py-3 text-xs font-medium text-[#8c670d] whitespace-nowrap">
                              Level {b.level}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-[#1a1814]">
                              {b.downlineMaskedMobile || b.downlineUserId.slice(0, 10)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-[#524c41]">
                              {formatPhp(b.planCost)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums text-[#524c41]">
                              {b.percentage}%
                            </td>
                            <td className="px-6 py-3 text-right font-mono font-semibold tabular-nums text-[#166534]">
                              +{formatPhp(b.bonusAmount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Permanently Embedded Community Assets (Independent Fields) */}
              <CommunityPanel config={config} />

              <div className="bg-white border border-[#e7e0d0] rounded-xl overflow-hidden">
                <div className="px-6 py-5 border-b border-[#e7e0d0] space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                    <div>
                      <h3 className="font-display text-2xl font-semibold text-[#1a1814]">
                        3-Level Downline Members
                      </h3>
                      <p className="text-xs text-[#524c41] mt-0.5">
                        Every invited member across Levels 1–3 with their first plan status and exact bonus earned from your referral_bonuses ledger.
                      </p>
                    </div>
                    <div className="text-left sm:text-right shrink-0">
                      <p className="text-[11px] text-[#787061]">Network Summary</p>
                      <p className="text-xs font-mono font-semibold text-[#1a1814] tabular-nums">
                        {networkSummary.totalDownlines} members ·{' '}
                        <span className="text-[#8c670d]">
                          +{formatPhp(networkSummary.totalBonusEarned)}
                        </span>
                      </p>
                    </div>
                  </div>

                  {/* Level Filter Tabs with counts & reward subtotals */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                    {(
                      [
                        {
                          id: 'all' as const,
                          label: 'All',
                          count: networkSummary.totalDownlines,
                          subtotal: networkSummary.totalBonusEarned,
                        },
                        {
                          id: 1 as const,
                          label: 'Level 1 · 25%',
                          count: networkSummary.l1Count,
                          subtotal: networkSummary.l1BonusEarned,
                        },
                        {
                          id: 2 as const,
                          label: 'Level 2 · 2%',
                          count: networkSummary.l2Count,
                          subtotal: networkSummary.l2BonusEarned,
                        },
                        {
                          id: 3 as const,
                          label: 'Level 3 · 1%',
                          count: networkSummary.l3Count,
                          subtotal: networkSummary.l3BonusEarned,
                        },
                      ]
                    ).map((ft) => {
                      const active = downlineFilter === ft.id;
                      return (
                        <button
                          key={String(ft.id)}
                          type="button"
                          onClick={() => setDownlineFilter(ft.id)}
                          className={`text-left px-3.5 py-2.5 rounded-lg border transition-colors ${
                            active
                              ? 'bg-[#f9f3e3] border-[#c29523]'
                              : 'bg-[#fcfbf7] border-[#e7e0d0] hover:bg-[#f5efe0]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`text-xs font-semibold whitespace-nowrap ${
                                active ? 'text-[#8c670d]' : 'text-[#1a1814]'
                              }`}
                            >
                              {ft.label}
                            </span>
                            <span className="text-[11px] font-mono text-[#787061] tabular-nums">
                              {ft.count}
                            </span>
                          </div>
                          <p className="text-xs font-mono font-semibold text-[#8c670d] tabular-nums mt-1">
                            +{formatPhp(ft.subtotal)}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {filteredDownlines.length === 0 ? (
                  <div className="px-6 py-10 text-center text-sm text-[#787061]">
                    {downlineMembers.length === 0
                      ? 'No downline members yet. Share your invite link above to grow your 3-level network.'
                      : 'No members in this referral level yet.'}
                  </div>
                ) : (
                  <div className="divide-y divide-[#e7e0d0]">
                    {filteredDownlines.map((member) => {
                      const isPaid = member.status === 'paid';
                      return (
                        <div
                          key={member.userId}
                          className="p-4 sm:px-6 bg-white hover:bg-[#faf8f3] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-sm font-semibold text-[#1a1814] tabular-nums">
                                {member.maskedMobile}
                              </span>
                              <span className="px-2 py-0.5 text-[11px] font-mono font-semibold rounded border border-[#d5c8ad] bg-[#f9f3e3] text-[#8c670d] whitespace-nowrap">
                                L{member.level} · {member.ratePercentage}%
                              </span>
                              <span
                                className={`px-2 py-0.5 text-[11px] font-medium rounded border whitespace-nowrap ${
                                  isPaid
                                    ? 'bg-[#f0fdf4] border-[#bbf7d0] text-[#166534]'
                                    : 'bg-[#fcfbf7] border-[#e7e0d0] text-[#787061]'
                                }`}
                              >
                                {isPaid ? 'First Plan Paid' : 'No Plan Yet'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#787061]">
                              <span className="font-mono text-[#524c41]">
                                Code: {member.referralCode}
                              </span>
                              {isPaid && member.firstPlanAmount !== null && (
                                <span className="font-mono text-[#1a1814] tabular-nums">
                                  First Plan: {formatPhp(member.firstPlanAmount)}
                                  {member.firstPlanName ? ` (${member.firstPlanName})` : ''}
                                </span>
                              )}
                              <span>Joined {formatShortDate(member.joinedAt)}</span>
                            </div>
                          </div>

                          <div className="sm:text-right shrink-0 border-t sm:border-t-0 border-[#e7e0d0] pt-2.5 sm:pt-0 flex sm:block items-center justify-between">
                            <p className="text-[11px] text-[#787061]">Reward Earned</p>
                            <p
                              className={`font-mono text-base font-semibold tabular-nums ${
                                member.rewardEarned > 0 ? 'text-[#8c670d]' : 'text-[#787061]'
                              }`}
                            >
                              {member.rewardEarned > 0
                                ? `+${formatPhp(member.rewardEarned)}`
                                : formatPhp(0)}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* MILESTONES TAB */}
          {activeTab === 'milestones' && (
            <div className="space-y-6">
              <div>
                <div className="inline-flex items-center gap-2 text-xs font-medium text-[#8c670d] mb-1">
                  <Award className="w-4 h-4" />
                  <span>Team Volume Rewards</span>
                </div>
                <h2 className="font-display text-3xl font-semibold text-[#1a1814]">
                  Downline Investment Milestones
                </h2>
                <p className="text-sm text-[#524c41] mt-1">
                  Counts purchased plans from active paying members across Levels 1–2 only. Unfunded signups contribute ₱0.00.
                </p>
              </div>

              {teamError && (
                <div className="p-3.5 bg-[#fef2f2] border border-[#fecaca] rounded-xl text-xs text-[#991b1b]">
                  {teamError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white border border-[#e7e0d0] rounded-xl p-5">
                  <p className="text-xs text-[#787061] mb-1">
                    Total Downline Plans ({teamVolume.payingDownlines} paying / {teamVolume.totalDownlines} total)
                  </p>
                  <p className="font-mono text-2xl font-semibold text-[#1a1814] tabular-nums">
                    {formatPhp(teamVolume.totalVolume)}
                  </p>
                  <p className="text-[11px] text-[#787061] mt-1">Levels 1 &amp; 2 active plans only</p>
                </div>
                <div className="bg-white border border-[#e7e0d0] rounded-xl p-5">
                  <p className="text-xs text-[#787061] mb-1">Eligible Members (L1 + L2)</p>
                  <p className="font-mono text-2xl font-semibold text-[#1a1814] tabular-nums">
                    {teamVolume.l1Count + teamVolume.l2Count}
                  </p>
                  <p className="text-[11px] text-[#787061] mt-1 font-mono tabular-nums">
                    L1: {teamVolume.l1Count} · L2: {teamVolume.l2Count}
                  </p>
                </div>
                <div className="bg-white border border-[#e7e0d0] rounded-xl p-5">
                  <p className="text-xs text-[#787061] mb-1">Milestone Rewards Claimed</p>
                  <p className="font-mono text-2xl font-semibold text-[#8c670d] tabular-nums">
                    {formatPhp(milestoneClaims.reduce((sum, c) => sum + c.rewardAmount, 0))}
                  </p>
                  <p className="text-[11px] text-[#787061] mt-1 font-mono tabular-nums">
                    {milestoneClaims.length} / {MILESTONE_TIERS.length} tiers claimed
                  </p>
                </div>
              </div>

              <div className="bg-white border border-[#e7e0d0] rounded-xl p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div>
                    <h3 className="font-display text-2xl font-semibold text-[#1a1814]">
                      Reward Tiers
                    </h3>
                    <p className="text-xs text-[#524c41] mt-1">
                      Each milestone reward can be claimed once per account when your paying Level 1–2 downline volume meets the threshold.
                    </p>
                  </div>
                  <div className="text-left sm:text-right shrink-0">
                    <p className="text-[11px] text-[#787061]">
                      Total Downline Plans ({teamVolume.payingDownlines} paying / {teamVolume.totalDownlines} total)
                    </p>
                    <p className="font-mono text-2xl font-semibold text-[#1a1814] tabular-nums">
                      {formatPhp(teamVolume.totalVolume)}
                    </p>
                  </div>
                </div>

                {milestoneMsg && (
                  <div
                    className={`p-3 rounded-lg border text-xs ${
                      milestoneMsg.type === 'ok'
                        ? 'bg-[#f0fdf4] border-[#bbf7d0] text-[#166534]'
                        : 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
                    }`}
                  >
                    {milestoneMsg.text}
                  </div>
                )}

                <div className="divide-y divide-[#e7e0d0] border border-[#e7e0d0] rounded-xl overflow-hidden">
                  {MILESTONE_TIERS.map((tier) => {
                    const claimedRecord = milestoneClaims.find(
                      (c) => Number(c.milestoneThreshold) === tier.threshold
                    );
                    const isClaimed = Boolean(claimedRecord);
                    const isUnlocked = teamVolume.totalVolume >= tier.threshold;
                    const progressPct = Math.min(
                      100,
                      Math.round((teamVolume.totalVolume / tier.threshold) * 100)
                    );
                    const isBusy = claimingThreshold === tier.threshold;

                    return (
                      <div
                        key={tier.threshold}
                        className="p-4 sm:px-5 bg-white hover:bg-[#faf8f3] flex flex-col sm:flex-row sm:items-center gap-4"
                      >
                        <div className="flex-1 min-w-0 space-y-2">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <p className="text-sm font-medium text-[#1a1814]">
                              <span className="font-mono font-semibold tabular-nums">
                                {formatPhp(tier.threshold)}
                              </span>{' '}
                              <span className="text-[#787061]">L1–L2 team plans</span>
                            </p>
                            <p className="text-xs font-mono font-semibold text-[#8c670d] tabular-nums">
                              Reward: +{formatPhp(tier.reward)}
                            </p>
                          </div>
                          <div className="w-full h-2 bg-[#f5efe0] rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all duration-300 ${
                                isClaimed
                                  ? 'bg-[#166534]'
                                  : isUnlocked
                                  ? 'bg-[#8c670d]'
                                  : 'bg-[#c29523]/70'
                              }`}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-[#787061] font-mono tabular-nums">
                            <span>
                              {formatPhp(Math.min(teamVolume.totalVolume, tier.threshold))} / {formatPhp(tier.threshold)}
                            </span>
                            <span>{progressPct}%</span>
                          </div>
                        </div>

                        <div className="sm:w-32 shrink-0 flex sm:justify-end">
                          {isClaimed ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#166534]">
                              <Check className="w-3.5 h-3.5" />
                              Claimed
                            </span>
                          ) : isUnlocked ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={async () => {
                                setMilestoneMsg(null);
                                setClaimingThreshold(tier.threshold);
                                try {
                                  const res = await claimMilestoneReward(tier.threshold);
                                  setMilestoneMsg({
                                    type: 'ok',
                                    text: `Milestone reward claimed! ${formatPhp(res.rewardAmount)} credited to your wallet balance.`,
                                  });
                                  await Promise.all([loadTeamOverview(), loadPortfolio(false)]);
                                } catch (err) {
                                  setMilestoneMsg({
                                    type: 'err',
                                    text:
                                      err instanceof Error
                                        ? err.message
                                        : 'Unable to claim milestone reward.',
                                  });
                                } finally {
                                  setClaimingThreshold(null);
                                }
                              }}
                              className="w-full sm:w-auto px-4 py-2 bg-[#8c670d] hover:bg-[#735309] text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
                            >
                              {isBusy ? 'Claiming...' : 'Claim'}
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#787061]">
                              <Lock className="w-3.5 h-3.5" />
                              Locked
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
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
                  Enter an official single-use AlphaXInvest coupon code to credit your wallet balance instantly via database transaction.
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
            <RoulettePanel
              profile={profile}
              logs={rouletteLogs}
              onSpun={() => void loadPortfolio(false)}
            />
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
