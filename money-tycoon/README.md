# Money Tycoon: Commercial Empire

Council Build 04 (`commercial-empire-1`). Walkable commercial district replacing the tap/idle original (old save migrated to a capped starting stake, old save untouched).

- 3 plots: Midnight Grocery, Lantern Café, Brass Workshop + central warehouse
- Loop: buy → build → order (supplier truck delivers physically) → carry/stock shelves → hire cashier/stocker/operator/manager → customers enter, queue, buy → collect till → wages/rent/utilities → reinvest
- Real stock conservation, warehouse capacity incl. incoming, reason-coded ledger, businesses can lose money, close/reopen
- Grok Audit 01: gadget value-add ×1.25 (cap ×1.8), price multiplier max ×2.34 shown in UI (hard cap ×8), offline 35%/2h stock-consuming with claim token + cooldown, one-action treasury recovery, staff efficiency ramp 55%→100% over 5 min, claim/reservation TTLs, atomic save with backup
- 12 missions + sandbox, reputation, day cycle, Passport

Files: `index.html`, `style.css`, `engine.js` (pure sim), `game.js` (canvas UI).
Tests: `node hidden_files/money-tycoon-test.js` — 76 PASS incl. 10-min full-district soak + DOM smoke.
Live: https://rocket-jubilee.pages.dev/money-tycoon/
