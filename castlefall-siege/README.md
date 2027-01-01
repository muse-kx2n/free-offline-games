# Castlefall Siege 🏰

Catapult physics destruction for Free Offline Games. Marker `castlefall-1`.

Baron Bitter stole the Ember Crown; Captain Mira besieges **40 castles across
5 worlds** (Greenvale Marches, Sunspear Desert, Frostmere Reach, Emberdeep
Caldera, Moonspire Capital), 8 levels each with a boss keep.

- **Aim:** drag back from the catapult (angle + power, dotted trajectory),
  release to loose. Wind per level pushes shots.
- **Ammo:** 🪨 Stone, 🔥 Fire (burns wood, ignites barrels), 💣 Bomb
  (explodes on impact), ☄️ Triple (splits mid-flight, tap to split early),
  ❄️ Frost (shatters glass, embrittles stone/iron).
- **Physics:** deterministic fixed-step engine — destructible glass/wood/
  stone/iron blocks with support/sleep, falling/crush damage, chain powder
  barrels, knights (and a crowned king on boss levels) to knock out.
- **Stars:** win / keep a shot spare / beat the score target. Coins earned
  in play buy 4 upgrade tracks (power, damage, aim guide, extra shot).
  No purchases, ever.
- **Save:** `castlefall-siege-save-v1` with backup recovery; Arcade Passport
  slug `castlefall-siege`. Fully offline, zero external assets, synthesized
  WebAudio SFX, mobile + desktop.

Files: `index.html`, `style.css`, `engine.js` (pure logic, Node-testable),
`game.js` (canvas rendering/input/audio).

Tests: `hidden_files/castlefall-siege-test.js` — physics determinism,
ballistics/wind, damage/explosions/fire/frost/split, save corruption,
upgrades, and a greedy solver proving all 40 levels winnable.
