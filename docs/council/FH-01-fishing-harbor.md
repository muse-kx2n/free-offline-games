# Midnight Fishing: Harbor — Build Brief v1

**Owner:** Muse  
**Product direction:** G  
**Design / architecture contribution:** ChatGPT  
**Adversarial economy review:** Grok  
**Proposed implementation target:** existing `midnight-fishing/` game, not a new 23rd game  
**World Kit:** `arcade/worldkit/{persistence,economy,crew,production}.js`

## 0. Decision summary

Turn the existing Midnight Fishing game into a walkable harbor-world while preserving its distinctive fishing simulation. The player should walk a working fishing port, prepare a vessel, launch into existing waters, actively cast/fight/land fish, return with individually tracked catch lots, unload, preserve, sell or process the catch, and reinvest in the harbor and fleet.

**Do not build a generic idle fishing tycoon.** Active fishing remains the core skill activity. Crew and machinery remove repetitive logistics and create new management choices; they do not replace the player's fishing decisions.

**Do not create a duplicate game identity.** Keep the folder `midnight-fishing/`, Passport game ID `midnight-fishing`, and existing URL/entry point. Product display name may become **Midnight Fishing: Harbor**. Do not create a second Passport profile or a 23rd game entry.

## 1. Repository findings and integration constraints

The current `midnight-fishing/index.html` loads `data.js` and `game.js`. `data.js` is a pure, Node-testable data/logic module. It currently defines 31 fish species, six waters (`pond`, `river`, `alpine`, `ocean`, `reef`, `fjord`), five rarity tiers, four gear categories, equipment modules, events, day phases, and the Old Midnight questline. Its exports include fish selection/weight/value, XP, gear stats, reeling tension, fight choreography, tournaments and quest progression.

The existing `game.js` owns a canvas/DOM experience and currently uses `midnight-fishing-save-v1` with direct localStorage reads/writes. It submits Passport results through `ArcadePassport.submitResult` and has a legacy direct-storage fallback. The existing catch handler records collection, XP, quest and tournament results and calculates a fish value.

**Preserve:**
- `MidnightFishingData` as the canonical species, rarity, water, gear, reeling and tournament data.
- The current tension model and fishing fight behavior. Do not replace it with a generic click meter.
- Existing collection records, angler XP, gear tiers, module ownership, event ownership, medals and Old Midnight story progress.
- The original `midnight-fishing-save-v1` key unchanged and readable for migration.

**Change:**
- Catches become physical, uniquely identified cargo lots. Catching a fish grants fishing XP/collection/quest progress, but does not immediately credit Harbor sale currency. Currency is credited once when the fish lot is sold or a contract is fulfilled.
- Harbor balances and transactions use `WorldKitEconomy`.
- Harbor saves use `WorldKitPersistence.createStore` (envelope + atomic tmp/readback/backup/recovery). Never silently reset on corrupt/newer saves.
- Worker roles and claims use `WorldKitCrew`.
- Machine recipes and production buffers use `WorldKitProduction` where discrete recipes make sense. Individual fish lots retain species/weight/quality metadata in the Harbor lot stores.

## 2. Player fantasy and world layout

**Fantasy:** become the keeper of a once-famous northern fishing harbor. The old port is nearly abandoned; Old Bram remembers a fleet that vanished during a storm and a legendary fish called Old Midnight. The player restores the harbor, learns the waters, builds a small fleet, earns trust from buyers and discovers what happened to the lost fleet.

**Visual format:** 2D/2.5D walkable top-down harbor using the existing canvas-first, offline-friendly rendering approach. Use layered parallax water, wet timber, ropes, buoys, sodium lamps, moonlit reflections, boat silhouettes, rain/fog and warm interiors. Avoid a static management dashboard as the main screen.

### Initial walkable district: Old Moon Harbor

