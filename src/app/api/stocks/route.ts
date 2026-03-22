import { NextResponse } from 'next/server';
import { fetchAllGrowwStocks, todayIST } from '@/lib/groww';
import { fetchMarketContext } from '@/lib/market';
import { saveSnapshot } from '@/lib/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  try {
    // Fetch stocks and market context in parallel
    const [result, marketContext] = await Promise.all([
      fetchAllGrowwStocks(),
      fetchMarketContext().catch(() => null), // market context is optional — never block stocks
    ]);

    const { stocks, mode } = result;

    if (stocks.length === 0) {
      return NextResponse.json(
        { error: 'No stocks found. Check your internet connection.' },
        { status: 502 }
      );
    }

    saveSnapshot(todayIST(), { ts: Date.now(), stocks: stocks.slice(0, 80) });

    return NextResponse.json({
      stocks,
      count: stocks.length,
      ts: Date.now(),
      mode,
      marketContext,
    });
  } catch (err) {
    console.error('[API/stocks]', err);
    return NextResponse.json(
      { error: String(err instanceof Error ? err.message : err) },
      { status: 500 }
    );
  }
}