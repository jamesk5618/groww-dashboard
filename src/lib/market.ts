// ─────────────────────────────────────────────────────────────
//  market.ts — NSE Market Context Fetcher
//
//  Fetches FREE public data from NSE India:
//  - India VIX (fear index)
//  - Nifty 50 live quote (for relative strength calc)
//  - Advances / Declines (market breadth)
//  - Pre-open session data (strongest signal for 9:15 prediction)
//  - 52-week highs (momentum universe confirmation)
//
//  No auth needed — public NSE endpoints
// ─────────────────────────────────────────────────────────────

export interface MarketContext {
  // India VIX
  indiaVix:         number;   // Current VIX value
  vixLevel:         'VERY_LOW' | 'LOW' | 'NORMAL' | 'HIGH' | 'PANIC';
  vixComment:       string;   // Human-readable interpretation

  // Nifty 50
  nifty50Chg:       number;   // % change today
  nifty50Ltp:       number;
  niftyTrend:       'STRONG_BULL' | 'BULL' | 'FLAT' | 'BEAR' | 'STRONG_BEAR';

  // Market breadth
  advances:         number;   // Number of stocks up today on NSE
  declines:         number;   // Number of stocks down today
  unchanged:        number;
  breadthRatio:     number;   // advances / (advances + declines) — >0.6 = bullish
  breadthComment:   string;

  // Pre-open (9:00–9:15 AM session) — GOLD for 9:15 predictions
  preOpenGainers:   PreOpenStock[];  // Top 5 pre-open gainers
  preOpenLosers:    PreOpenStock[];  // Top 5 pre-open losers

  // 52-week highs — momentum confirmation
  stocks52wHigh:    string[];  // symbols hitting 52wk high today
  stocks52wLow:     string[];

  // Composite market score for AI
  marketScore:      number;   // -100 to +100 (negative = bearish, positive = bullish)
  marketRegime:     'TRENDING_UP' | 'RANGING' | 'TRENDING_DOWN' | 'VOLATILE';
  confidenceMultiplier: number; // 0.5 - 1.3 to scale AI confidence
}

export interface PreOpenStock {
  symbol:    string;
  name:      string;
  iep:       number;   // Indicative Equilibrium Price (pre-open discovered price)
  prevClose: number;
  chgPct:    number;
  totalBuyQty:  number;
  totalSellQty: number;
  demandSupplyRatio: number; // buyQty/sellQty — >2 means strong demand
}

// ── NSE headers (needed to avoid bot detection) ──────────────
const NSE_HEADERS = {
  'User-Agent':      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0',
  'Accept':          'application/json, text/plain, */*',
  'Accept-Language': 'en-IN,en;q=0.9',
  'Referer':         'https://www.nseindia.com/',
  'Origin':          'https://www.nseindia.com',
};

// Safe fetch with timeout and fallback
async function nseFetch(url: string): Promise<Record<string, unknown> | null> {
  try {
    const controller = new AbortController();
    const timeout    = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, {
      headers: NSE_HEADERS,
      signal:  controller.signal,
    });
    clearTimeout(timeout);
    if (!res.ok) return null;
    return await res.json() as Record<string, unknown>;
  } catch {
    return null;
  }
}

// ── India VIX + Nifty 50 from allIndices ─────────────────────
async function fetchVixAndNifty(): Promise<{
  vix: number; niftyChg: number; niftyLtp: number;
  advances: number; declines: number; unchanged: number;
}> {
  const data = await nseFetch('https://www.nseindia.com/api/allIndices');

  let vix = 0, niftyChg = 0, niftyLtp = 0;
  let advances = 0, declines = 0, unchanged = 0;

  if (data?.data && Array.isArray(data.data)) {
    for (const item of data.data as Record<string, unknown>[]) {
      const key = String(item.index || item.indexSymbol || '').toUpperCase();

      if (key.includes('INDIA VIX') || key === 'INDIA VIX') {
        vix = parseFloat(String(item.last || item.lastPrice || 0));
      }
      if (key === 'NIFTY 50') {
        niftyChg = parseFloat(String(item.percentChange || item.pChange || 0));
        niftyLtp = parseFloat(String(item.last || item.lastPrice || 0));
        advances = parseInt(String(item.advances || 0));
        declines = parseInt(String(item.declines || 0));
        unchanged = parseInt(String(item.unchanged || 0));
      }
    }
  }

  // Fallback: fetch Nifty 50 quote specifically
  if (!niftyLtp) {
    const niftyData = await nseFetch('https://www.nseindia.com/api/equity-meta-info?symbol=NIFTY%2050');
    if (niftyData) {
      niftyChg = parseFloat(String(niftyData.pChange || niftyData.percentChange || 0));
      niftyLtp = parseFloat(String(niftyData.lastPrice || 0));
    }
  }

  return { vix, niftyChg, niftyLtp, advances, declines, unchanged };
}

