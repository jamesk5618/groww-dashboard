import { NextResponse } from 'next/server';
import { fetchAllGrowwStocks, todayIST } from '@/lib/groww';
import { fetchMarketContext } from '@/lib/market';
import { generatePrediction } from '@/lib/groq';
import { savePrediction, getPrediction, getHistoryDates, getSnapshots } from '@/lib/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function buildHistoryContext(dates: string[]): string {
  if (!dates.length) return 'No previous day data yet.';
  return dates.slice(0, 3).map(date => {
    const snaps = getSnapshots(date);
    const stocks = snaps[0]?.stocks?.slice(0, 6) || [];
    return `${date}: ` + stocks.map((s: { symbol: string; dayChgPct: number; circuitLo: number; circuitHi: number }) =>
      `${s.symbol}(${s.dayChgPct >= 0 ? '+' : ''}${(s.dayChgPct || 0).toFixed(1)}% | circuit ₹${s.circuitLo}–₹${s.circuitHi})`
    ).join(', ');
  }).join('\n');
}

export async function GET() {
  const today = todayIST();
  const existing = getPrediction(today);
  if (existing) return NextResponse.json({ prediction: existing, locked: true });
  return NextResponse.json({ prediction: null, locked: false });
}

export async function POST() {
  const today = todayIST();
  const existing = getPrediction(today);
  if (existing) return NextResponse.json({ prediction: existing, locked: true, cached: true });

  try {
    // Fetch stocks + market context in parallel
    const [{ stocks, mode }, marketContext] = await Promise.all([
      fetchAllGrowwStocks(),
      fetchMarketContext().catch(() => null),
    ]);

    if (!stocks.length) {
      return NextResponse.json({ error: 'Could not fetch live stock data.' }, { status: 502 });
    }

    const historyDates   = getHistoryDates().filter((d: string) => d !== today);
    const historyContext = buildHistoryContext(historyDates);
    const prediction     = await generatePrediction(stocks, historyContext, marketContext);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (prediction as any).dataMode = mode;

    savePrediction(today, prediction);
    return NextResponse.json({ prediction, locked: true, cached: false });
  } catch (err) {
    console.error('[API/prediction]', err);
    return NextResponse.json(
      { error: String(err instanceof Error ? err.message : err) },
      { status: 500 }
    );
  }
}