# Flow audit: the Dashboard's main tasks

What each task costs, before and after the layout change. "Before" was traced from the single long page
(one screen is 900px at 1440 wide). "After" was measured by `test_flows.mjs` with real clicks in a headless
Chrome. Mouse and keyboard; a returning user with data loaded.

| Task | Before (traced) | After (measured) | Budget |
|---|---|---|---|
| Today's change and total | 0 clicks; the day's move was small print under another figure | 0 clicks, the headline | 0 clicks, above the fold |
| How each basket is doing | 0 clicks, one screen of scrolling | 0 clicks | 0 clicks, above the fold |
| Biggest movers today | 25 unranked chips, or 2 clicks and a long scroll | 0 clicks | 0 clicks, above the fold |
| What needs a decision | one screen of scrolling, read under each basket | 0 clicks | 0 clicks, above the fold |
| A basket's stocks | scroll, then 1 click | 1 click | 1 |
| US stocks | two screens of scrolling | 1 click | 1 |
| Dividends this year, unclaimed | not available | 1 click | 1 |
| What one month booked | about six screens of scrolling, then 1 click | 2 clicks | 2 |
| A stock's card | scroll and 2 clicks | 1 click, or 0 clicks and one field (search) | 1, or 0 and 1 field |

## What changed to get there

1. **Removed steps.** The 25 mover chips, the month-by-month list of every month since the first trade and
   the four folded "More detail" sections are gone from the first page; each lives on the page that owns it.
2. **Shortened routes.** Home's basket rows, account figures and Needs-you items link straight to the detail.
   A month is one click on its bar.
3. **Changed the input.** A stock opens from a search box in the top bar instead of being hunted for.
4. **Removed waits.** A refresh redraws only the sections on screen, and a refresh with no new prices
   redraws nothing.
5. **One page.** The four sections follow each other on one scrolling page, and the sidebar scrolls to a
   portion instead of swapping the page. A click in the sidebar still counts as a click in the table above.

## Keeping it this way

The budgets are in `ux-budgets.json` next to `test_flows.mjs` (NetFolio repo). The test fails when a task
needs more clicks than its budget, when the daily glance stops fitting above the fold, or when a sidebar
item does not land its portion at the top of the screen. If an extra step is
intended, raise the budget in the same change and say why. When a change makes a task shorter, lower it.
