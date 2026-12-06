// Web Worker for connect.html: Python (Pyodide) in this tab runs the same mail readers NetFolio runs on a Mac.
// A worker, so the page stays responsive while PDFs are opened, and because the readers are written as plain
// blocking code: here a blocking request is allowed and harms nothing.
//
// Requests leave this worker for three places only: Google's Gmail API (with the visitor's own token), this
// site's /api (ISINs, a company name or tickers), and the CDNs that serve Python itself.
// Pyodide ships as an ES module, so this is a module worker (connect.html starts it with type: 'module').
import { loadPyodide } from 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/pyodide.mjs';
const PYODIDE = 'https://cdn.jsdelivr.net/pyodide/v314.0.8/full/';
// the versions NetFolio's Mac pipeline runs, so a PDF's text comes out the same in both places
const WHEELS = ['pdfminer.six==20251230', 'pdfplumber==0.11.9'];
const FILES = ['contract_notes.py', 'mutual_funds.py', 'us_stocks.py', 'connect.py'];

self.ORIGIN = self.location.origin;
// Gmail's own API, always, on the real site. Only a page on localhost may point the readers at a stand-in
// mailbox (the test suite does): anywhere else the visitor's token can go to Google and nowhere else.
self.GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me/';
self.progress = n => postMessage({ type: 'mails', n });
self.stage = label => postMessage({ type: 'stage', label });
// One blocking GET. Gmail asks a busy client to slow down with 429 or 403 rateLimitExceeded: wait and retry.
// ponytail: the wait is a busy loop (a worker has no blocking sleep without cross-origin isolation); it burns
// one core for a few seconds at most. Use Atomics.wait if the site ever turns isolation on.
self.syncGet = (url, token) => {
  for (let i = 0; ; i++) {
    const x = new XMLHttpRequest();
    x.open('GET', url, false);
    if (token) x.setRequestHeader('Authorization', 'Bearer ' + token);
    try { x.send(); } catch (e) { if (i >= 3) return { status: 0, text: String(e) }; }
    const busy = x.status === 429 || x.status >= 500 || (x.status === 403 && /rateLimit|userRateLimit/i.test(x.responseText || ''));
    if (!busy || i >= 4) return { status: x.status, text: x.responseText || '' };
    const until = Date.now() + 600 * 2 ** i; while (Date.now() < until);
  }
};

let ready = null;
async function boot() {
  postMessage({ type: 'boot', step: 'Loading Python (about 15 MB, once)' });
  const py = await loadPyodide({ indexURL: PYODIDE });
  // loadPackage does not fail when a download does: it logs and carries on, and the import after it then says the
  // package "is not installed". So look at what arrived, try what is missing twice more, then say it plainly.
  const need = async names => { for (let i = 0; ; i++) {
    try { await py.loadPackage(names); } catch (e) { if (i >= 2) throw e; }
    const have = new Set(Object.keys(py.loadedPackages).map(k => k.toLowerCase().replace(/[-_.]+/g, '-')));
    names = names.filter(n => !have.has(n.toLowerCase().replace(/[-_.]+/g, '-')));
    if (!names.length) return;
    if (i >= 2) throw new Error(`could not download ${names.join(', ')}, which the reader needs. Check your connection and press Read my mail again.`);
    await new Promise(r => setTimeout(r, 1500 * (i + 1))); } };
  await need(['micropip', 'cryptography', 'pillow']);
  postMessage({ type: 'boot', step: 'Loading the PDF reader' });
  const micropip = py.pyimport('micropip');
  // deps=False: pdfplumber also lists pypdfium2 (page images), which has no browser build and is not used here
  // a download that fails once is tried twice more before the run is given up (seen: one dropped fetch on a slow link)
  const get = async what => { for (let i = 0; ; i++) { try { return await micropip.install.callKwargs(what, { deps: false }); }
    catch (e) { if (i >= 2) throw e; await new Promise(r => setTimeout(r, 1500 * (i + 1))); } } };
  for (const w of WHEELS) await get(w);
  await get(`${self.ORIGIN}/py/inboxkit-0.3.11-py3-none-any.whl`);
  await need(['charset-normalizer']);
  py.FS.mkdirTree('/app');
  for (const f of FILES) {
    const r = await fetch(`${self.ORIGIN}/py/${f}`, { cache: 'no-cache' });
    if (!r.ok) throw new Error(`could not load /py/${f}: HTTP ${r.status}`);
    py.FS.writeFile('/app/' + f, await r.text());
  }
  py.runPython(`import sys\nsys.path.insert(0, '/app')\nimport connect`);
  return py;
}

self.onmessage = async e => {
  if (e.data.cmd !== 'run') return;
  if (!ready && e.data.gmail && self.location.hostname === 'localhost') self.GMAIL = String(e.data.gmail);
  try {
    const py = await (ready = ready || boot());
    postMessage({ type: 'boot', step: '' });
    const run = py.runPython('connect.run');
    postMessage({ type: 'done', result: JSON.parse(run(JSON.stringify(e.data.state))) });
  } catch (err) {
    const m = String((err && err.message) || err);
    if (!/SignInExpired/.test(m)) ready = null;          // a failed boot is tried again on the next run
    postMessage({ type: 'error', expired: /SignInExpired/.test(m), message: m.split('\n').filter(Boolean).slice(-3).join(' ').slice(0, 400) || m });
  }
};
