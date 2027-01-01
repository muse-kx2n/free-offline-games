# Timber Empire 🌲🪓🏭 — Gold Master (AI Council Build 01)

Walk-around forest empire simulator for G's Midnight Arcade, hardened per the
Muse + ChatGPT + Grok council Build 01 acceptance criteria.

- **World**: 2600×1900 top-down 2.5D forest, camera follow with lead + impact
  shake, virtual joystick + WASD/arrows, minimap, day/night cycle, offscreen
  culling, DPR cap 2.
- **Loop**: follow the golden tutorial ring → chop (hold CHOP/Space) → backpack
  fills → sell raw at base OR stockpile for planks (top-bar toggle) → hire/build.
- **Species zones**: Pine $8 → Birch $13 → Oak $22 → Cedar $38 → Redwood $70,
  plus add-on ❄️ Frost Pine $95 and 🔥 Emberwood $150 groves. Crew works the
  home woods (pine/birch); far groves are the player's expedition.
- **Workers**: explicit states (seek/goto/chop/collect/return/recover/rest),
  tree reservations, value-density targeting, dropped-log collection, anti-stuck
  watchdog with straight-line repath, readable state icons + crew panel list.
  Wages $25/min each; treasury-empty rests crew/machines with no debt spiral.
- **Logistics**: species value flows log → stockpile → plank (×1.9 premium,
  Factory ×2/level at cut time) → truck cargo → town sale. Truck loads visibly
  (30/level), drives to town, sells, returns. Machines report stall reasons
  (no-input / output-full / paused-no-funds) in-world and in the Build panel.
  Running costs: sawmill/factory/depot/conveyor $/s while active.
- **Double Everything**: doubles sale **prices only**, total effective price multiplier **hard-capped ×8** — never
  harvest, worker output, machine or truck rate. No multiplier-squared exploit
  (maxed plank revenue ~$19.6k/s cap, was $311k/s).
- **Economy**: every money change ledgered with a reason (crew panel shows
  recent money). Offline earnings bottleneck-based, 18% efficiency, 2h cap, claim-token idempotent,
  wages deducted, no double-counting (was $135M/8h maxed, now bounded ~$24M/2h
  at absolute endgame).
- **Quests/story**: 10 Foreman Finn quests in order, rewards idempotent across
  reloads (claimed-quest ids persisted).
- **Save**: key `timber-empire-save-v1`, schema v2 with v1 migration, backup
  snapshot recovery from corrupt saves. Pickups, worker cargo, truck cargo,
  settings and sell mode all survive reload.
- **Feel/sound**: synthesized WebAudio — chop variation + pre-fall creak, tree
  land thud + camera shake + haptics, footsteps, sawmill hum by proximity,
  truck rumble, wind/birdsong ambience, master compressor, SFX/ambience
  sliders + shake toggle in pause. Flying log tokens show goods moving.
- **Files**: `engine.js` pure sim (node-testable), `game.js` canvas/UI/audio,
  `index.html`, `style.css`. Zero external assets.
- **Tests**: `hidden_files/timber-empire-test.js` — 80 tests incl. 5-worker
  10-minute no-intervention soak (no stuck >4s, no double-claims), exploit
  caps, wages/pause/resume, truck atomicity, value chain, quest idempotency,
  v1 migration, save round-trips, greedy-bot 10-min economy sim.
