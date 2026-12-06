// Vercel serverless function — NSE last prices, no API key, no credentials.
//
// WHY THIS EXISTS
// Yahoo serves NSE prices free and unmetered, but sends no Access-Control-Allow-Origin, so a browser
// refuses to hand the response to page JavaScript. That restriction applies to browsers only: this
// function is not a browser, so it can read Yahoo directly and re-serve the answer with the header
// attached. Nothing here is authenticated — that is the whole point. Compare the alternative, a Kite
// proxy, which would need an access_token that can PLACE AND CANCEL ORDERS.
//
// Deploy: import this repo into Vercel. Vercel serves the static pages AND this function from one
// origin, which means the page's price call is same-origin and the CORS dance below is only needed
// for other hosts (a local dev server, or a GitHub Pages mirror). No env vars, no secrets, nothing
// to rotate.
//
//   GET /api/price?symbols=RELIANCE,TCS,NOTREAL
//   -> {"prices":{"RELIANCE":2965.5,"TCS":3702.1},"prev":{"RELIANCE":2950.1,"TCS":3711},
//       "day":{"RELIANCE":"2026-01-01",…},"missing":["NOTREAL"],"asof":"2026-01-01T…"}
// `prev` is the previous session's close, so a page can say what moved TODAY from the same fetch; `day` is
// the session the price belongs to (IST), because Yahoo's daily history can lag its live quote by a day.

const MAX_SYMBOLS = 60;      // one basket is ~25; a cap keeps a stray loop from burning the free tier
const TIMEOUT_MS  = 8000;

// Only these origins may read the response. A wildcard would be safe — there are no credentials to
// protect — but naming origins stops other sites casually using this as free infrastructure.
// Vercel serves the pages and this function from the same origin, so the page's own call sends no
// Origin header and needs nothing from this list. It exists only for a page served from ELSEWHERE:
// a local static server, or a mirror. VERCEL_URL is injected by Vercel itself — it is not a variable
// anyone configures — so a renamed project keeps working without editing this file.
const ALLOWED = [
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null,
  process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : null,
  'http://localhost:8899',
  'http://localhost:3000',
].filter(Boolean);

// NSE series suffixes. The broker's tradeable symbol carries them (ACME-BE, FOO-BE) but Yahoo
// indexes only the base name — ACME-BE.NS is a 404 while ACME.NS returns a price. Verified
// against Yahoo, not assumed. The list is an allowlist on purpose: InvIT series such as FOO-IV.NS DO
// resolve, so stripping everything after a hyphen would break an instrument that currently works.
const SERIES = /-(BE|BZ|BL|SM|ST|IL|GB|GS)$/;

async function yahooPrice(sym) {
  // Ask for exactly what the caller named first, then fall back to the de-suffixed base. Order
  // matters: anything Yahoo does carry under its full name keeps working untouched.
  const r = await yahooOne(sym);
  if (r !== null || !SERIES.test(sym)) return r;
  return yahooOne(sym.replace(SERIES, ''));
}

async function yahooOne(sym) {
  // v8 chart, not v7 quote: v7 batch now demands a crumb/cookie, v8 needs nothing. One symbol per
  // request, which is fine — they run in parallel and Yahoo is not metering us.
  const j = await yahooChart(`${sym}.NS`, 'range=1d&interval=1d');
  try {
    const meta = j?.chart?.result?.[0]?.meta;
    const px = meta?.regularMarketPrice;
    // Reject anything that is not a positive number, and anything not priced in rupees — a wrong
    // currency silently mixed into a basket is worse than a missing price.
    if (typeof px !== 'number' || !(px > 0) || meta?.currency !== 'INR') return null;
    const pc = meta?.chartPreviousClose ?? meta?.previousClose;
    return { px: Math.round(px * 100) / 100, prev: typeof pc === 'number' && pc > 0 ? Math.round(pc * 100) / 100 : null,
             day: typeof meta.regularMarketTime === 'number' ? ist(meta.regularMarketTime) : null };
  } catch {
    return null;
  }
}

// GET /api/price?hist=SYMBOL&from=YYYY-MM-DD -> {s, ticker, d:[dates], c:[closes], splits:[{d,r}]}
// Daily closes for one stock, for the Dashboard's per-stock chart. Yahoo's closes are split- and
// bonus-ADJUSTED, so `splits` comes back too: a page plotting its own (raw) trade prices on this series
// must divide each by the splits that happened after it.
// Every Yahoo call goes through here, and repeats are answered from memory: a quote for 30s, an intraday series
// for 60s, a daily history for an hour. Many open pages, or one page refreshing, then cost one Yahoo call per
// symbol per window instead of one per request. Failures are not remembered, so the next request retries.
// ponytail: per process; on Vercel it lives only while an instance stays warm (the CDN's s-maxage covers the rest).
const MEMO = new Map();
async function yahooChart(ticker, qs) {
  const key = ticker + '?' + qs, hit = MEMO.get(key);
  const ttl = qs.startsWith('range=1d&interval=1d') ? 30e3 : /interval=\d+m(?!o)/.test(qs) ? 60e3 : 36e5;   // minutes, not "1mo"
  if (hit && Date.now() - hit.t < ttl) return hit.v;
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?${qs}`,
      { signal: ctl.signal, headers: { 'User-Agent': 'Mozilla/5.0 (compatible; sharecase/1.0)' } });
    const v = r.ok ? await r.json() : null;
    if (v) { MEMO.set(key, { t: Date.now(), v }); if (MEMO.size > 3000) MEMO.delete(MEMO.keys().next().value); }
    return v;
  } catch { return null; } finally { clearTimeout(timer); }
}
const ist = sec => new Date((sec + 19800) * 1000).toISOString().slice(0, 10);   // Yahoo stamps sessions in UTC
const istdt = sec => new Date((sec + 19800) * 1000).toISOString().slice(0, 16); // an intraday bar, IST, YYYY-MM-DDTHH:MM
async function history(req, res) {
  const sym = String(req.query.hist).trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9&.\-]{0,19}$/.test(sym)) return res.status(400).json({ error: 'bad symbol' });
  const now = (Math.floor(Date.now() / 36e5) + 1) * 3600;             // the next full hour: a stable memo key
  const from = /^\d{4}-\d\d-\d\d$/.test(String(req.query.from || '')) ? Math.floor(Date.parse(req.query.from) / 1000) : now - 365 * 86400;
  const b = sym.replace(SERIES, ''), us = req.query.us === '1';     // &us=1: a US listing, priced in dollars
  // &iv=5m&rng=1d (or 15m/5d): intraday bars for a chart's 1D/1W view, instead of daily closes since `from`
  const iv = ['5m', '15m', '30m', '60m'].includes(req.query.iv) ? req.query.iv : null, rng = req.query.rng === '5d' ? '5d' : '1d';
  const qs = iv ? `range=${rng}&interval=${iv}` : `period1=${from}&period2=${now}&interval=1d&events=split`;
  for (const ticker of (us ? [sym] : [`${sym}.NS`, `${b}.NS`, `${b}.BO`])) {   // NSE first, BSE for BSE-only stocks
    const r = (await yahooChart(ticker, qs))?.chart?.result?.[0];
    if (!r || r.meta?.currency !== (us ? 'USD' : 'INR')) continue;
    const cl = r.indicators?.quote?.[0]?.close || [], d = [], c = [];
    (r.timestamp || []).forEach((t, i) => { if (typeof cl[i] === 'number' && cl[i] > 0) { d.push(iv ? istdt(t) : ist(t)); c.push(Math.round(cl[i] * 100) / 100); } });
    if (d.length < 2) continue;
    const splits = Object.values(r.events?.splits || {}).map(x => ({ d: ist(x.date), r: x.numerator / x.denominator }));
    res.setHeader('Cache-Control', iv ? 'public, max-age=60, s-maxage=60' : 'public, max-age=3600, s-maxage=3600');
    return res.status(200).json({ s: sym, ticker, d, c, splits });
  }
  return res.status(404).json({ error: 'no price history', s: sym });
}

// GET /api/price?us=AAPL,MSFT -> {prices:{AAPL:…}, prev:{…}, fx, fx_prev, missing, asof}
// Live US prices in dollars, plus the dollar's rupee rate (Yahoo INR=X), so a page can value a US account in
// rupees on every refresh. A quote not in USD is refused, never mixed in.
async function usQuotes(req, res) {
  const syms = [...new Set(String(req.query.us).split(',').map(s => s.trim().toUpperCase())
    .filter(s => /^[A-Z][A-Z0-9.\-]{0,9}$/.test(s)))].slice(0, 30);
  const one = async t => {
    const m = (await yahooChart(t, 'range=1d&interval=1d'))?.chart?.result?.[0]?.meta;
    return m && typeof m.regularMarketPrice === 'number'
      ? { px: m.regularMarketPrice, prev: m.chartPreviousClose ?? m.previousClose ?? null, cur: m.currency,
          day: m.regularMarketTime ? new Date((m.regularMarketTime + (m.gmtoffset || 0)) * 1000).toISOString().slice(0, 10) : null } : null;
  };
  const [fx, ...q] = await Promise.all([one('INR=X'), ...syms.map(one)]);
  const prices = {}, prev = {}, day = {}, missing = [];
  syms.forEach((s, i) => { const r = q[i]; if (!r || r.cur !== 'USD') { missing.push(s); return; }
    prices[s] = r.px; if (r.prev) prev[s] = r.prev; if (r.day) day[s] = r.day; });
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60');
  return res.status(200).json({ prices, prev, day, missing, fx: fx?.cur === 'INR' ? fx.px : null,
    fx_prev: fx?.cur === 'INR' ? fx.prev : null, asof: new Date().toISOString() });
}

// GET /api/price?splits=ACME,BETA&from=YYYY-MM-DD -> {"splits": {"ACME": [{"d": "2026-01-05", "r": 2}], "BETA": []}, "missing": []}
// Every split and bonus since `from`, as the factor the share count was multiplied by on that day (a 1:1 bonus and a
// 1:2 split are both 2). A page that worked out holdings from old trades needs these to restate them in today's
// shares. `missing` are symbols with no series here: nothing is known about them, which is not "no splits".
async function splitEvents(req, res) {
  const syms = [...new Set(String(req.query.splits).split(',').map(s => s.trim().toUpperCase())
    .filter(s => /^[A-Z0-9][A-Z0-9&.\-]{0,19}$/.test(s)))].slice(0, MAX_SYMBOLS);
  if (!syms.length) return res.status(400).json({ error: 'splits=SYMBOL,SYMBOL (up to ' + MAX_SYMBOLS + ')' });
  const now = (Math.floor(Date.now() / 864e5) + 1) * 86400;            // the next midnight UTC: a stable memo key for a day
  const from = /^\d{4}-\d\d-\d\d$/.test(String(req.query.from || '')) ? Math.floor(Date.parse(req.query.from) / 1000) : now - 10 * 365 * 86400;
  const one = async sym => {
    const b = sym.replace(SERIES, '');
    for (const ticker of [...new Set([`${sym}.NS`, `${b}.NS`, `${b}.BO`])]) {
      const r = (await yahooChart(ticker, `period1=${from}&period2=${now}&interval=1mo&events=split`))?.chart?.result?.[0];
      if (!r || r.meta?.currency !== 'INR') continue;
      return Object.values(r.events?.splits || {}).map(x => ({ d: ist(x.date), r: x.numerator / x.denominator }))
        .filter(x => x.r > 0 && x.r !== 1 && Number.isFinite(x.r)).sort((a, c) => (a.d < c.d ? -1 : 1));
    }
    return null;
  };
  const got = await Promise.all(syms.map(one)), splits = {}, missing = [];
  syms.forEach((s, i) => (got[i] ? splits[s] = got[i] : missing.push(s)));
  res.setHeader('Cache-Control', 'public, max-age=21600, s-maxage=21600');
  return res.status(200).json({ splits, missing });
}

// GET /api/price?find=Acme Corp -> {"symbol": "ACME" | null}
// The US ticker for a company name (a broker's order email names the company, not the ticker): Yahoo's search,
// US-listed shares only. The name is all that is sent.
const US_EXCH = new Set(['NMS', 'NGM', 'NCM', 'NYQ', 'ASE', 'PCX', 'BTS', 'NAS']);
async function findUS(req, res) {
  const q = String(req.query.find).trim().slice(0, 60);
  if (!/^[\w .,&'()\-]{2,60}$/.test(q)) return res.status(400).json({ error: 'bad name' });
  const key = 'find?' + q.toLowerCase(), hit = MEMO.get(key);
  let symbol = hit && Date.now() - hit.t < 864e5 ? hit.v : undefined;
  if (symbol === undefined) {
    try {
      const r = await fetch(`https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=8&newsCount=0`,
        { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; sharecase/1.0)' } });
      if (!r.ok) return res.status(502).json({ error: 'search HTTP ' + r.status });
      const us = ((await r.json()).quotes || []).filter(x => x.quoteType === 'EQUITY' && US_EXCH.has(x.exchange));
      symbol = us.length ? String(us[0].symbol) : null;
      MEMO.set(key, { t: Date.now(), v: symbol });
    } catch { return res.status(502).json({ error: 'search failed' }); }
  }
  res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
  return res.status(200).json({ symbol });
}

export default async function handler(req, res) {
  const origin = req.headers.origin;
  if (origin && ALLOWED.includes(origin)) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });

  if (req.query.hist) return history(req, res);
  if (req.query.splits) return splitEvents(req, res);
  if (req.query.find) return findUS(req, res);
  if (req.query.us) return usQuotes(req, res);
  const raw = String(req.query.symbols || '').trim();
  if (!raw) return res.status(400).json({ error: 'pass ?symbols=A,B,C' });

  // Uppercase, dedupe, and keep only plausible NSE tradingsymbols. Series suffixes are real
  // instruments (ACME-BE), so hyphens are allowed through.
  const symbols = [...new Set(
    raw.split(',').map(s => s.trim().toUpperCase()).filter(s => /^[A-Z0-9][A-Z0-9&.\-]{0,19}$/.test(s))
  )];
  if (!symbols.length) return res.status(400).json({ error: 'no valid symbols' });
  if (symbols.length > MAX_SYMBOLS) {
    return res.status(400).json({ error: `at most ${MAX_SYMBOLS} symbols per request`, got: symbols.length });
  }

  const results = await Promise.all(symbols.map(async s => [s, await yahooPrice(s)]));
  const prices = {}, prev = {}, day = {}, missing = [];
  for (const [s, r] of results) {
    if (r === null) { missing.push(s); continue; }
    prices[s] = r.px;
    if (r.prev !== null) prev[s] = r.prev;
    if (r.day) day[s] = r.day;
  }

  // Short cache: prices move, but a page that refetches on every keystroke should not hit Yahoo each
  // time. 60s is well inside "current" for sizing a basket you are about to place by hand.
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60');
  return res.status(200).json({
    prices,
    prev,
    day,
    missing,
    asof: new Date().toISOString(),
    source: 'query1.finance.yahoo.com/v8/finance/chart',
  });
}
