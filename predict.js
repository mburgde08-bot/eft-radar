// ─── QUOTES API ────────────────────────────────────────────────────────────────
// Fetches live ETF data from Yahoo Finance.
// Running this on the server avoids "CORS" browser security blocks
// (browsers are not allowed to call Yahoo directly — servers can).
//
// Two modes:
//   GET /api/quotes?mode=batch&tickers=SPY,QQQ,IWM  → current prices for many ETFs
//   GET /api/quotes?mode=history&ticker=SPY          → 90 days of daily closes (for charts + RSI)

export default async function handler(req, res) {

  // Allow the browser to call this endpoint
  res.setHeader("Access-Control-Allow-Origin", "*");

  const { mode, tickers, ticker } = req.query;

  // ── MODE 1: BATCH QUOTES ─────────────────────────────────────────────────────
  // Returns current price, day change, 52-week high/low for many tickers at once
  if (mode === "batch") {
    if (!tickers) return res.status(400).json({ error: "tickers param required" });

    const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${tickers}&fields=symbol,regularMarketPrice,regularMarketChangePercent,regularMarketDayHigh,regularMarketDayLow,fiftyTwoWeekHigh,fiftyTwoWeekLow,regularMarketVolume,shortName`;

    try {
      const resp = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0" }
      });
      const json = await resp.json();
      const quotes = json?.quoteResponse?.result || [];

      const cleaned = quotes.map(q => ({
        ticker:       q.symbol,
        name:         q.shortName || q.symbol,
        price:        +(q.regularMarketPrice || 0).toFixed(2),
        change1d:     +(q.regularMarketChangePercent || 0).toFixed(2),
        high52:       +(q.fiftyTwoWeekHigh || 0).toFixed(2),
        low52:        +(q.fiftyTwoWeekLow || 0).toFixed(2),
        dayHigh:      +(q.regularMarketDayHigh || 0).toFixed(2),
        dayLow:       +(q.regularMarketDayLow || 0).toFixed(2),
        volume:       q.regularMarketVolume || 0
      }));

      return res.status(200).json({ quotes: cleaned, fetchedAt: Date.now() });

    } catch (err) {
      console.error("Batch quote error:", err);
      return res.status(500).json({ error: "Failed to fetch quotes." });
    }
  }

  // ── MODE 2: HISTORICAL DATA ──────────────────────────────────────────────────
  // Returns 90 days of daily closes for a single ticker.
  // Used to calculate RSI, moving averages, sparklines, and pattern detection.
  if (mode === "history") {
    if (!ticker) return res.status(400).json({ error: "ticker param required" });

    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?interval=1d&range=6mo`;

    try {
      const resp = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0" }
      });
      const json = await resp.json();

      const result = json?.chart?.result?.[0];
      if (!result) return res.status(404).json({ error: `No data for ${ticker}` });

      const timestamps = result.timestamp || [];
      const closes     = result.indicators?.quote?.[0]?.close || [];
      const highs      = result.indicators?.quote?.[0]?.high || [];
      const lows       = result.indicators?.quote?.[0]?.low || [];
      const volumes    = result.indicators?.quote?.[0]?.volume || [];

      // Bundle into clean date-indexed objects
      const candles = timestamps.map((ts, i) => ({
        date:   new Date(ts * 1000).toISOString().slice(0, 10),
        close:  closes[i] ? +closes[i].toFixed(2) : null,
        high:   highs[i]  ? +highs[i].toFixed(2)  : null,
        low:    lows[i]   ? +lows[i].toFixed(2)   : null,
        volume: volumes[i] || 0
      })).filter(c => c.close !== null);

      return res.status(200).json({ ticker, candles, fetchedAt: Date.now() });

    } catch (err) {
      console.error("History error:", err);
      return res.status(500).json({ error: `Failed to fetch history for ${ticker}` });
    }
  }

  return res.status(400).json({ error: "mode must be 'batch' or 'history'" });
}
