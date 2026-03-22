# 📈 Groww Intraday Scout — Next.js Dashboard

Real-time NSE intraday dashboard that scrapes live Groww data and uses **Groq AI (free)** to lock one Buy/Sell prediction daily at 9:15 AM IST.

---

## ✨ Features

| Feature | Details |
|---|---|
| **Live Groww Data** | Scrapes `__NEXT_DATA__` from 3 Groww pages — Most Traded, Top Gainers, Top Losers |
| **9:15 AM Locked Prediction** | Groq AI analyses top 30 stocks and locks ONE pick for the day |
| **Prediction stays locked** | Re-visiting or refreshing never re-generates — locked until midnight |
| **Real-time ticker** | Scrolling live prices across the top |
| **Stock chart** | Circuit band visualiser with day range, LTP position |
| **Gainers / Losers table** | Sortable by % change, scout score, room left, price |
| **Prediction history** | All past daily picks stored in memory (swap for DB in prod) |
| **Auto-refresh** | Prices refresh every 5 minutes during market hours |

---

## 🚀 Quick Start

### 1. Install dependencies

```bash
cd groww-dashboard
npm install
```

### 2. Add your Groq API key

```bash
cp .env.example .env.local
```

Edit `.env.local`:
```env
GROQ_API_KEY=gsk_your_actual_key_here
```

Get a **FREE** Groq key (no credit card needed):
1. Go to https://console.groq.com
2. Sign in with Google
3. Click **API Keys → Create**
4. Paste the key into `.env.local`

### 3. Run the development server

```bash
npm run dev
```

Open **http://localhost:3000**

---

## 🏗️ Architecture

```
Browser (Next.js client)
    │
    ├── /api/stocks       → Server fetches Groww pages (bypasses CORS)
    │                        Parses __NEXT_DATA__ JSON from HTML
    │                        Returns up to ~100 stocks with circuit data
    │
    ├── /api/prediction   → GET: returns today's locked prediction (if any)
    │    POST             → Fetches stocks + calls Groq AI → locks result
    │
    └── /api/history      → Returns all past daily predictions
```

### Why server-side fetching?
Groww's pages block cross-origin requests from the browser. By fetching them in Next.js API routes (Node.js), there's no CORS restriction — the server fetches Groww as a regular HTTP client.

---

## 📊 How the Scout Score works

```
deviationScore = |dayChgPct| × 0.5
               + rangeVsCircuit × 0.4      ← how much of the 40% band today's H-L covers
               + (100 - gainConsumed) × 0.1 ← room left to run
```

Higher score = more likely to hit a circuit limit.

---

## 🔒 Prediction Lock Logic

```
9:15 AM IST → auto-scan fires (if market is open)
            → top 30 stocks by scout score sent to Groq AI
            → AI picks the #1 circuit candidate
            → result saved in server memory with timestamp
            → locked for the rest of the day
```

If you open the dashboard after 9:25 AM, the locked prediction is still shown.
If the server restarts, the lock resets (use Redis/DB for persistence in production).

---

## 🛠️ Customisation

| What | Where |
|---|---|
| AI model | `GROQ_MODEL` in `.env.local` |
| Lock window | `isLockWindow()` in `src/app/page.tsx` |
| Stocks limit | `slice(0, 30)` in `src/lib/groq.ts` |
| Refresh interval | `5 * 60 * 1000` in `src/app/page.tsx` |
| Persist predictions | Replace `src/lib/store.ts` with Redis/Postgres |

---

## ⚠️ Disclaimer

This tool is for **educational and research purposes only**.  
It is not financial advice. Always do your own research before trading.  
Groww's page structure may change, breaking the scraper — check `__NEXT_DATA__` keys if stocks return empty.

---

## 📦 Tech Stack

- **Next.js 14** (App Router)
- **Tailwind CSS** (dark trading aesthetic)
- **Recharts** (circuit band charts)
- **Groq API** (Llama 3.3 70B, free tier)
- **DM Sans + DM Mono + Syne** (Google Fonts)
