'use client';
import type { DailyPrediction } from '@/lib/groww';

interface Props {
  prediction: DailyPrediction | null;
}

export default function OtherCandidates({ prediction }: Props) {
  if (!prediction?.other_candidates?.length) return null;

  return (
    <div className="glass-card p-5 animate-slide-up stagger-4">
      <h3 className="text-sm font-bold font-display mb-4 flex items-center gap-2">
        <span className="text-text-muted">Other Candidates</span>
        <span className="text-[10px] text-text-muted font-normal">from today's AI scan</span>
      </h3>

      <div className="flex flex-col gap-2">
        {prediction.other_candidates.slice(0, 5).map((c, i) => {
          const isBuy = c.direction === 'BUY';
          const up    = (c.dayChgPct || 0) >= 0;
          return (
            <div
              key={c.symbol}
              className="flex items-center gap-3 rounded-xl border border-bg-border bg-bg-secondary/60 p-3 hover:border-bg-hover transition-all"
              style={{ animationDelay: `${i * 40}ms` }}
            >
              {/* Direction badge */}
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-[11px] font-bold shrink-0 ${
                isBuy
                  ? 'bg-accent-green/10 text-accent-green border border-accent-green/20'
                  : 'bg-accent-red/10 text-accent-red border border-accent-red/20'
              }`}>
                {isBuy ? '▲' : '▼'}
              </div>

              {/* Info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-text-primary num text-sm">{c.symbol}</span>
                  <span className={`num text-xs font-medium ${up ? 'text-accent-green' : 'text-accent-red'}`}>
                    {up ? '+' : ''}{(c.dayChgPct || 0).toFixed(2)}%
                  </span>
                  <span className="text-[10px] text-accent-purple num">
                    score {(c.deviationScore || 0).toFixed(1)}
                  </span>
                </div>
                <p className="text-[11px] text-text-muted mt-0.5 truncate">{c.reason}</p>
              </div>

              {/* Confidence */}
              <div className="shrink-0 text-right">
                <div className="text-xs font-bold num text-text-secondary">{c.confidence}/10</div>
                <div className="text-[10px] text-text-muted">conf.</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