1. **Pier 3 / player berth** — starting point, moored loaner dinghy, cargo hold interaction.
2. **Bait & Tackle** — buy bait, rods, line, lures and sonar; owned by Marina.
3. **Fish Market** — weigh fish, view daily demand, sell lots and accept supply orders; staffed by Bram's niece Rosa.
4. **Icehouse** — cold storage and ice production; freshness decay is slowed while fish are stored here.
5. **Boat Yard** — repair, refuel, upgrade hull/engine/hold and buy vessels.
6. **Processing Shed** — fillet and smoke batches with explicit recipes, operating costs and capacity.
7. **Harbor Office** — permits, chart table, contracts, weather forecast, launch/return clearance.
8. **Old Bram's Shack** — story, training, fishing journal and legendary quest chain.
9. **Research Pier** — later unlock for surveys, tagging and conservation missions.

All stations must be physically reachable and interactable. Menus open from diegetic locations (market counter, boat board, shop, contract board); pause/settings/accessibility remain globally available.

## 3. Core loop

1. Walk the harbor and inspect the contract board, weather, fish demand and boat readiness.
2. Prepare the boat: select gear, bait, fuel, ice, optional net/trap and crew.
3. Walk aboard and launch. Boat handling is a controllable travel segment, not an instant lake-selection menu.
4. Reach a permitted fishing ground. Use the existing cast, bite, hook, tension, fish behavior and landing systems.
5. Each catch becomes a unique lot (`tripId:catchSequence`) with species, weight in integer grams, quality, base value, freshness, zone and simulation timestamp.
6. Cargo capacity is real. Decide when to return; an over-capacity hold cannot accept another catch.
7. Dock and unload atomically into icehouse, market or processing storage. No catch may exist in both stores after a committed transfer.
8. Choose raw sale, cold storage, processing or a contract. Contract/processing payouts are not allowed to stack uncapped multipliers.
9. Pay wages, fuel, repairs and machine opex. Hire/upgrade only when throughput and demand justify it.
10. Unlock new boats, waters, buildings, buyers, story chapters and expeditions.

### Design law

The fishing skill loop remains player-led. Crew can bait, manage lines, haul gear, unload, preserve and deliver. Automated charter fishing may be a late-game option but cannot generate unconstrained offline income or bypass active skill checks in the campaign.

## 4. Initial world and progression

### Waters (reuse existing IDs and species mapping)

| Water ID | Display | Access | Gameplay identity |
|---|---|---|---|
| `pond` | Moonlit Pond | Start | Sheltered, forgiving, starter species |
| `river` | Riverbend | Angler level 3 + river permit | Current, trout runs, heavier fish |
| `alpine` | Alpine Lake | Level 6 + cold-weather kit | Cold-water species, weather exposure |
| `ocean` | Midnight Ocean | Level 10 + seaworthy boat | Big fish, open-water weather and Old Midnight |
| `reef` | Lantern Reef | Earned harbor expansion | Surveying, reef species, fragile habitat |
| `fjord` | Aurora Fjord | Earned polar expansion | Cold giants, ice/fog and advanced boats |

These are the six existing lake IDs; the Harbor chart maps the physical boat routes to them. Do not rename species/lake IDs without a migration.

### Three progression tracks

- **Angler level:** uses existing XP curve and unlocks fishing skill/gear/waters.
- **Harbor reputation:** earned from completed orders, safe returns, repairs, rescue and customer trust; unlocks buyers, permits and buildings.
- **Fleet rating:** based on vessel class, seaworthiness, equipment and maintenance; unlocks farther routes and larger cargo limits.

Currency is local Harbor Coins. Passport XP/medals/tokens are awarded through the central Passport interface on bounded milestones; tokens are cosmetic-only and never buy victory.

### Boats (initial balancing values; tune by playtest)

| Vessel | Unlock / cost | Hold | Crew slots | Route access | Role |
|---|---:|---:|---:|---|---|
| Loaner Dinghy | Story start | 12 kg | 1 | Pond | Starter shore/short-trip boat |
| Harbor Skiff | 1,600 coins | 30 kg | 2 | Pond, River | Faster small-vessel trips |
| River Trawler | 6,500 coins | 90 kg | 4 | River, Alpine | Higher capacity, heavier handling |
| Research Cutter | 14,000 coins | 65 kg | 4 | Reef, Fjord | Sonar, tagging, survey equipment |
| Longliner | 22,000 coins | 180 kg | 6 | Ocean, Fjord | Deep-water long trips |

