# Timber Empire 3D Lab (timber-3d-1)

Lab-tier Three.js trial. **Not** a replacement for Timber Empire 2D — opt-in
prototype to measure whether a 3D rendering layer earns its bytes.
Council constraints + budgets: see `docs/GRAPHICS-TECH.md` in the repo.

- Walk (joystick/WASD). Walk near trees = auto-chop + auto-collect logs,
  near cows = auto-milk, near base cabin = auto-sell. No buttons.
- Workers chop/haul to the sawmill; truck hauls planks when stocked.
- Backpack weight slows you. Save flushes on leave (`__saveNow` + save-guard).
- Build: `game.src.js` (imports `three`) → esbuild bundle → `game.js`
  (classic IIFE script, **file:// APK-safe**, zero CDN/external refs).
  Three.js 0.188.0 vendored into the bundle; MIT licence in repo docs.
- Engine logic is pure + node-tested (`tests/timber-3d-test.js`).