// ── Pre-open market data (9:00–9:15 AM) ──────────────────────
// This is the MOST VALUABLE data for 9:15 predictions
// NSE pre-open shows the Indicative Equilibrium Price (IEP) — the price
// at which max quantity can be matched when market opens.
// A stock with IEP >> prevClose = near certain gap up = circuit candidate
async function fetchPreOpenData(): Promise<{ gainers: PreOpenStock[]; losers: PreOpenStock[] }> {
  // NSE pre-open categories: NIFTY, BANKNIFTY, FO (F&O stocks), OTHERS, ALL
  const data = await nseFetch('https://www.nseindia.com/api/market-data-pre-open?key=ALL');

  const stocks: PreOpenStock[] = [];

  if (data?.data && Array.isArray(data.data)) {
    for (const item of data.data as Record<string, unknown>[]) {
      const meta    = (item.metadata || {}) as Record<string, unknown>;
      const detail  = (item.detail   || {}) as Record<string, unknown>;
      const preopen = (detail.preOpenMarket || detail || {}) as Record<string, unknown>;

      const symbol   = String(meta.symbol    || item.symbol    || '');
      const name     = String(meta.companyName || meta.name    || symbol);
      const iep      = parseFloat(String(preopen.IEP || preopen.iep || meta.lastPrice || 0));
      const prevClose = parseFloat(String(meta.previousClose || meta.prevClose || 0));
      const chgPct   = prevClose > 0 ? ((iep - prevClose) / prevClose * 100) : 0;
      const totalBuy  = parseFloat(String(preopen.totalBuyQuantity  || 0));
      const totalSell = parseFloat(String(preopen.totalSellQuantity || 0));

      if (!symbol || !iep || Math.abs(chgPct) < 0.1) continue;

      stocks.push({
        symbol, name, iep, prevClose, chgPct,
        totalBuyQty:  totalBuy,
        totalSellQty: totalSell,
        demandSupplyRatio: totalSell > 0 ? totalBuy / totalSell : totalBuy > 0 ? 99 : 1,
      });
    }
  }

  const sorted = stocks.sort((a, b) => b.chgPct - a.chgPct);
  return {
    gainers: sorted.filter(s => s.chgPct > 0).slice(0, 5),
    losers:  sorted.filter(s => s.chgPct < 0).reverse().slice(0, 5),
  };
}

// ── 52-week highs/lows ────────────────────────────────────────
async function fetch52Week(): Promise<{ highs: string[]; lows: string[] }> {
  const [highData, lowData] = await Promise.all([
    nseFetch('https://www.nseindia.com/api/live-analysis-52Week-high-data?index=SECURITIES%20IN%20F%26O'),
    nseFetch('https://www.nseindia.com/api/live-analysis-52Week-low-data?index=SECURITIES%20IN%20F%26O'),
  ]);

  const highs: string[] = [];
  const lows:  string[] = [];

  if (highData?.data && Array.isArray(highData.data)) {
    for (const item of highData.data as Record<string, unknown>[]) {
      const sym = String(item.symbol || '');
      if (sym) highs.push(sym);
    }
  }
  if (lowData?.data && Array.isArray(lowData.data)) {
    for (const item of lowData.data as Record<string, unknown>[]) {
      const sym = String(item.symbol || '');
      if (sym) lows.push(sym);
    }
  }

  return { highs: highs.slice(0, 20), lows: lows.slice(0, 20) };
}

// ── VIX interpretation ───────────────────────────────────────
function interpretVix(vix: number): {
  level: MarketContext['vixLevel'];
  comment: string;
  multiplier: number;
} {
  if (vix === 0) return {
    level: 'NORMAL', comment: 'VIX unavailable — using neutral assumption', multiplier: 1.0,
  };
  if (vix < 11)  return {
    level: 'VERY_LOW',
    comment: `VIX ${vix.toFixed(1)} — Extreme complacency. Market very calm. Circuit candidates have HIGHEST probability of running to limit. Ideal conditions.`,
    multiplier: 1.3,
  };
  if (vix < 14)  return {
    level: 'LOW',
    comment: `VIX ${vix.toFixed(1)} — Low volatility. Trending market. Strong momentum stocks likely to hit circuits. Excellent conditions.`,
    multiplier: 1.2,
  };
  if (vix < 18)  return {
    level: 'NORMAL',
    comment: `VIX ${vix.toFixed(1)} — Normal market volatility. Circuit candidates viable with proper confirmation. Standard conditions.`,
    multiplier: 1.0,
  };
  if (vix < 22)  return {
    level: 'HIGH',
    comment: `VIX ${vix.toFixed(1)} — Elevated fear. Markets choppy. Circuit hits happen but reversals more common. Reduce position size 30%. Prefer near-circuit stocks only.`,
    multiplier: 0.8,
  };
  if (vix < 28)  return {
    level: 'HIGH',
    comment: `VIX ${vix.toFixed(1)} — High fear. Avoid long circuit plays. Short/SELL circuit candidates more reliable in this regime.`,
    multiplier: 0.65,
  };
  return {
    level: 'PANIC',
    comment: `VIX ${vix.toFixed(1)} — PANIC levels. Extreme whipsaw. Circuit hits and REVERSALS both happening. Avoid fresh positions. Near-circuit stocks only.`,
    multiplier: 0.4,
  };
}

