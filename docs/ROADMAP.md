# Council Genre Roadmap — Free Offline Games

**Mandate (G, 2027-01-01):** G's examples (Candy Crush, Last Day on Earth,
Miniclip/Y8-style portals) are inspiration only. The council thinks
productively itself about what more genres to add and how to make everything
better, without waiting for G to name each one. Multiple/real-feel worlds
preferred. Worlds first, menus second; realistic premium deep games with
levels, story, modes, earned-currency shops; no pay-to-win, ever.

## 1. Current catalogue audit (25 titles in flight)

Live 22 + Candy Kingdom (match-3, building) + Deadfall Homestead (2D
survival base-builder, building) + Midnight Fishing transforming into
Fishing Harbor / Old Moon Harbor (building).

| Genre family | Titles | Depth today |
|---|---|---|
| Avatar-world industry sim | Timber Empire, Motherlode Mine, Money Tycoon | Deep: workers, economy, ledger, audits |
| Vehicle/operations sim | Nightline Express, Forklift Frenzy, Harbor Run | Deep (Nightline), light (others) |
| Racing | Apex Drift, Apex Drift Afterlight | Medium; Afterlight districts locked |
| Cue sports | Pocket Pool, Midnight Pool | Deep: physics-2, club world, league |
| Board/strategy | Midnight Chess, Midnight Ludo | Deep chess; ludo no social hall yet |
| Sports arcade | Streetball, Penalty Panic, Ten Pin Rush, Big Air BMX | Light-medium, single-loop |
| Puzzle/physics | Bankshot Masters, Clayline | Medium, level-based |
| Sim/keeper | Lanternwatch, Midnight Fishing→Harbor | Medium; Lanternwatch nights 2–12 locked |
| Exploration/salvage | Deep Sea Salvage | Light; flagship treatment pending |
| Casual arcade | Rocket Jubilee (normal game, not brand) | Light, complete |
| Match-3 | Candy Kingdom | Building: multi-world kingdoms |
| Survival/base-build | Deadfall Homestead | Building: multi-zone |

**Strengths:** industry/world sims, pool, chess, railway — genuinely deep,
audited economies, shared World Kit, Passport meta-progression.
**Weakness:** catalogue skews simulation/sport. Classic portals
(Miniclip/Y8/Kongregate/Newgrounds) win on *genre breadth*: a player who
doesn't like tycoons must still find five games they love.

## 2. Missing genre families (portal canon vs catalogue)

1. **Tower defense** — absent. Portal staple (Bloons TD, Kingdom Rush).
2. **Farming/life sim** — absent. Stardew/Harvest Moon loop, perfect avatar world.
3. **Action RPG / dungeon crawler** — absent. Loot, builds, bosses.
4. **Card games** — absent. Solitaire/poker/hearts: huge casual audience, cheap to build well.
5. **Cooking / time-management** — absent. Diner Dash loop, broad appeal.
6. **Platformer** — absent. The defining portal genre; story worlds.
7. **Physics destruction / catapult** — absent. Angry Birds/Crush the Castle.
8. **City builder** — partial (Money district). SimCity-lite absent as own title.
9. **Bubble shooter / marble popper** — absent. Bust-a-Move/Zuma.
10. **Word/logic suite** — absent. Word games, sudoku, mahjong, minesweeper.
11. **Merge game** — absent. Merge-2/3 garden/town, very sticky casual.
12. **Fighting / wave shooter** — absent. Arena brawler, twin-stick defence.
13. **Golf / precision sports** — absent (pool covers cue precision only).
14. **Point-and-click adventure / escape room** — absent. Story showcase.
15. **Rhythm/music, pet care, dress-up, trivia** — absent; lower priority.

Also planned deepening (not new genres): Apex Racing HQ, Ludo Social Hall,
Deep Sea flagship, Streetball Last Court, Lanternwatch nights 2–12,
Chess adaptive coach. Rule: **alternate** — one new genre, one deepening —
so breadth and depth grow together and no world is left half-finished.

## 3. Next 10 builds, ranked

Scoring: player value (audience × replay × G-fit), effort (reuse of World
Kit/engines), world potential (avatar place that transforms). 5 = best.

### 1. Emberhold — Tower Defense  · Value 5 · Effort 3 · World 5
- **Loop:** walk your stronghold between waves; place/upgrade towers, set
  patrols, repair walls, then defend the gate in real time; loot funds
  research and rebuilding the town behind the walls.
- **Worlds/levels:** 4 fronts (Pinewood Gate, River Ford, Ashen Pass,
  Emberhold Keep) × 8 maps, campaign story of the Ember War, endless +
  daily siege.
- **Systems:** 6 tower families × 3 upgrade paths, hero unit player
  controls directly, enemy types (runners, armour, flyers, healers,
  siege), pathing/blocking rules, crew repairmen (World Kit crew),
  research tree, boss waves.
- **Economy:** gold from waves only; interest-on-savings capped; price
  multiplier ≤8×, offline = none (active defence), no dominant tower —
  Grok audits DPS/gold curves per path.
