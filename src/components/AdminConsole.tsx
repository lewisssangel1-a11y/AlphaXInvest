import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Award,
  Dices,
  ExternalLink,
  Gift,
  LogOut,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Ticket,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  formatDepositMethodLabel,
  formatPhp,
  formatShortDate,
  isSafeHttpUrl,
} from '../lib/constants';
import {
  adminApproveDeposit,
  adminApproveWithdrawal,
  adminCreateCoupon,
  adminDeleteCoupon,
  adminDeleteUser,
  adminMarkWithdrawalPaid,
  adminRejectDeposit,
  adminRejectWithdrawal,
  adminSaveCommunityChatLink,
  adminSaveConfigField,
  adminUploadQrAsset,
  AppConfig,
  CouponRecord,
  DepositRecord,
  fetchAdminOverview,
  MilestoneClaimRecord,
  ReferralBonusRecord,
  RouletteLogRecord,
  UserProfile,
  WithdrawalRecord,
} from '../lib/services';
import { ConfirmDialog } from './ConfirmDialog';
import { DepositMethodBadge } from './DepositMethodBadge';

type AdminTab =
  | 'deposits'
  | 'withdrawals'
  | 'bonuses'
  | 'milestones'
  | 'config'
  | 'coupons'
  | 'roulette'
  | 'users';

interface PendingAction {
  kind:
    | 'approve-deposit'
    | 'reject-deposit'
    | 'approve-withdrawal'
    | 'reject-withdrawal'
    | 'paid-withdrawal'
    | 'delete-coupon'
    | 'delete-user';
  id: string;
  referralCode?: string;
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'gold' | 'danger' | 'neutral';
}

