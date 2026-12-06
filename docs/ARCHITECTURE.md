# How sharecase works

sharecase is a set of static HTML pages and three small serverless functions. It has no build step, database,
accounts or telemetry. Every number is calculated in your browser from your own data, and the
server only fetches prices.

The pages get your trades in one of three ways:
- **On the public site, from your Gmail** (Beta): `connect.html` reads your broker's and depository's emails
  inside your browser tab (section 7).
- **On the public site,** from files you upload: a Console tradebook and a holdings file.
- **On your own machine,** from [Netfolio](https://github.com/udaysrinu/netfolio), which reads your
  broker's contract notes from Gmail and serves the result to these same pages on `localhost`.
  Nothing has to be downloaded or uploaded.

The big-picture diagrams are draw.io: each PNG has its editable `.drawio` beside it in `docs/img/`.

## 1. Architecture

![How sharecase works: the Workbench, Dashboard and Tracker compute everything in your browser, which keeps the Gmail result, basket file, trades and Kite API key in localStorage; Vercel serves 8 HTML pages with the Python readers and a keyless /api for prices, NAVs and config, backed by Yahoo Finance and AMFI; the Workbench hands basket orders to Kite; Netfolio can serve live.json on localhost](img/architecture.png)

## 2. Pages

| Page | What it does | Where its data comes from |
|---|---|---|
| `basket.html`, the Workbench | turns target weights into whole-share orders for an amount, or a rebalance of what you hold | a basket file, a pasted sheet, a holdings export |
| `baskets.html`, the Tracker | per-basket ledger: value, invested, open and booked profit | your basket file and trades, kept in localStorage |
| `dashboard.html` | whole-portfolio view: booked profit by month, best and worst stocks, per-stock history | an uploaded tradebook (XLSX/CSV) and/or holdings (JSON), or `live.json` when Netfolio serves one |
| `index`, `onboarding`, `friends`, `method` | landing page, Kite key setup, a guide, and the sizing method | none |

Every data table sorts by any column (`sorttable.js`). A redrawn table keeps the sort you chose.

What's kept in your browser (`localStorage`): the basket file, parsed trades, the "hide amounts"
switch, and your Kite **API key**. The key is public by design. These pages never use the API secret.

## 3. The price API

- Yahoo sends no CORS header, so a browser can't read it directly; this function can.
- It needs no key and holds no credentials.
- It returns a symbol as missing rather than guessing a price.
- `?symbols=` (up to 60): last price and previous close, series suffix stripped, cached 60 s.
  `?hist=SYM&from=`: daily closes and split events, NSE first, then BSE, cached 1 h.
  `?us=`: US quotes in dollars with the dollar's rupee rate. `?find=`: the US ticker for a company name.
  `?splits=SYM,…&from=`: every split and bonus since a date, as the factor the share count was multiplied by.
- `api/nav.js`: today's NAV for mutual funds by ISIN, from AMFI's public daily file.
- `api/config.js`: the Google client id for Connect Gmail, from the deployment's settings (`GOOGLE_CLIENT_ID`).

## 4. Inside the Dashboard

```mermaid
flowchart TB
  IN["uploaded files, or live.json"] --> P["parse XLSX / CSV / JSON"]
  P --> G["reject anything that isn't a stock symbol (counted, shown)"]
  G --> BD["buildData()"] --> FJ["fifoJS(): round trips · open lots"]
  FJ --> AG["by month · cumulative · per stock · per basket"]
  AG --> R["render: hero · basket dropdowns · best/worst ·<br/>charts · month lists"]
  R --> DD["click a stock: price history with your buys and sells,<br/>average cost, booked, 'if you had kept what you sold'<br/>with one row per sale, every trade"]
  PR["/api/price every 30 s"] --> BD
```

## 5. How the numbers are calculated

| Number | Rule |
|---|---|
| Booked (realised) profit | FIFO per symbol with **same-day netting**, the way Zerodha computes it. On a day with both buys and sells, the matched quantity is intraday at that day's average buy against average sell. Only the remainder sells the oldest lots, or opens one new lot. This reproduces Kite's average prices. |
| Average cost | the cost of the open FIFO lots |
| Open (unrealised) profit | quantity × (last price − average cost) |
| Session move | quantity × (last price − previous close), labelled "last session" outside market hours |
| Whole-share sizing | shares are whole, so a basket only hits its weights exactly at certain amounts. The Workbench lists the nearest exact amounts (see [method.html](../method.html)). |
| If you had kept what you sold | per sale: shares sold × splits since × today's price − what you received. The sheet totals what you received and what those shares are worth now. |

Every figure is gross: no brokerage, taxes or charges, and no dividends.

The pages and Netfolio's Python compute the same numbers independently. Netfolio's tests run the
pages' own JavaScript and require both to agree to the rupee.

## 6. Refresh

- **Prices:** automatic, every 30 seconds while a page is open.
- **Mutual fund NAVs:** on every refresh, the Dashboard asks `/api/nav` for each fund's newest NAV and values
  the units at it (`liveMF`). AMFI publishes a NAV once each working day, in the evening, so one lookup
  serves the page for half an hour and the function keeps AMFI's file for an hour.
- **Trades and holdings, on the public site:** whenever you read your mail again on Connect Gmail (only
  new emails are fetched), or load a new file. Kite's API only exposes today's orders, so trade history
  comes from contract notes or Console tradebook exports.
- **Trades and holdings, with Netfolio:** from the contract note your broker emails for every day you
  trade. Netfolio checks who signed each note and that its sums hold, then rebuilds `live.json`.
  The Dashboard re-reads it every 30 seconds.

## 7. Connect Gmail

![Connect Gmail: your mail is read inside your browser tab. Gmail sends emails and PDFs to a Web Worker in the tab, which runs NetFolio's Python readers under Pyodide; each mail is checked; what passes is kept in browser storage and drawn by the Dashboard. This site on Vercel serves the static files and an /api that is sent only stock symbols and fund codes, which it looks up at Yahoo Finance and AMFI. The Python runtime comes from jsDelivr and PyPI at pinned versions](img/connect-gmail.png)

`connect.html` fills the Dashboard from the visitor's own mail, read inside their browser tab.

- **Sign-in.** Google's token client (a popup), or Google's own page with a return to `connect.html` when the
  browser blocks popups. Either way the page gets a read-only Gmail token that lasts about an hour and is never
  stored. On the return path a one-time `state` kept in the tab must match, so a link someone else made cannot
  hand the page their token.
- **Reading.** `connect-worker.js` is a Web Worker that loads Python (Pyodide) and runs NetFolio's own readers from
  `py/`: `contract_notes.py`, `mutual_funds.py`, `us_stocks.py`, on inboxkit. `py/connect.py` swaps only what a
  browser does differently: Gmail calls go through the token, pdfplumber opens the locked PDFs, the PAN lives in
  memory, NAVs and US quotes come from this site's `/api`. The readers keep their checks: Google's DKIM and DMARC
  verdict on the sender, a password-locked PDF, sums that add up. A PDF the PAN does not open asks for its password.
- **Storage.** The readers' own JSON files, in `localStorage` under `sc_connect`, with the version of the readers
  that wrote them. A later read downloads only new mail; a newer reader version reads everything again.
- **The Dashboard.** With no `live.json`, `dashboard.html` builds its data from `sc_connect` (`connectText`): trades
  filed by ISIN, restated for splits and bonuses, FIFO, then the depository's share count as the check. It records
  where that count differs from the trades and which sales have no purchase, and the page shows both.
- **Tests** (NetFolio repo): `test_connect.mjs` walks all of this in a headless Chrome against a made-up mailbox,
  `--holdings` compares the result on real data with the Mac pipeline's, `check_live.mjs` checks a deployment.

## 8. Security
- Basket files come from other people, so they're untrusted.
  - Symbols are validated where data comes in: A–Z, 0–9 and `& . -` only.
  - Basket names and other free text are escaped wherever they're shown.
- The one CDN script (SheetJS) is pinned with Subresource Integrity.
- Connect Gmail: the Gmail token goes to Google's API and nowhere else. Only a page on `localhost` can point the
  readers at a stand-in mailbox (the tests do). The PAN and any PDF password stay in the tab's memory. What is
  stored is the parsed result, in that browser.
- Connect Gmail runs code from three places: this site, jsDelivr (Pyodide, a pinned version) and PyPI (the PDF
  reader, pinned versions). A worker's module import cannot carry Subresource Integrity, so those two hosts are
  trusted; serving the files from this site would remove them from the list.
