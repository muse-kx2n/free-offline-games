# Lanternwatch — Night 1 vertical slice

Cinematic lighthouse-keeper game for G's Midnight Arcade, built to ChatGPT's
production handoff (§3). Guide ships through Blackwater Reach: rotate/focus
the beam, match lens colours to signals (● gold routine, ▲ teal guidance,
◆ crimson distress), ring the bell, launch the rescue boat, and manage oil,
heat, crew and lens condition. Wide focus reveals the foggy sea but guides
slowly and cools the lamp; narrow focus guides fast but burns oil and heats
— information vs energy.

Modes: Story Night 1 "First Light" (6 authored encounters, Nights 2–12
listed locked), Training calibration, seeded Free Watch, Daily Watch
(`?challenge=daily`). Keeper's Salvage shop: 6 upgrades + 3 cosmetics,
earned only. Save `lanternwatch-save-v1`; Passport `submitResult` called
guarded (hub registry must add `lanternwatch`).

Files: `index.html`, `style.css`, `data.js` (authored content),
`engine.js` (pure simulation, node-testable), `game.js` (canvas art/UI/audio),
`game.json` (manifest). Tests: `hidden_files/lanternwatch-test.js` (53 PASS,
incl. bot perfect playthrough and idle fail-forward).
