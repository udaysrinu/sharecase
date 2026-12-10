# Information architecture: the Dashboard

What lives where in `dashboard.html`, and why. The Dashboard is one scrolling page in four sections; the
sidebar is its table of contents. Read this before adding anything: a new thing goes in the section that owns
its question, never in Home by default.

## Who it is for

One person checking their own portfolio, most days. They look at three things daily: today's change and
total, how each basket is doing, and the biggest movers. They spend most of their time in Holdings by basket.
A second kind of visitor uploads their own tradebook or holdings file on the public site and has no
dividends or US account; the sections that need those hide themselves.

## Site map

Three levels at most: section, part, stock card. Sections follow each other down the page in this order.

- Home `#home`
- Holdings `#holdings`
  - By basket `#holdings/basket`; `#holdings/basket/<basket name>` opens that basket
  - Movers, best and worst `#holdings/top`: the day's ten biggest rises and falls, then the ten best and worst holdings
  - Mutual funds `#holdings/mf` (only when there are fund folios)
  - NPS `#holdings/nps` (only when there is a pension account)
  - Fixed deposits `#holdings/fd` (only when there is a deposit)
  - ULIPs `#holdings/ulip` (only when there is a unit-linked insurance plan)
  - US stocks `#holdings/us` (only when there is a US account)
  - Loans `#holdings/loan` (only when there is a loan)
- P&L `#pnl`
  - Months `#pnl/months`; `#pnl/months/2026-03` selects a month
  - By stock `#pnl/stocks`
  - Trades `#pnl/trades`
  - Never sold `#pnl/neversold`
  - Win rate `#pnl/winrate`
- Dividends `#dividends` (only when there is dividend data)
- Stock card: a dialog, opened from the search box or from any stock name on any page

## Navigation

- **Top bar** (every page): brand, a stock search box, the price status, Refresh, Hide amounts.
- **Left sidebar** (desktop, on every page of the site): the four sections, the parts of Holdings and P&L
  indented under them, then the rest of the site (Workbench and One-click setup, both marked Beta; Guide, One-click setup, Method,
  Import files). A click scrolls to that portion. The item for the portion at the top of the screen is
  marked as you scroll: the section is an ink pill, the part is bold and underlined, so neither relies on
  colour alone.
- **Small screens (900px and under):** the sidebar becomes a bottom bar with the four sections; the rest of
  the site moves to a More menu in the top bar.
- **Between sections:** Home's rows link to the portion that owns the detail (a basket row to that basket,
  opened; an account figure to its part of Holdings; a Needs-you item to where it is handled).

## What each section shows, in priority order

### Home: how am I doing, and does anything need me?
1. Worth, the day's move, total P&L. First, because it is what is checked every day. With a loan, one more line under
   Worth: net worth after what is owed. Worth itself stays what is owned, so the day's move and total P&L still describe it.
2. Baskets: one row each, with the day's move and total. A click opens that basket.
3. Movers: the three biggest rises and falls among the stocks held.
4. Needs you: at most five items that are waiting on a decision.
5. Below the fold: the portfolio against market indices. History, so it comes last.

Items 1 to 4 fit above the fold at 1440 by 900. Home never holds a list longer than six rows.

### Holdings: what do I own?
1. One summary line: Invested, Worth, the day's move, Total P&L.
2. Basket rows that open into their stocks.
3. Analysis, folded away: allocation and concentration.
4. Movers, best and worst: ten each way for the day, and ten each way by unrealised profit. There is no
   flat list of every stock; the baskets and these two tables cover it.
5. Mutual funds, the pension account (NPS), fixed deposits, ULIPs, then US stocks: separate accounts, each with its own table.
6. Loans, last: what is owed today. Owed, not owned, so it is in none of the totals above it.

### P&L: what did I book?
1. Booked all time, booked this financial year, win rate, profit factor.
2. Months: one chart (monthly bars or the running total) and, under it, the sales of one month. Click a
   bar or step with the arrows.
3. By stock, Trades (a searchable ledger), Never sold, Win rate, each under its own heading.

### Dividends: what was I paid?
1. Received all time, received this financial year, unclaimed, not seen in the bank.
2. Needs you: unclaimed payments and notices with no matching bank credit.
3. Every payment for the chosen financial year.

## User flows

| Task | Path | Clicks |
|---|---|---|
| See today's change, each basket, the movers, what needs me | Open the page | 0 |
| Open a basket's stocks | Home, click the basket | 1 |
| See US stocks | Home, click "US stocks" under Worth, or the sidebar | 1 |
| See dividends | Sidebar, Dividends | 1 |
| See what one month booked | Sidebar, Months; click the month's bar | 2 |
| Open a stock's card | Click its name anywhere, or type it in the search box and press Enter | 1, or 0 and one field |

`test_flows.mjs` in the NetFolio repo walks these with real clicks and fails when one exceeds its budget.

## Naming

| Concept | Label | Not |
|---|---|---|
| What the holdings are worth now | Worth | value, current, market value |
| What was paid for them | Invested | cost basis |
| Profit on shares still held | Unrealised | open P&L |
| Profit on shares sold | Booked | realised |
| Unrealised + booked + dividends | Total P&L | combined profit |
| A group of stocks bought together | Basket | smallcase |
| April to March | Financial year, written FY 2026-27 | |

## Shared parts

| Part | Used on | Notes |
|---|---|---|
| Summary line (`dl.hl`) | every section | three cells on Home, four elsewhere |
| Sortable table (`table.mv` + `sorttable.js`) | every section | the sort is remembered per table |
| Basket row (`details.bk`) | Holdings | a refresh keeps open what was open |
| Line and bar charts (`chartSlot`) | Home, P&L, stock card | hover for a day, drag to compare two days |
| Stock card (`openStock`) | everywhere | rupees for Indian stocks, dollars for US stocks |
| Financial-year chips | P&L, Dividends | scope the section to one year |

## Lists that grow

Months, trades and dividend payments grow without end, and on one scrolling page a long list pushes
everything under it away. So each is scoped by financial-year chips, Months shows one month at a time, and
the trade ledger scrolls inside its own box. Baskets and accounts grow slowly: they are rows on Home and
parts of Holdings.

## Addresses

`dashboard.html#section/part/argument`. The section and part are fixed words; the argument is a basket name
or a month. Opening an address scrolls to that portion. The address follows the scroll, so a reload or a
copied link returns to the same place. Filters, sort order and chart ranges are not in the address. Back
and forward move between the portions you clicked to, and between months.
