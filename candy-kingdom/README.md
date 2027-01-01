# Sugarfall Kingdom

Original match-3 adventure for Free Offline Games (no third-party IP/assets).
Marker: `candy-kingdom-1`

- 5 themed worlds × 8 levels = 40 levels, boss level per world:
  Sugar Meadows, Chocolate Caves (blockers), Jelly Coast (double jelly),
  Frosting Peaks (frozen candies), Liquorice Volcano (locks, 6 colours).
  Worlds are data-driven in `engine.js` (`WORLDS`) — add an object to extend.
- Level types: score target, clear jelly, drop cherries. Moves limit, stars.
- Specials: striped (match 4), wrapped bomb (L/T), colour bomb (match 5),
  chain reactions, cascades with combo multiplier.
- Boosters earned/bought with in-game coins: hammer, shuffle, +5 moves,
  colour bomb. Daily reward with streak. Save: localStorage
  `sugarfall-kingdom-save-v1`. Passport results submitted as `candy-kingdom`.
- Glossy procedural canvas candies, particles, WebAudio sounds, touch swipe
  + tap-tap + desktop. Fully offline, zero external assets.

Tests: `node hidden_files/candy-kingdom-test.js`