// ── Breadth interpretation ────────────────────────────────────
function interpretBreadth(advances: number, declines: number): {
  ratio: number; comment: string; score: number;
} {
  const total = advances + declines;
  if (total === 0) return { ratio: 0.5, comment: 'Breadth unavailable', score: 0 };
  const ratio = advances / total;
  if (ratio > 0.75) return { ratio, comment: `Extremely bullish breadth — ${advances} stocks up vs ${declines} down. BUY circuit candidates strongly supported.`, score: 25 };
  if (ratio > 0.60) return { ratio, comment: `Bullish breadth — ${advances} advances vs ${declines} declines. Good environment for upper circuit plays.`, score: 15 };
  if (ratio > 0.45) return { ratio, comment: `Neutral breadth — market mixed. Select only highest-conviction circuit candidates.`, score: 0 };
  if (ratio > 0.30) return { ratio, comment: `Bearish breadth — ${declines} stocks down vs ${advances} up. Favour SELL/lower circuit candidates.`, score: -15 };
  return { ratio, comment: `Extremely bearish breadth — ${declines} declines vs ${advances} advances. SELL circuit candidates dominate.`, score: -25 };
}

// ── Market regime classification ──────────────────────────────
function classifyRegime(
  niftyChg: number,
  vix: number,
  breadthRatio: number
): { regime: MarketContext['marketRegime']; score: number } {
  const trending = Math.abs(niftyChg) > 0.8;
  const volatile = vix > 18;
  const bull     = niftyChg > 0 && breadthRatio > 0.55;
  const bear     = niftyChg < 0 && breadthRatio < 0.45;

  if (volatile)             return { regime: 'VOLATILE',      score: -10 };
  if (trending && bull)     return { regime: 'TRENDING_UP',   score: 20  };
  if (trending && bear)     return { regime: 'TRENDING_DOWN', score: -20 };
  return                           { regime: 'RANGING',       score: 0   };
}

// ── Nifty trend ───────────────────────────────────────────────
function niftyTrend(chg: number): MarketContext['niftyTrend'] {
  if (chg >  1.5) return 'STRONG_BULL';
  if (chg >  0.3) return 'BULL';
  if (chg > -0.3) return 'FLAT';
  if (chg > -1.5) return 'BEAR';
  return 'STRONG_BEAR';
}

// ═══════════════════════════════════════════════════════════════
//  MAIN EXPORT — fetch all market context in parallel
// ═══════════════════════════════════════════════════════════════
export async function fetchMarketContext(): Promise<MarketContext> {
  // Fire all requests in parallel
  const [vixNifty, preOpen, week52] = await Promise.all([
    fetchVixAndNifty(),
    fetchPreOpenData(),
    fetch52Week(),
  ]);

  const vixInfo     = interpretVix(vixNifty.vix);
  const breadthInfo = interpretBreadth(vixNifty.advances, vixNifty.declines);
  const regimeInfo  = classifyRegime(vixNifty.niftyChg, vixNifty.vix, breadthInfo.ratio);

  // Composite market score (-100 to +100)
  const niftyScore  = Math.max(-30, Math.min(30, vixNifty.niftyChg * 10));
  const marketScore = Math.round(niftyScore + breadthInfo.score + regimeInfo.score);

  return {
    indiaVix:    vixNifty.vix,
    vixLevel:    vixInfo.level,
    vixComment:  vixInfo.comment,

    nifty50Chg:  vixNifty.niftyChg,
    nifty50Ltp:  vixNifty.niftyLtp,
    niftyTrend:  niftyTrend(vixNifty.niftyChg),

    advances:    vixNifty.advances,
    declines:    vixNifty.declines,
    unchanged:   vixNifty.unchanged,
    breadthRatio: breadthInfo.ratio,
    breadthComment: breadthInfo.comment,

    preOpenGainers: preOpen.gainers,
    preOpenLosers:  preOpen.losers,

    stocks52wHigh: week52.highs,
    stocks52wLow:  week52.lows,

    marketScore,
    marketRegime:          regimeInfo.regime,
    confidenceMultiplier:  vixInfo.multiplier,
  };
}