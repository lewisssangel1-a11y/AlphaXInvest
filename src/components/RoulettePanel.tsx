import React, { useMemo, useState } from 'react';
import { Dices } from 'lucide-react';
import { formatPhp, formatShortDate, ROULETTE_DISPLAY_SEGMENTS } from '../lib/constants';
import { executeRouletteSpin, RouletteLogRecord, RouletteSpinResult, UserProfile } from '../lib/services';

interface RoulettePanelProps {
  profile: UserProfile;
  logs: RouletteLogRecord[];
  onSpun?: () => void;
}

const PRESET_BETS = [10, 25, 50, 100, 250, 500];
const SEGMENT_COUNT = ROULETTE_DISPLAY_SEGMENTS.length;
const SLICE_DEG = 360 / SEGMENT_COUNT;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function slicePath(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

export function RoulettePanel({ profile, logs, onSpun }: RoulettePanelProps) {
  const [betInput, setBetInput] = useState('50');
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [error, setError] = useState('');
  const [lastResult, setLastResult] = useState<RouletteSpinResult | null>(null);

  const slices = useMemo(() => {
    return ROULETTE_DISPLAY_SEGMENTS.map((seg, idx) => {
      const start = idx * SLICE_DEG;
      const end = start + SLICE_DEG;
      const mid = start + SLICE_DEG / 2;
      const labelPos = polarToCartesian(140, 140, 88, mid);
      return {
        ...seg,
        path: slicePath(140, 140, 128, start, end),
        labelX: labelPos.x,
        labelY: labelPos.y,
        midAngle: mid,
      };
    });
  }, []);

  async function handleSpin() {
    setError('');
    const bet = Number(betInput);
    if (!Number.isFinite(bet) || bet < 10 || bet > 50000) {
      setError('Enter a wager between ₱10 and ₱50,000.');
      return;
    }
    if (bet > profile.balance) {
      setError('Insufficient wallet balance for this wager.');
      return;
    }

    setSpinning(true);
    setLastResult(null);

    try {
      const result = await executeRouletteSpin(bet);
      const targetCenterAngle = result.segmentIndex * SLICE_DEG + SLICE_DEG / 2;
      const normalizedCurrent = ((rotation % 360) + 360) % 360;
      const desiredMod = (360 - targetCenterAngle) % 360;
      const delta = ((desiredMod - normalizedCurrent) + 360) % 360;
      const nextRotation = rotation + 360 * 5 + delta;

      setRotation(nextRotation);

      window.setTimeout(() => {
        setLastResult(result);
        setSpinning(false);
        onSpun?.();
      }, 3600);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete spin.');
      setSpinning(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Wheel Stage */}
        <div className="xl:col-span-7 bg-white border border-[#e7e0d0] rounded-xl p-6 sm:p-8 flex flex-col items-center justify-center">
          <div className="w-full flex items-center justify-between mb-6">
            <div>
              <p className="text-xs font-medium text-[#8c670d] mb-0.5">Multiplier Wheel</p>
              <h3 className="font-display text-2xl font-semibold text-[#1a1814]">
                AlphaX Gold Roulette
              </h3>
            </div>
            <div className="text-right">
              <p className="text-xs text-[#787061]">Available</p>
              <p className="font-mono text-base font-semibold text-[#1a1814] tabular-nums">
                {formatPhp(profile.balance)}
              </p>
            </div>
          </div>

          <div className="relative flex items-center justify-center my-2">
            {/* Pointer */}
            <div
              className="absolute -top-2 left-1/2 -translate-x-1/2 z-20"
              aria-hidden="true"
            >
              <svg width="26" height="24" viewBox="0 0 26 24">
                <path
                  d="M13 23L2 3H24L13 23Z"
                  fill="#8C670D"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
              </svg>
            </div>

            <div className="w-[280px] h-[280px] sm:w-[300px] sm:h-[300px] rounded-full border-[6px] border-[#e7e0d0] bg-white p-1.5 shadow-sm">
              <svg
                viewBox="0 0 280 280"
                className="w-full h-full"
                style={{
                  transform: `rotate(${rotation}deg)`,
                  transition: spinning ? 'transform 3.5s cubic-bezier(0.14, 0.85, 0.22, 1)' : 'none',
                }}
              >
                <circle cx="140" cy="140" r="132" fill="#E7E0D0" />
                {slices.map((slice) => (
                  <g key={slice.name}>
                    <path
                      d={slice.path}
                      fill={slice.fill}
                      stroke="#D5C8AD"
                      strokeWidth="1.2"
                    />
                    <text
                      x={slice.labelX}
                      y={slice.labelY}
                      fill={slice.text}
                      fontSize="14"
                      fontWeight="600"
                      fontFamily="JetBrains Mono, monospace"
                      textAnchor="middle"
                      dominantBaseline="middle"
                      transform={`rotate(${slice.midAngle}, ${slice.labelX}, ${slice.labelY})`}
                    >
                      {slice.label}
                    </text>
                  </g>
                ))}
                <circle cx="140" cy="140" r="24" fill="#FFFFFF" stroke="#C29523" strokeWidth="3" />
                <circle cx="140" cy="140" r="7" fill="#8C670D" />
              </svg>
            </div>
          </div>

          <div className="mt-6 min-h-[56px] w-full max-w-sm flex items-center justify-center">
            {spinning ? (
              <p className="text-sm font-medium text-[#8c670d]">Settling spin transaction...</p>
            ) : lastResult ? (
              <div className="w-full px-4 py-3 rounded-lg bg-[#fcfbf7] border border-[#e7e0d0] text-center">
                <p className="text-xs text-[#787061]">
                  {lastResult.outcome} · {lastResult.multiplier}× multiplier
                </p>
                <p
                  className={`font-mono text-base font-semibold tabular-nums mt-0.5 ${
                    lastResult.playerProfit >= 0 ? 'text-[#166534]' : 'text-[#991b1b]'
                  }`}
                >
                  Payout {formatPhp(lastResult.payout)} (
                  {lastResult.playerProfit >= 0 ? '+' : ''}
                  {formatPhp(lastResult.playerProfit)})
                </p>
              </div>
            ) : (
              <p className="text-xs text-[#787061] text-center">
                Outcomes are generated server-side and recorded immediately in Supabase.
              </p>
            )}
          </div>
        </div>

        {/* Wager Controls */}
        <div className="xl:col-span-5 bg-white border border-[#e7e0d0] rounded-xl p-6 flex flex-col justify-between">
          <div>
            <h4 className="text-base font-semibold text-[#1a1814] mb-1">Place Wager</h4>
            <p className="text-xs text-[#787061] mb-5">
              Choose a stake between ₱10 and ₱50,000. Net result settles straight to your wallet balance.
            </p>

            <label htmlFor="roulette-bet" className="block text-xs font-medium text-[#524c41] mb-1.5">
              Bet Amount (PHP)
            </label>
            <input
              id="roulette-bet"
              type="number"
              min={10}
              max={50000}
              step={1}
              value={betInput}
              disabled={spinning}
              onChange={(e) => setBetInput(e.target.value)}
              className="w-full px-4 py-2.5 bg-[#fcfbf7] border border-[#e7e0d0] rounded-lg text-sm font-mono tabular-nums text-[#1a1814] focus:bg-white focus:border-[#c29523] mb-3"
            />

            <div className="grid grid-cols-3 gap-2 mb-6">
              {PRESET_BETS.map((amount) => (
                <button
                  key={amount}
                  type="button"
                  disabled={spinning}
                  onClick={() => setBetInput(String(amount))}
                  className={`py-2 text-xs font-mono font-medium rounded-lg border transition-colors tabular-nums ${
                    Number(betInput) === amount
                      ? 'bg-[#f9f3e3] border-[#c29523] text-[#8c670d]'
                      : 'bg-[#fcfbf7] border-[#e7e0d0] text-[#524c41] hover:bg-[#f5efe0]'
                  }`}
                >
                  ₱{amount}
                </button>
              ))}
            </div>

            <div className="border-t border-[#e7e0d0] pt-4 mb-6">
              <p className="text-xs font-medium text-[#524c41] mb-2.5">Multiplier Table</p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                {ROULETTE_DISPLAY_SEGMENTS.map((seg) => (
                  <div key={seg.name} className="flex items-center justify-between text-[#524c41]">
                    <span>{seg.name}</span>
                    <span className="font-mono font-medium text-[#1a1814] tabular-nums">
                      {seg.label}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {error && (
              <div className="p-3 bg-[#fef2f2] border border-[#fecaca] rounded-lg text-xs text-[#991b1b]">
                {error}
              </div>
            )}
            <button
              type="button"
              onClick={handleSpin}
              disabled={spinning}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 bg-[#8c670d] hover:bg-[#735309] text-white text-sm font-semibold rounded-lg transition-colors disabled:opacity-60"
            >
              <Dices className="w-4 h-4" />
              {spinning ? 'Spinning...' : 'Spin Wheel'}
            </button>
          </div>
        </div>
      </div>

      {/* Personal Spin History */}
      <div className="bg-white border border-[#e7e0d0] rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#e7e0d0] flex items-center justify-between">
          <h4 className="text-sm font-semibold text-[#1a1814]">Recent Spins</h4>
          <span className="text-xs text-[#787061] tabular-nums">{logs.length} records</span>
        </div>
        {logs.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-[#787061]">
            No roulette spins logged yet. Place your first wager above to record a live spin.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#fcfbf7] border-b border-[#e7e0d0] text-xs font-medium text-[#787061]">
                  <th className="text-left px-6 py-3">Date</th>
                  <th className="text-left px-4 py-3">Outcome</th>
                  <th className="text-right px-4 py-3">Bet</th>
                  <th className="text-right px-4 py-3">Multiplier</th>
                  <th className="text-right px-4 py-3">Payout</th>
                  <th className="text-right px-6 py-3">Net Profit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e7e0d0]">
                {logs.map((row) => (
                  <tr key={row.id} className="hover:bg-[#faf8f3]">
                    <td className="px-6 py-3 text-xs text-[#524c41] whitespace-nowrap">
                      {formatShortDate(row.createdAt)}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#1a1814] whitespace-nowrap">
                      {row.outcome}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#524c41]">
                      {formatPhp(row.betAmount)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#1a1814]">
                      {row.multiplier}×
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-[#1a1814]">
                      {formatPhp(row.payout)}
                    </td>
                    <td
                      className={`px-6 py-3 text-right font-mono font-medium tabular-nums ${
                        row.playerProfit >= 0 ? 'text-[#166534]' : 'text-[#991b1b]'
                      }`}
                    >
                      {row.playerProfit >= 0 ? '+' : ''}
                      {formatPhp(row.playerProfit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