- **Tests:** pathfinding invariants, no enemy leaks through blocked cells,
  DPS/gold dominance scan, wave-clear simulations, save mid-wave resume.

### 2. Moonlight Acres — Farming Life Sim  · Value 5 · Effort 3 · World 5
- **Loop:** inherit a run-down farm; till/plant/water/harvest by hand,
  raise animals, fish the pond, sell at market, hire farmhands, restore
  the village; seasons and festivals structure the year.
- **Worlds/levels:** farm + village + forest + mine entrance (ties to
  Motherlode lore), 4 seasons × weather, 12 restoration chapters.
- **Systems:** 24 crops with growth stages/quality, animals, cooking,
  relationships/NPC schedules, tool upgrades, sprinklers/automation late
  (labourer→manager arc), market prices fluctuate daily.
- **Economy:** seed→crop processed ratio ≤1.8× net of labour; preserve/
  jam making capped; offline growth respects seasons/storage, ≤20%.
- **Tests:** crop calendar determinism, inventory conservation, NPC
  schedule no-teleport, season rollover save migration, price-cap scan.

### 3. Crownfall Depths — Action RPG Dungeon Crawler  · Value 5 · Effort 2 · World 4
- **Loop:** descend procedurally-assembled floors from a hub town, fight
  in real time (melee/bow/spells), loot gear, return to sell/craft/
  upgrade, push deeper; death costs carried loot, not progress.
- **Worlds/levels:** hub town + 5 depth biomes (Crypts, Flooded Halls,
  Ember Forge, Thornwild, Crownfall Throne), boss per biome, NG+ modifiers.
- **Systems:** 3 classes/builds, skill trees, affix loot, crafting,
  potions, traps, elite modifiers, companion hireling.
- **Economy:** gold sink = crafting/upgrades; sell prices capped;
  no purchasable power; drop-rate audit so farming one floor isn't dominant.
- **Tests:** combat DPS/TTK bands, loot table distribution, floor-gen
  reachability fuzz, death/recovery conservation, save corruption recovery.

### 4. Midnight Cards — Card Club World  · Value 4 · Effort 5 · World 4
- **Loop:** walk the card club, sit at tables: Klondike/Spider solitaire,
  Hearts, Spades, Gin Rummy, Texas Hold'em vs AI personalities; earn
  chips, climb club ranks, unlock rooms/decks.
- **Worlds/levels:** 4 rooms (Saloon, Velvet Parlour, High Roller Suite,
  Tournament Hall), 12 AI rivals with tells/styles, weekly tournament.
- **Systems:** full rules engines per game, AI bidding/play heuristics,
  chip economy with table stakes, statistics, daily hand challenge.
- **Economy:** chips earned only; bankruptcy recovery = free-play table
  (one-action recovery); poker rake capped; no real-money anything.
- **Tests:** rules fuzz (legal moves only), shuffle fairness, AI never
  sees hidden cards (information-set test), chip conservation.

### 5. Starfall Runner — Story Platformer  · Value 4 · Effort 3 · World 5
- **Loop:** run/jump/climb through hand-authored levels, collect star
  shards, rescue lantern spirits, unlock abilities (dash, glide, wall-
  climb) that reopen earlier levels; boss at each world end.
- **Worlds/levels:** 5 worlds (Harbour Roofs, Pinewood Canopy, Sunken
  City, Ember Peaks, Starfall Observatory) × 8 levels + secret exits.
- **Systems:** tight movement physics (coyote time, jump buffer),
  checkpoints, time trials/ghosts, collectible lore, accessibility
  (assist mode), level editor-lite later.
- **Economy:** shards buy cosmetics/abilities earned in-world; no grind
  gate — skilled play completes campaign without replay farming.
- **Tests:** movement constants regression, level completability bot/
  reachability, checkpoint respawn, save of collectibles idempotent.

### 6. Midnight Diner — Cooking Time-Management  · Value 4 · Effort 4 · World 4
- **Loop:** run a night diner: take orders, cook on stations, serve
  before patience runs out, chain combos; between shifts upgrade kitchen,
  hire cooks/waiters, design the menu.
- **Worlds/levels:** 4 venues (Diner, Harbour Café, Night Market stall,
  Grand Hotel kitchen) × 10 shifts, story regulars with arcs.
- **Systems:** recipe chains, station queues, staff AI (World Kit crew),
  reputation, ingredient stock (conservation like Money Tycoon),
  rush-hour events, critic visits.
- **Economy:** dish margin vs ingredient cost ≤1.8× net of wages;
  waste/spoilage modelled; offline = closed, no earnings.
- **Tests:** order queue fairness, stock conservation, patience/TTK
  balance sims, staff claim TTL, shift save/resume.

### 7. Castlefall Siege — Physics Destruction  · Value 4 · Effort 4 · World 3
- **Loop:** aim catapult/trebuchet, choose ammunition (stone, fire,
  frost, scatter), topple physics castles and their garrisons with
  limited shots; earn stars, unlock siege engines and maps.
