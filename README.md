# sharecase

**Your portfolio, read from your own mail.**

sharecase is a portfolio tracker that runs in your browser. Your broker and the depository already email
you everything a tracker needs. Connect Gmail and sharecase reads those emails inside your browser tab:
every Zerodha trade, your mutual funds on any app, your US stocks on INDmoney. You get what you hold, what
you booked and today's move on one Dashboard. There is no account and nothing is uploaded: your mail goes
from Google to your tab, and this site's server is asked only for prices.

It began as a way to share stock baskets, and that part is still here, marked Beta: a basket travels as a
list of NSE stocks and target percentages, and whoever receives it gets whole-share orders for their own
money.

**[Open it](https://sharecase-mu.vercel.app/)** · **[Connect Gmail](https://sharecase-mu.vercel.app/connect.html)** · **[Full guide](docs/GUIDE.md)** · **[How it works](docs/ARCHITECTURE.md)** · Not investment advice

![The Dashboard's Home on a made-up portfolio: Worth with its split across Indian stocks, mutual funds, NPS, fixed deposits, ULIPs and US stocks, net worth after a loan, the last session's move, Total P&L, one row per basket, the three biggest rises and falls, two items under Needs you, and the start of the chart against market indices. The sidebar lists Home, Holdings, P&L and Dividends with their parts](docs/img/dashboard.png)

## What it reads

| Source | What you get | Read from |
|---|---|---|
| Zerodha Kite | Stocks: every trade, so holdings and booked profit follow | Kite's contract-note emails |
| Mutual funds on any app (Groww, Coin, Kuvera, the fund house itself) | Units and cost per folio, valued at the newest NAV on every refresh | CDSL's monthly consolidated statement |
| INDmoney | US stocks, in dollars and rupees | its order and deposit emails |

Not read yet: stocks bought on Groww or another broker, NPS, EPF and dividends.
[NetFolio](https://github.com/udaysrinu/NetFolio), the pipeline these readers come from, runs on your own
Mac and adds dividends and the NPS account.

## How Connect Gmail works

![Connect Gmail: your mail is read inside your browser tab. Gmail sends emails and PDFs to a Web Worker in the tab, which runs NetFolio's Python readers under Pyodide; each mail is checked (sender proven by DKIM and DMARC, the PDF opens, its sums add up); what passes is kept in browser storage and drawn by the Dashboard. This site on Vercel serves the static files and an /api that is sent only stock symbols and fund codes, which it looks up at Yahoo Finance and AMFI. The Python runtime comes from jsDelivr and PyPI at pinned versions](docs/img/connect-gmail.png)

`connect.html` asks Google for read-only access to your mail, then reads three kinds of email **inside your browser
tab**: Zerodha's contract notes (every trade), CDSL's monthly consolidated statement (mutual funds on any app, and the
depository's own count of your shares) and INDmoney's order and deposit emails (US stocks). The readers are
[NetFolio](https://github.com/udaysrinu/NetFolio)'s own Python files, run in the page with Pyodide (`py/`,
`connect-worker.js`); they keep their checks, so a mail counts only if Google's DKIM and DMARC verdict says it came
from the sender, and a statement only if its sums add up.

- Your mail goes from Google to your tab. This site has no account system and no server that sees it.
- Your PAN opens the PDFs in the tab and is never stored or sent.
- The result is kept in your browser's storage; "Forget this data" removes it.
- The site's own `/api` is asked only for prices: it is sent stock symbols, fund ISINs, or a company name.

How the Dashboard gets from those emails to holdings:

- A stock is its ISIN, not its symbol. The same share trades as `ACME` and `ACME-BE`, on NSE and on BSE, and keeps
  its ISIN through a rename, so a buy under one name meets its sale under another.
- A contract note counts shares as they were that day. Trades before a split or a bonus are restated in today's
  shares (the events come from the price API), so 20 bought and 40 sold after a 1:1 bonus is one sale, not a loss
  and a mystery.
- The depository's statement is the check. Where it counts a different number of shares than the trades leave, its
  count is shown and the page says so; a split event its count contradicts is ignored.
- What no email records stays unknown, and the page says which stocks it touches: the cost a demerger moves to a
  new company, and shares that arrive without a purchase (an IPO allotment, a rights entitlement). Dividends, NPS
  and stocks at other brokers are not read yet.

What you are trusting: this site's own files, Google, and the two places the Python runtime is downloaded from
(jsDelivr for Pyodide, PyPI for the PDF reader), each at a pinned version. Serving those from this site instead
would shorten that list.

To run your own copy, create a Google OAuth client of type *Web application* with your site as an authorised
JavaScript origin, and set it as `GOOGLE_CLIENT_ID` in the deployment's settings; add `<your site>/connect.html` as an authorised redirect URI for
the sign-in that needs no popup. `node test_connect.mjs` (NetFolio repo) walks the whole flow on a made-up mailbox.

## Screenshots

![The Connect Gmail page's three steps. 1, Sign in with Google: read-only, lasting about an hour, with a note that Google will first say it has not verified the app, and a link for signing in on Google's own page. 2, Your PAN, used in the tab to open the PDFs and never stored or sent. 3, Read my mail](docs/img/connect.png)

![Holdings by basket: a summary line of Invested, Worth, the last session and Total P&L, then one row per basket. Large Cap Core is open, showing each stock's shares, average cost, price, last session, unrealised profit, return, booked profit, dividends and total](docs/img/dashboard-holdings.png)

![Mutual funds, each at its newest NAV with the NAV's date under it, with units, invested, worth, P&L and return per folio and a total. Below it the NPS account: contributed, worth, gain, return a year, and its three asset classes](docs/img/dashboard-funds.png)

![P&L by month: a bar for each month's booked profit, and under it the sales of the selected month with shares, buy price, sell price, profit and return](docs/img/dashboard-months.png)

![The Workbench (Beta) at step 5 on the sample basket: ₹4,00,000, 4 stocks, ₹3,98,055 deployed, ₹1,945 left. Below it a ledger of RELIANCE 40, TCS 27, HDFCBANK 58 and NTPC 228 shares with target weight, price, shares, cost, actual weight and signed drift, and a "get closer to the target weights" panel suggesting ₹4,44,000](docs/img/workbench.png)

Every figure in these shots is invented. The Dashboard shots come from NetFolio's `demo.py`, a made-up
portfolio at real market prices; its dividends, NPS account, fixed deposit, ULIP and loan appear only with NetFolio's
pipeline, not with Connect Gmail. The Workbench shot is the built-in sample.

## The pages

| Page | What it is for |
|---|---|
| [index](https://sharecase-mu.vercel.app/) | The landing page |
| [dashboard](https://sharecase-mu.vercel.app/dashboard.html) | Home, Holdings, P&L and Dividends on one scrolling page, with the sidebar as its table of contents. Filled from your Gmail, from a tradebook or holdings file you drop, or from NetFolio's `live.json` |
| [connect](https://sharecase-mu.vercel.app/connect.html) (Beta) | Reads your broker's and the depository's emails in your browser and fills the Dashboard |
| [basket](https://sharecase-mu.vercel.app/basket.html) (Beta) | The Workbench: size a basket, rebalance, build a sheet, hand orders to Kite |
| [onboarding](https://sharecase-mu.vercel.app/onboarding.html) (Beta) | One-click ordering setup: about five minutes of Kite app setup, so **Place in Kite** appears |
| [friends](https://sharecase-mu.vercel.app/friends.html) | Plain-English steps for someone who has been sent a basket |
| [method](https://sharecase-mu.vercel.app/method.html) | Why baskets travel as weights, with the arithmetic worked out |
| [baskets](https://sharecase-mu.vercel.app/baskets.html) | The Tracker, a per-basket ledger from a basket map. It is no longer in the navigation: Holdings by basket on the Dashboard covers it |

## Baskets (Beta)

Placing orders from the Workbench needs your own Kite API key (the ordering setup page). Until then you copy
the orders as text or CSV.

- Type an amount and get whole-share orders for every stock, with the remainder, or the overshoot, stated.
- Shows the basket's minimum; below it, refuses, names the stock that sets it, and offers 1×, 2× and 3×.
- Signed drift per stock, and suggested amounts that land closer to the target weights.
- Builds a sheet from an order-confirmation email, a typed list or a holdings export.
- Rebalances from a broker holdings export or pasted rows; unsettled T1 shares count as held.
- Adds or withdraws cash in the same step, moves part of the way, or snaps to an exact multiple.
- Marks EXITED stocks for sale and leaves holdings unrelated to the basket alone.
- Applies a rebalance email, and refuses or flags one sized for someone else's position.
- Tracker: value, invested, unrealised, realised and total return per basket, FIFO from your tradebooks.
- Dashboard: realised curve, open positions by basket, win/loss statistics and a "never sold" view.
- **Place in Kite** opens Kite with every order pre-filled; nothing is placed until you confirm there.
- **show what gets sent** displays the exact order JSON first; without a Kite key, copy orders as text or CSV.

## How it fits together

![How sharecase works: the Workbench, Dashboard and Tracker compute everything in your browser, which keeps the Gmail result, basket file, trades and Kite API key in localStorage; Vercel serves 8 HTML pages with the Python readers and a keyless /api for prices, NAVs and config, backed by Yahoo Finance and AMFI; the Workbench hands basket orders to Kite; NetFolio can serve live.json on localhost](docs/img/architecture.png)

Each diagram's editable `.drawio` file sits beside its PNG in [`docs/img/`](docs/img/). More in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Quick start

**Try it in 30 seconds.** Open [the Workbench](https://sharecase-mu.vercel.app/basket.html), click
**Try it with sample data**, pick **No — this is my first buy**, type an amount and press
**Calculate orders**. For the Tracker, drop [`samples/sample_map.json`](samples/sample_map.json) on
[the Tracker page](https://sharecase-mu.vercel.app/baskets.html): three invented baskets, one stock
shared by two of them, and a hand-kept sales ledger.

**Run it locally.**

```bash
git clone https://github.com/udaysrinu/sharecase.git && cd sharecase
npx vercel dev               # pages and /api/price, as in production -> http://localhost:3000/basket.html
python3 -m http.server 8899  # or any static server   -> http://localhost:8899/basket.html
```

A static server has no `/api`, so Connect Gmail, live prices and NAVs are off, and the **Refresh prices from the market** button, and the
Tracker's current value, need `npx vercel dev`. Sizing, rebalancing and the Kite handoff still work
from the prices in the sheet.

**Deploy your own copy.** `npx vercel` from the repo root, or on vercel.com **Add New → Project →
import the repo → Deploy**. There are no secrets. The one setting is optional: `GOOGLE_CLIENT_ID`, for Connect Gmail (above). For one-click
ordering, register your own deployment's address as the redirect URL in your Kite app.

## Privacy

No account, no analytics, no key in this repo. Files you drop and mail you connect are read in the browser.
The app's own `/api` is sent stock symbols, fund ISINs, or a company name to find its ticker, and nothing
else; like any web host, Vercel can see those requests and the IP address they came from. Orders and your
Kite `api_key` go only to Kite, when you press **Place in Kite**. A sheet built from an order email or
holdings file carries your real share counts, so sharing it shares them. The full list is in
[the guide](docs/GUIDE.md#what-leaves-your-browser).

[MIT](LICENSE) · not investment advice
