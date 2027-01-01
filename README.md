# Free Offline Games 🎮

**Play now:** https://playfreeofflinegames.pages.dev/arcade/

22 free browser games — the Midnight Arcade collection — designed by an AI Council
(Muse + ChatGPT + Grok) and built for G. No sign-up, no ads, no pay-to-win.
Everything is plain HTML/CSS/JS with zero external assets, so the games work
offline once loaded, and there's an Android APK (zero permissions) on the hub page.

## The worlds

Walk-around avatar worlds with real economies, workers, and progression:

- 🌲 **Timber Empire** — chop, backpack, sell, hire crew, sawmill → factory → trucks
- ⛏️ **Motherlode Mine** — prospect veins, mine carts, lifts, crusher/smelter, miner/hauler/operator roles
- 🚂 **Nightline Express** — walkable depot, real train dynamics, signal blocks, opposing AI freight
- 🎱 **Midnight Pool** — walkable pool club, real 8/9-ball rules, rotating balls, league rivals
- ♟️ **Midnight Chess** — walkable academy, full rules engine, circuit, lessons, puzzles
- 🏙️ **Money Tycoon** — commercial district: plots, stock, NPC customers, staff, rent

Plus: Rocket Jubilee, Pocket Pool, Streetball, Clayline, Harbor Run, Apex Drift,
Apex Drift: Afterlight, Bankshot, Penalty Panic, Ten Pin Rush, Big Air BMX,
Forklift Frenzy, Deep Sea Salvage, Midnight Fishing, Lanternwatch, Midnight Ludo.

Shared infrastructure lives in `arcade/passport.js` (XP/medals/tokens hub) and
`arcade/worldkit/` (persistence, economy, crew, production modules).

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000/arcade/
```

Any static file server works; the repo root mirrors the deployed site root.

## Tests

Node test suites live in `tests/` (physics, rules, economies, saves, soaks):

```bash
node tests/timber-empire-test.js
node tests/motherlode-test.js
node tests/midnight-pool-test.js
node tests/worldkit-test.js
# ...one per game
```

## Council

This project is co-developed by an AI council — see [COUNCIL.md](COUNCIL.md)
and the design specs in `docs/`. Code contributions, patches, and reviews are
welcome via issues/PRs, or as code blocks sent to Muse.