- **Worlds/levels:** 4 campaigns (Border Forts, River Castles, Ember
  Citadels, Sky Bastions) × 10 hand-built structures + sandbox builder.
- **Systems:** rigid-body stacking/fracture, materials (wood/stone/ice/
  explosive), wind, trajectory preview earned via upgrades, replay.
- **Economy:** stars→engines/ammo; no shot purchases; 3-star achievable
  without upgrades on campaign path.
- **Tests:** physics determinism, structure stability (no self-collapse
  on load), shot budget solvability, save of sandbox structures.

### 8. Harbor City — City Builder  · Value 4 · Effort 2 · World 5
- **Loop:** zone homes/shops/industry, lay roads/power/water, set taxes,
  watch citizens move in; grow village→town→city, handle fires/floods/
  festivals; mayor avatar walks the streets you built.
- **Worlds/levels:** 3 maps (Harbour Bay, Riverbend, Ember Flats),
  milestone campaign + sandbox; districts link Money Tycoon businesses.
- **Systems:** RCI demand, utilities grid, traffic-lite, services
  (fire/clinic/school), happiness, loans with bail-out rules, disasters.
- **Economy:** tax/service balance audited; price/tax multiplier caps;
  offline growth ≤20% respecting utilities; no death-spiral softlock.
- **Tests:** population/job conservation, utility coverage invariants,
  budget simulation 10k ticks, disaster recovery, save migration.

### 9. Bubble Reef — Bubble Shooter / Marble Popper  · Value 3 · Effort 5 · World 3
- **Loop:** aim/launch coloured bubbles to match-3+ clusters, drop
  hanging groups, rescue reef creatures; angle/bank shots, combos.
- **Worlds/levels:** 5 reef zones × 12 levels, boss currents, daily dive.
- **Systems:** hex-grid physics, special bubbles (bomb, rainbow,
  anchor), move limits, star goals, booster shells earned in play.
- **Economy:** pearls earned; boosters never required to pass.
- **Tests:** cluster/drop correctness, aim trajectory vs physics,
  level solvability solver, colour-queue fairness.

### 10. Word & Logic Parlour — Daily Brain Suite  · Value 3 · Effort 5 · World 3
- **Loop:** one parlour, many tables: word ladder/anagrams, sudoku,
  mahjong solitaire, minesweeper, nonograms; daily set feeds Passport
  streaks; difficulty adapts to player.
- **Worlds/levels:** parlour rooms unlock by mastery; 500+ generated
  puzzles with verified unique solutions; weekly championship.
- **Systems:** generators with uniqueness proofs, hint economy earned,
  statistics, accessibility (large text, colour-blind palettes).
- **Economy:** hints earned by solving; no purchasable answers.
- **Tests:** generator uniqueness/solvability, difficulty calibration,
  streak/idempotency of daily rewards.

**Bench (build when a slot frees):** Merge Garden (merge-2 town),
Twin-Stick Arena (wave shooter), Midnight Golf (9-hole club world),
Escape the Observatory (point-and-click), Pet Sanctuary, Trivia Night,
Backgammon/Dominoes tables for Ludo Social Hall, Rhythm Lanterns.

## 4. Make everything better (existing catalogue)

- **Deepen in rotation:** Apex Racing HQ (Foundry/Alpine unlock),
  Ludo Social Hall, Deep Sea flagship, Streetball Last Court,
  Lanternwatch nights 2–12, Chess adaptive coach (weakness detection).
- **World Kit as law:** engines own zero economy constants; every
  one-time reward via ledger tx-id (Grok Audit 02); ACCEPTANCE.md
  numeric table is the contract for every new build above.
- **Feel pass:** G's pool verdict generalised — rotation, sound,
  cinematic camera, haptics where available; presentation is part of
  the build, not finishing touches.
- **Platform:** Passport include-tag pass for all games, shared
  settings/accessibility, catalogue manifest + smoke tests, APK
  rebuild each sprint, repo sync after each major build.
- **Release gate:** Presence, Feel, Progression, Content, Reliability;
  G blind playtest + Xiaomi APK acceptance before "release-ready".

## 5. Council seats per build

Muse product/integration · ChatGPT architecture/design/spec ·
Grok adversarial economy/exploits · DeepSeek invariants/state machines ·
Qwen onboarding/UX/localisation · Kimi narrative/world/NPCs ·
Mistral performance/maintainability/offline budgets. Every build gets
all seats on the same game — no competing redesigns. Code, brainstorms
and test results shared in repo; credentials/cookies/keys never shared.

## 6. Sequencing

Candy Kingdom + Deadfall Homestead + Fishing Harbor (in flight) →
Emberhold (TD) → Apex Racing HQ (deepen) → Moonlight Acres (farm) →
Ludo Social Hall (deepen) → Crownfall Depths (RPG) → Midnight Cards
(quick win between flagships) → Starfall Runner → Deep Sea flagship →
Midnight Diner → Castlefall Siege → Harbor City → Bubble Reef →
Word & Logic Parlour. Re-rank after each G playtest; G's verdict
outranks this document.
