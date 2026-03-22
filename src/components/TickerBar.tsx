'use client';
import type { StockData } from '@/lib/groww';

export default function TickerBar({ stocks }: { stocks: StockData[] }) {
  if (!stocks.length) return null;

  const top = stocks
    .sort((a, b) => Math.abs(b.dayChgPct) - Math.abs(a.dayChgPct))
    .slice(0, 20);

  const items = [...top, ...top]; // duplicate for seamless loop

  return (
    <div className="relative overflow-hidden bg-bg-secondary border-b border-bg-border h-9 flex items-center">
      {/* Fade edges */}
      <div className="absolute left-0 top-0 bottom-0 w-16 z-10 pointer-events-none"
        style={{ background: 'linear-gradient(to right, #0d1018, transparent)' }} />
      <div className="absolute right-0 top-0 bottom-0 w-16 z-10 pointer-events-none"
        style={{ background: 'linear-gradient(to left, #0d1018, transparent)' }} />

      <div className="ticker-track flex gap-8 px-4 whitespace-nowrap">
        {items.map((s, i) => {
          const up = s.dayChgPct >= 0;
          return (
            <span key={i} className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-text-primary num">{s.symbol}</span>
              <span className={`num font-medium ${up ? 'text-accent-green' : 'text-accent-red'}`}>
                ₹{s.ltp.toFixed(2)}
              </span>
              <span className={`text-[11px] ${up ? 'text-accent-green' : 'text-accent-red'}`}>
                {up ? '▲' : '▼'} {Math.abs(s.dayChgPct).toFixed(2)}%
              </span>
              <span className="text-bg-border">·</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}
