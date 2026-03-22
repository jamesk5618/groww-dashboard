'use client';
import type { DailyPrediction } from '@/lib/groww';
import { fmt } from '@/lib/groww';

interface Props {
  history: DailyPrediction[];
}

export default function HistoryPanel({ history }: Props) {
  if (!history.length) {
    return (
      <div className="glass-card p-5 animate-slide-up stagger-5">
        <h3 className="text-sm font-bold font-display mb-3">Prediction History</h3>
        <div className="text-center py-8 text-text-muted text-sm">
          <div className="text-3xl mb-2 opacity-20">📅</div>
          No past predictions yet. They'll appear here after your first locked scan.
        </div>
      </div>
    );
  }

  return (
    <div className="glass-card p-5 animate-slide-up stagger-5">
      <h3 className="text-sm font-bold font-display mb-4 flex items-center gap-2">
        Prediction History
        <span className="text-[10px] text-text-muted font-normal">{history.length} day{history.length !== 1 ? 's' : ''}</span>
      </h3>

      <div className="flex flex-col gap-2">
        {history.map((pred, i) => {
          const p     = pred.top_pick;
          const isBuy = p.direction === 'BUY';
          const up    = p.dayChgPct >= 0;

          return (
            <div
              key={pred.date}
              className="rounded-xl border border-bg-border bg-bg-secondary/50 p-3 hover:border-bg-hover transition-all"
              style={{ animationDelay: `${i * 30}ms` }}
            >
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-text-muted num font-medium">{pred.date}</span>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                    isBuy
                      ? 'bg-accent-green/10 border-accent-green/30 text-accent-green'
                      : 'bg-accent-red/10 border-accent-red/30 text-accent-red'
                  }`}>
                    {isBuy ? '▲ BUY' : '▼ SELL'}
                  </span>
                </div>
                <span className="text-[10px] text-text-muted num">{p.confidence}/10</span>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <span className="font-bold text-text-primary num">{p.symbol}</span>
                  <span className="text-text-muted text-xs ml-2 truncate hidden sm:inline">{p.name}</span>
                </div>
                <div className="text-right shrink-0">
                  <div className={`text-xs font-bold num ${up ? 'text-accent-green' : 'text-accent-red'}`}>
                    {up ? '+' : ''}{p.dayChgPct.toFixed(2)}%
                  </div>
                  <div className="text-[10px] text-text-muted num">₹{fmt(p.ltp)}</div>
                </div>
              </div>

              <p className="text-[10px] text-text-muted mt-1.5 line-clamp-2 leading-relaxed">
                {p.reason}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
