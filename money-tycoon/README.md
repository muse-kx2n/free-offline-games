# Money Tycoon: Commercial Empire

Council Build 04 (`commercial-empire-1`) + Lantern Lane expansion (`lantern-lane-1`). Walkable commercial district replacing the tap/idle original (old save migrated to a capped starting stake, old save untouched). Pre-expansion saves migrate in place — money, shops, staff and stock preserved, second street starts locked.

- 6 plots, 2 streets: Midnight Grocery, Lantern Café, Brass Workshop + central warehouse; unlock **Lantern Lane** ($4,000, own 2 businesses) for Sunrise Bakery, Starlight Toys & Tech, Velvet Clothing
- 17 products (9 new: sourdough/muffin/cake, plush/board game/drone, scarf/hat/jacket)
- 6 customer types (local, foodie, parent, teen, tourist, office) with shop preferences, basket sizes and patience; ambient street walkers, queue bob/shuffle
- **Proximity auto-interact, no menu hunting:** walk near a till = auto-collect cash (coin-pop physics, floating label, sound, haptic); near shelves = auto-stock carried crate; near warehouse door = grab most-needed crate; near queued customer = greet, tap ACT to serve (+patience, faster checkout); stand by an unloading truck = unload faster. Heavy crates slow the avatar.
- First 30s: opening delivery (12 bread/milk/apples) waits at the warehouse, so buy → build → proximity-grab crate → proximity-stock shelf lands in <15s and the stocked shop auto-opens at its door for first customers; tap-to-move + guide beacon/edge-arrow on phone
- Loop: buy → build → order (supplier truck delivers physically) → carry/stock shelves → hire cashier/stocker/operator/manager (crew cap 18) → customers enter, queue, buy → collect till → wages/rent/utilities → reinvest
- Real stock conservation, warehouse capacity incl. incoming, reason-coded ledger, businesses can lose money, close/reopen
- Economy caps: gadget value-add ×1.25 (cap ×1.8), price multiplier max ×2.34 shown in UI (hard cap ×8), offline 25%/2h stock-consuming with claim token + cooldown (net ≤25% of active), one-action treasury recovery, staff efficiency ramp 55%→100% over 5 min, claim/reservation TTLs, atomic save with backup, pagehide save, customer baskets returned to shelves on load, wage timers persist across reload
- 15 missions + sandbox, reputation, day cycle, Passport

Files: `index.html`, `style.css`, `engine.js` (pure sim), `game.js` (canvas UI).
Tests: `node hidden_files/money-tycoon-test.js` — 122 PASS incl. 6-shop soak, proximity auto-interact, customer types, save migration, DOM smoke.
Live: https://rocket-jubilee.pages.dev/money-tycoon/