Boats must have distinct handling, acceleration, turn radius, fuel use, hold capacity and weather tolerance. Avoid merely changing a speed multiplier.

## 5. Crew roles and AI

Use `WorldKitCrew.createRoleRegistry(ROLE_DEFS)` and `WorldKitCrew.createClaimTable({ttlMs: 45000})`. Claims must be renewed during long jobs and released on rest, despawn, blocked route or job reassignment.

| Role ID | Hire cost | Wage/min | Capabilities |
|---|---:|---:|---|
| `deckhand` | 280 | 8 | Bait, line handling, net haul, fish transfer |
| `dockhand` | 360 | 7 | Unload, crate, ice transfer, market delivery |
| `market-clerk` | 420 | 6 | Weigh, sell, fulfil contract |
| `icehouse-operator` | 620 | 9 | Make ice, preserve fish, operate machine |
| `mechanic` | 850 | 10 | Repair boat, service engine, maintain machine |
| `skipper` | 1,200 | 12 | Navigate, command crew, pilot vessel |

These are opening economy values, not promises of final profit. Apply the World Kit new-hire efficiency ramp and verify payback at early/mid/late progression. Hiring must not be an automatic always-profitable click.

### Worker state machine

`IDLE → SEEK_JOB → CLAIM_JOB → WALK_TO_STATION → PREPARE → EXECUTE → TRANSFER_CARGO → RETURN → UNLOAD → IDLE`

Failure branches: `BLOCKED → RECOVER_PATH → RETRY`; `CLAIM_EXPIRED → RELEASE → SEEK_JOB`; `TREASURY_EMPTY → RESTING → FUNDS_AVAILABLE → RESUMED`; `NO_INPUT/NO_CAPACITY → WAIT_WITH_VISIBLE_REASON`.

Acceptance: 5 workers for 15 active minutes with no stuck/duplicate jobs, no orphan claims, and all cargo accounted for. Workers must not teleport fish or boats.

## 6. Fish lots, freshness and transactions

Store all cargo mass as **integer grams**. A 2.37 kg fish is 2,370 grams. Floating-point kilograms are display-only.

A lot record:

```js
{
  id: "trip-<uniqueTripId>:catch-<sequence>",
  itemId: "fish:<speciesId>",
  speciesId: "river-salmon",
  weightGrams: 2370,
  baseValue: 84,
  freshness: 1.0,
  shelfLifeSec: 1800,
  perishable: true,
  quality: "perfect",
  zoneId: "river",
  caughtAtSimSec: 125.4,
  processed: false,
  metadata: { rarity: "rare" }
}
```

- Lot IDs are unique and stable through every transfer.
- `boatHold → icehouse/market` is an atomic batch transfer. Validate destination capacity and all IDs before mutation.
- Boat hold capacities and cold-store capacities are integer grams.
- Freshness advances only with active simulation time in v1. Closing the app does not spoil fish while offline. Ice reduces active freshness decay.
- Spoiled fish retain a low-value bait/compost path; they never vanish silently.
- Sale requires a unique transaction ID such as `sale:<tripId>:<batchNo>` and posts through `WorldKitEconomy.earn(amount, "fish-sale", txId)`.
- Save ledger + cargo + transaction claims in the same World Kit save snapshot. If commit fails, restore the prior in-memory state; do not show sale success.
- Do not grant sale coins in the catch handler. The catch handler updates catch XP, journal, quest progress and trophy records only.

### Processing / economy laws

Council Economy Standard v1 applies:

