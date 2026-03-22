'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import type { StockData, DailyPrediction } from '@/lib/groww';
import TickerBar       from '@/components/TickerBar';
import PredictionCard  from '@/components/PredictionCard';
import StockTable      from '@/components/StockTable';
import StockChart      from '@/components/StockChart';
import OtherCandidates from '@/components/OtherCandidates';
import HistoryPanel    from '@/components/HistoryPanel';
import MarketStats     from '@/components/MarketStats';

function nowIST() {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
}
function isLockWindow() {
  const ist = nowIST();
  const m   = ist.getHours() * 60 + ist.getMinutes();
  return m >= 9 * 60 + 15 && m <= 9 * 60 + 25;
}
function marketStatus(): 'pre' | 'open' | 'closed' {
  const ist = nowIST();
  const m   = ist.getHours() * 60 + ist.getMinutes();
  if (m < 9 * 60 + 15)  return 'pre';
  if (m < 15 * 60 + 30) return 'open';
  return 'closed';
}

export default function DashboardPage() {
  const [stocks,      setStocks]      = useState<StockData[]>([]);
  const [prediction,  setPrediction]  = useState<DailyPrediction | null>(null);
  const [history,     setHistory]     = useState<DailyPrediction[]>([]);
  const [selected,    setSelected]    = useState<StockData | null>(null);
  const [scanning,    setScanning]    = useState(false);
  const [predLoading, setPredLoading] = useState(false);
  const [error,       setError]       = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<number | null>(null);
  const [dataMode,    setDataMode]    = useState<string>('');
  const [currentTime, setCurrentTime] = useState('--:--:--');
  const [locked,      setLocked]      = useState(false);
  const autoRanRef = useRef(false);

  // ── Live IST clock ──────────────────────────────────────────
  useEffect(() => {
    const tick = () => {
      try {
        setCurrentTime(
          new Intl.DateTimeFormat('en-IN', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit', minute: '2-digit', second: '2-digit',
            hour12: true,
          }).format(new Date())
        );
      } catch {
        setCurrentTime(new Date().toLocaleTimeString());
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  // ── Fetch live stocks ───────────────────────────────────────
  const fetchStocks = useCallback(async () => {
    setScanning(true);
    setError(null);
    try {
      const res  = await fetch('/api/stocks');
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setStocks(data.stocks ?? []);
      setLastUpdated(data.ts);
      setDataMode(data.mode ?? '');
      // Auto-select top stock for chart
      if (data.stocks?.length) setSelected((prev) => prev ?? data.stocks[0]);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setScanning(false);
    }
  }, []);

  // ── Fetch today's locked prediction ────────────────────────
  const fetchPrediction = useCallback(async () => {
    try {
      const res  = await fetch('/api/prediction');
      const data = await res.json();
      if (data.prediction) { setPrediction(data.prediction); setLocked(data.locked); }
    } catch { /* silent */ }
  }, []);

  // ── Generate & lock prediction via Groq AI ─────────────────
  const generatePrediction = useCallback(async () => {
    setPredLoading(true);
    setError(null);
    try {
      const res  = await fetch('/api/prediction', { method: 'POST' });
      const data = await res.json();
      if (data.error) throw new Error(data.error);
      setPrediction(data.prediction);
      setLocked(true);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setPredLoading(false);
    }
  }, []);

  // ── Fetch history ───────────────────────────────────────────
  const fetchHistory = useCallback(async () => {
    try {
      const res  = await fetch('/api/history');
      const data = await res.json();
      setHistory(data.history ?? []);
    } catch { /* silent */ }
  }, []);

  // ── On mount: load everything ───────────────────────────────
  useEffect(() => {
    fetchStocks();
    fetchPrediction();
    fetchHistory();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Auto-generate at 9:15 AM IST ───────────────────────────
  useEffect(() => {
    if (locked || autoRanRef.current) return;
    const id = setInterval(() => {
      if (isLockWindow() && !locked && !predLoading && !autoRanRef.current) {
        autoRanRef.current = true;
        generatePrediction();
      }
    }, 30_000);
    return () => clearInterval(id);
  }, [locked, predLoading, generatePrediction]);

  // ── Auto-refresh stocks every 5 min during market hours ────
  useEffect(() => {
    if (marketStatus() !== 'open') return;
    const id = setInterval(fetchStocks, 5 * 60 * 1000);
    return () => clearInterval(id);
  }, [fetchStocks]);

  const status     = marketStatus();
  const statusMeta = {
    pre:    { label: 'Pre-Market',    color: 'text-accent-amber', dot: 'bg-accent-amber' },
    open:   { label: 'Market Open',   color: 'text-accent-green', dot: 'bg-accent-green' },
    closed: { label: 'Market Closed', color: 'text-text-muted',   dot: 'bg-text-muted'   },
  }[status];

  return (
    <div className="noise-bg grid-bg min-h-screen flex flex-col">

      {/* ── Nav ─────────────────────────────────────────────── */}
      <nav className="relative z-10 flex items-center justify-between px-5 py-3 border-b border-bg-border bg-bg-secondary/80 backdrop-blur-md">
        {/* Logo */}
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl flex items-center justify-center"
            style={{ background: 'linear-gradient(135deg,#00e676,#00b050)' }}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
              <polyline points="1,12 4,7 7,9 10,4 13,6"
                stroke="#000" strokeWidth="1.8" fill="none"
                strokeLinecap="round" strokeLinejoin="round"/>
              <circle cx="13" cy="6" r="1.5" fill="#000"/>
            </svg>
          </div>
          <div>
            <div className="text-sm font-extrabold font-display leading-none">Groww Scout</div>
            <div className="text-[10px] text-text-muted mt-0.5">Intraday Dashboard</div>
          </div>
        </div>

        {/* Centre: status + clock */}
        <div className="hidden sm:flex items-center gap-4">
          <div className="flex items-center gap-2">
            <div className="relative w-2 h-2">
              <span className={`block w-2 h-2 rounded-full ${statusMeta.dot}`} />
              {status === 'open' && (
                <span className="absolute inset-0 rounded-full bg-accent-green animate-ping opacity-60" />
              )}
            </div>
            <span className={`text-xs font-semibold ${statusMeta.color}`}>{statusMeta.label}</span>
          </div>
          <div className="text-xs text-text-muted num font-medium">{currentTime} IST</div>
          {/* Data mode badge */}
          {dataMode && (
            <div className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${
              dataMode.includes('API')
                ? 'bg-accent-blue/10 border-accent-blue/30 text-accent-blue'
                : 'bg-accent-amber/10 border-accent-amber/30 text-accent-amber'
            }`}>
              {dataMode.includes('API') ? '⚡ Live API' : '🔍 Web Data'}
            </div>
          )}
        </div>

        {/* Right: locked + tags */}
        <div className="flex items-center gap-2">
          {locked && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent-green/10 border border-accent-green/25 text-accent-green text-[11px] font-semibold">
              🔒 Locked
            </div>
          )}
          {isLockWindow() && !locked && (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent-amber/10 border border-accent-amber/25 text-accent-amber text-[11px] font-semibold animate-pulse">
              ⚡ Lock Window
            </div>
          )}
          <div className="text-[10px] text-text-muted border border-bg-border rounded-md px-2 py-1">NSE · India</div>
        </div>
      </nav>

      {/* ── Ticker ──────────────────────────────────────────── */}
      <TickerBar stocks={stocks} />

      {/* ── Error banner ────────────────────────────────────── */}
      {error && (
        <div className="relative z-10 mx-4 mt-3 rounded-xl border border-accent-red/30 bg-accent-red/10 px-4 py-3 text-sm text-accent-red flex items-start gap-2">
          <span className="shrink-0">⚠</span>
          <div className="flex-1">
            <span className="font-semibold">Error: </span>{error}
            {error.includes('GROWW_ACCESS_TOKEN') && (
              <div className="mt-1 text-xs text-accent-red/70">
                Go to <strong>groww.in/trade-api/api-keys</strong>, copy your Access Token,
                and paste it into <code className="bg-white/10 px-1 rounded">.env.local</code> as{' '}
                <code className="bg-white/10 px-1 rounded">GROWW_ACCESS_TOKEN=...</code>, then restart the server.
              </div>
            )}
            {error.includes('GROQ_API_KEY') && (
              <div className="mt-1 text-xs text-accent-red/70">
                Get a free key at <strong>console.groq.com</strong> and add it to{' '}
                <code className="bg-white/10 px-1 rounded">.env.local</code>.
              </div>
            )}
          </div>
          <button onClick={() => setError(null)} className="text-accent-red/60 hover:text-accent-red shrink-0">✕</button>
        </div>
      )}

      {/* ── Loading overlay on first load ───────────────────── */}
      {scanning && stocks.length === 0 && (
        <div className="relative z-10 mx-4 mt-3 rounded-xl border border-accent-blue/20 bg-accent-blue/5 px-4 py-3 text-sm text-accent-blue flex items-center gap-3">
          <span className="animate-spin text-base">⟳</span>
          <span>Fetching live market data from Groww…</span>
        </div>
      )}

      {/* ── Main content ────────────────────────────────────── */}
      <main className="relative z-10 flex-1 p-4 md:p-5 max-w-[1600px] mx-auto w-full">

        {/* Stat bar */}
        <div className="mb-5">
          <MarketStats
            stocks={stocks}
            lastUpdated={lastUpdated}
            scanning={scanning}
            onRefresh={fetchStocks}
          />
        </div>

        {/* Two-column layout */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-5">

          {/* Left */}
          <div className="flex flex-col gap-5">
            <PredictionCard
              prediction={prediction}
              locked={locked}
              loading={predLoading}
              onGenerate={generatePrediction}
              isLockWindow={isLockWindow()}
            />
            {prediction && <OtherCandidates prediction={prediction} />}
            <StockTable
              stocks={stocks}
              onSelectStock={setSelected}
              selectedSymbol={selected?.symbol}
            />
          </div>

          {/* Right */}
          <div className="flex flex-col gap-5">
            <StockChart stock={selected} />
            <HistoryPanel history={history} />

            {/* How it works */}
            <div className="glass-card p-5 animate-slide-up stagger-5">
              <h3 className="text-sm font-bold font-display mb-3 text-text-secondary">How it works</h3>
              <div className="space-y-2 text-xs text-text-muted leading-relaxed">
                {[
                  ['📡 Data',      'Fetches live stocks from Groww Trade API. Falls back to Groww web if token is missing/expired.'],
                  ['🔒 9:15–9:25', 'Groq AI (Llama 3.3 70B) analyses top 30 movers and locks ONE Buy/Sell pick.'],
                  ['📊 All day',   'Locked prediction stays fixed until midnight — no re-generation.'],
                  ['⟳ Refresh',   'Prices auto-refresh every 5 min during market hours.'],
                  ['🔑 Token',     'GROWW_ACCESS_TOKEN resets at 6 AM IST — update .env.local each morning.'],
                ].map(([title, desc]) => (
                  <div key={title as string} className="flex gap-2">
                    <span className="text-accent-blue shrink-0 font-medium">{title}</span>
                    <span>{desc}</span>
                  </div>
                ))}
              </div>
              <div className="mt-4 pt-3 border-t border-bg-border text-[10px] text-text-muted">
                ⚠ Not financial advice. Educational purposes only.
                Powered by <span className="text-accent-green">Groq · Llama 3.3 70B</span> (free).
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}