import React, { useEffect, useState } from 'react';
import { ArrowRight, Gift, Lock, Smartphone } from 'lucide-react';
import {
  registerWithMobile,
  signInWithMobile,
  UserProfile,
} from '../lib/services';
import { REFERRAL_SIGNUP_BONUS } from '../lib/constants';

interface AuthScreenProps {
  onAuthenticated: (profile: UserProfile) => void;
}

const HERO_IMAGE_PATH = '/src/assets/images/alphax_auth_hero_1798534379959.jpg';

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const refParam = params.get('ref');
    if (refParam && refParam.trim().length > 0) {
      setReferralCode(refParam.trim().toUpperCase());
      setMode('signup');
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'login') {
        const profile = await signInWithMobile({ mobileNumber, password });
        onAuthenticated(profile);
      } else {
        const profile = await registerWithMobile({
          mobileNumber,
          password,
          referralCodeInput: referralCode,
        });
        onAuthenticated(profile);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  const trimmedRef = referralCode.trim().toUpperCase();

  return (
    <div className="min-h-screen bg-[#faf8f3] flex flex-col lg:flex-row">
      {/* Left Visual Showcase */}
      <div className="relative lg:w-[54%] min-h-[280px] lg:min-h-screen bg-[#f5efe0] overflow-hidden flex flex-col justify-between p-8 lg:p-14">
        {!heroImgFailed && (
          <img
            src={HERO_IMAGE_PATH}
            alt="AlphaXInvest private marble and brass interior"
            referrerPolicy="no-referrer"
            onError={() => setHeroImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#1a1814]/82 via-[#1a1814]/42 to-[#1a1814]/35" />

        <div className="relative z-10 flex items-center justify-between">
          <span className="font-display text-3xl font-semibold tracking-tight text-white whitespace-nowrap">
            AlphaXInvest
          </span>
          <span className="text-xs text-[#f5efe0]/90 tracking-wide">
            Philippine Peso Portfolio
          </span>
        </div>

        <div className="relative z-10 max-w-xl mt-12 lg:mt-0">
          <p className="text-xs font-medium text-[#e7cb78] mb-3 tracking-wide">
            Fixed-Tier Capital Allocation
          </p>
          <h1 className="font-display text-4xl lg:text-5xl font-semibold text-white leading-[1.1] mb-5 text-balance">
            Disciplined Daily Yield in Philippine Pesos.
          </h1>
          <p className="text-sm lg:text-base text-[#f5efe0]/90 leading-relaxed max-w-lg">
            Six transparent investment mandates from Spark 150 to Obsidian 4800 with automated 24-hour cycle settlement, reference-verified deposits, and direct GCash or Maya withdrawals.
          </p>
          <div className="mt-8 pt-6 border-t border-white/20 grid grid-cols-3 gap-6 text-white">
            <div>
              <p className="font-mono text-xl lg:text-2xl font-semibold tabular-nums">₱150</p>
              <p className="text-xs text-[#f5efe0]/80 mt-0.5">Minimum tier</p>
            </div>
            <div>
              <p className="font-mono text-xl lg:text-2xl font-semibold tabular-nums">24h</p>
              <p className="text-xs text-[#f5efe0]/80 mt-0.5">Auto-settlement</p>
            </div>
            <div>
              <p className="font-mono text-xl lg:text-2xl font-semibold tabular-nums">
                +₱{REFERRAL_SIGNUP_BONUS}
              </p>
              <p className="text-xs text-[#f5efe0]/80 mt-0.5">Referral opening</p>
            </div>
          </div>
        </div>
      </div>

      {/* Right Auth Panel */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-16 bg-white">
        <div className="w-full max-w-md">
          <div className="mb-8">
            <h2 className="font-display text-3xl font-semibold text-[#1a1814] mb-1.5">
              {mode === 'login' ? 'Sign In to Your Account' : 'Create Investor Account'}
            </h2>
            <p className="text-sm text-[#524c41]">
              {mode === 'login'
                ? 'Enter your registered mobile number and password.'
                : 'Register with your mobile number to activate your ₱ wallet.'}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-[#f5efe0] rounded-lg mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'login'
                  ? 'bg-white text-[#1a1814] shadow-sm'
                  : 'text-[#524c41] hover:text-[#1a1814]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError('');
              }}
              className={`py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'signup'
                  ? 'bg-white text-[#1a1814] shadow-sm'
                  : 'text-[#524c41] hover:text-[#1a1814]'
              }`}
            >
              Create Account
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="auth-mobile"
                className="block text-xs font-medium text-[#524c41] mb-1.5"
              >
                Mobile Number
              </label>
              <div className="relative">
                <Smartphone className="w-4 h-4 text-[#787061] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-mobile"
                  type="tel"
                  inputMode="tel"
                  required
                  placeholder="09171234567"
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg text-sm text-[#1a1814] placeholder:text-[#787061]/70 font-mono tabular-nums focus:bg-white focus:border-[#c29523]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-medium text-[#524c41] mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#787061] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  id="auth-password"
                  type="password"
                  required
                  minLength={6}
                  placeholder={mode === 'signup' ? 'Minimum 6 characters' : 'Enter password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg text-sm text-[#1a1814] placeholder:text-[#787061]/70 focus:bg-white focus:border-[#c29523]"
                />
              </div>
            </div>

            {mode === 'signup' && (
              <div>
                <label
                  htmlFor="auth-ref"
                  className="block text-xs font-medium text-[#524c41] mb-1.5"
                >
                  Referral Code (Optional)
                </label>
                <div className="relative">
                  <Gift className="w-4 h-4 text-[#8c670d] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="auth-ref"
                    type="text"
                    placeholder="Enter sponsor code"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                    className="w-full pl-10 pr-4 py-2.5 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg text-sm text-[#1a1814] placeholder:text-[#787061]/70 font-mono uppercase focus:bg-white focus:border-[#c29523]"
                  />
                </div>
                <p className="text-xs text-[#787061] mt-1.5">
                  {trimmedRef
                    ? `Valid referral codes unlock an opening balance of ₱${REFERRAL_SIGNUP_BONUS}.00.`
                    : 'Opening balance starts at ₱0.00 without a referral code.'}
                </p>
              </div>
            )}

            {error && (
              <div className="p-3 bg-[#fef2f2] border border-[#fecaca] rounded-lg text-xs text-[#991b1b] leading-relaxed">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 bg-[#8c670d] hover:bg-[#735309] text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
            >
              {loading
                ? 'Please wait...'
                : mode === 'login'
                ? 'Sign In'
                : 'Create Account'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <p className="mt-8 text-xs text-[#787061] text-center">
            All wallet balances, plans, and requests settle directly against Supabase PostgreSQL transactions.
          </p>
        </div>
      </div>
    </div>
  );
}
