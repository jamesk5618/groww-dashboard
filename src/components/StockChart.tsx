'use client';
import type { StockData } from '@/lib/groww';
import { fmt } from '@/lib/groww';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceLine,
} from 'recharts';

interface Props {
  stock: StockData | null;
}

const CustomTooltip = ({ active, payload }: { active?: boolean; payload?: { name: string; value: number; fill: string }[] }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-bg-card border border-bg-border rounded-lg px-3 py-2 text-xs">
      {payload.map(p => (
        <div key={p.name} className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full" style={{ background: p.fill }} />
          <span className="text-text-secondary">{p.name}:</span>
          <span className="text-text-primary num font-medium">₹{fmt(p.value)}</span>
        </div>
      ))}
    </div>
  );
};

export default function StockChart({ stock }: Props) {
  if (!stock) {
    return (
      <div className="glass-card p-5 flex flex-col items-center justify-center min-h-[260px] animate-slide-up stagger-2">
        <div className="text-4xl opacity-20 mb-3">📊</div>
        <p className="text-text-muted text-sm">Click a stock to see its circuit analysis</p>
      </div>
    );
  }

  const isBuy = stock.dayChgPct >= 0;

  // Build range visualisation data
  const chartData = [
    { name: 'Lower Circuit', value: stock.circuitLo, fill: '#ff3d5760' },
    { name: 'Day Low',       value: stock.dayLow,    fill: '#ff3d57' },
    { name: 'LTP',           value: stock.ltp,       fill: isBuy ? '#00e676' : '#ff6e7f' },
    { name: 'Day High',      value: stock.dayHigh,   fill: '#00e676' },
    { name: 'Upper Circuit', value: stock.circuitHi, fill: '#00e67660' },
  ];

  // Circuit utilisation percentage
  const totalRange = stock.circuitHi - stock.circuitLo;
  const ltpPos     = totalRange > 0 ? ((stock.ltp - stock.circuitLo) / totalRange) * 100 : 50;

  return (
    <div className="glass-card p-5 animate-slide-up stagger-2">
      {/* Header */}
      <div className="flex items-start justify-between mb-5">
        <div>
          <h3 className="text-lg font-extrabold font-display num">{stock.symbol}</h3>
          <p className="text-xs text-text-secondary mt-0.5">{stock.name}</p>
        </div>
        <div className="text-right">
          <div className={`text-xl font-bold num ${isBuy ? 'text-accent-green' : 'text-accent-red'}`}>
            ₹{fmt(stock.ltp)}
          </div>
          <div className={`text-sm num font-medium ${isBuy ? 'text-accent-green' : 'text-accent-red'}`}>
            {isBuy ? '+' : ''}{stock.dayChgPct.toFixed(2)}%
          </div>
        </div>
      </div>

      {/* Price position within circuit band */}
      <div className="mb-5">
        <div className="flex justify-between text-[10px] text-text-muted mb-2 num">
          <span>Lower Circuit ₹{fmt(stock.circuitLo)}</span>
          <span>Upper Circuit ₹{fmt(stock.circuitHi)}</span>
        </div>
        <div className="relative h-3 bg-bg-secondary rounded-full overflow-hidden">
          {/* Background gradient */}
          <div className="absolute inset-0 rounded-full" style={{
            background: 'linear-gradient(to right, #ff3d5730, #ffb30030, #00e67630)'
          }} />
          {/* LTP marker */}
          <div
            className="absolute top-0 bottom-0 w-1 rounded-full transition-all"
            style={{
              left: `${Math.min(98, Math.max(1, ltpPos))}%`,
              background: isBuy ? '#00e676' : '#ff3d57',
              boxShadow: `0 0 8px ${isBuy ? '#00e676' : '#ff3d57'}`,
            }}
          />
        </div>
        <div className="flex justify-between mt-2 text-[10px] text-text-muted num">
          <span className="text-accent-red">−{stock.remainingDown.toFixed(1)}% to lower</span>
          <span className="text-accent-green">{stock.remainingUp.toFixed(1)}% to upper</span>
        </div>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-2 gap-2 mb-5">
        {[
          { l: 'Prev Close',   v: `₹${fmt(stock.close)}`,        c: 'text-text-primary' },
          { l: 'Gain Consumed',v: `${stock.gainConsumed.toFixed(1)}%`, c: 'text-accent-amber' },
          { l: 'Day High',     v: `₹${fmt(stock.dayHigh)}`,      c: 'text-accent-green' },
          { l: 'Day Low',      v: `₹${fmt(stock.dayLow)}`,       c: 'text-accent-red' },
        ].map(m => (
          <div key={m.l} className="bg-bg-secondary rounded-lg p-3">
            <div className="text-[10px] uppercase tracking-wider text-text-muted mb-1">{m.l}</div>
            <div className={`text-sm font-bold num ${m.c}`}>{m.v}</div>
          </div>
        ))}
      </div>

      {/* Mini bar chart */}
      <div className="h-44">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
            <XAxis
              dataKey="name"
              tick={{ fontSize: 9, fill: '#3d4a66' }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              domain={[stock.circuitLo * 0.995, stock.circuitHi * 1.005]}
              tick={{ fontSize: 9, fill: '#3d4a66', fontFamily: 'var(--font-mono)' }}
              axisLine={false}
              tickLine={false}
              width={52}
              tickFormatter={v => `₹${v >= 1000 ? (v/1000).toFixed(1)+'k' : v.toFixed(0)}`}
            />
            <Tooltip content={<CustomTooltip />} />
            <ReferenceLine y={stock.ltp} stroke="#4fc3f760" strokeDasharray="4 3" />
            <Bar dataKey="value" radius={[4, 4, 0, 0]}>
              {chartData.map((entry, i) => (
                <Cell key={i} fill={entry.fill} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="text-[10px] text-text-muted text-center mt-2">
        Scout Score: <span className="text-accent-purple num font-semibold">{stock.deviationScore.toFixed(2)}</span>
        &nbsp;·&nbsp; Source: <span className="text-accent-blue">{stock.source}</span>
      </div>
    </div>
  );
}
