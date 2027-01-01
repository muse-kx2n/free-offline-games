# Starfall Runner 🌠

Story platformer for Free Offline Games. Nova, keeper's apprentice, runs across
**5 worlds × 6 levels = 30 levels** to relight the scattered sky-lanterns.

- **Worlds:** Starlight Meadow 🌠, Moonlit Harbour ⚓, Ember Peaks 🌋,
  Frostveil City ❄️, Starfall Observatory 🔭 — each with themed sky/platforms,
  story beat and a boss finale (Brambleback, Captain Gullwing, Magma Maw,
  the Frost Warden, the Umbral Keeper).
- **Abilities unlock per world:** 🥾 Double-Jump Boots, 💨 Dash Cloak,
  🧣 Glide Scarf, ☄️ Meteor Stomp.
- **Mechanics:** run/jump (coyote time + jump buffering + variable height),
  moving platforms, springs 🍄, spikes, walkers/flyers/spikers (stomp or dash),
  ✦ shards, ⭐ star lanterns, ❤️ hearts, 🏮 checkpoints, boss patrol/charge/tired cycle.
- **Levels** are deterministically generated platform chains bounded by the
  jump envelope available in that world — completability is proven in tests
  for all 30 levels.
- **Save:** `starfall-runner-save-v1` (+ backup, sanitized), medals by
  stars/falls, Arcade Passport slug `starfall-runner`.
- **Controls:** ←→/AD move, Space/W/↑ jump, Shift/X dash, ↓/S stomp, Esc map;
  touch buttons on mobile. Fully offline, zero external assets, WebAudio SFX.

Files: `engine.js` (pure logic, Node-testable), `game.js` (canvas renderer/UI),
`index.html`, `style.css`. Tests: `hidden_files/starfall-runner-test.js` (159 PASS).
Marker: `starfall-runner-1`.
