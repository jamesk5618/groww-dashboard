'use client';
import { useState } from 'react';
import type { StockData } from '@/lib/groww';
import { fmt } from '@/lib/groww';

type Tab = 'gainers' | 'losers' | 'mostTraded';
type SortKey = 'dayChgPct' | 'ltp' | 'deviationScore' | 'remainingUp';

interface Props {
  stocks: StockData[];
  onSelectStock: (s: StockData) => void;
  selectedSymbol?: string;
}

export default function StockTable({ stocks, onSelectStock, selectedSymbol }: Props) {
  const [tab, setTab]       = useState<Tab>('gainers');
  const [sortKey, setSortKey] = useState<SortKey>('dayChgPct');

  const filtered = stocks
    .filter(s => {
      if (tab === 'gainers')     return s.dayChgPct > 0;
      if (tab === 'losers')      return s.dayChgPct < 0;
      return true;
    })
    .sort((a, b) => {
      if (sortKey === 'dayChgPct') return Math.abs(b.dayChgPct) - Math.abs(a.dayChgPct);
      if (sortKey === 'ltp')       return b.ltp - a.ltp;
      if (sortKey === 'remainingUp') return b.remainingUp - a.remainingUp;
      return b.deviationScore - a.deviationScore;
    })
    .slice(0, 30);

  const tabs: { id: Tab; label: string }[] = [
    { id: 'gainers',     label: '▲ Top Gainers' },
    { id: 'losers',      label: '▼ Top Losers' },
    { id: 'mostTraded',  label: '⚡ All Stocks' },
  ];

  const sorts: { id: SortKey; label: string }[] = [
    { id: 'dayChgPct',     label: '% Change' },
    { id: 'deviationScore',label: 'Scout Score' },
    { id: 'remainingUp',   label: 'Room Left' },
    { id: 'ltp',           label: 'Price' },
  ];

  return (
    <div className="glass-card p-5 animate-slide-up stagger-3">
      <div className="flex items-center justify-between mb-4 gap-2 flex-wrap">
        <h3 className="text-base font-bold font-display">Live Market Movers</h3>
        <div className="flex gap-1">
          {sorts.map(s => (
            <button
              key={s.id}
              onClick={() => setSortKey(s.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-all ${
                sortKey === s.id
                  ? 'bg-accent-blue/20 text-accent-blue border border-accent-blue/30'
                  : 'text-text-muted hover:text-text-secondary bg-bg-secondary'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab bar */}
      <div className="flex gap-1 mb-4 bg-bg-secondary rounded-lg p-1">
        {tabs.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex-1 py-1.5 rounded-md text-xs font-semibold transition-all ${
              tab === t.id
                ? 'bg-bg-card text-text-primary shadow'
                : 'text-text-muted hover:text-text-secondary'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-text-muted uppercase tracking-wider text-[10px] border-b border-bg-border">
              <th className="text-left pb-2 font-medium">Symbol</th>
              <th className="text-right pb-2 font-medium num">LTP</th>
              <th className="text-right pb-2 font-medium num">Change</th>
              <th className="text-right pb-2 font-medium num hidden sm:table-cell">H/L</th>
              <th className="text-right pb-2 font-medium num hidden md:table-cell">Circuit</th>
              <th className="text-right pb-2 font-medium num">Room</th>
              <th className="text-right pb-2 font-medium num hidden lg:table-cell">Score</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((s, i) => {
              const up       = s.dayChgPct >= 0;
              const selected = s.symbol === selectedSymbol;
              return (
                <tr
                  key={s.symbol}
                  onClick={() => onSelectStock(s)}
                  className={`border-b border-bg-border/50 cursor-pointer transition-all hover:bg-bg-hover ${
                    selected ? 'bg-accent-blue/5 border-accent-blue/20' : ''
                  }`}
                  style={{ animationDelay: `${i * 20}ms` }}
                >
                  <td className="py-2.5 pr-2">
                    <div className="flex items-center gap-2">
                      <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${up ? 'bg-accent-green' : 'bg-accent-red'}`} />
                      <div>
                        <div className="font-semibold text-text-primary num">{s.symbol}</div>
                        <div className="text-text-muted text-[10px] truncate max-w-[80px]">{s.name}</div>
                      </div>
                    </div>
                  </td>
                  <td className="text-right py-2.5 num font-medium text-text-primary">
                    ₹{fmt(s.ltp)}
                  </td>
                  <td className={`text-right py-2.5 num font-bold ${up ? 'text-accent-green' : 'text-accent-red'}`}>
                    {up ? '+' : ''}{s.dayChgPct.toFixed(2)}%
                  </td>
                  <td className="text-right py-2.5 num text-text-secondary hidden sm:table-cell">
                    <span className="text-accent-green/70">₹{fmt(s.dayHigh)}</span>
                    <span className="text-text-muted mx-0.5">/</span>
                    <span className="text-accent-red/70">₹{fmt(s.dayLow)}</span>
                  </td>
                  <td className="text-right py-2.5 num text-text-muted hidden md:table-cell">
                    ₹{fmt(s.circuitLo)}–₹{fmt(s.circuitHi)}
                  </td>
                  <td className={`text-right py-2.5 num font-medium ${
                    up ? 'text-accent-green' : 'text-accent-red'
                  }`}>
                    {up ? s.remainingUp.toFixed(1) : s.remainingDown.toFixed(1)}%
                  </td>
                  <td className="text-right py-2.5 num text-accent-purple hidden lg:table-cell">
                    {s.deviationScore.toFixed(1)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {filtered.length === 0 && (
        <div className="text-center text-text-muted py-10 text-sm">
          No stocks found. Refresh to fetch live data.
        </div>
      )}
    </div>
  );
}
