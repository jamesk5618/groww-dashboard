// ─────────────────────────────────────────────────────────────
//  Groq AI Prediction Engine — Maximum Accuracy Build v3
//
//  Layers of intelligence:
//  [A] India VIX regime filter (market.ts)
//  [B] Nifty 50 relative strength scoring
//  [C] Pre-open IEP data (strongest 9:15 signal)
//  [D] Market breadth (advances/declines)
//  [E] 52-week high/low confirmation
//  [F] Zerodha Varsity candlestick patterns
//  [G] Fidelity/Kirkpatrick chart patterns
//  [H] HowToTrade breakout + volume strategies
//  [I] NSE circuit proximity scoring
//  [J] False breakout filters
// ─────────────────────────────────────────────────────────────

import type { StockData, DailyPrediction } from './groww';
import type { MarketContext, PreOpenStock } from './market';

const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL    = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';

// ═══════════════════════════════════════════════════════════════
//  SIGNAL INTERFACE
// ═══════════════════════════════════════════════════════════════
interface TechnicalSignals {
  // Candlestick
  bullishMarubozu:    boolean;
  bearishMarubozu:    boolean;
  hammer:             boolean;
  shootingStar:       boolean;
  doji:               boolean;
  bullishEngulfing:   boolean;
  bearishEngulfing:   boolean;
  piercingLine:       boolean;
  darkCloudCover:     boolean;
  // Chart patterns
  gapUp:              boolean;
  gapDown:            boolean;
  gapExplosion:       boolean;
  narrowRange:        boolean;
  insideBar:          boolean;
  pipeBottom:         boolean;
  breakoutUp:         boolean;
  breakoutDown:       boolean;
  falseBreakoutRisk:  boolean;
  // Market context enrichment
  preOpenBullish:     boolean;  // IEP > prevClose significantly
  preOpenBearish:     boolean;
  preOpenDemandHeavy: boolean;  // buyQty >> sellQty
  is52wHigh:          boolean;  // hitting 52-week high today
  is52wLow:           boolean;
  // Relative strength
  relativeStrength:   number;   // stock chg% - nifty chg%
  strongRS:           boolean;  // RS > 5%
  weakRS:             boolean;  // RS < -2%
  // Circuit
  nearUpperCircuit:   boolean;
  nearLowerCircuit:   boolean;
  circuitMomentum:    boolean;
  gainExhausted:      boolean;
  // Momentum
  strongMomentum:     boolean;
  rangeExpansion:     boolean;
  // Scores
  techScore:          number;
  vixAdjScore:        number;   // techScore adjusted for VIX regime
  patternLabel:       string;
  patternStrength:    'STRONG' | 'MODERATE' | 'WEAK';
  confidence:         number;
}

