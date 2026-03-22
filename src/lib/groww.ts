// ─────────────────────────────────────────────────────────────
//  Groww data layer — dual-mode
//
//  PRIMARY  : Groww Trade API (api.groww.in/v1) — needs GROWW_ACCESS_TOKEN
//  FALLBACK : Groww public page scraping (__NEXT_DATA__) — no auth needed
//
//  If GROWW_ACCESS_TOKEN is set and valid → uses official API
//  If token is missing/expired            → falls back to HTML scraping
//  Either way the dashboard always shows data.
// ─────────────────────────────────────────────────────────────

// ── Types ─────────────────────────────────────────────────────
export interface StockData {
  symbol: string;
  name: string;
  ltp: number;
  open: number;
  close: number;
  dayHigh: number;
  dayLow: number;
  dayChgPct: number;
  dayChange: number;
  circuitHi: number;
  circuitLo: number;
  circuitWidth: number;
  gainConsumed: number;
  remainingUp: number;
  remainingDown: number;
  deviationScore: number;
  direction: 'LONG' | 'SHORT';
  volume?: number;
  source: string;
  dataMode: 'api' | 'scrape';
}

export interface PredictionResult {
  symbol: string;
  name: string;
  direction: 'BUY' | 'SELL';
  confidence: number;
  ltp: number;
  close: number;
  circuitHi: number;
  circuitLo: number;
  dayChgPct: number;
  gainConsumed: number;
  remainingUp: number;
  remainingDown: number;
  circuitTarget: number;
  suggestedEntry: string;
  stopLoss: string;
  reason: string;
  tags: string[];
}

export interface DailyPrediction {
  date: string;
  lockedAt: string;
  summary: string;
  top_pick: PredictionResult;
  other_candidates: Array<{
    symbol: string;
    name: string;
    direction: 'BUY' | 'SELL';
    confidence: number;
    dayChgPct: number;
    deviationScore: number;
    reason: string;
  }>;
  stocksAnalysed: number;
  dataMode: 'api' | 'scrape';
}

export interface MarketSnapshot {
  ts: number;
  stocks: StockData[];
}

// ── Score helper (shared) ─────────────────────────────────────
function calcScores(s: {
  ltp: number; close: number; dayHigh: number; dayLow: number;
  dayChgPct: number; circuitHi: number; circuitLo: number;
}) {
  const totalUp        = s.circuitHi - s.close;
  const gainConsumed   = totalUp > 0 ? ((s.ltp - s.close) / totalUp * 100) : 0;
  const remainingUp    = s.circuitHi > 0 ? ((s.circuitHi - s.ltp) / s.ltp * 100) : 0;
  const remainingDown  = s.circuitLo > 0 ? ((s.ltp - s.circuitLo) / s.ltp * 100) : 0;
  const circuitWidth   = s.circuitHi - s.circuitLo;
  const todayRange     = s.dayHigh - s.dayLow;
  const rangeVsCircuit = circuitWidth > 0 ? (todayRange / circuitWidth * 100) : 0;
  const deviationScore =
    Math.abs(s.dayChgPct) * 0.5 +
    rangeVsCircuit        * 0.4 +
    (100 - Math.min(gainConsumed, 100)) * 0.1;
  return { gainConsumed, remainingUp, remainingDown, circuitWidth, deviationScore };
}

// ═══════════════════════════════════════════════════════════════
//  MODE A — Groww Trade API
// ═══════════════════════════════════════════════════════════════

function apiHeaders(): Record<string, string> {
  const token = process.env.GROWW_ACCESS_TOKEN;
  if (!token) throw new Error('NO_TOKEN');
  return {
    'Accept':        'application/json',
    'Authorization': `Bearer ${token}`,
    'X-API-VERSION': '1.0',
  };
}

interface Instrument { trading_symbol: string; name: string; exchange: string; }

let _instrCache:  Instrument[] | null = null;
let _instrTs = 0;

async function loadInstruments(): Promise<Instrument[]> {
  if (_instrCache && Date.now() - _instrTs < 6 * 3600 * 1000) return _instrCache;

  const res = await fetch('https://growwapi-assets.groww.in/instrument.csv', {
    headers: { 'User-Agent': 'GrowwScout/1.0' },
  });
  if (!res.ok) throw new Error(`Instruments CSV: ${res.status}`);

  const csv  = await res.text();
  const rows = csv.trim().split('\n');
  const hdrs = rows[0].split(',').map(h =>
    h.trim().toLowerCase().replace(/[\s\-]+/g, '_').replace(/[()]/g, '')
  );

  const out: Instrument[] = [];
  for (let i = 1; i < rows.length; i++) {
    const vals = rows[i].split(',');
    const obj: Record<string, string> = {};
    hdrs.forEach((h, j) => { obj[h] = (vals[j] || '').trim().replace(/^"|"$/g, ''); });

    const exch = obj.exchange || '';
    const seg  = obj.segment  || '';
    const type = obj.instrument_type || '';
    const sym  = obj.trading_symbol || obj.tradingsymbol || '';

    if ((exch === 'NSE' || exch === 'BSE') && seg === 'CASH' &&
        (type === 'EQ' || type === 'BE' || type === '') && sym) {
      out.push({
        trading_symbol: sym,
        name:           obj.name || obj.company_name || sym,
        exchange:       exch,
      });
    }
  }
  _instrCache = out; _instrTs = Date.now();
  console.log(`[Groww API] Instruments loaded: ${out.length}`);
  return out;
}