- Combined price surface ≤ 8x after all gear, market, event, contract and reputation modifiers.
- Processed net value / raw-sale net value for the same fish batch ≤ 1.8x, including wages, processing opex, packaging, ice and delivery.
- Use `WorldKitEconomy.combineMultipliers()` and `chainRatioGuard()`; never invent independent uncapped multipliers.
- Two viable strategies must remain: fast raw sales and higher-investment processed/contract sales.
- Contracts cannot pay for the same cargo more than once. Delivery consumes the exact lot IDs in a single committed transaction.

Suggested first processing recipes (per 5 kg input; tune after economic simulation):

| Recipe | Output | Yield | Initial cycle | Costs |
|---|---|---:|---:|---|
| Clean & ice | Chilled fish crate | 4.8 kg | 20 sec | 3 coins + ice |
| Fillet | Fillet pack | 3.1 kg | 35 sec | 8 coins |
| Smoke | Smoked pack | 2.8 kg | 55 sec | 12 coins + wood chips |

The selling value must be calculated from the same input batch and clamped so **net** processed return never exceeds 1.8x raw net return. These recipe yields are physical loss factors; they are not price multipliers.

## 7. Contracts

Start with three order types:

1. **Supply order:** deliver a quantity of a species or category to a buyer.
2. **Quality order:** deliver minimum freshness/weight/rarity.
3. **Survey charter:** visit a zone, record species/conditions and return safely; reward is for verified data, not duplicate fish sale.

A contract must contain `id`, buyer, target item/species, quantityGrams, quality constraints, expiry in simulation time, reward, delivered lot IDs, status and unique completion transaction ID. Contracts reserve no fish until delivery; delivery is all-or-nothing unless the UI explicitly describes partial delivery. A failed/expired order never deletes cargo.

Initial orders for balancing:
- 4 kg common mixed pond fish: 110 coins.
- 6 kg Riverbend trout/salmon mix: 280 coins.
- 2 kg fresh rare+ fish: 360 coins.

Do not apply another whole-order bonus multiplier on top of species pricing. Compare contract net payout with raw-sale baseline and enforce the processed/raw cap where contract processing is involved.

## 8. Facilities and harbor tiers

| Facility | Tier 1 | Tier 2 | Tier 3 |
|---|---|---|---|
| Pier | 1 boat, 12 kg loaner berth | 2 berths + fuel point | Trawler berth + repair crane |
| Market | Local fish stall | Restaurant buyers | Regional auction/export buyers |
| Icehouse | 40 kg cold capacity | 120 kg + ice maker | 300 kg cold room + operator |
| Processing | Cleaning bench | Fillet shed | Smokehouse + packaged goods |
| Boat Yard | Patch/repair | Engine/hold upgrades | Hull refit + advanced vessels |
| Research Pier | Species board | Sonar/tags | Conservation and rare migration data |

Each facility is built physically with visible construction progress, footprints, entrances, worker stations and input/output access. Machines stop visibly when input, output capacity, funds or staff is insufficient.

## 9. Twelve-mission campaign

The existing seven-step Old Midnight quest progression remains recognized and is incorporated, not erased.

1. **Pier 3 Again** — meet Bram; clear debris and repair the starter berth.
2. **Three for the Market** — land three pond fish using the original casting/reeling mechanics.
3. **Cold Before Dawn** — buy/build the first icebox and store a catch lot.
4. **First Weigh-In** — unload and sell fish through Rosa; explain raw vs chilled value.
5. **Hands on Deck** — hire a deckhand and complete a visible assisted task.
6. **River Permit** — repair the skiff, navigate to Riverbend and return safely.
7. **A Fair Order** — fulfil a species/weight supply contract once; prove cargo cannot be double-sold.
8. **The Cold Chain** — expand icehouse capacity and keep a 10 kg batch fresh through a trip.
9. **A Better Cut** — build the fillet shed; show the player the raw-net vs processed-net comparison.
10. **Lantern in the Storm** — respond to a distress flare, navigate poor weather and rescue a stranded boat/crew.
11. **The Reef That Breathes** — unlock Lantern Reef; complete a survey and demonstrate fish-stock stewardship.
12. **Old Midnight** — unlock the deep-water expedition; land the legendary fish and reveal the truth behind the lost fleet.

Each mission has an in-world NPC, objective ring/waypoint, optional challenge, reward, completion record and a clear next action. Story dialogue should be skippable and readable on mobile.

## 10. Modes and player-facing systems

- **Story / Harbor Restoration:** 12 missions, persistent world changes.
- **Free Fishing:** choose any unlocked water and fish without campaign pressure.
- **Charters & Contracts:** timed or quality delivery and survey work.
- **Tournaments:** preserve existing tournament logic; show standings physically at the harbor board and tournament pier.
- **Training:** casting, hook timing, tension, drag, boat handling, weather and safe docking.
- **Collection / Journal:** retain existing 31 species collection, personal records, habitat notes and trophies.
- **Earned Shop:** rods, reels, lures, hull paint, deck fittings, outfits, room/harbor decorations and boat cosmetics; no real-money currency, no pay-to-win.
- **Settings:** sound/music sliders, vibration, camera/zoom, control layout, reduced motion, high contrast prompts, text size, left-handed controls and pause behavior.

## 11. Visual, sound and feel direction

Visual language: cinematic northern harbor at dusk/night; warm amber work lights against deep blue water; wet planks, metal fittings, rope fibres, glass condensation, painted hull wear, spray, fog and rain. Keep silhouettes and interaction markers readable.

Must-have audio layers:
- Water slap against pilings, waves under the dock, buoy bells, gulls and distant foghorn.
- Footsteps that change between timber, metal deck, gravel and indoor floors.
- Rope tension, cleats, hatch/door latch, winch and deck equipment.
- Engine start, idle, throttle, propeller/water wash and hull creak.
- Cast, line hiss, bobber splash, bite, drag click, reel ratchet, line strain and fish landing.
- Ice machine, cold-room fan, scale/receipt, market crowd and crate handling.
- Weather transitions and interior/exterior reverb changes.

Feedback: controller/touch haptics for bite, hook, line danger and landing; camera shake only on strong boat/wave/fish events and with a reduced-motion option.

## 12. Save, migration and Passport

Use a new key, e.g. `midnight-fishing-harbor-save`, with `WorldKitPersistence.createStore({ key, version: 1, validate })`. The legacy `midnight-fishing-save-v1` remains untouched.

On first launch:
1. Try the new Harbor World Kit save and backup recovery.
2. If absent, read and normalize the legacy `midnight-fishing-save-v1` using `MidnightFishingData.normalizeSave()`.
3. Import legacy coins into the Harbor ledger balance; preserve XP, gear, modules/events, collection, medals and quest stage.
4. Do **not** turn old collection records into saleable physical inventory. They are historical catches, not crates sitting in the hold.
5. Give the player the loaner dinghy and restored starter pier. Preserve unlocked waters only when valid under the existing level rules.
6. Commit the new Harbor save successfully before showing migration success. Never delete or overwrite the old key.

The Harbor save contains: legacy angler progression, harbor reputation, fleet, buildings, crew, roles, wages, claims, boat state, cargo lots, cold-store lots, product lots, contracts, mission states, transaction ledger, idempotency IDs, freshness simulation clock, settings and Passport submission claims.

Passport game ID remains `midnight-fishing`. Use the shared `ArcadePassport.submitResult()` path only. Never also apply a direct Passport fallback after a successful central submission.

## 13. Browser/APK performance and offline rules

- Keep the existing zero-external-assets goal; bundle all art/audio.
- Target DPR cap 1.5 on mobile; use camera culling and pooled particles.
- Render world at a stable fixed update step; no per-frame DOM rebuilding.
- Touch joystick + contextual interact; large targets and one-handed option.
- No offline fishing catches or offline contract completion in v1. Offline fish freshness pauses. If later offline harbor operations are introduced, use the Council's ≤20% active-baseline target and ≤25% absolute ceiling, with a two-hour cap and claim-before-credit idempotency.
- APK must run without network after installation; test clean install and upgrade from v1.5.

## 14. Build sequence and acceptance gates

### Slice A — Walkable harbor proof
- Walkable Pier 3 with market, bait shop, icehouse, boat yard and Bram's shack.
- Responsive avatar, camera, interactions, mobile controls, pause/settings.
- Load/save migration from the existing legacy save.

### Slice B — Fishing/cargo loop
- Board loaner dinghy, travel to pond, use original cast/reel/land logic.
- Catches create unique lots with exact integer grams.
- Return and transfer catches atomically to cold store/market.
- Sell once through the ledger; no money before sale.

### Slice C — Crew and cold chain
- Deckhand + dockhand, claim TTL, visible job states and wages.
- Cold room freshness reduction, one processing recipe, machine stall labels.
- Treasury-empty recovery in one action.

### Slice D — Campaign/commercial content
- 12 missions; three contract types; three boat classes; six waters mapped.
- Tournaments, training, journal, earned cosmetics and venue upgrades.

### Required tests
1. Existing fish-data tests still pass; the legacy reeling model has no behavior regression.
2. Legacy save imports exactly once; the old key is byte-for-byte unchanged.
3. Catch -> boat hold -> icehouse -> market conserves every gram.
4. Duplicate catch ID rejected across all stores.
5. Full destination causes a no-op atomic transfer.
6. Force-close/reload after unload restores a lot in exactly one store.
7. Force-close/reload during sale produces either old state or fully committed new state, never both paid and still in inventory.
8. Replayed sale transaction ID pays zero additional coins.
9. Processing value net of costs ≤1.8x raw-sale net for the same batch.
10. Combined price surfaces ≤8x, including gear/event/contract/reputation.
11. Five-worker 15-minute soak has no orphan claims, duplicate jobs or missing fish.
12. Treasury-empty rest recovers in one player action after one valid bailout sale.
13. Freshness advances only with active simulation time and is slowed by cold storage.
14. Expired contract never consumes cargo.
15. Fish supply pressure/regrowth cannot permanently exhaust a water and cannot create infinite passive fish.
16. Passport result submitted once per reward event.
17. Clean APK offline launch, touch controls, 30-minute soak and save persistence on G's Xiaomi.

### Release gates
- Engineering tests pass.
- Grok: independent economy/transaction exploit review.
- DeepSeek: property/fuzz tests for lot conservation and processing.
- Qwen: mobile controls/accessibility/device review.
- Kimi: campaign continuity and dialogue review.
- Mistral: offline/performance/save/storage review.
- G: blind playtest and final product acceptance.

## 15. Suggested script loading

Keep the fish data library and include World Kit before the new Harbor core. The new Harbor world owns the main harbor canvas; do not run the legacy monolithic `game.js` as a second concurrent canvas/game loop. Extract the fishing session controller from `game.js` into a small `FishingSession` adapter that calls the existing `MidnightFishingData` pure functions and preserves the original fight state transitions.

```html
<script src="../arcade/worldkit/persistence.js"></script>
<script src="../arcade/worldkit/economy.js"></script>
<script src="../arcade/worldkit/crew.js"></script>
<script src="../arcade/worldkit/production.js"></script>
<script src="data.js"></script>
<script src="fishing-harbor-core.js"></script>
<script src="fishing-session.js"></script>
<script src="harbor-world.js"></script>
```

Use relative paths verified from the deployed static-root structure. `harbor-world.js` owns movement, interactions, boat travel, world rendering, HUD and scene transitions. `fishing-session.js` owns only the inherited fishing action/fight scene and returns a catch result to the Harbor transaction layer.

## 16. Handoff files

- `fishing-harbor-core.js`: proposed additive Harbor cargo/economy module.
- `fishing-harbor-core.test.js`: Node tests for the module's core invariants.
- This document: world, progression, economy, migration, story, modes, art, acceptance and builder sequence.

This is a proposed contribution for Muse to integrate and review; it has not been committed to the public repository.