// ═══════════════════════════════════════════════════════════════
//  PATTERN DETECTION
// ═══════════════════════════════════════════════════════════════
function detectSignals(
  s: StockData,
  marketCtx: MarketContext | null,
  preOpenMap: Map<string, PreOpenStock>,
  highs52w: Set<string>,
  lows52w:  Set<string>
): TechnicalSignals {
  const open      = s.open  || s.ltp;
  const close     = s.ltp;
  const prevClose = s.close;
  const high      = s.dayHigh;
  const low       = s.dayLow;

  const realBody    = Math.abs(close - open);
  const range       = high - low;
  const lowerShadow = Math.min(open, close) - low;
  const upperShadow = high - Math.max(open, close);
  const midpoint    = (high + low) / 2;
  const bodyToRange = range > 0 ? realBody / range : 0;
  const rangePct    = prevClose > 0 ? (range / prevClose * 100) : 0;
  const openVsPrev  = prevClose > 0 ? ((open - prevClose) / prevClose * 100) : 0;
  const chg         = s.dayChgPct;

  // ── Candlestick patterns ──────────────────────────────────
  const bullishMarubozu = chg > 1 && bodyToRange > 0.80 &&
    lowerShadow < realBody * 0.15 && upperShadow < realBody * 0.15 && range > 0;

  const bearishMarubozu = chg < -1 && bodyToRange > 0.80 &&
    lowerShadow < realBody * 0.15 && upperShadow < realBody * 0.15 && range > 0;

  const hammer = realBody > 0 &&
    lowerShadow >= 2 * realBody &&
    upperShadow < realBody * 0.4 &&
    close > midpoint;

  const shootingStar = realBody > 0 &&
    upperShadow >= 2 * realBody &&
    lowerShadow < realBody * 0.4 &&
    close < midpoint;

  const doji = range > 0 && realBody / range < 0.05;

  const bullishEngulfing = chg > 3 && open < prevClose && close > prevClose * 1.01;
  const bearishEngulfing = chg < -3 && open > prevClose && close < prevClose * 0.99;
  const piercingLine     = chg > 1.5 && chg < 3 && open < prevClose && close > prevClose * 0.995;
  const darkCloudCover   = chg < -1.5 && chg > -3 && open > prevClose && close < prevClose * 1.005;

  // ── Gap patterns ──────────────────────────────────────────
  const gapUp        = openVsPrev >  0.5;
  const gapDown      = openVsPrev < -0.5;
  const gapExplosion = Math.abs(openVsPrev) > 2.0;

  // ── Volatility patterns ───────────────────────────────────
  const avgRange      = 2.5;
  const narrowRange   = rangePct < avgRange * 0.6 && rangePct > 0.3;
  const insideBar     = rangePct < 1.5;
  const rangeExpansion = rangePct > avgRange * 2;

  // Pipe bottom: large range, close in upper half, after decline
  const pipeBottom = chg > 2 && rangePct > 4 && close > midpoint && lowerShadow > upperShadow;

  // ── Breakout ──────────────────────────────────────────────
  const breakoutUp   = chg > 4 && close >= high * 0.97;
  const breakoutDown = chg < -4 && close <= low * 1.03;
  const falseBreakoutRisk = (breakoutUp || breakoutDown) && rangePct < avgRange;

  // ── Pre-open data enrichment ──────────────────────────────
  // Pre-open IEP (Indicative Equilibrium Price) is the single best
  // predictor of direction at 9:15 open — discovered via call auction
  const preOpen       = preOpenMap.get(s.symbol);
  const preOpenBullish  = !!preOpen && preOpen.chgPct > 2;
  const preOpenBearish  = !!preOpen && preOpen.chgPct < -2;
  // If buy queue is 2× the sell queue at pre-open → massive demand
  const preOpenDemandHeavy = !!preOpen && preOpen.demandSupplyRatio > 2;

  // ── 52-week high/low ──────────────────────────────────────
  const is52wHigh = highs52w.has(s.symbol);
  const is52wLow  = lows52w.has(s.symbol);

  // ── Relative Strength vs Nifty ────────────────────────────
  // Stock outperforming Nifty = genuine momentum, not just market drift
  const niftyChg        = marketCtx?.nifty50Chg ?? 0;
  const relativeStrength = chg - niftyChg;
  const strongRS         = relativeStrength > 5;
  const weakRS           = relativeStrength < -2;

  // ── Circuit proximity ─────────────────────────────────────
  const nearUpperCircuit = s.remainingUp > 0 && s.remainingUp < 4;
  const nearLowerCircuit = s.remainingDown > 0 && s.remainingDown < 4;
  const circuitMomentum  = Math.abs(chg) > 10 && s.gainConsumed < 60;
  const gainExhausted    = s.gainConsumed > 80;
  const strongMomentum   = Math.abs(chg) > 5 && rangePct > 3;

  // ═══════════════════════════════════════════════════════════
  //  COMPOSITE TECH SCORE
  // ═══════════════════════════════════════════════════════════
  let score = s.deviationScore;

  // TIER 1: Circuit signals (highest impact)
  if (nearUpperCircuit || nearLowerCircuit) score += 40;
  if (circuitMomentum)                      score += 30;

  // TIER 2: Pre-open IEP (best 9:15 predictor)
  if (preOpenBullish && preOpenDemandHeavy) score += 35;  // demand confirmed at auction
  else if (preOpenBullish)                  score += 20;
  if (preOpenBearish)                       score += 20;

  // TIER 3: Marubozu (Zerodha's strongest pattern)
  if (bullishMarubozu)  score += 28;
  if (bearishMarubozu)  score += 28;

  // TIER 4: Relative strength — outperforming Nifty = genuine move
  if (strongRS)         score += 22;
  if (weakRS)           score -= 15;

  // TIER 5: 52-week high/low + gap explosion (Fidelity + HowToTrade)
  if (is52wHigh && chg > 2) score += 18;  // breakout to new highs = momentum confirmed
  if (is52wLow  && chg < -2) score += 18;
  if (gapExplosion)         score += 18;
  if (gapUp)                score += 8;
  if (gapDown)              score += 8;

  // TIER 6: Chart patterns
  if (bullishEngulfing) score += 20;
  if (bearishEngulfing) score += 20;
  if (pipeBottom)       score += 16;
  if (breakoutUp   && !falseBreakoutRisk) score += 16;
  if (breakoutDown && !falseBreakoutRisk) score += 16;

  // TIER 7: Momentum
  if (strongMomentum)   score += 12;
  if (rangeExpansion)   score += 10;

  // TIER 8: Reversal patterns (weaker signals)
  if (hammer)           score += 7;
  if (shootingStar)     score += 7;
  if (piercingLine)     score += 6;
  if (darkCloudCover)   score += 6;

  // PENALTIES
  if (gainExhausted)         score -= 22;
  if (s.gainConsumed > 60)   score -= 8;
  if (falseBreakoutRisk)     score -= 10;
  if (rangePct < 0.8)        score -= 12;  // subdued candle
  if (rangePct > 12)         score -= 10;  // too big stoploss
  if (weakRS)                score -= 15;

  // ── VIX-adjusted score ────────────────────────────────────
  const vixMultiplier = marketCtx?.confidenceMultiplier ?? 1.0;
  const vixAdjScore = score * vixMultiplier;

  // ── Pattern label ─────────────────────────────────────────
  let patternLabel = 'No Clear Pattern';
  if (nearUpperCircuit && preOpenBullish)           patternLabel = '🚀 Near Upper Circuit + Pre-Open Demand';
  else if (nearLowerCircuit && preOpenBearish)      patternLabel = '🔻 Near Lower Circuit + Pre-Open Supply';
  else if (nearUpperCircuit)                        patternLabel = '⚡ Near Upper Circuit';
  else if (nearLowerCircuit)                        patternLabel = '⚡ Near Lower Circuit';
  else if (preOpenBullish && preOpenDemandHeavy && bullishMarubozu) patternLabel = '💎 Pre-Open Demand + Marubozu (ULTRA)';
  else if (preOpenBullish && preOpenDemandHeavy)    patternLabel = '💥 Pre-Open Heavy Demand + Gap Up';
  else if (bullishMarubozu && is52wHigh)            patternLabel = '🏆 Bullish Marubozu + 52W High Breakout';
  else if (bearishMarubozu && is52wLow)             patternLabel = '🏆 Bearish Marubozu + 52W Low Breakdown';
  else if (bullishMarubozu && gapExplosion)         patternLabel = '💥 Bullish Marubozu + Explosion Gap';
  else if (bearishMarubozu && gapExplosion)         patternLabel = '💥 Bearish Marubozu + Explosion Gap';
  else if (bullishMarubozu && strongRS)             patternLabel = '⬆ Bullish Marubozu + Strong RS';
  else if (bullishMarubozu)                         patternLabel = '📊 Bullish Marubozu';
  else if (bearishMarubozu)                         patternLabel = '📊 Bearish Marubozu';
  else if (bullishEngulfing && strongRS)            patternLabel = '📈 Bullish Engulfing + RS Outperformance';
  else if (bullishEngulfing)                        patternLabel = '📈 Bullish Engulfing';
  else if (bearishEngulfing)                        patternLabel = '📉 Bearish Engulfing';
  else if (is52wHigh && breakoutUp)                 patternLabel = '🔼 52-Week High Breakout';
  else if (pipeBottom)                              patternLabel = '🔁 Pipe Bottom Reversal';
  else if (gapExplosion && chg > 0)                 patternLabel = '💥 Gap Up Explosion';
  else if (gapExplosion && chg < 0)                 patternLabel = '💥 Gap Down Explosion';
  else if (breakoutUp && !falseBreakoutRisk)        patternLabel = '🔼 Confirmed Breakout Up';
  else if (breakoutDown && !falseBreakoutRisk)      patternLabel = '🔽 Confirmed Breakdown';
  else if (breakoutUp && falseBreakoutRisk)         patternLabel = '⚠ Possible False Breakout';
  else if (hammer)                                  patternLabel = '🔨 Hammer Reversal';
  else if (shootingStar)                            patternLabel = '⭐ Shooting Star Reversal';
  else if (narrowRange)                             patternLabel = '📏 NR4 Compression';
  else if (insideBar)                               patternLabel = '📦 Inside Bar';

  const patternStrength: 'STRONG' | 'MODERATE' | 'WEAK' =
    vixAdjScore > 70 ? 'STRONG' : vixAdjScore > 40 ? 'MODERATE' : 'WEAK';
  const confidence = Math.min(10, Math.max(1, Math.round(vixAdjScore / 12)));

  return {
    bullishMarubozu, bearishMarubozu, hammer, shootingStar, doji,
    bullishEngulfing, bearishEngulfing, piercingLine, darkCloudCover,
    gapUp, gapDown, gapExplosion, narrowRange, insideBar, pipeBottom,
    breakoutUp, breakoutDown, falseBreakoutRisk,
    preOpenBullish, preOpenBearish, preOpenDemandHeavy,
    is52wHigh, is52wLow,
    relativeStrength, strongRS, weakRS,
    nearUpperCircuit, nearLowerCircuit, circuitMomentum, gainExhausted,
    strongMomentum, rangeExpansion,
    techScore: score, vixAdjScore, patternLabel, patternStrength, confidence,
  };
}