interface OHLCData { open: number; high: number; low: number; close: number; }

async function fetchOHLCBatch(symbols: string[]): Promise<Map<string, OHLCData>> {
  const map = new Map<string, OHLCData>();
  if (!symbols.length) return map;
  try {
    const param = symbols.slice(0, 50).join(',');
    const url   = `https://api.groww.in/v1/live-data/ohlc?segment=CASH&exchange_symbols=${encodeURIComponent(param)}`;
    const res   = await fetch(url, { headers: apiHeaders() });
    if (!res.ok) { console.warn('[OHLC]', res.status, await res.text()); return map; }
    const body    = await res.json();
    const payload = body?.payload || body?.data || {};
    for (const [key, raw] of Object.entries(payload)) {
      try {
        const d = typeof raw === 'string'
          ? JSON.parse((raw as string).replace(/([a-z_]+)\s*:/g, '"$1":'))
          : raw as OHLCData;
        if (d && typeof d.close === 'number') map.set(key, d);
      } catch { /* skip malformed */ }
    }
  } catch (e) { console.warn('[OHLC batch error]', e); }
  return map;
}

interface GrowwQuote {
  last_price: number; day_change: number; day_change_perc: number;
  upper_circuit_limit: number; lower_circuit_limit: number;
  volume?: number; ohlc?: OHLCData | string;
}

async function fetchQuote(symbol: string, exchange: string): Promise<GrowwQuote | null> {
  try {
    const url = `https://api.groww.in/v1/live-data/quote?exchange=${exchange}&segment=CASH&trading_symbol=${encodeURIComponent(symbol)}`;
    const res = await fetch(url, { headers: apiHeaders() });
    if (!res.ok) return null;
    const body = await res.json();
    return body?.payload ?? body?.data ?? null;
  } catch { return null; }
}

async function fetchViaAPI(): Promise<StockData[]> {
  const instrs = await loadInstruments();
  const nse200 = instrs.filter(i => i.exchange === 'NSE').slice(0, 200);

  // Batch OHLC
  const ohlcMap = new Map<string, OHLCData>();
  const chunks: string[][] = [];
  for (let i = 0; i < nse200.length; i += 50)
    chunks.push(nse200.slice(i, i + 50).map(x => `${x.exchange}_${x.trading_symbol}`));

  await Promise.allSettled(chunks.map(async chunk => {
    const m = await fetchOHLCBatch(chunk);
    m.forEach((v, k) => ohlcMap.set(k, v));
  }));

  // Rank by movement, full quote for top 60
  const ranked = nse200
    .map(i => ({ i, ohlc: ohlcMap.get(`${i.exchange}_${i.trading_symbol}`) }))
    .filter(x => x.ohlc && x.ohlc.close && x.ohlc.open)
    .sort((a, b) =>
      Math.abs(b.ohlc!.open - b.ohlc!.close) / b.ohlc!.close -
      Math.abs(a.ohlc!.open - a.ohlc!.close) / a.ohlc!.close
    )
    .slice(0, 60);

  if (!ranked.length) throw new Error('OHLC returned empty — market may be closed');

  const results = await Promise.allSettled(
    ranked.map(async ({ i, ohlc }) => {
      const q = await fetchQuote(i.trading_symbol, i.exchange);
      if (!q?.last_price) return null;

      const raw = {
        ltp:      q.last_price,
        close:    ohlc!.close,
        dayHigh:  ohlc!.high,
        dayLow:   ohlc!.low,
        dayChgPct: q.day_change_perc,
        circuitHi: q.upper_circuit_limit,
        circuitLo: q.lower_circuit_limit,
      };
      const scores = calcScores(raw);

      return {
        symbol:    i.trading_symbol,
        name:      i.name,
        ltp:       raw.ltp,
        open:      ohlc!.open,
        close:     raw.close,
        dayHigh:   raw.dayHigh,
        dayLow:    raw.dayLow,
        dayChgPct: raw.dayChgPct,
        dayChange: q.day_change,
        circuitHi: raw.circuitHi,
        circuitLo: raw.circuitLo,
        volume:    q.volume,
        source:    `${i.exchange}:CASH`,
        dataMode:  'api' as const,
        direction: raw.dayChgPct >= 0 ? 'LONG' as const : 'SHORT' as const,
        ...scores,
      } satisfies StockData;
    })
  );

  const stocks: StockData[] = [];
  results.forEach(r => { if (r.status === 'fulfilled' && r.value) stocks.push(r.value); });
  console.log(`[Groww API] ${stocks.length} stocks fetched`);
  return stocks;
}