export function AdminConsole() {
  // Isolated admin session verified via HttpOnly cookie signed with SESSION_SECRET
  const [authenticated, setAuthenticated] = useState(false);
  const [adminUsername, setAdminUsername] = useState('');
  const [checkingSession, setCheckingSession] = useState(true);
  const [loginUser, setLoginUser] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Console state
  const [tab, setTab] = useState<AdminTab>('deposits');
  const [searchQuery, setSearchQuery] = useState('');
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [dataError, setDataError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const [deposits, setDeposits] = useState<DepositRecord[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalRecord[]>([]);
  const [coupons, setCoupons] = useState<CouponRecord[]>([]);
  const [rouletteLogs, setRouletteLogs] = useState<RouletteLogRecord[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [referralBonuses, setReferralBonuses] = useState<ReferralBonusRecord[]>([]);
  const [milestoneClaims, setMilestoneClaims] = useState<MilestoneClaimRecord[]>([]);
  const [config, setConfig] = useState<AppConfig>({
    activeDepositQrUrl: '',
    gcashQrUrl: '',
    mayaQrUrl: '',
    communityChatLink: '',
    communityQrUrl: '',
  });
  const [gcashUrlInput, setGcashUrlInput] = useState('');
  const [mayaUrlInput, setMayaUrlInput] = useState('');
  const [chatLinkInput, setChatLinkInput] = useState('');
  const [savingChatLink, setSavingChatLink] = useState(false);
  const [savingGcashQr, setSavingGcashQr] = useState(false);
  const [savingMayaQr, setSavingMayaQr] = useState(false);
  const [uploadingGcashQr, setUploadingGcashQr] = useState(false);
  const [uploadingMayaQr, setUploadingMayaQr] = useState(false);
  const [uploadingCommunityQr, setUploadingCommunityQr] = useState(false);
  const [configMsg, setConfigMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [newCouponCode, setNewCouponCode] = useState('');
  const [newCouponAmount, setNewCouponAmount] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponMsg, setCouponMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [queueMsg, setQueueMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [usersMsg, setUsersMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const gcashFileRef = useRef<HTMLInputElement | null>(null);
  const mayaFileRef = useRef<HTMLInputElement | null>(null);
  const communityFileRef = useRef<HTMLInputElement | null>(null);

  // Restore isolated admin session cookie without conflicting with user sessions
  useEffect(() => {
    let active = true;
    void fetch('/api/admin/session', {
      method: 'GET',
      credentials: 'include',
    })
      .then(async (res) => {
        if (!active) return;
        if (res.ok) {
          const data = await res.json().catch(() => ({}));
          if (data.authenticated) {
            setAuthenticated(true);
            setAdminUsername(String(data.username || ''));
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadOverview = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await fetchAdminOverview();
      setDeposits(data.deposits);
      setWithdrawals(data.withdrawals);
      setCoupons(data.coupons);
      setRouletteLogs(data.rouletteLogs);
      setUsers(data.users);
      setReferralBonuses(data.referralBonuses || []);
      setMilestoneClaims(data.milestoneClaims || []);
      setConfig(data.config);
      setGcashUrlInput(data.config.gcashQrUrl || '');
      setMayaUrlInput(data.config.mayaQrUrl || '');
      setChatLinkInput(data.config.communityChatLink);
      setDataError('');
    } catch (err) {
      setDataError(
        err instanceof Error
          ? err.message
          : 'Unable to load live data from Supabase.'
      );
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Load live Supabase PostgreSQL data once authenticated
  useEffect(() => {
    if (!authenticated) return;
    void loadOverview();
  }, [authenticated, loadOverview]);

  const userMobileMap = useMemo(() => {
    const map = new Map<string, string>();
    users.forEach((u) => map.set(u.id, u.mobileNumber));
    return map;
  }, [users]);

  const filteredDeposits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return deposits.filter((d) => {
      if (statusFilter !== 'all' && d.status !== statusFilter) return false;
      if (!q) return true;
      const mobile = (userMobileMap.get(d.userId) || '').toLowerCase();
      return (
        d.referenceNumber.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q) ||
        d.userId.toLowerCase().includes(q) ||
        mobile.includes(q)
      );
    });
  }, [deposits, searchQuery, statusFilter, userMobileMap]);

  const filteredWithdrawals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return withdrawals.filter((w) => {
      if (statusFilter !== 'all' && w.status !== statusFilter) return false;
      if (!q) return true;
      const mobile = (userMobileMap.get(w.userId) || '').toLowerCase();
      return (
        w.id.toLowerCase().includes(q) ||
        w.accountNumber.toLowerCase().includes(q) ||
        w.accountName.toLowerCase().includes(q) ||
        w.userId.toLowerCase().includes(q) ||
        mobile.includes(q)
      );
    });
  }, [withdrawals, searchQuery, statusFilter, userMobileMap]);

  const filteredUsers = useMemo(() => {
    const trimmed = userSearchQuery.trim();
    if (!trimmed) return users;
    const normalizedRefQuery = trimmed.toLowerCase();
    const normalizedMobileQuery = trimmed.replace(/[\s-]+/g, '').toLowerCase();
    return users.filter((u) => {
      const mobileMatch =
        normalizedMobileQuery.length > 0 &&
        u.mobileNumber.replace(/[\s-]+/g, '').toLowerCase().includes(normalizedMobileQuery);
      const referralMatch = u.referralCode.trim().toLowerCase().includes(normalizedRefQuery);
      return mobileMatch || referralMatch;
    });
  }, [users, userSearchQuery]);

  const rouletteTotals = useMemo(() => {
    return rouletteLogs.reduce(
      (acc, r) => ({
        bets: acc.bets + r.betAmount,
        payouts: acc.payouts + r.payout,
        houseProfit: acc.houseProfit + r.houseProfit,
        playerProfit: acc.playerProfit + r.playerProfit,
      }),
      { bets: 0, payouts: 0, houseProfit: 0, playerProfit: 0 }
    );
  }, [rouletteLogs]);

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError('');
    setLoginBusy(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ username: loginUser, password: loginPass }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.authenticated) {
        throw new Error(data.error || 'Invalid administrator credentials.');
      }
      setAuthenticated(true);
      setAdminUsername(String(data.username || loginUser));
      setLoginPass('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoginBusy(false);
    }
  }

  async function handleConfirmQueueAction() {
    if (!pendingAction) return;
    setActionBusy(true);
    setActionError(null);
    setQueueMsg(null);
    if (pendingAction.kind === 'delete-user') setUsersMsg(null);
    try {
      switch (pendingAction.kind) {
        case 'approve-deposit':
          await adminApproveDeposit(pendingAction.id);
          setQueueMsg({ type: 'ok', text: 'Deposit approved and credited to investor balance.' });
          break;
        case 'reject-deposit':
          await adminRejectDeposit(pendingAction.id);
          setQueueMsg({ type: 'ok', text: 'Deposit marked as rejected.' });
          break;
        case 'approve-withdrawal':
          await adminApproveWithdrawal(pendingAction.id);
          setQueueMsg({ type: 'ok', text: 'Withdrawal approved and queued for payout.' });
          break;
        case 'reject-withdrawal':
          await adminRejectWithdrawal(pendingAction.id);
          setQueueMsg({
            type: 'ok',
            text: 'Withdrawal rejected and full total deducted (payout + 5% fee) refunded.',
          });
          break;
        case 'paid-withdrawal':
          await adminMarkWithdrawalPaid(pendingAction.id);
          setQueueMsg({ type: 'ok', text: 'Withdrawal marked as paid.' });
          break;
        case 'delete-coupon':
          await adminDeleteCoupon(pendingAction.id);
          setCouponMsg({ type: 'ok', text: `Coupon ${pendingAction.id} deleted.` });
          break;
        case 'delete-user': {
          const result = await adminDeleteUser(pendingAction.id);
          const deletedCode = pendingAction.referralCode;
          setUsers((prev) =>
            prev
              .filter((u) => u.id !== result.deletedUserId)
              .map((u) =>
                deletedCode && u.referredBy === deletedCode
                  ? { ...u, referredBy: null }
                  : u
              )
          );
          const downlineNote =
            result.clearedDownlines > 0
              ? ` ${result.clearedDownlines} downline account${
                  result.clearedDownlines === 1 ? '' : 's'
                } preserved with referrer cleared.`
              : ' No downline accounts were affected.';
          setUsersMsg({
            type: 'ok',
            text: `Deleted user ${result.deletedMobile || result.deletedUserId}.${downlineNote}`,
          });
          break;
        }
      }
      setPendingAction(null);
      setActionError(null);
      await loadOverview();
    } catch (err) {
      const text = err instanceof Error ? err.message : 'Operation failed.';
      setActionError(text);
      if (pendingAction.kind === 'delete-coupon') {
        setCouponMsg({ type: 'err', text });
      } else if (pendingAction.kind === 'delete-user') {
        setUsersMsg({ type: 'err', text });
      } else {
        setQueueMsg({ type: 'err', text });
      }
    } finally {
      setActionBusy(false);
    }
  }

  // Resilient Supabase Storage uploads to admin-qr/ wrapped in try/catch/finally
  async function handleQrUpload(file: File | undefined, kind: 'gcash' | 'maya' | 'community') {
    if (!file) return;
    setConfigMsg(null);
    if (kind === 'gcash') setUploadingGcashQr(true);
    else if (kind === 'maya') setUploadingMayaQr(true);
    else setUploadingCommunityQr(true);

    try {
      const { config: nextConfig } = await adminUploadQrAsset(file, kind);
      setConfig(nextConfig);
      if (kind === 'gcash') setGcashUrlInput(nextConfig.gcashQrUrl || '');
      if (kind === 'maya') setMayaUrlInput(nextConfig.mayaQrUrl || '');
      setConfigMsg({
        type: 'ok',
        text:
          kind === 'gcash'
            ? 'GCash Deposit QR uploaded to admin-qr/ and published independently.'
            : kind === 'maya'
            ? 'Maya Deposit QR uploaded to admin-qr/ and published independently.'
            : 'Community QR uploaded to admin-qr/ and published independently.',
      });
    } catch (err) {
      setConfigMsg({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Storage upload failed. Verify the admin-qr bucket exists in Supabase Storage.',
      });
    } finally {
      if (kind === 'gcash') {
        setUploadingGcashQr(false);
        if (gcashFileRef.current) gcashFileRef.current.value = '';
      } else if (kind === 'maya') {
        setUploadingMayaQr(false);
        if (mayaFileRef.current) mayaFileRef.current.value = '';
      } else {
        setUploadingCommunityQr(false);
        if (communityFileRef.current) communityFileRef.current.value = '';
      }
    }
  }

  async function handleSaveDepositQrUrl(slot: 'gcash' | 'maya', rawUrl: string) {
    setConfigMsg(null);
    if (slot === 'gcash') setSavingGcashQr(true);
    else setSavingMayaQr(true);

    try {
      const field = slot === 'gcash' ? 'gcashQrUrl' : 'mayaQrUrl';
      const nextConfig = await adminSaveConfigField(field, rawUrl);
      setConfig(nextConfig);
      if (slot === 'gcash') setGcashUrlInput(nextConfig.gcashQrUrl || '');
      else setMayaUrlInput(nextConfig.mayaQrUrl || '');
      setConfigMsg({
        type: 'ok',
        text: rawUrl.trim()
          ? `${slot === 'gcash' ? 'GCash' : 'Maya'} Deposit QR URL saved independently.`
          : `${slot === 'gcash' ? 'GCash' : 'Maya'} Deposit QR cleared without affecting other slots.`,
      });
    } catch (err) {
      setConfigMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to update Deposit QR slot.',
      });
    } finally {
      if (slot === 'gcash') setSavingGcashQr(false);
      else setSavingMayaQr(false);
    }
  }

  async function handleSaveChatLink(e: React.FormEvent) {
    e.preventDefault();
    setConfigMsg(null);
    setSavingChatLink(true);
    try {
      const nextConfig = await adminSaveCommunityChatLink(chatLinkInput);
      setConfig(nextConfig);
      setConfigMsg({ type: 'ok', text: 'Community chat link updated independently.' });
    } catch (err) {
      setConfigMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save community link.',
      });
    } finally {
      setSavingChatLink(false);
    }
  }

  async function handleCreateCoupon(e: React.FormEvent) {
    e.preventDefault();
    setCouponMsg(null);
    setCouponBusy(true);
    try {
      const code = await adminCreateCoupon(newCouponCode, Number(newCouponAmount));
      setNewCouponCode('');
      setNewCouponAmount('');
      setCouponMsg({ type: 'ok', text: `Coupon ${code} created.` });
      await loadOverview();
    } catch (err) {
      setCouponMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to create coupon.',
      });
    } finally {
      setCouponBusy(false);
    }
  }

  async function handleAdminLogout() {
    try {
      await fetch('/api/admin/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
    } finally {
      setAuthenticated(false);
      setAdminUsername('');
    }
  }

  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#faf8f3] flex items-center justify-center p-6">
        <p className="text-sm text-[#524c41]">Loading administration console...</p>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-[#faf8f3] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-[#e7e0d0] rounded-xl p-8">
          <div className="mb-6">
            <p className="text-xs font-medium text-[#8c670d] mb-1">Restricted Console</p>
            <h1 className="font-display text-3xl font-semibold text-[#1a1814]">
              Operator Sign In
            </h1>
            <p className="text-sm text-[#524c41] mt-1.5">
              Enter your operator credentials to access live queues and settings.
            </p>
          </div>

          <form onSubmit={handleAdminLogin} className="space-y-4">
            <div>
              <label htmlFor="op-user" className="block text-xs font-medium text-[#524c41] mb-1.5">
                Username
              </label>
              <input
                id="op-user"
                type="text"
                required
                autoComplete="username"
                value={loginUser}
                onChange={(e) => setLoginUser(e.target.value)}
                className="w-full px-4 py-2.5 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg text-sm text-[#1a1814] focus:bg-white focus:border-[#c29523]"
              />
            </div>

            <div>
              <label htmlFor="op-pass" className="block text-xs font-medium text-[#524c41] mb-1.5">
                Password
              </label>
              <input
                id="op-pass"
                type="password"
                required
                autoComplete="current-password"
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                className="w-full px-4 py-2.5 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg text-sm text-[#1a1814] focus:bg-white focus:border-[#c29523]"
              />
            </div>

            {loginError && (
              <div className="p-3 bg-[#fef2f2] border border-[#fecaca] rounded-lg text-xs text-[#991b1b]">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={loginBusy}
              className="w-full py-3 px-5 bg-[#8c670d] hover:bg-[#735309] text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
            >
              {loginBusy ? 'Verifying...' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const pendingDepCount = deposits.filter((d) => d.status === 'pending').length;
  const pendingWdCount = withdrawals.filter((w) => w.status === 'pending').length;

  return (
    <div className="min-h-screen bg-[#faf8f3]">
      <header className="h-16 bg-white border-b border-[#e7e0d0] px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-2xl font-semibold text-[#1a1814] whitespace-nowrap">
            AlphaXInvest
          </span>
          <span className="text-xs text-[#787061] hidden sm:inline whitespace-nowrap">
            / Operations Console
          </span>
        </div>

        <div className="flex items-center gap-3 sm:gap-4 shrink-0">
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#fcfbf7] border border-[#e7e0d0] hover:bg-[#f5efe0] text-xs font-medium text-[#1a1814] rounded-lg whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          <span className="text-xs text-[#524c41] hidden sm:inline">
            Operator: <span className="font-medium text-[#1a1814]">{adminUsername}</span>
          </span>
          <button
            type="button"
            onClick={handleAdminLogout}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#fcfbf7] border border-[#e7e0d0] hover:bg-[#f5efe0] text-xs font-medium text-[#1a1814] rounded-lg whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </header>

      <main className="max-w-[1320px] mx-auto p-6 space-y-6">
        {dataError && (
          <div className="p-3.5 bg-[#fef2f2] border border-[#fecaca] rounded-xl text-xs text-[#991b1b]">
            {dataError}
          </div>
        )}

        {/* Navigation Segmented Bar */}
        <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-white border border-[#e7e0d0] rounded-xl">
          {(
            [
              { id: 'deposits', label: `Deposits (${pendingDepCount})`, icon: ArrowDownToLine },
              { id: 'withdrawals', label: `Withdrawals (${pendingWdCount})`, icon: ArrowUpFromLine },
              { id: 'bonuses', label: `Referral Bonuses (${referralBonuses.length})`, icon: Gift },
              { id: 'milestones', label: `Milestones (${milestoneClaims.length})`, icon: Award },
              { id: 'config', label: 'QR & Community', icon: QrCode },
              { id: 'coupons', label: 'Coupons', icon: Ticket },
              { id: 'roulette', label: 'Roulette Logs', icon: Dices },
              { id: 'users', label: `Investors (${users.length})`, icon: Users },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setStatusFilter('all');
                  setQueueMsg(null);
                }}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                  tab === item.id
                    ? 'bg-[#f9f3e3] text-[#8c670d]'
                    : 'text-[#524c41] hover:bg-[#faf8f3] hover:text-[#1a1814]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Reference Number Search & Status Filter */}
        {(tab === 'deposits' || tab === 'withdrawals') && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="relative w-full sm:max-w-sm">
              <Search className="w-4 h-4 text-[#787061] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  tab === 'deposits'
                    ? 'Search by reference number or mobile...'
                    : 'Search by transaction ID, account, or mobile...'
                }
                className="w-full pl-10 pr-4 py-2 bg-white border border-[#e7e0d0] rounded-lg text-sm text-[#1a1814] focus:border-[#c29523]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-white border border-[#e7e0d0] rounded-lg self-start">
              {(tab === 'deposits'
                ? ['all', 'pending', 'approved', 'rejected']
                : ['all', 'pending', 'approved', 'paid', 'rejected']
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium capitalize rounded-md whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-[#f9f3e3] text-[#8c670d]'
                      : 'text-[#524c41] hover:text-[#1a1814]'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        )}

        {queueMsg && (tab === 'deposits' || tab === 'withdrawals') && (
          <div
            className={`p-3.5 rounded-lg border text-sm ${
              queueMsg.type === 'ok'
                ? 'bg-[#f0fdf4] border-[#bbf7d0] text-[#166534]'
                : 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
            }`}
          >
            {queueMsg.text}
          </div>
        )}

        {/* DEPOSITS QUEUE */}
        {tab === 'deposits' && (
          <div className="bg-white border border-[#e7e0d0] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#fcfbf7] border-b border-[#e7e0d0] text-xs font-medium text-[#787061]">
                    <th className="text-left px-6 py-3">Date</th>
                    <th className="text-left px-4 py-3">Investor</th>
                    <th className="text-left px-4 py-3">Deposit Type</th>
                    <th className="text-left px-4 py-3">Reference #</th>
                    <th className="text-right px-4 py-3">Amount</th>
                    <th className="text-left px-4 py-3">Status</th>
                    <th className="text-right px-6 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e7e0d0]">
                  {filteredDeposits.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-10 text-center text-sm text-[#787061]">
                        No matching deposit records found.
                      </td>
                    </tr>
                  ) : (
                    filteredDeposits.map((dep) => {
                      const methodLabel = formatDepositMethodLabel(dep.paymentMethod);
                      return (
                        <tr key={dep.id} className="hover:bg-[#faf8f3]">
                          <td className="px-6 py-3 text-xs text-[#524c41] whitespace-nowrap">
                            {formatShortDate(dep.createdAt)}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-[#1a1814]">
                            {userMobileMap.get(dep.userId) || dep.userId.slice(0, 10)}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <DepositMethodBadge method={dep.paymentMethod} />
                          </td>
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-[#1a1814]">
                            {dep.referenceNumber}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#1a1814]">
                            {formatPhp(dep.amount)}
                          </td>
                          <td
                            className={`px-4 py-3 text-xs font-medium capitalize ${
                              dep.status === 'approved'
                                ? 'text-[#166534]'
                                : dep.status === 'rejected'
                                ? 'text-[#991b1b]'
                                : 'text-[#92400e]'
                            }`}
                          >
                            {dep.status}
                          </td>
                          <td className="px-6 py-3 text-right whitespace-nowrap">
                            {dep.status === 'pending' ? (
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingAction({
                                      kind: 'approve-deposit',
                                      id: dep.id,
                                      title: 'Approve Deposit',
                                      description: `Credit ${formatPhp(dep.amount)} (${methodLabel}) to the investor wallet and mark reference ${dep.referenceNumber} as approved?`,
                                      confirmLabel: 'Approve & Credit',
                                      tone: 'gold',
                                    })
                                  }
                                  className="px-3 py-1.5 bg-[#8c670d] hover:bg-[#735309] text-white text-xs font-medium rounded-md"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingAction({
                                      kind: 'reject-deposit',
                                      id: dep.id,
                                      title: 'Reject Deposit',
                                      description: `Mark ${methodLabel} reference ${dep.referenceNumber} (${formatPhp(dep.amount)}) as rejected without altering the investor balance?`,
                                      confirmLabel: 'Reject Deposit',
                                      tone: 'danger',
                                    })
                                  }
                                  className="px-3 py-1.5 bg-[#fcfbf7] border border-[#e7e0d0] hover:bg-[#fef2f2] hover:text-[#991b1b] text-xs font-medium rounded-md"
                                >
                                  Reject
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-[#787061]">Settled</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* WITHDRAWALS QUEUE */}
        {tab === 'withdrawals' && (
          <div className="bg-white border border-[#e7e0d0] rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#fcfbf7] border-b border-[#e7e0d0] text-xs font-medium text-[#787061]">
                    <th className="text-left px-6 py-3">Date</th>
                    <th className="text-left px-4 py-3">Investor</th>
                    <th className="text-left px-4 py-3">Payout Destination</th>
                    <th className="text-right px-4 py-3">Requested Payout</th>
                    <th className="text-right px-4 py-3">5% Fee</th>
                    <th className="text-right px-4 py-3">Total Deducted</th>
                    <th className="text-left px-4 py-3">Status</th>
                    <th className="text-right px-6 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e7e0d0]">
                  {filteredWithdrawals.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-6 py-10 text-center text-sm text-[#787061]">
                        No matching withdrawal records found.
                      </td>
                    </tr>
                  ) : (
                    filteredWithdrawals.map((wd) => (
                      <tr key={wd.id} className="hover:bg-[#faf8f3]">
                        <td className="px-6 py-3 text-xs text-[#524c41] whitespace-nowrap">
                          {formatShortDate(wd.createdAt)}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-[#1a1814]">
                          {userMobileMap.get(wd.userId) || wd.userId.slice(0, 10)}
                        </td>
                        <td className="px-4 py-3 text-xs text-[#1a1814]">
                          {wd.withdrawalMethod} · {wd.accountName} ·{' '}
                          <span className="font-mono text-[#524c41]">{wd.accountNumber}</span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#1a1814] whitespace-nowrap">
                          {formatPhp(wd.amount)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums text-xs text-[#524c41] whitespace-nowrap">
                          {formatPhp(wd.feeAmount)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#8c670d] whitespace-nowrap">
                          {formatPhp(wd.totalDeducted)}
                        </td>
                        <td
                          className={`px-4 py-3 text-xs font-medium capitalize ${
                            wd.status === 'paid' || wd.status === 'approved'
                              ? 'text-[#166534]'
                              : wd.status === 'rejected'
                              ? 'text-[#991b1b]'
                              : 'text-[#92400e]'
                          }`}
                        >
                          {wd.status}
                        </td>
                        <td className="px-6 py-3 text-right whitespace-nowrap">
                          {wd.status === 'pending' && (
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingAction({
                                    kind: 'approve-withdrawal',
                                    id: wd.id,
                                    title: 'Approve Withdrawal',
                                    description: `Approve ${formatPhp(wd.amount)} net payout to ${wd.withdrawalMethod} (${wd.accountNumber})? (${formatPhp(wd.totalDeducted)} was reserved including ${formatPhp(wd.feeAmount)} 5% fee.)`,
                                    confirmLabel: 'Approve',
                                    tone: 'gold',
                                  })
                                }
                                className="px-3 py-1.5 bg-[#8c670d] hover:bg-[#735309] text-white text-xs font-medium rounded-md"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingAction({
                                    kind: 'reject-withdrawal',
                                    id: wd.id,
                                    title: 'Reject & Refund Withdrawal',
                                    description: `Reject this request and refund the full ${formatPhp(wd.totalDeducted)} (${formatPhp(wd.amount)} payout + ${formatPhp(wd.feeAmount)} 5% fee) back to the investor wallet?`,
                                    confirmLabel: 'Reject & Refund',
                                    tone: 'danger',
                                  })
                                }
                                className="px-3 py-1.5 bg-[#fcfbf7] border border-[#e7e0d0] hover:bg-[#fef2f2] hover:text-[#991b1b] text-xs font-medium rounded-md"
                              >
                                Reject
                              </button>
                            </div>
                          )}
                          {wd.status === 'approved' && (
                            <button
                              type="button"
                              onClick={() =>
                                setPendingAction({
                                  kind: 'paid-withdrawal',
                                  id: wd.id,
                                  title: 'Mark Withdrawal as Paid',
                                  description: `Confirm that ${formatPhp(wd.amount)} net payout has been sent to ${wd.withdrawalMethod} (${wd.accountNumber})?`,
                                  confirmLabel: 'Mark as Paid',
                                  tone: 'neutral',
                                })
                              }
                              className="px-3 py-1.5 bg-[#1a1814] hover:bg-[#332f28] text-white text-xs font-medium rounded-md"
                            >
                              Mark as Paid
                            </button>
                          )}
                          {(wd.status === 'paid' || wd.status === 'rejected') && (
                            <span className="text-xs text-[#787061]">Closed</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* QR & COMMUNITY CONFIG */}
        {tab === 'config' && (
          <div className="space-y-6">
            {configMsg && (
              <div
                className={`p-3.5 rounded-lg border text-sm ${
                  configMsg.type === 'ok'
                    ? 'bg-[#f0fdf4] border-[#bbf7d0] text-[#166534]'
                    : 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
                }`}
              >
                {configMsg.text}
              </div>
            )}

            <div>
              <h3 className="font-display text-2xl font-semibold text-[#1a1814]">
                Deposit QR Settings
              </h3>
              <p className="text-xs text-[#524c41] mt-1">
                Configure GCash and Maya deposit QR codes independently. Updating or removing one slot never overwrites the other.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* GCash QR Slot */}
              <div className="bg-white border border-[#e7e0d0] rounded-xl p-6 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-display text-2xl font-semibold text-[#1a1814]">
                      GCash QR
                    </h4>
                    <p className="text-xs text-[#524c41] mt-1">
                      Saved strictly to <span className="font-mono">gcash_qr_url</span>.
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-medium whitespace-nowrap ${
                      isSafeHttpUrl(config.gcashQrUrl) ? 'text-[#166534]' : 'text-[#787061]'
                    }`}
                  >
                    {isSafeHttpUrl(config.gcashQrUrl) ? 'Live' : 'Not configured'}
                  </span>
                </div>

                <div className="w-52 h-52 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg flex items-center justify-center p-2">
                  {isSafeHttpUrl(config.gcashQrUrl) ? (
                    <img
                      src={config.gcashQrUrl}
                      alt="GCash Deposit QR"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain rounded"
                    />
                  ) : (
                    <span className="text-xs text-[#787061] text-center px-3">
                      No GCash QR uploaded
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={gcashFileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => void handleQrUpload(e.target.files?.[0], 'gcash')}
                  />
                  <button
                    type="button"
                    disabled={uploadingGcashQr || savingGcashQr}
                    onClick={() => gcashFileRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#8c670d] hover:bg-[#735309] text-white text-xs font-semibold rounded-lg disabled:opacity-60"
                  >
                    <Upload className="w-4 h-4" />
                    {uploadingGcashQr
                      ? 'Uploading...'
                      : isSafeHttpUrl(config.gcashQrUrl)
                      ? 'Replace GCash QR'
                      : 'Upload GCash QR'}
                  </button>
                  <button
                    type="button"
                    disabled={!config.gcashQrUrl || savingGcashQr || uploadingGcashQr}
                    onClick={() => void handleSaveDepositQrUrl('gcash', '')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-[#fcfbf7] border border-[#e7caca] hover:bg-[#fef2f2] text-[#991b1b] text-xs font-medium rounded-lg disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSaveDepositQrUrl('gcash', gcashUrlInput);
                  }}
                  className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#e7e0d0]"
                >
                  <input
                    type="url"
                    placeholder="https://... (direct GCash QR image URL)"
                    value={gcashUrlInput}
                    onChange={(e) => setGcashUrlInput(e.target.value)}
                    className="flex-1 px-3 py-2 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg text-xs font-mono text-[#1a1814] focus:bg-white focus:border-[#c29523]"
                  />
                  <button
                    type="submit"
                    disabled={savingGcashQr || uploadingGcashQr}
                    className="px-4 py-2 bg-[#fcfbf7] border border-[#e7e0d0] hover:bg-[#f5efe0] text-[#1a1814] text-xs font-medium rounded-lg whitespace-nowrap disabled:opacity-60"
                  >
                    {savingGcashQr ? 'Saving...' : 'Save URL'}
                  </button>
                </form>
              </div>

              {/* Maya QR Slot */}
              <div className="bg-white border border-[#e7e0d0] rounded-xl p-6 space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-display text-2xl font-semibold text-[#1a1814]">
                      Maya QR
                    </h4>
                    <p className="text-xs text-[#524c41] mt-1">
                      Saved strictly to <span className="font-mono">maya_qr_url</span>.
                    </p>
                  </div>
                  <span
                    className={`text-[11px] font-medium whitespace-nowrap ${
                      isSafeHttpUrl(config.mayaQrUrl) ? 'text-[#166534]' : 'text-[#787061]'
                    }`}
                  >
                    {isSafeHttpUrl(config.mayaQrUrl) ? 'Live' : 'Not configured'}
                  </span>
                </div>

                <div className="w-52 h-52 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg flex items-center justify-center p-2">
                  {isSafeHttpUrl(config.mayaQrUrl) ? (
                    <img
                      src={config.mayaQrUrl}
                      alt="Maya Deposit QR"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain rounded"
                    />
                  ) : (
                    <span className="text-xs text-[#787061] text-center px-3">
                      No Maya QR uploaded
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={mayaFileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => void handleQrUpload(e.target.files?.[0], 'maya')}
                  />
                  <button
                    type="button"
                    disabled={uploadingMayaQr || savingMayaQr}
                    onClick={() => mayaFileRef.current?.click()}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#8c670d] hover:bg-[#735309] text-white text-xs font-semibold rounded-lg disabled:opacity-60"
                  >
                    <Upload className="w-4 h-4" />
                    {uploadingMayaQr
                      ? 'Uploading...'
                      : isSafeHttpUrl(config.mayaQrUrl)
                      ? 'Replace Maya QR'
                      : 'Upload Maya QR'}
                  </button>
                  <button
                    type="button"
                    disabled={!config.mayaQrUrl || savingMayaQr || uploadingMayaQr}
                    onClick={() => void handleSaveDepositQrUrl('maya', '')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-[#fcfbf7] border border-[#e7caca] hover:bg-[#fef2f2] text-[#991b1b] text-xs font-medium rounded-lg disabled:opacity-40"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Remove
                  </button>
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSaveDepositQrUrl('maya', mayaUrlInput);
                  }}
                  className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#e7e0d0]"
                >
                  <input
                    type="url"
                    placeholder="https://... (direct Maya QR image URL)"
                    value={mayaUrlInput}
                    onChange={(e) => setMayaUrlInput(e.target.value)}
                    className="flex-1 px-3 py-2 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg text-xs font-mono text-[#1a1814] focus:bg-white focus:border-[#c29523]"
                  />
                  <button
                    type="submit"
                    disabled={savingMayaQr || uploadingMayaQr}
                    className="px-4 py-2 bg-[#fcfbf7] border border-[#e7e0d0] hover:bg-[#f5efe0] text-[#1a1814] text-xs font-medium rounded-lg whitespace-nowrap disabled:opacity-60"
                  >
                    {savingMayaQr ? 'Saving...' : 'Save URL'}
                  </button>
                </form>
              </div>
            </div>

            <div className="bg-white border border-[#e7e0d0] rounded-xl p-6 space-y-4">
              <div>
                <h3 className="font-display text-2xl font-semibold text-[#1a1814]">
                  Community QR
                </h3>
                <p className="text-xs text-[#524c41] mt-1">
                  Stored independently at <span className="font-mono">admin-qr/</span> and written solely to <span className="font-mono">communityQrUrl</span>.
                </p>
              </div>

              <div className="w-52 h-52 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg flex items-center justify-center p-2">
                {isSafeHttpUrl(config.communityQrUrl) ? (
                  <img
                    src={config.communityQrUrl}
                    alt="Community QR"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain rounded"
                  />
                ) : (
                  <span className="text-xs text-[#787061] text-center px-3">
                    No community QR uploaded
                  </span>
                )}
              </div>

              <div>
                <input
                  ref={communityFileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleQrUpload(e.target.files?.[0], 'community')}
                />
                <button
                  type="button"
                  disabled={uploadingCommunityQr}
                  onClick={() => communityFileRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#8c670d] hover:bg-[#735309] text-white text-xs font-semibold rounded-lg disabled:opacity-60"
                >
                  <Upload className="w-4 h-4" />
                  {uploadingCommunityQr ? 'Uploading...' : 'Upload Community QR'}
                </button>
              </div>
            </div>

            <div className="bg-white border border-[#e7e0d0] rounded-xl p-6">
              <h3 className="font-display text-2xl font-semibold text-[#1a1814] mb-1">
                Community Chat Link
              </h3>
              <p className="text-xs text-[#524c41] mb-4">
                Independent URL saved solely to <span className="font-mono">communityChatLink</span> (must begin with <span className="font-mono">https://</span>).
              </p>
              <form onSubmit={handleSaveChatLink} className="flex flex-col sm:flex-row gap-3">
                <input
                  type="url"
                  placeholder="https://t.me/your-community"
                  value={chatLinkInput}
                  onChange={(e) => setChatLinkInput(e.target.value)}
                  className="flex-1 px-4 py-2.5 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg text-sm font-mono text-[#1a1814] focus:bg-white focus:border-[#c29523]"
                />
                <button
                  type="submit"
                  disabled={savingChatLink}
                  className="px-5 py-2.5 bg-[#8c670d] hover:bg-[#735309] text-white text-sm font-medium rounded-lg whitespace-nowrap disabled:opacity-60"
                >
                  {savingChatLink ? 'Saving...' : 'Save Link'}
                </button>
                {isSafeHttpUrl(config.communityChatLink) && (
                  <a
                    href={config.communityChatLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-[#fcfbf7] border border-[#e7e0d0] text-sm text-[#1a1814] rounded-lg hover:bg-[#f5efe0] whitespace-nowrap"
                  >
                    Preview
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </form>
            </div>
          </div>
        )}

        {/* COUPONS */}
        {tab === 'coupons' && (
          <div className="space-y-6">
            <div className="bg-white border border-[#e7e0d0] rounded-xl p-6">
              <h3 className="font-display text-2xl font-semibold text-[#1a1814] mb-4">
                Create Coupon Code
              </h3>
              <form
                onSubmit={handleCreateCoupon}
                className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
              >
                <div className="flex-1">
                  <label htmlFor="c-code" className="block text-xs font-medium text-[#524c41] mb-1">
                    Uppercase Code
                  </label>
                  <input
                    id="c-code"
                    type="text"
                    required
                    placeholder="ALPHA500"
                    value={newCouponCode}
                    onChange={(e) => setNewCouponCode(e.target.value.toUpperCase())}
                    className="w-full px-4 py-2.5 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg text-sm font-mono uppercase text-[#1a1814]"
                  />
                </div>
                <div className="sm:w-44">
                  <label htmlFor="c-amt" className="block text-xs font-medium text-[#524c41] mb-1">
                    Amount (PHP)
                  </label>
                  <input
                    id="c-amt"
                    type="number"
                    required
                    min={1}
                    max={100000}
                    placeholder="50"
                    value={newCouponAmount}
                    onChange={(e) => setNewCouponAmount(e.target.value)}
                    className="w-full px-4 py-2.5 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg text-sm font-mono tabular-nums text-[#1a1814]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={couponBusy}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 bg-[#8c670d] hover:bg-[#735309] text-white text-sm font-semibold rounded-lg whitespace-nowrap disabled:opacity-60"
                >
                  <Plus className="w-4 h-4" />
                  Create Coupon
                </button>
              </form>
              {couponMsg && (
                <p
                  className={`text-xs mt-3 ${
                    couponMsg.type === 'ok' ? 'text-[#166534]' : 'text-[#991b1b]'
                  }`}
                >
                  {couponMsg.text}
                </p>
              )}
            </div>

            <div className="bg-white border border-[#e7e0d0] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[#fcfbf7] border-b border-[#e7e0d0] text-xs font-medium text-[#787061]">
                      <th className="text-left px-6 py-3">Code</th>
                      <th className="text-right px-4 py-3">Amount</th>
                      <th className="text-left px-4 py-3">Status</th>
                      <th className="text-left px-4 py-3">Used By</th>
                      <th className="text-right px-6 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e7e0d0]">
                    {coupons.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-6 py-10 text-center text-sm text-[#787061]">
                          No coupons created yet.
                        </td>
                      </tr>
                    ) : (
                      coupons.map((c) => (
                        <tr key={c.code} className="hover:bg-[#faf8f3]">
                          <td className="px-6 py-3 font-mono font-semibold text-[#1a1814]">
                            {c.code}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-[#1a1814]">
                            {formatPhp(c.amount)}
                          </td>
                          <td
                            className={`px-4 py-3 text-xs font-medium ${
                              c.isUsed ? 'text-[#787061]' : 'text-[#166534]'
                            }`}
                          >
                            {c.isUsed ? 'Redeemed' : 'Available'}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-[#524c41]">
                            {c.usedBy ? userMobileMap.get(c.usedBy) || c.usedBy.slice(0, 10) : '—'}
                          </td>
                          <td className="px-6 py-3 text-right">
                            <button
                              type="button"
                              onClick={() =>
                                setPendingAction({
                                  kind: 'delete-coupon',
                                  id: c.code,
                                  title: 'Delete Coupon',
                                  description: `Permanently delete coupon code ${c.code}?`,
                                  confirmLabel: 'Delete',
                                  tone: 'danger',
                                })
                              }
                              aria-label={`Delete coupon ${c.code}`}
                              className="p-1.5 text-[#787061] hover:text-[#991b1b] rounded-md"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ROULETTE AUDIT LOGS */}
        {tab === 'roulette' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-[#e7e0d0] rounded-xl p-5">
                <p className="text-xs text-[#787061] mb-1">Total Bets</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-[#1a1814]">
                  {formatPhp(rouletteTotals.bets)}
                </p>
              </div>
              <div className="bg-white border border-[#e7e0d0] rounded-xl p-5">
                <p className="text-xs text-[#787061] mb-1">Total Payouts</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-[#1a1814]">
                  {formatPhp(rouletteTotals.payouts)}
                </p>
              </div>
              <div className="bg-white border border-[#e7e0d0] rounded-xl p-5">
                <p className="text-xs text-[#787061] mb-1">House Profit</p>
                <p
                  className={`font-mono text-2xl font-semibold tabular-nums ${
                    rouletteTotals.houseProfit >= 0 ? 'text-[#166534]' : 'text-[#991b1b]'
                  }`}
                >
                  {formatPhp(rouletteTotals.houseProfit)}
                </p>
              </div>
              <div className="bg-white border border-[#e7e0d0] rounded-xl p-5">
                <p className="text-xs text-[#787061] mb-1">Player Net</p>
                <p
                  className={`font-mono text-2xl font-semibold tabular-nums ${
                    rouletteTotals.playerProfit >= 0 ? 'text-[#166534]' : 'text-[#991b1b]'
                  }`}
                >
                  {formatPhp(rouletteTotals.playerProfit)}
                </p>
              </div>
            </div>

            <div className="bg-white border border-[#e7e0d0] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[#fcfbf7] border-b border-[#e7e0d0] text-xs font-medium text-[#787061]">
                      <th className="text-left px-6 py-3">Date</th>
                      <th className="text-left px-4 py-3">Mobile</th>
                      <th className="text-left px-4 py-3">Outcome</th>
                      <th className="text-right px-4 py-3">Bet</th>
                      <th className="text-right px-4 py-3">Payout</th>
                      <th className="text-right px-6 py-3">House Profit</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e7e0d0]">
                    {rouletteLogs.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-6 py-10 text-center text-sm text-[#787061]">
                          No roulette spins logged yet.
                        </td>
                      </tr>
                    ) : (
                      rouletteLogs.map((row) => (
                        <tr key={row.id} className="hover:bg-[#faf8f3]">
                          <td className="px-6 py-3 text-xs text-[#524c41] whitespace-nowrap">
                            {formatShortDate(row.createdAt)}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-[#1a1814]">
                            {row.mobileNumber}
                          </td>
                          <td className="px-4 py-3 text-xs text-[#524c41]">
                            {row.outcome} ({row.multiplier}×)
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-[#1a1814]">
                            {formatPhp(row.betAmount)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-[#524c41]">
                            {formatPhp(row.payout)}
                          </td>
                          <td
                            className={`px-6 py-3 text-right font-mono font-semibold tabular-nums ${
                              row.houseProfit >= 0 ? 'text-[#166534]' : 'text-[#991b1b]'
                            }`}
                          >
                            {row.houseProfit >= 0 ? '+' : ''}
                            {formatPhp(row.houseProfit)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* REFERRAL BONUSES AUDIT */}
        {tab === 'bonuses' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white border border-[#e7e0d0] rounded-xl p-5">
                <p className="text-xs text-[#787061] mb-1">Issued Referral Bonuses</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-[#1a1814]">
                  {referralBonuses.length}
                </p>
              </div>
              <div className="bg-white border border-[#e7e0d0] rounded-xl p-5">
                <p className="text-xs text-[#787061] mb-1">Total Bonus Payouts</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-[#8c670d]">
                  {formatPhp(referralBonuses.reduce((sum, b) => sum + b.bonusAmount, 0))}
                </p>
              </div>
            </div>

            <div className="bg-white border border-[#e7e0d0] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[#fcfbf7] border-b border-[#e7e0d0] text-xs font-medium text-[#787061]">
                      <th className="text-left px-6 py-3">Date</th>
                      <th className="text-left px-4 py-3">Level</th>
                      <th className="text-left px-4 py-3">Upline</th>
                      <th className="text-left px-4 py-3">Downline Buyer</th>
                      <th className="text-right px-4 py-3">First Plan</th>
                      <th className="text-right px-4 py-3">Rate</th>
                      <th className="text-right px-6 py-3">Bonus</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e7e0d0]">
                    {referralBonuses.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-6 py-10 text-center text-sm text-[#787061]">
                          No first-plan referral bonuses issued yet.
                        </td>
                      </tr>
                    ) : (
                      referralBonuses.map((b) => (
                        <tr key={b.id} className="hover:bg-[#faf8f3]">
                          <td className="px-6 py-3 text-xs text-[#524c41] whitespace-nowrap">
                            {formatShortDate(b.createdAt)}
                          </td>
                          <td className="px-4 py-3 text-xs font-medium text-[#8c670d] whitespace-nowrap">
                            Level {b.level}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-[#1a1814]">
                            {userMobileMap.get(b.uplineUserId) || b.uplineUserId.slice(0, 10)}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-[#524c41]">
                            {userMobileMap.get(b.downlineUserId) || b.downlineUserId.slice(0, 10)}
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
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* MILESTONE CLAIMS AUDIT */}
        {tab === 'milestones' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white border border-[#e7e0d0] rounded-xl p-5">
                <p className="text-xs text-[#787061] mb-1">Claimed Milestones</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-[#1a1814]">
                  {milestoneClaims.length}
                </p>
              </div>
              <div className="bg-white border border-[#e7e0d0] rounded-xl p-5">
                <p className="text-xs text-[#787061] mb-1">Total Milestone Rewards</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-[#8c670d]">
                  {formatPhp(milestoneClaims.reduce((sum, m) => sum + m.rewardAmount, 0))}
                </p>
              </div>
            </div>

            <div className="bg-white border border-[#e7e0d0] rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[#fcfbf7] border-b border-[#e7e0d0] text-xs font-medium text-[#787061]">
                      <th className="text-left px-6 py-3">Date Claimed</th>
                      <th className="text-left px-4 py-3">Investor</th>
                      <th className="text-right px-4 py-3">Threshold</th>
                      <th className="text-right px-4 py-3">Volume at Claim</th>
                      <th className="text-right px-6 py-3">Reward</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e7e0d0]">
                    {milestoneClaims.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-6 py-10 text-center text-sm text-[#787061]">
                          No milestone rewards claimed yet.
                        </td>
                      </tr>
                    ) : (
                      milestoneClaims.map((m) => (
                        <tr key={m.id} className="hover:bg-[#faf8f3]">
                          <td className="px-6 py-3 text-xs text-[#524c41] whitespace-nowrap">
                            {formatShortDate(m.createdAt)}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-[#1a1814]">
                            {userMobileMap.get(m.userId) || m.userId.slice(0, 10)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-[#524c41]">
                            {formatPhp(m.milestoneThreshold)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-[#524c41]">
                            {formatPhp(m.downlineVolumeAtClaim)}
                          </td>
                          <td className="px-6 py-3 text-right font-mono font-semibold tabular-nums text-[#166534]">
                            +{formatPhp(m.rewardAmount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* INVESTORS DIRECTORY */}
        {tab === 'users' && (
          <div className="space-y-4">
            {usersMsg && (
              <div
                className={`p-3.5 rounded-lg border text-sm ${
                  usersMsg.type === 'ok'
                    ? 'bg-[#f0fdf4] border-[#bbf7d0] text-[#166534]'
                    : 'bg-[#fef2f2] border-[#fecaca] text-[#991b1b]'
                }`}
              >
                {usersMsg.text}
              </div>
            )}

            <div className="bg-white border border-[#e7e0d0] rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-[#e7e0d0] flex items-center justify-between gap-4">
                <h3 className="text-sm font-semibold text-[#1a1814]">Registered Users</h3>
                <span className="text-xs text-[#787061] tabular-nums whitespace-nowrap">
                  {userSearchQuery.trim()
                    ? `${filteredUsers.length} of ${users.length} account${users.length === 1 ? '' : 's'}`
                    : `${users.length} account${users.length === 1 ? '' : 's'}`}
                </span>
              </div>
              <div className="px-6 py-3 bg-[#fcfbf7] border-b border-[#e7e0d0]">
                <div className="relative w-full sm:max-w-sm">
                  <Search className="w-4 h-4 text-[#787061] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={userSearchQuery}
                    onChange={(e) => setUserSearchQuery(e.target.value)}
                    placeholder="Search by mobile number or Referral ID..."
                    aria-label="Search registered users by mobile number or Referral ID"
                    className="w-full pl-10 pr-9 py-2 bg-white border border-[#e7e0d0] rounded-lg text-sm text-[#1a1814] placeholder:text-[#787061] focus:border-[#c29523]"
                  />
                  {userSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setUserSearchQuery('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#787061] hover:text-[#1a1814] rounded-md transition-colors"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-[#fcfbf7] border-b border-[#e7e0d0] text-xs font-medium text-[#787061]">
                      <th className="text-left px-6 py-3">Mobile Number</th>
                      <th className="text-left px-4 py-3">User ID</th>
                      <th className="text-left px-4 py-3">Referral Code</th>
                      <th className="text-left px-4 py-3">Referred By</th>
                      <th className="text-right px-4 py-3">Balance</th>
                      <th className="text-right px-4 py-3">Joined</th>
                      <th className="text-right px-6 py-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e7e0d0]">
                    {users.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-6 py-10 text-center text-sm text-[#787061]">
                          No investor accounts found.
                        </td>
                      </tr>
                    ) : filteredUsers.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="px-6 py-10 text-center text-sm text-[#787061]">
                          No investor found matching that mobile number or Referral ID.
                        </td>
                      </tr>
                    ) : (
                      filteredUsers.map((u) => (
                        <tr key={u.id} className="hover:bg-[#faf8f3]">
                          <td className="px-6 py-3 font-mono text-xs font-medium text-[#1a1814] whitespace-nowrap">
                            {u.mobileNumber}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-[#787061] whitespace-nowrap">
                            {u.id}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-[#8c670d] whitespace-nowrap">
                            {u.referralCode}
                          </td>
                          <td className="px-4 py-3 font-mono text-xs text-[#524c41] whitespace-nowrap">
                            {u.referredBy || '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums text-[#1a1814] whitespace-nowrap">
                            {formatPhp(u.balance)}
                          </td>
                          <td className="px-4 py-3 text-right text-xs text-[#787061] whitespace-nowrap">
                            {formatShortDate(u.createdAt)}
                          </td>
                          <td className="px-6 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setActionError(null);
                                setPendingAction({
                                  kind: 'delete-user',
                                  id: u.id,
                                  referralCode: u.referralCode,
                                  title: 'Delete Registered User',
                                  description: `Mobile: ${u.mobileNumber}\nUser ID: ${u.id}\n\nThis will permanently remove this account along with their plans, deposits, withdrawals, roulette logs, referral bonuses, and milestone claims.\n\nAny downline members they invited will remain intact with their referrer cleared.`,
                                  confirmLabel: 'Confirm Delete',
                                  tone: 'danger',
                                });
                              }}
                              aria-label={`Delete user ${u.mobileNumber}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#fcfbf7] border border-[#e7caca] hover:bg-[#fef2f2] hover:border-[#dc2626] text-[#991b1b] text-xs font-medium rounded-md transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      <ConfirmDialog
        open={Boolean(pendingAction)}
        title={pendingAction?.title || 'Confirm Action'}
        description={pendingAction?.description || ''}
        confirmLabel={pendingAction?.confirmLabel || 'Confirm'}
        tone={pendingAction?.tone || 'gold'}
        loading={actionBusy}
        error={actionError}
        onConfirm={handleConfirmQueueAction}
        onCancel={() => {
          setPendingAction(null);
          setActionError(null);
        }}
      />
    </div>
  );
}