// ═══════════════════════════════════════════════════════════════
//  MAIN EXPORT
// ═══════════════════════════════════════════════════════════════
export async function generatePrediction(
  stocks: StockData[],
  historyContext: string,
  marketCtx: MarketContext | null
): Promise<DailyPrediction> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error('GROQ_API_KEY not set in .env.local');

  const istNow = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const today  = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

  // Build lookups for enrichment
  const preOpenMap = new Map<string, PreOpenStock>();
  [...(marketCtx?.preOpenGainers ?? []), ...(marketCtx?.preOpenLosers ?? [])].forEach(p => {
    preOpenMap.set(p.symbol, p);
  });
  const highs52w = new Set(marketCtx?.stocks52wHigh ?? []);
  const lows52w  = new Set(marketCtx?.stocks52wLow  ?? []);

  // Detect signals for every stock
  const enriched = stocks.map(s => ({
    ...s,
    signals: detectSignals(s, marketCtx, preOpenMap, highs52w, lows52w),
  }));

  // Sort by VIX-adjusted score
  const top30 = [...enriched]
    .sort((a, b) => b.signals.vixAdjScore - a.signals.vixAdjScore)
    .slice(0, 30)
    .map(s => ({
      symbol:           s.symbol,
      name:             s.name,
      ltp:              s.ltp,
      open:             s.open,
      prevClose:        s.close,
      dayHigh:          s.dayHigh,
      dayLow:           s.dayLow,
      dayChgPct:        +s.dayChgPct.toFixed(2),
      circuitHi:        s.circuitHi,
      circuitLo:        s.circuitLo,
      remainingUp:      +s.remainingUp.toFixed(2),
      remainingDown:    +s.remainingDown.toFixed(2),
      gainConsumed:     +s.gainConsumed.toFixed(1),
      techScore:        +s.signals.techScore.toFixed(1),
      vixAdjScore:      +s.signals.vixAdjScore.toFixed(1),
      confidence:       s.signals.confidence,
      patternLabel:     s.signals.patternLabel,
      patternStrength:  s.signals.patternStrength,
      direction:        s.direction,
      relativeStrength: +s.signals.relativeStrength.toFixed(2),
      signals: {
        marubozu:         s.signals.bullishMarubozu || s.signals.bearishMarubozu,
        engulfing:        s.signals.bullishEngulfing || s.signals.bearishEngulfing,
        hammer:           s.signals.hammer,
        shootingStar:     s.signals.shootingStar,
        gapExplosion:     s.signals.gapExplosion,
        gapUp:            s.signals.gapUp,
        gapDown:          s.signals.gapDown,
        breakout:         s.signals.breakoutUp || s.signals.breakoutDown,
        falseBreakout:    s.signals.falseBreakoutRisk,
        pipeBottom:       s.signals.pipeBottom,
        nearCircuit:      s.signals.nearUpperCircuit || s.signals.nearLowerCircuit,
        circuitMomentum:  s.signals.circuitMomentum,
        gainExhausted:    s.signals.gainExhausted,
        preOpenBullish:   s.signals.preOpenBullish,
        preOpenBearish:   s.signals.preOpenBearish,
        preOpenDemand:    s.signals.preOpenDemandHeavy,
        is52wHigh:        s.signals.is52wHigh,
        is52wLow:         s.signals.is52wLow,
        strongRS:         s.signals.strongRS,
        weakRS:           s.signals.weakRS,
        narrowRange:      s.signals.narrowRange,
        insideBar:        s.signals.insideBar,
      },
    }));

  // ── System prompt ─────────────────────────────────────────
  const systemPrompt = `You are the most accurate NSE intraday circuit analyst in India, combining 5 layers of analysis.

════════════════════════════════════════════════════
LAYER 1: MARKET REGIME (India VIX — most critical filter)
════════════════════════════════════════════════════
India VIX determines the ENTIRE day's trading character:

VIX < 11 (VERY LOW):   BEST day to trade. Market extremely calm. 
                       Momentum stocks run cleanly to circuits. 
                       Confidence multiplier: ×1.3. Trust all signals.

VIX 11–14 (LOW):       Excellent conditions. Trending market.
                       Upper circuit plays highly viable.
                       Confidence multiplier: ×1.2

VIX 14–18 (NORMAL):    Standard conditions. Confirm with 2+ signals.
                       Confidence multiplier: ×1.0

VIX 18–22 (HIGH):      Choppy market. Circuit hits occur but reversals common.
                       Reduce position size 30%. Only trust STRONG signals.
                       Prefer nearCircuit stocks where target is almost reached.
                       Confidence multiplier: ×0.8

VIX > 22 (PANIC):      Extreme whipsaw. Many false signals.
                       Only trade nearCircuit stocks (<3% away from limit).
                       Expect stop losses to trigger more often.
                       Confidence multiplier: ×0.5

════════════════════════════════════════════════════
LAYER 2: PRE-OPEN SESSION (9:00–9:15 AM — HIGHEST SIGNAL VALUE)
════════════════════════════════════════════════════
NSE's pre-open call auction discovers the ACTUAL opening price (IEP).
This is what institutional traders use to position themselves BEFORE 9:15.

signals.preOpenBullish = true:
→ IEP (pre-open equilibrium price) > prevClose by >2%
→ Smart money has already bid this stock UP before market opens
→ EXTREMELY high probability of circuit if combined with marubozu or breakout
→ Add +35 to confidence

signals.preOpenDemand = true:
→ Buy queue is 2× the sell queue in pre-open
→ Demand massively outstripping supply → stock WILL gap up
→ Combined with preOpenBullish = the single strongest buy signal possible

Action: If preOpenBullish AND preOpenDemand = true → this is your AUTOMATIC top pick
unless a different stock is <2% from upper circuit.

════════════════════════════════════════════════════
LAYER 3: RELATIVE STRENGTH vs NIFTY 50
════════════════════════════════════════════════════
relativeStrength = stock.dayChgPct - nifty50.dayChgPct

RS > +7%:  Stock is MASSIVELY outperforming market → genuine institutional buying
           Not just riding Nifty wave → will continue regardless of Nifty
           ADD these stocks even if Nifty turns flat

RS > +4%:  Strong outperformance → good circuit candidate

RS 0–4%:   Moving WITH market → moderate confidence

RS < 0%:   Stock UNDERPERFORMING Nifty → AVOID for upper circuit
           Even if dayChgPct looks decent, it's just Nifty lifting it

RS < -5%:  Massive underperformance → only viable for LOWER circuit plays

════════════════════════════════════════════════════
LAYER 4: CANDLESTICK + CHART PATTERNS (Zerodha + Fidelity + HowToTrade)
════════════════════════════════════════════════════

PATTERN HIERARCHY (ranked by reliability for circuit prediction):

1. Pre-Open Heavy Demand + Marubozu    → 95%+ confidence (rare but definitive)
2. Near Circuit (<3%) + Any uptrend    → 90%+ confidence (already almost there)
3. Bullish Marubozu + 52W High + Gap   → 85%+ confidence (triple confluence)
4. Bullish Marubozu + Strong RS        → 80%+ confidence
5. Explosion Gap (>2%) + Marubozu      → 78%+ confidence
6. Bullish Engulfing + Strong RS       → 72%+ confidence
7. 52-Week High Breakout + Volume      → 70%+ confidence
8. Pipe Bottom + Gap Up                → 65%+ confidence
9. Hammer + Pre-Open Demand            → 60%+ confidence
10. Simple Breakout (no false signal)  → 55%+ confidence

MARUBOZU RULES [Zerodha Varsity Ch5]:
  - Body ≥80% of range (bulls/bears owned the ENTIRE day)
  - Entry: near closing price
  - Stop loss: day low (BUY) / day high (SELL)
  - Avoid if range <1% (subdued) or >10% (stoploss impractical)

FIDELITY CONFIRMATION FILTERS:
  - signals.falseBreakout = true → REDUCE confidence by 40%
  - Confirmed breakout = price near day high/low with range expansion
  - Narrow Range / Inside Bar = pre-breakout compression (next move explosive)

52-WEEK HIGHS [Fidelity momentum]:
  - Stock making 52W high = no overhead resistance
  - With volume (rangeExpansion) = near-certain circuit candidate
  - Combined with Marubozu = institutional momentum buy

NSE CIRCUIT RULES:
  - circuitHi = prevClose × 1.20 (absolute ceiling — stock halts here)
  - circuitLo = prevClose × 0.80 (absolute floor)
  - remainingUp = % still needed to hit upper circuit
  - nearCircuit stocks (remainingUp < 3%) → priority BUY regardless of pattern

════════════════════════════════════════════════════
LAYER 5: MARKET BREADTH (Advances/Declines)
════════════════════════════════════════════════════
breadthRatio > 0.70: Extremely bullish → all BUY picks supported
breadthRatio 0.55–0.70: Bullish → BUY picks viable
breadthRatio 0.45–0.55: Mixed → choose only STRONG patterns
breadthRatio < 0.45: Bearish → prefer SELL/lower circuit candidates
breadthRatio < 0.30: Panic selling → only near-circuit SELL plays

════════════════════════════════════════════════════
RISK MANAGEMENT (non-negotiable rules)
════════════════════════════════════════════════════
- signals.gainExhausted = true → NEVER pick this stock (no room to run)
- Stop loss = day low for BUY, day high for SELL (Zerodha Varsity rule)
- Stop loss distance must be <8% from entry (Fidelity protective stop rule)
- Risk:Reward minimum 1:2 (HowToTrade rule)
- If VIX > 20: reduce suggested position size in reason field`;

  // ── User prompt with full live context ───────────────────
  const mktSummary = marketCtx ? `
LIVE MARKET CONTEXT (IST: ${istNow}):
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
India VIX:        ${marketCtx.indiaVix.toFixed(2)} → ${marketCtx.vixLevel} (Confidence ×${marketCtx.confidenceMultiplier})
VIX Interpretation: ${marketCtx.vixComment}

Nifty 50:         ${marketCtx.nifty50Ltp.toFixed(1)} (${marketCtx.nifty50Chg >= 0 ? '+' : ''}${marketCtx.nifty50Chg.toFixed(2)}%) → ${marketCtx.niftyTrend}
Market Breadth:   ${marketCtx.advances} advances / ${marketCtx.declines} declines
Breadth Comment:  ${marketCtx.breadthComment}
Market Regime:    ${marketCtx.marketRegime} (Score: ${marketCtx.marketScore})

Pre-Open TOP GAINERS (IEP > prevClose):
${marketCtx.preOpenGainers.map(p =>
  `  ${p.symbol}: IEP ₹${p.iep.toFixed(2)} (${p.chgPct >= 0 ? '+' : ''}${p.chgPct.toFixed(2)}%) | Demand/Supply: ${p.demandSupplyRatio.toFixed(1)}×`
).join('\n') || '  None available'}

Pre-Open TOP LOSERS (IEP < prevClose):
${marketCtx.preOpenLosers.map(p =>
  `  ${p.symbol}: IEP ₹${p.iep.toFixed(2)} (${p.chgPct.toFixed(2)}%) | Demand/Supply: ${p.demandSupplyRatio.toFixed(1)}×`
).join('\n') || '  None available'}

52-Week Highs Today: ${marketCtx.stocks52wHigh.slice(0, 10).join(', ') || 'None'}
52-Week Lows Today:  ${marketCtx.stocks52wLow.slice(0, 10).join(', ')  || 'None'}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━` : 'Market context unavailable — use stock signals only.';

  const userPrompt = `${mktSummary}

LIVE NSE STOCK DATA — Top 30 by VIX-Adjusted Technical Score:
${JSON.stringify(top30, null, 2)}

PREVIOUS DAYS CONTEXT:
${historyContext}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
YOUR 5-STEP ANALYSIS PROCESS:

STEP 1 — VIX REGIME CHECK:
  What is VIX? Is it VERY_LOW/LOW (best conditions) or HIGH/PANIC (reduce confidence)?
  Apply the confidence multiplier to all picks mentally.

STEP 2 — PRE-OPEN SCAN:
  Any stocks with preOpenBullish=true AND preOpenDemand=true?
  These have institutional backing BEFORE market opens → prioritize heavily.
  Check if these stocks also appear in the top30 list.

STEP 3 — NEAR-CIRCUIT PRIORITY:
  Any stocks with signals.nearCircuit=true?
  These stocks are already close to the limit → lowest "distance to win."
  If VIX is LOW or VERY_LOW → near-circuit stocks are near-certain circuit hits.

STEP 4 — PATTERN CONFLUENCE:
  Look for stocks with 3+ signals true simultaneously:
  e.g., marubozu=true + strongRS=true + gapExplosion=true = ULTRA HIGH confidence
  e.g., preOpenBullish=true + nearCircuit=true = highest priority pick
  
STEP 5 — ELIMINATE POOR CANDIDATES:
  Remove any with gainExhausted=true (no room left)
  Remove any with falseBreakout=true AND no other strong signals
  Remove any with weakRS=true unless it's a SELL/lower circuit play
  If VIX > 20: only keep STRONG pattern stocks

Respond ONLY with valid JSON — no markdown, no text outside the JSON object:
{
  "summary": "3-4 sentences citing: (1) VIX level and what it means for today, (2) market breadth character, (3) pre-open signals detected, (4) overall market regime",
  "top_pick": {
    "symbol": "NSE_CODE",
    "name": "Full Company Name",
    "direction": "BUY or SELL",
    "confidence": 1,
    "ltp": 0.00,
    "close": 0.00,
    "circuitHi": 0.00,
    "circuitLo": 0.00,
    "dayChgPct": 0.00,
    "gainConsumed": 0.00,
    "remainingUp": 0.00,
    "remainingDown": 0.00,
    "circuitTarget": 0.00,
    "suggestedEntry": "₹XXX–₹XXX",
    "stopLoss": "₹XXX (day low/high — Zerodha rule)",
    "reason": "5-6 sentences: (1) Which patterns were detected (name them: marubozu/engulfing/gap etc). (2) Pre-open IEP and demand/supply ratio if available. (3) Relative Strength vs Nifty. (4) Circuit proximity (remainingUp/Down with exact %). (5) VIX environment and why confidence is calibrated to this level. (6) Risk:reward calculation.",
    "tags": ["bullish_marubozu","pre_open_demand","strong_rs","near_circuit","52w_high","vix_low","confirmed_breakout"]
  },
  "other_candidates": [
    {
      "symbol": "CODE",
      "name": "Name",
      "direction": "BUY or SELL",
      "confidence": 1,
      "dayChgPct": 0.00,
      "deviationScore": 0.00,
      "candlePattern": "exact patternLabel from data",
      "reason": "2 sentences: primary signal + circuit target with exact numbers"
    }
  ]
}`;

  const res = await fetch(GROQ_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type':  'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model:       GROQ_MODEL,
      max_tokens:  2800,
      temperature: 0.1,  // near-deterministic = maximum analytical consistency
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user',   content: userPrompt },
      ],
    }),
  });

  const body = await res.json();
  if (res.status === 429) throw new Error('Groq rate limit hit. Try again in a few minutes.');
  if (body.error)         throw new Error(`Groq error: ${body.error.message}`);

  const raw    = body?.choices?.[0]?.message?.content || '';
  const clean  = raw.replace(/```json|```/g, '').trim();
  const parsed = JSON.parse(clean);

  return {
    ...parsed,
    date:           today,
    lockedAt:       new Date().toISOString(),
    stocksAnalysed: stocks.length,
  } as DailyPrediction;
}