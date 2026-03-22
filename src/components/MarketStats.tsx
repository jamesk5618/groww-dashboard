'use client';
import type { StockData } from '@/lib/groww';

interface Props {
  stocks: StockData[];
  lastUpdated: number | null;
  scanning: boolean;
  onRefresh: () => void;
}

export default function MarketStats({ stocks, lastUpdated, scanning, onRefresh }: Props) {
  const gainers    = stocks.filter(s => s.dayChgPct > 0).length;
  const losers     = stocks.filter(s => s.dayChgPct < 0).length;
  const topGainer  = stocks.reduce((best, s) => s.dayChgPct > (best?.dayChgPct ?? -Infinity) ? s : best, null as StockData | null);
  const topLoser   = stocks.reduce((best, s) => s.dayChgPct < (best?.dayChgPct ?? Infinity) ? s : best, null as StockData | null);
  const nearCircuit = stocks.filter(s => s.remainingUp < 3 || s.remainingDown < 3).length;

  const stats = [
    {
      label:  'Stocks Scanned',
      value:  stocks.length || '—',
      sub:    stocks.length ? 'live from Groww' : 'press refresh',
      color:  'text-accent-blue',
      icon:   '📡',
    },
    {
      label:  'Gainers / Losers',
      value:  stocks.length ? `${gainers} / ${losers}` : '— / —',
      sub:    stocks.length ? `${((gainers / stocks.length) * 100).toFixed(0)}% bullish` : '',
      color:  gainers > losers ? 'text-accent-green' : 'text-accent-red',
      icon:   gainers > losers ? '📈' : '📉',
    },
    {
      label:  'Top Gainer',
      value:  topGainer ? `${topGainer.symbol}` : '—',
      sub:    topGainer ? `+${topGainer.dayChgPct.toFixed(2)}%` : '',
      color:  'text-accent-green',
      icon:   '🚀',
    },
    {
      label:  'Top Loser',
      value:  topLoser ? `${topLoser.symbol}` : '—',
      sub:    topLoser ? `${topLoser.dayChgPct.toFixed(2)}%` : '',
      color:  'text-accent-red',
      icon:   '🔻',
    },
    {
      label:  'Near Circuit',
      value:  stocks.length ? nearCircuit : '—',
      sub:    'within 3% of limit',
      color:  nearCircuit > 0 ? 'text-accent-amber' : 'text-text-muted',
      icon:   '⚡',
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      {/* Refresh bar */}
      <div className="flex items-center justify-between">
        <div className="text-xs text-text-muted">
          {lastUpdated
            ? `Updated ${new Date(lastUpdated).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`
            : 'No data yet'}
        </div>
        <button
          onClick={onRefresh}
          disabled={scanning}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border ${
            scanning
              ? 'border-bg-border text-text-muted cursor-not-allowed'
              : 'border-accent-blue/30 bg-accent-blue/10 text-accent-blue hover:bg-accent-blue/20'
          }`}
        >
          <span className={scanning ? 'animate-spin' : ''}>⟳</span>
          {scanning ? 'Scanning…' : 'Refresh Data'}
        </button>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {stats.map((s, i) => (
          <div
            key={s.label}
            className="glass-card p-4 animate-slide-up"
            style={{ animationDelay: `${i * 50}ms`, opacity: 0 }}
          >
            <div className="flex items-center gap-2 mb-2">
              <span className="text-base">{s.icon}</span>
              <span className="text-[10px] text-text-muted uppercase tracking-wider font-semibold">{s.label}</span>
            </div>
            <div className={`text-lg font-extrabold num font-display ${s.color}`}>{s.value}</div>
            {s.sub && <div className="text-[11px] text-text-muted mt-0.5">{s.sub}</div>}
          </div>
        ))}
      </div>
    </div>
  );
}
