import { NextResponse } from 'next/server';
import { getHistoryDates, getPrediction } from '@/lib/store';

export const dynamic = 'force-dynamic';

export async function GET() {
  const dates = getHistoryDates();
  const history = dates
    .map(d => getPrediction(d))
    .filter(Boolean);

  return NextResponse.json({ history });
}