// ═══════════════════════════════════════════════════════════════
//  MODE B — HTML scrape fallback (no auth needed)
// ═══════════════════════════════════════════════════════════════

const SCRAPE_URLS = [
  { url: 'https://groww.in/stocks/top-gainers',      label: 'top-gainers' },
  { url: 'https://groww.in/stocks/top-losers',       label: 'top-losers'  },
  { url: 'https://groww.in/stocks/mtf/most-traded',  label: 'most-traded' },
];

const SCRAPE_HEADERS = {
  'User-Agent':      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124.0',
  'Accept':          'text/html,application/xhtml+xml',
  'Accept-Language': 'en-IN,en;q=0.9',
};

function parseNextData(html: string, label: string): StockData[] {
  const match = html.match(/<script[^>]+id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!match) { console.warn(`[Scrape] No __NEXT_DATA__ in ${label}`); return []; }

  let json: Record<string, unknown>;
  try { json = JSON.parse(match[1]); } catch { return []; }

  const pp = (json?.props as Record<string, unknown>)?.pageProps as Record<string, unknown> || {};
  const arrays = [pp.mbgStocks, pp.topGainers, pp.topLosers, pp.stocks, pp.data]
    .filter(Array.isArray) as unknown[][];

  const out: StockData[] = [];
  arrays.forEach(list => {
    (list as Record<string, unknown>[]).forEach(item => {
      const c = (item.company || {}) as Record<string, unknown>;
      const s = (item.stats   || {}) as Record<string, unknown>;
      const name   = String(c.companyName   || '');
      const symbol = String(c.nseScriptCode || '');
      if (!name || !symbol) return;

      const ltp       = parseFloat(String(s.ltp))            || 0;
      const close     = parseFloat(String(s.close))          || 0;
      const dayHigh   = parseFloat(String(s.high))           || 0;
      const dayLow    = parseFloat(String(s.low))            || 0;
      const dayChgPct = parseFloat(String(s.dayChangePerc))  || 0;
      const circuitHi = parseFloat(String(s.highPriceRange)) || ltp * 1.2;
      const circuitLo = parseFloat(String(s.lowPriceRange))  || ltp * 0.8;
      if (!ltp) return;

      const scores = calcScores({ ltp, close, dayHigh, dayLow, dayChgPct, circuitHi, circuitLo });
      out.push({
        symbol, name,
        ltp, open: 0, close, dayHigh, dayLow, dayChgPct, dayChange: 0,
        circuitHi, circuitLo,
        source:   label,
        dataMode: 'scrape',
        direction: dayChgPct >= 0 ? 'LONG' : 'SHORT',
        ...scores,
      });
    });
  });
  return out;
}

async function fetchViaScrape(): Promise<StockData[]> {
  console.log('[Groww Scrape] Fetching public pages...');
  const results = await Promise.allSettled(
    SCRAPE_URLS.map(async ({ url, label }) => {
      const res  = await fetch(url, { headers: SCRAPE_HEADERS });
      const html = await res.text();
      return parseNextData(html, label);
    })
  );

  const seen = new Set<string>();
  const all: StockData[] = [];
  results.forEach(r => {
    if (r.status === 'fulfilled') {
      r.value.forEach(s => {
        if (!seen.has(s.symbol)) { seen.add(s.symbol); all.push(s); }
      });
    }
  });
  console.log(`[Groww Scrape] ${all.length} stocks found`);
  return all;
}

// ═══════════════════════════════════════════════════════════════
//  MAIN EXPORT — tries API first, scrape fallback
// ═══════════════════════════════════════════════════════════════
export async function fetchAllGrowwStocks(): Promise<{ stocks: StockData[]; mode: string }> {
  const token = process.env.GROWW_ACCESS_TOKEN;

  // Try official API if token exists
  if (token && token !== 'your_daily_access_token_here') {
    try {
      const stocks = await fetchViaAPI();
      if (stocks.length > 0) return { stocks: stocks.sort((a, b) => b.deviationScore - a.deviationScore), mode: 'Groww Trade API' };
    } catch (e) {
      const msg = String(e instanceof Error ? e.message : e);
      if (msg === 'NO_TOKEN') {
        // fall through to scrape
      } else {
        console.warn('[API] Failed, falling back to scrape:', msg);
      }
    }
  }

  // Fallback: scrape public Groww pages
  const stocks = await fetchViaScrape();
  if (!stocks.length) throw new Error(
    'No stock data from either Groww API or public pages. ' +
    'Make sure you are connected to the internet and Groww is accessible.'
  );
  return { stocks: stocks.sort((a, b) => b.deviationScore - a.deviationScore), mode: 'Groww Web (scrape)' };
}

// ── Helpers ───────────────────────────────────────────────────
export const todayIST = () =>
  new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export const nowIST = () =>
  new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));

export const isLockWindow = () => {
  const ist  = nowIST();
  const mins = ist.getHours() * 60 + ist.getMinutes();
  return mins >= 9 * 60 + 15 && mins <= 9 * 60 + 25;
};

export const fmt = (n: number) =>
  Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });