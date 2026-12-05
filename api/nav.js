// Vercel serverless function: today's NAV for mutual fund schemes, by ISIN.
//
//   GET /api/nav?isins=INF000A01011,INF000B01019
//   -> {"navs": {"INF000A01011": [20.0, "04-Dec-2026", "Acme Flexi Fund Direct Plan Growth"]}, "missing": ["INF000B01019"]}
//
// AMFI publishes every scheme's NAV in one public text file, but without the header a browser needs to read it
// from another site. This function reads the file and returns only the rows asked for. Only ISINs are sent:
// nothing about who holds them or how much. The file is kept in memory for an hour (it changes once a day).
const AMFI = 'https://portal.amfiindia.com/spages/NAVAll.txt';
let CACHE = { t: 0, by: null };

async function table() {
  if (CACHE.by && Date.now() - CACHE.t < 36e5) return CACHE.by;
  const r = await fetch(AMFI, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; sharecase/1.0)' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error('AMFI HTTP ' + r.status);
  const by = new Map();
  // "code;ISIN growth;ISIN reinvestment;name;…;NAV;date": the NAV and its date are the last two fields
  for (const line of (await r.text()).split('\n')) {
    const c = line.split(';');
    if (c.length < 6) continue;
    const nav = Number(c[c.length - 2]);
    if (!(nav > 0)) continue;
    for (const i of [c[1], c[2]]) if (/^INF[0-9A-Z]{9}$/.test(i)) by.set(i, [nav, c[c.length - 1].trim(), c.slice(3, -2).join(' ').trim()]);
  }
  if (!by.size) throw new Error('AMFI file had no NAV rows');
  CACHE = { t: Date.now(), by };
  return by;
}

export default async function handler(req, res) {
  const isins = [...new Set(String(req.query.isins || '').split(',').map(s => s.trim().toUpperCase())
    .filter(s => /^INF[0-9A-Z]{9}$/.test(s)))].slice(0, 100);
  if (!isins.length) return res.status(400).json({ error: 'isins=INF…,INF… (up to 100)' });
  try {
    const by = await table(), navs = {}, missing = [];
    for (const i of isins) by.has(i) ? navs[i] = by.get(i) : missing.push(i);
    res.setHeader('Cache-Control', 'public, max-age=1800, s-maxage=1800');
    return res.status(200).json({ navs, missing });
  } catch (e) {
    return res.status(502).json({ error: String(e.message || e) });
  }
}
