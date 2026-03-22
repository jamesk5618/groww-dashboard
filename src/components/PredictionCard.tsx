'use client';
import type { DailyPrediction } from '@/lib/groww';
import { fmt } from '@/lib/groww';

interface Props {
  prediction: DailyPrediction | null;
  locked: boolean;
  loading: boolean;
  onGenerate: () => void;
  isLockWindow: boolean;
}

export default function PredictionCard({ prediction, locked, loading, onGenerate, isLockWindow }: Props) {
  const p = prediction?.top_pick;
  const isBuy = p?.direction === 'BUY';

  if (!prediction) {
    return (
      <div className="glass-card p-6 animate-slide-up stagger-1">
        <div className="flex items-center justify-between mb-5">
          <div>
            <div className="text-xs text-text-muted uppercase tracking-widest font-semibold mb-1 font-display">
              Daily Prediction
            </div>
            <h2 className="text-lg font-bold font-display text-text-primary">
              9:15 AM Lock — Not yet generated
            </h2>
          </div>
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border ${
            isLockWindow
              ? 'bg-accent-green/10 border-accent-green/30 text-accent-green animate-pulse'
              : 'bg-bg-border/40 border-bg-border text-text-muted'
          }`}>
            <span className="relative w-2 h-2">
              <span className={`block w-2 h-2 rounded-full ${isLockWindow ? 'bg-accent-green' : 'bg-text-muted'}`} />
            </span>
            {isLockWindow ? 'Lock Window Open!' : 'Waiting for 9:15 AM IST'}
          </div>
        </div>

        <div className="rounded-xl border border-bg-border bg-bg-secondary/50 p-8 text-center">
          <div className="text-5xl mb-4 opacity-30">🔒</div>
          <p className="text-text-secondary text-sm mb-2">No prediction locked for today yet.</p>
          <p className="text-text-muted text-xs mb-6">
            {isLockWindow
              ? 'Market is open! Click below to generate & lock today\'s prediction.'
              : 'Prediction locks between 9:15–9:25 AM IST using live opening data.'}
          </p>
          <button
            onClick={onGenerate}
            disabled={loading}
            className={`px-6 py-2.5 rounded-lg font-semibold text-sm transition-all ${
              loading
                ? 'bg-bg-border text-text-muted cursor-not-allowed'
                : 'bg-accent-green text-black hover:bg-accent-green/90 active:scale-95'
            }`}
          >
            {loading ? '⏳ Analysing…' : '⚡ Generate & Lock Prediction'}
          </button>
          {!isLockWindow && (
            <p className="text-text-muted text-[11px] mt-3">
              For best accuracy, run during 9:15–9:25 AM IST
            </p>
          )}
        </div>
      </div>
    );
  }

  const consumed  = Math.min(100, Math.max(0, p?.gainConsumed || 0));
  const remaining = isBuy ? (p?.remainingUp || 0) : (p?.remainingDown || 0);
  const target    = p?.circuitTarget || (isBuy ? p?.circuitHi : p?.circuitLo) || 0;

  return (
    <div className={`glass-card p-6 animate-slide-up stagger-1 ${isBuy ? 'glow-green' : 'glow-red'}`}>
      {/* Header */}
      <div className="flex items-start justify-between mb-5 gap-4">
        <div>
          <div className="text-xs text-text-muted uppercase tracking-widest font-semibold mb-1 font-display">
            Today's Locked Prediction — {prediction.date}
          </div>
          <div className="text-[11px] text-text-muted num">
            Locked at {new Date(prediction.lockedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
          </div>
        </div>
        <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border shrink-0 ${
          isBuy
            ? 'bg-accent-green/10 border-accent-green/30 text-accent-green'
            : 'bg-accent-red/10 border-accent-red/30 text-accent-red'
        }`}>
          🔒 LOCKED · {prediction.top_pick.confidence}/10
        </div>
      </div>

      {/* Main pick */}
      <div className={`rounded-xl border p-5 mb-4 ${
        isBuy ? 'bg-accent-green/5 border-accent-green/20' : 'bg-accent-red/5 border-accent-red/20'
      }`}>
        <div className="flex items-start justify-between mb-3">
          <div>
            <div className="flex items-center gap-3 mb-1">
              <span className={`text-2xl font-extrabold font-display num ${isBuy ? 'grad-green' : 'grad-red'}`}>
                {p?.symbol}
              </span>
              <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                isBuy
                  ? 'bg-accent-green/15 border-accent-green/40 text-accent-green'
                  : 'bg-accent-red/15 border-accent-red/40 text-accent-red'
              }`}>
                {isBuy ? '▲ BUY' : '▼ SELL'}
              </span>
            </div>
            <div className="text-sm text-text-secondary">{p?.name}</div>
          </div>
          <div className={`text-right num`}>
            <div className={`text-2xl font-bold ${isBuy ? 'text-accent-green' : 'text-accent-red'}`}>
              {(p?.dayChgPct || 0) >= 0 ? '+' : ''}{(p?.dayChgPct || 0).toFixed(2)}%
            </div>
            <div className="text-xs text-text-muted">Today's change</div>
          </div>
        </div>

        {/* Metrics grid */}
        <div className="grid grid-cols-3 gap-2 mb-4">
          {[
            { l: 'LTP',          v: `₹${fmt(p?.ltp || 0)}`,      c: 'text-text-primary' },
            { l: 'Room Left',    v: `${remaining.toFixed(1)}%`,   c: 'text-accent-purple' },
            { l: 'Circuit',      v: `₹${fmt(target)}`,           c: isBuy ? 'text-accent-green' : 'text-accent-red' },
          ].map(m => (
            <div key={m.l} className="bg-white/5 rounded-lg p-3">
              <div className="text-[10px] uppercase tracking-wider text-text-muted mb-1">{m.l}</div>
              <div className={`text-sm font-bold num ${m.c}`}>{m.v}</div>
            </div>
          ))}
        </div>

        {/* Progress bar */}
        <div className="mb-4">
          <div className="flex justify-between text-[11px] text-text-muted mb-1.5 num">
            <span>Prev close ₹{fmt(p?.close || 0)}</span>
            <span>{consumed.toFixed(0)}% of 20% used → ₹{fmt(isBuy ? (p?.circuitHi || 0) : (p?.circuitLo || 0))}</span>
          </div>
          <div className="bg-white/5 rounded-full h-2 overflow-hidden">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${consumed}%`,
                background: isBuy
                  ? 'linear-gradient(to right, #00e676, #69f0ae)'
                  : 'linear-gradient(to right, #ff3d57, #ff6e7f)',
              }}
            />
          </div>
        </div>

        {/* Tags */}
        {(p?.tags || []).length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-4">
            {(p?.tags || []).map(t => (
              <span key={t} className="text-[10px] px-2 py-0.5 rounded-full bg-accent-green/10 border border-accent-green/20 text-accent-green/80">
                {t.replace(/_/g, ' ')}
              </span>
            ))}
          </div>
        )}

        {/* Reason */}
        <p className="text-xs text-text-secondary leading-relaxed border-t border-white/5 pt-4 mb-4">
          {p?.reason}
        </p>

        {/* Entry / SL / Target */}
        <div className="grid grid-cols-3 gap-2">
          {[
            { l: 'Entry Zone',     v: String(p?.suggestedEntry || '—') },
            { l: 'Circuit Target', v: `₹${fmt(target)}` },
            { l: 'Stop Loss',      v: String(p?.stopLoss || '—') },
          ].map(e => (
            <div key={e.l} className="bg-white/5 rounded-lg p-3">
              <div className="text-[10px] uppercase tracking-wider text-text-muted mb-1">{e.l}</div>
              <div className="text-sm font-bold text-text-primary num">{e.v}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Summary */}
      <div className="rounded-lg bg-bg-secondary border border-bg-border p-4">
        <div className="text-[10px] uppercase tracking-widest text-text-muted font-semibold mb-2">Market Summary</div>
        <p className="text-xs text-text-secondary leading-relaxed">{prediction.summary}</p>
      </div>
    </div>
  );
}
