# Midnight Arcade — World-First Production Standard v2

**Prepared for:** Muse, G, and builder subagents  
**Date:** 1 January 2027  
**Purpose:** Replace menu-first prototypes with embodied, walkable, persistent game worlds while preserving the identity and rules of each genre.  
**Priority vertical slice:** Timber Empire (in development), then retrofit one existing game as the shared-world reference implementation.

---

## 0. Council verdict

G is right: the previous production direction was too menu-centric. A polished menu wrapped around a shallow loop is not the intended quality bar. The arcade should feel like a collection of places the player inhabits, not a launcher containing unrelated minigames.

The new standard is **world-first, systems-rich, player-directed progression**:

1. The player controls an avatar in a persistent, explorable space.
2. The core action happens in the world: harvest, inspect, drive, fish, investigate, trade, aim, build, repair, compete, or explore.
3. The player returns to a physical hub/base/venue to unload, sell, craft, research, prepare, upgrade, recruit, or choose the next objective.
4. NPCs/crew/workers are visible and have understandable jobs, schedules, and useful AI.
5. Upgrades physically change the world: buildings appear, machines run, paths/roads/belts connect, lights turn on, rooms open, ships/vehicles change, and new zones become reachable.
6. Automation removes repetitive labour but does not remove the player's interesting decisions.
7. Menus are overlays and management surfaces—not substitutes for the world.

**Important genre safeguard:** do not force a factory onto chess, pool, or Ludo. All games should adopt the *embodied world standard*, but worker automation should be used only where it strengthens the fantasy. A chess academy can have coaches, students, a tournament hall, and a walkable clubhouse; it does not need a lumber mill. A pool hall can have staff, leagues, rival rooms, and a growing venue; it does not need idle production belts.

The transformation should be ambitious, but not a blind rewrite. Preserve working rules engines, physics, campaign content, and saves. Wrap them in richer worlds and deepen the gameplay systems around them.

## 1. Quality contract: what every game must contain

### 1.1 Mandatory world features

| Feature | Minimum release requirement |
|---|---|
| Player avatar | Visible controllable avatar or vehicle/ship/character appropriate to the genre; responsive movement and interaction. |
| Persistent location | A meaningful hub and at least one playable destination; world state survives save/reload. |
| Spatial interaction | At least 5 meaningful interactables (stations, NPCs, machines, boards, doors, objects, vehicles, etc.). |
| In-world guidance | Objective marker, contextual prompt, journal/task board, and readable feedback. |
| Progression | At least 3 meaningful upgrades that change capability or available choices, not only a number. |
| NPC/crew layer | At least 2 named or role-based NPCs, opponents, helpers, customers, or workers. Their purpose must be visible. |
| Physical change | At least 3 upgrades visibly alter the hub, route, equipment, or environment. |
| Quick access | “Continue”, “Play now”, and fast travel/teleport shortcuts prevent the world hub becoming a chore. |
| Full game flow | Boot → continue/new game → tutorial → gameplay → results/progression → save → replay. |
| Accessibility | Rebindable controls where practical, sensitivity options, readable UI, subtitles, reduced camera motion, high-contrast interaction cues. |
| Offline | Core loop, save/load, and bundled assets work with the network disabled, where offline is promised. |

### 1.2 Conditional systems

Use these according to the game fantasy:

- **Workers and automation:** management, gathering, production, logistics, research, service, or transport games.
- **Crew and specialists:** racing, railway, fishing, space, exploration, and investigation games.
- **Rivals/opponents/students/customers:** chess, pool, Ludo, market, and competitive games.
- **Base building:** nearly every game, but the “base” can be a clubhouse, boathouse, garage, station, laboratory, archive, observatory, ship, caravan camp, or investigation office.
- **Production chains:** only when processing or logistics is part of the fantasy.

### 1.3 Menu policy

Keep title screens, settings, accessibility, save management, codex, map, inventory, and deep management as menus/panels. Put the *main activity* in the world. A management panel should answer “what is happening?”; the world should let the player see and change it.

Every hub should have a visible quick-play board or interaction that launches the central activity without requiring the player to walk across the whole map every time. Fast travel is a convenience, not the primary presentation.

---

## 2. Timber Empire — product definition

### 2.1 Core fantasy

Start as one person with a basic axe and a small patch of woodland. Harvest timber, carry it physically, return to a modest roadside yard, sell or process it, reinvest, recruit a crew, and transform the yard into a regional timber business. The player should always see the chain from living forest → felled timber → stacked logs → boards → finished products → customer orders → larger industrial site.

**Genre:** third-person/isometric resource-gathering and tycoon simulation.  
**Camera:** 3/4 follow camera with orbit option; camera must not hide nearby trees, workers, prompts, or machine outputs.  
**World presentation:** 3D or convincing 2.5D with tactile materials, readable silhouettes, real shadows, seasonal/weather variation, and warm industrial lighting.  
**Platform:** browser first; mobile touch controls; same world/data must run in the offline APK.

### 2.2 The 60-second player loop

1. Choose a task or order at the yard board.
2. Walk/drive to a timber stand.
3. Select a tree and chop it with a readable, responsive action.
4. Logs visibly appear and enter the backpack/cart.
5. Capacity warning signals a useful return point; the player can decide whether to finish one more tree.
6. Return to the yard; unload at the weighbridge or log deck.
7. Sell raw logs for immediate cash, or feed the sawmill for greater value and a time/throughput trade-off.
8. Use earnings to upgrade tools/capacity, build a machine, hire a worker, fulfil an order, or unlock land.
9. See the world visibly improve.

**Design rule:** the first 60 seconds must be understandable without reading a long tutorial. The first 5 minutes should deliver one full harvest → sell → purchase loop. The first 15 minutes should introduce processing and one helper. A new meaningful decision should appear every 3–5 minutes during the opening session.

### 2.3 Starter-world dimensions and pacing targets

| Item | Target |
|---|---:|
| Starter yard | Approx. 50 m × 50 m playable footprint |
| First timber stand from yard | 8–15 seconds walking each way |
| Starter backpack | 20 log units |
| Starter pine tree | 4 log units; about 3–4 seconds to chop with starting axe |
| Initial trees in visible starter stand | 25–35, with regrowth/replant loop |
| First full backpack | 5 starter pines |
| First raw sale | About $200 |
| First build | Portable sawmill, available after first sale |
| First helper | Target within 8–12 minutes, not immediately |
| First new land permit | Target within 20–30 minutes |
| First finished-product order | Target within 25–35 minutes |

Travel time is intentional but must not become dead time. Give the player small discoveries, shortcuts, useful pickups, route upgrades, or scenic variation along common routes.

---

## 3. Timber Empire economy — first-pass balance sheet

These are starting tuning values for the vertical slice, not sacred constants. Put them in data files and expose them to the balance tool. Do not hardcode prices into interaction scripts.

### 3.1 Resources and raw values

| Resource | Tree tier | Logs per tree | Raw log sell price | Unlock |
|---|---:|---:|---:|---|
| Pine | 1 | 4 | $10 | Starter |
| Birch | 2 | 4 | $14 | Grove permit 2 |
| Oak | 3 | 4 | $18 | Woodland permit 3 |
| Cedar | 4 | 5 | $22 | Ridge permit 4 |
| Redwood | 5 | 5 | $28 | Highland permit 5 |

Keep units consistent: `log_unit`, `board_unit`, `dried_plank_unit`, `beam_unit`, and `product_unit`. A backpack capacity of 20 means 20 log units, not 20 individual trees. Processed products use their own inventory slots and stack sizes.

### 3.2 Starting tools and carrying

| Upgrade | Cost | Effect |
|---|---:|---|
| Starting hand axe | Free | 1.0 chop power; starter pine takes approx. 3.5 seconds |
| Steel axe | $120 | 1.3 chop power; about 23% less chop time |
| Forestry axe | $450 | 1.7 chop power; unlocks faster hardwood harvesting |
| Backpack II | $180 | 20 → 32 log units |
| Backpack III | $450 | 32 → 48 log units |
| Backpack IV | $1,200 | 48 → 72 log units |
| Hand cart | $450 | +40 log units; slower turning, faster bulk delivery on paths |
| Small utility truck | $4,500 | 120-unit capacity; requires road access and fuel budget |

Tool upgrades should feel different in animation, sound, impact, and capability. Do not simply change a hidden multiplier while leaving the avatar holding the same asset.

### 3.3 Processing recipes

| Machine | Input | Output | Cycle | Operating cost | Purpose |
|---|---|---|---:|---:|---|
| Portable sawmill | 1 log | 2 boards | 6 s | $2 | First value-add |
| Kiln/planer | 4 boards | 4 dried planks | 14 s | $8 | Higher-grade lumber |
| Beam cutter | 6 dried planks | 4 beams | 12 s | $12 | Construction contracts |
| Joinery shop | 8 dried planks | 2 chairs | 24 s | $18 | Furniture orders |
| Furniture workshop | 12 dried planks | 1 table | 32 s | $25 | Premium products |
| Panel press | 8 boards + 2 resin | 2 panels | 24 s | $20 | Engineered wood branch |

### 3.4 Product prices and margin logic

| Product | Target market value |
|---|---:|
| Pine log | $10 each |
| Board | $9 each |
| Dried plank | $15 each |
| Beam | $30 each |
| Chair | $85 each |
| Table | $250 each |
| Panel | $65 each |

Illustrative chain economics, excluding one-time building cost:

- Raw route: 1 pine log sold = $10.
- Sawmill route: 1 log → 2 boards = $18 gross − $2 operating cost = $16 net, before labour; +$6 versus raw sale.
- Kiln route: 4 boards could sell for $36. Process into 4 dried planks = $60 gross − $8 operating cost = $52 net; +$16 versus selling boards.
- Furniture route: 8 dried planks could sell for $120. Process into 2 chairs = $170 gross − $18 operating cost = $152 net; +$32 versus selling planks.

The player is rewarded for processing, but machines have cycle times, input constraints, storage constraints, build costs, and staffing/maintenance decisions. A machine that is blocked by a full output buffer must stop; it must not create infinite invisible inventory.

### 3.5 Early build and hire costs

| Purchase | Cost | Unlock/benefit |
|---|---:|---|
| Portable sawmill | $180 | First processing machine |
| Log deck/storage rack | $300 | 80 log units |
| Worker cabin | $1,100 | Unlocks worker recruitment |
| First lumberjack | $350 hire | Harvest role, 2.5 logs/min target |
| First hauler | $600 hire | Moves up to 12 logs per trip |
| Small yard expansion | $1,500 | More machine/storage footprint |
| Birch grove permit | $2,500 | Zone 2 + birch |
| Kiln/planer | $4,000 | Dried planks |
| Joinery shop | $12,000 | Chairs and furniture orders |
| Beam cutter | $18,000 | Construction contracts |
| Rail loading depot | $45,000 | Bulk freight orders |
| Engineered panel factory | $70,000 | Panel production branch |

### 3.6 Worker wages and anti-inflation

| Worker role | Hire cost | Wage | Starter capability |
|---|---:|---:|---|
| Lumberjack | $350 | $4/min | 2.5 logs/min in assigned stand |
| Hauler | $600 | $5/min | 12 logs/trip from assigned storage/stand |
| Machine operator | $850 | $7/min | +20% machine throughput, within safe cap |
| Foreman | $2,000 | $12/min | +10% task efficiency for a small assigned team |
| Mechanic | $1,800 | $10/min | Reduces breakdown/maintenance delay; does not eliminate it |
| Logistics supervisor | $4,000 | $18/min | Coordinates one additional route/yard zone |

**Economy guardrails:**

- Early worker output should produce roughly $20–$35 gross value/minute before processing; early wage + operating costs should consume a meaningful but not punitive portion.
- One worker must not outperform an active player with the best available tool in the same zone.
- Worker output is bounded by tree availability, storage capacity, machine input/output capacity, and assigned shift budget.
- No infinite storage, instant sale, or worker-created resources without a source node.
- No negative cash spiral: if the treasury cannot pay wages, workers pause after a clearly signalled grace period; they do not silently delete assets or create debt.
- The player can pause a worker, change assignments, or dismiss them with a transparent severance/refund rule.
- Do not force frequent manual wage collection. Wages are accounted for in the shift summary and visible on the finance board.
- Offline production, if included, is capped at 2 hours initially, runs at 35% of active efficiency, stops at storage limits, and cannot create debt. Make it opt-in and show the calculation on return.
- Do not award global Arcade Tokens for repeatable wood cutting or machine cycles. Award Passport XP and one-time milestone rewards; global tokens are reserved for first-time achievements and limited daily objectives.

### 3.7 Progression cadence

| Milestone | Target time | Player learns |
|---|---:|---|
| First sale | 2–4 min | Harvest, pack, return, sell |
| First sawmill | 4–7 min | Raw vs processed value |
| Backpack/tool upgrade | 6–10 min | Capacity vs speed trade-off |
| First worker | 8–12 min | Assigning and supervising AI |
| First storage/logistics bottleneck | 12–18 min | Production flow and capacity |
| Birch permit | 20–30 min | New resource/route/land |
| Kiln | 25–40 min | Multi-stage production |
| First customer contract | 25–35 min | Produce to demand rather than only maximize raw sale |
| Joinery | 45–70 min | Finished-goods value chain |
| Freight depot | 90–120 min | Bulk logistics and expansion planning |

The exact clock is a tuning goal; avoid hard progression timers. A focused player may be faster.

---

## 4. Worker AI — implementation requirements

### 4.1 Worker roles

- **Lumberjack:** selects an assigned harvest zone, chooses a valid mature tree, chops it, gathers drops, and deposits at a nearby log pile or assigned handoff point.
- **Hauler:** moves resources between a forest drop zone, storage, and machine input buffers. Does not harvest unless upgraded with that ability.
- **Machine operator:** loads/maintains the assigned machine and provides a modest throughput bonus. The machine itself may auto-run when input/output conditions are satisfied.
- **Foreman:** supervises a defined team/zone; improves job selection and productivity. Avoid opaque global multipliers.
- **Mechanic:** responds to maintenance tasks and keeps machines in their normal operating range.
- **Logistics supervisor:** dispatches haulers between a small number of defined routes.

### 4.2 State machine

Use a deterministic finite-state machine. Workers should never require an LLM or open-ended behavior generation.

```text
REST
  -> SELECT_JOB
  -> PATH_TO_JOB
  -> PERFORM_JOB
  -> COLLECT_OUTPUT
  -> PATH_TO_DROPOFF
  -> DEPOSIT
  -> RETURN_OR_SELECT_JOB

Any state -> PAUSED (player instruction / no funds / night shift disabled)
Any path state -> RECOVER_PATH (blocked or stuck)
Any work state -> WAIT_FOR_INPUT (machine has no materials)
Any deposit state -> WAIT_FOR_CAPACITY (storage full)
```

### 4.3 Job selection priorities

1. Player-pinned task with valid prerequisites.
2. Prevent an active high-value production line from stopping (if assigned to that line).
3. Clear a full output buffer or blocked machine.
4. Deliver an urgent customer order.
5. Harvest/collect in the worker's assigned zone.
6. Return to a safe idle point.

Use a priority queue with a deterministic tie-breaker (`job_id`, then distance). Avoid all workers choosing the same tree or machine simultaneously by reserving targets with an expiry time.

### 4.4 Navigation and recovery

- Use a navmesh or grid/waypoint graph appropriate to the engine. Workers must route around trees, machines, fences, vehicles, and the player.
- Pathfinding update: event-driven when topology changes; do not recompute every frame for every worker.
- Worker decision tick: 4–5 times per second. Movement/rendering remains frame-rate independent.
- If no progress for 6 seconds: attempt local re-path.
- If still stuck at 12 seconds: release target and find a nearby valid task.
- If stuck at 20 seconds: move to the nearest safe recovery marker and raise a small “route blocked” notice.
- Never teleport during normal operation. A rare recovery snap must be visible in debug builds and logged.
- Player collision should be soft: workers yield or step aside rather than trapping the avatar.

### 4.5 Worker attributes and growth

Use simple, legible attributes:

- Skill: increases work speed up to a hard cap (suggested +20% at max).
- Carry: max units carried per trip.
- Reliability: reduces time spent in maintenance/recovery; does not remove failures.
- Specialization: one role-specific perk, not a generic everything bonus.

Workers gain experience by completing relevant jobs. Avoid hunger, toilet, sleep, morale, and random emergency meters in the first release; they add busywork. Shift scheduling can be introduced later as a strategic choice.

### 4.6 Required AI diagnostics

Debug overlay must show worker ID, role, current state, assigned zone, current target, carried load, path result, last-progress time, wage budget, and last failure reason. Provide debug buttons to pause, resume, reassign, teleport-to-recovery (debug only), and spawn test blockers.

---

## 5. Factory, storage, and logistics progression

### 5.1 Factory tiers

| Tier | Facility | New decision | World change |
|---|---|---|---|
| 0 | Roadside log deck + market stall | Sell raw now or save for processing | A small yard with a scale and stackable logs |
| 1 | Portable sawmill | Allocate logs to sale or boards | Saw blade, moving carriage, sawdust, board stacks |
| 2 | Kiln + planer | Prioritize volume or quality/dried stock | Kiln building, smoke/steam, plank racks |
| 3 | Joinery/furniture workshop | Choose chair/table/order mix | Workbenches, fixtures, finished goods, craftsmen |
| 4 | Beam cutter + construction yard | Compete for building contracts | Beam stacks, loading area, order board |
| 5 | Panel press / engineered wood | Split inputs between boards, panels, beams | Industrial press, resin storage, safety markings |
| 6 | Rail loading depot | Bulk freight vs local premium orders | Rail siding, cranes, freight wagons, dispatch office |
| 7 | Regional timber complex | Coordinate multiple chains and land zones | Expanded yard, roads, multiple production buildings, skyline/signage change |

Do not unlock a new tier only by reaching a cash number. Require a mix of money, previous-tier proof, a contract/reputation level, and a physical site/permit. This makes each tier a new chapter rather than a purchase list.

### 5.2 Storage and throughput

Every machine has explicit input and output buffers. Every storage object has a capacity and accepted item types. Show fill levels physically and in an optional management panel.

- Input buffer full: haulers stop delivering; player sees a yellow capacity indicator.
- Input buffer empty: machine waits; no phantom production.
- Output buffer full: machine stops; worker/hauler can clear output.
- Storage full: lumberjack pauses harvest and reports “log deck full”.
- Order requires grade/species: only matching goods count.

Conveyors, carts, forklift routes, and rail wagons should be visible, with throughput limits. Avoid “teleport inventory” as the default. A quick-transfer accessibility setting may exist for low-friction play, but the default presentation should show material moving through the yard.

### 5.3 Base layout and build placement

- Snap grid: 1 m or 2 m placement cells, depending on map scale.
- Buildings need a footprint, entrance/interaction point, road/path access, and utility requirement where applicable.
- Validate collision, slope, and access before spending cash.
- Placement preview is translucent; red = invalid, amber = valid with a warning, green = valid.
- Allow rotate, undo before confirmation, demolish with a disclosed refund rate, and move small facilities.
- Build mode pauses or slows workers to prevent collision/pathfinding chaos.
- Every major building has one exterior identity and at least one useful interaction inside or at its control panel.

---

## 6. Timber Empire quests and chapter plan

### 6.1 Opening quest chain

| Quest | Objective | Reward | Teaches |
|---|---|---|---|
| A Fresh Start | Meet the yard foreman and equip the hand axe | Axe + journal | Controls and context |
| First Load | Harvest 12 pine logs | $50 + Passport XP | Chopping and carrying |
| Weigh In | Sell the first 12+ logs | $50 + one-time 1-token milestone | Delivery and selling |
| Add Value | Build the portable sawmill and process 10 logs | Blueprint + XP | Processing |
| Make It Fit | Upgrade backpack or add a log rack | $100 | Capacity planning |
| Extra Hands | Build cabin and hire one lumberjack | $150 | Worker assignment |
| Keep It Moving | Deliver 20 logs to storage without blocking the yard | Hauler unlock | Logistics |
| A Greener Stand | Replant five saplings | Forest-care badge + XP | Regrowth and resource stewardship |
| First Contract | Deliver 20 boards to the builder | $250 + reputation | Demand and order fulfilment |
| New Ground | Purchase Birch Grove permit | Zone 2 + birch | Expansion |

### 6.2 Chapter progression

- **Chapter 1 — One-Person Yard:** hand tools, raw sales, first sawmill, one worker.
- **Chapter 2 — The Working Grove:** storage, haulers, Birch Grove, kiln, first contracts.
- **Chapter 3 — The Lumber Yard:** multiple workers, joinery, quality grades, customer types.
- **Chapter 4 — The Timber Works:** beams, engineered panels, larger workforce, road/rail logistics.
- **Chapter 5 — Regional Supplier:** rail depot, multiple forest zones, long-term contracts, yard optimization.

Each chapter needs a story beat, a new location or visible world change, at least one new mechanic, three main quests, and optional mastery challenges. Avoid 30 near-identical “cut 100 trees” quests.

### 6.3 Contract types

- Fixed order: deliver a requested quantity of a defined material.
- Quality order: deliver dried or premium-grade stock.
- Rush order: shorter deadline, bonus payout; no failure penalty beyond lost bonus.
- Mixed order: combine beams, boards, and furniture.
- Supply agreement: recurring deliveries with a predictable price floor; capped duration and output.
- Exploration permit: locate a new forest route or clear a blocked access road.

Quests should show required items, current count, remaining count, reward, deadline if any, and whether the task is optional. Never hide a requirement behind an unexplained NPC line.

---

## 7. Shared World Runtime — implementation contract

The first team should audit the existing stack and choose the least disruptive implementation that meets these contracts. The design is engine-neutral. If a 3D runtime is already in use or feasible, use a browser WebGL engine such as Three.js/Babylon with GLB assets; use a lightweight 2.5D/isometric renderer as the performance fallback. Do not migrate all games solely for architectural purity.

### 7.1 Suggested package boundary

```text
packages/
  world-runtime/
    avatar/             # input, movement, locomotion state, interaction reach
    camera/             # follow, orbit, obstruction, camera accessibility
    navigation/         # navmesh/grid, path requests, recovery
    interaction/        # prompts, targeting, interaction dispatch
    world-state/        # entities, zones, time, weather, persistent deltas
    inventory/          # item stacks, capacity, drag/drop, storage
    construction/       # placement, footprint validation, costs, undo
    jobs/               # deterministic queue and worker state machine
    machines/           # buffers, recipes, processing ticks, maintenance
    quest-runtime/      # objectives, conditions, rewards, journal
    save-adapter/       # versioned persistence and migration
  ui-kit/
  passport-bridge/
games/
  timber-empire/
  lanternwatch/
  nightline-express/
  ...
```

### 7.2 Engine/runtime guidelines

- Fixed simulation tick for economy and jobs (e.g., 4 ticks/sec); render at device frame rate.
- Separate authoritative simulation state from visual scene objects. Never use mesh positions as the sole source of truth for inventory or money.
- Data-driven definitions for items, trees, tools, machines, recipes, workers, zones, quests, and contracts.
- Stable IDs for every entity. Save deltas, not the full rendered world.
- Local assets only for offline-critical content. Bundle fonts, audio, shaders, worker/physics WASM, and GLB assets; do not depend on remote runtime downloads.
- Use instancing/LOD for repeated trees, rocks, goods, and distant workers.
- Avoid expensive per-frame raycasts over every object; use spatial indices and interaction layers.
- Use deterministic tick processing for production and job selection so saves and replays are consistent.

### 7.3 Game contract interface (TypeScript sketch)

```ts
export interface WorldGameDefinition {
  id: string;
  version: number;
  displayName: string;
  cameraMode: "third-person" | "isometric" | "first-person" | "vehicle";
  spawn: { zoneId: string; x: number; y: number; z: number };
  zones: ZoneDefinition[];
  itemDefinitions: ItemDefinition[];
  interactables: InteractableDefinition[];
  questIds: string[];
}

export interface WorldSaveV1 {
  schemaVersion: 1;
  gameId: string;
  saveId: string;
  savedAt: number;
  worldSeed: number;
  player: {
    position: [number, number, number];
    unlockedZones: string[];
    inventory: ItemStack[];
    cash: number;
    upgradeIds: string[];
  };
  buildings: BuildingSave[];
  workers: WorkerSave[];
  machines: MachineSave[];
  questState: Record<string, QuestProgress>;
  worldDeltas: WorldDelta[];
  stats: Record<string, number>;
}

export interface ItemStack {
  itemId: string;
  quantity: number;
  quality?: "standard" | "fine" | "premium";
}

export interface RecipeDefinition {
  id: string;
  inputs: Array<{ itemId: string; quantity: number }>;
  outputs: Array<{ itemId: string; quantity: number }>;
  durationSeconds: number;
  operatingCost: number;
  requiredMachineTier: number;
}

export interface WorkerSave {
  id: string;
  roleId: string;
  level: number;
  assignedZoneId?: string;
  assignedBuildingId?: string;
  state: string;
  carriedItems: ItemStack[];
  paused: boolean;
}
```

### 7.4 Content-data examples

```json
{
  "treeId": "pine_starter_01",
  "species": "pine",
  "zoneId": "starter_grove",
  "chopHealth": 4,
  "logsDropped": 4,
  "respawnSeconds": 150,
  "minToolPower": 1,
  "qualityWeights": { "standard": 0.92, "fine": 0.08, "premium": 0.0 }
}
```

```json
{
  "id": "sawmill_pine_boards",
  "inputs": [{ "itemId": "pine_log", "quantity": 1 }],
  "outputs": [{ "itemId": "pine_board", "quantity": 2 }],
  "durationSeconds": 6,
  "operatingCost": 2,
  "requiredMachineTier": 1
}
```

```json
{
  "id": "first_contract_boards",
  "title": "A Builder's First Order",
  "objectives": [
    { "type": "deliver_item", "itemId": "pine_board", "quantity": 20, "targetId": "builder_depot" }
  ],
  "rewards": { "cash": 250, "passportXp": 80, "globalTokens": 0 },
  "repeatable": false
}
```

### 7.5 Event model

Use typed events, not arbitrary string payloads:

```ts
type WorldEvent =
  | { type: "item.harvested"; sourceId: string; itemId: string; quantity: number }
  | { type: "inventory.sold"; itemId: string; quantity: number; revenue: number }
  | { type: "machine.cycle_completed"; machineId: string; recipeId: string; output: ItemStack[] }
  | { type: "worker.job_completed"; workerId: string; jobId: string }
  | { type: "building.constructed"; buildingId: string; buildingType: string }
  | { type: "quest.completed"; questId: string; completionId: string };
```

All rewards use unique `completionId`/event IDs and an idempotent reward ledger. Retrying a save or replaying a queued event must never award money or Passport XP twice.

### 7.6 Save and migration rules

- Autosave at stable checkpoints and at least every 60 seconds during active play.
- Save on pause, scene exit, app background, and explicit quit when possible.
- Write to a temporary record, validate, then atomically replace the last good save.
- Keep at least one backup slot and show recovery choices on corruption.
- Migrations must be pure functions with fixture tests.
- Keep global Passport profile separate from game-local save data; game-local cash never converts to global tokens.

---

## 8. Whole-arcade retrofit plan

**Shared standard:** every game gains a walkable or embodied hub, physical points of interaction, visible progression, useful NPCs/crew, a quest/objective board, in-world shops/services, and a quick-play shortcut. The amount of automation depends on genre.

| Game | World / hub | Player's embodied loop | Crew / automation that fits | What not to force |
|---|---|---|---|---|
| Apex Drift: Afterlight Rally | Driver's garage, paddock, workshop, tracks, service areas | Walk garage → inspect/build car → tune → enter practice/qualifying/race → return for repairs and rewards | Mechanics, tire crew, engineer, sponsor rep; automated repairs and parts logistics | Do not let idle crew replace driving skill or race execution |
| Midnight Chess | Walkable chess academy, library, lesson rooms, club, tournament hall | Meet coach → study position at a physical board → solve puzzle → play opponent → review game | Coaches with specialties, students/rivals, tournament director, archivist who unlocks study collections | No factory/harvest economy; chess legality and engine quality remain central |
| Motherlode Mine | Mine camp, shafts, tunnels, ore yard, refinery | Descend → mine veins → fill cart/backpack → return → sort/smelt/sell → extend shafts | Miners, drillers, cart haulers, geologists, smelter operators; lifts, conveyors, ore sorting | No invisible ore generation; veins have location, quality and depletion/regrowth rules |
| Midnight Fishing | Working dock, boatyard, shoreline, islands, market | Choose gear → travel/launch boat → fish → store catch → return → grade/sell/process | Deckhands, boat mechanic, icehouse worker, fish-farm staff, guide; net sorting/cold chain | Do not automate away the fishing skill; avoid infinite fish stock |
| Money Tycoon | Walkable district/property portfolio with a central office | Survey plot → construct business → serve customers → collect revenue → reinvest/expand | Clerks, builders, managers, delivery staff, maintenance crew; supply chains, automated rent/accounting | Avoid pure number-go-up menus; every business should be spatial and have bottlenecks |
| Midnight Pool Masters | Pool club, practice room, tournament hall, pro shop, lounge | Walk to table → practice drills or challenge opponent → compete → review stats → upgrade cue/venue | Coach, rivals, event host, table mechanic, shopkeeper; venue operations and tournament scheduling | No production factory; correct 8/9-ball rules, collision and foul logic take priority |
| Midnight Ludo | Social board-game clubhouse, themed rooms, garden tables, tournament balcony | Choose board/room → sit at table → play human/AI match → earn trophies → unlock venues/boards | Hosts, rivals, club members, event organizer, practice mentor | Keep Ludo turn order, dice, safe squares and capture rules exact; no idle resource grind |
| Lanternwatch | Island, lighthouse, keeper's cottage, dock, generator shed, signal station | Patrol → inspect weather/sea → align beam → identify vessels/signals → repair and resupply → resolve night events | Keeper assistant, radio operator, mechanic, boat tender; scheduled maintenance and supply tasks | Workers must not solve observation/signalling decisions for the player |
| Nightline Express | Railway depot, station, signal box, yard, route network | Walk train → inspect locomotive → timetable briefing → drive route → stop and service → return to depot | Driver roster, conductors, dispatcher, mechanics, cleaners, freight handlers; staff schedules and yard automation | Do not simplify safety signals/braking into cosmetic score prompts |
| Shadow Ledger | City blocks, investigator's office, archive, evidence lab, case locations | Explore scene → interview/observe → collect evidence → return to board → form theory → confront/review | Analyst, archivist, field assistant, informant; evidence sorting and case logistics, never automatic deduction | Don't let AI auto-solve mysteries or hide essential evidence behind grind |
| Wildlight | Nature reserve, ranger station, research camp, habitats | Explore → observe/photograph/track wildlife → return → catalogue → restore habitat → open new region | Rangers, guides, researchers, camera-trap technicians; passive observation stations and research | Do not sell or harm wildlife as the core economy; reward stewardship and knowledge |
| Starfall Armada | Orbital hangar, command deck, shipyard, asteroid zones | Walk hangar → outfit ship → launch → dogfight/explore/salvage → return → repair/rearm | Pilots, engineers, gunners, navigators, dock crew; ship maintenance and resource routing | Fleet automation must not bypass the main flight/combat loop |
| Moonlight Market | Walkable night market, stall, warehouse, supplier lane, district | Visit suppliers → stock stall → arrange display/prices → serve customers → restock/expand | Clerks, couriers, stockers, buyer, accountant; replenishment routes and checkout | Do not reduce customers to abstract demand bars; show customer flow and stockouts |
| Atlas of Echoes | Walkable expedition camp, archive, ruins, biome zones | Explore → solve environmental puzzle → collect echo/relic → return → research/map → open next region | Cartographers, scholars, camp crew, conservators; map analysis and expedition supply, not puzzle solving | Keep puzzles spatial and player-solved; avoid turning exploration into a checklist simulator |
| Crown & Caravan | Caravan camp, roads, markets, forts, towns, waystations | Pack goods → travel route → negotiate/trade → defend/solve events → return → expand network | Drivers, guards, scouts, traders, stablehands; convoy schedules and trade routes | Avoid fully passive route profits; player must choose routes, cargo, risk and deals |

### 8.1 The 12 original canvas games

Their individual titles/genres are not present in this handoff context, so do not invent a mapping. Apply this retrofit decision tree to each when the roster is available:

1. If the core verb is **gather/build/manage/produce/transport**, use a full world + base + workers + production chain.
2. If the core verb is **drive/fly/sail/operate**, use a walkable garage/depot/dock/hangar + vehicle/crew progression + route/maintenance systems.
3. If the core verb is **compete/play a rules game**, use a walkable club/arena + opponents/coaches/events + venue progression; no arbitrary factory loop.
4. If the core verb is **explore/investigate/solve**, use a walkable world + home base/archive + discoveries, specialists and expedition logistics; keep the actual solving in the player's hands.
5. If the core verb is **survive/defend/fight**, use a persistent home/base + loadout stations + allies/crew + mission zones; automation supports preparation, not combat completion.

For every original title, write a one-page concept lock before coding: fantasy, primary verb, world/hub, 60-second loop, first 15-minute arc, crew/automation fit, progression, and “what we must not dilute”.

---

## 9. First-wave application: Lanternwatch and Nightline Express

### 9.1 Lanternwatch — embodied lighthouse adventure

**Hub:** keeper's island. The player walks between lighthouse tower, cottage, generator shed, radio room, dock, weather station, and supply store.

**Main loop:** patrol and inspect conditions → read chart/weather → operate the lantern and signal equipment → identify vessel behavior → respond to distress/weather events → repair/resupply → log the night.

**Progression:**

- Tier 0: hand lantern, manual generator, basic radio, small dock.
- Tier 1: upgraded lamp lens, weather vane, larger fuel store.
- Tier 2: radio direction finder, repair workshop, rescue skiff.
- Tier 3: weather station, foghorn, assistant keeper.
- Tier 4: expanded dock, supply boat schedule, coastal signal network.

**Crew:** assistant keeper performs a chosen maintenance route; radio operator monitors routine channels; mechanic maintains equipment. The player remains responsible for interpreting the important signals and deciding vessel responses.

**Economy:** local island supplies/reputation, not a factory cash economy. Earn repair materials and service credits from successful nights; spend them on infrastructure and quality-of-life improvements. Global Passport rewards only on one-time chapter/milestone completion.

**First vertical slice:** one island, one complete playable night, three vessel situations (routine passage, ambiguous signal, distress event), one weather shift, one repair, one post-night review, and one physical upgrade that changes the island.

### 9.2 Nightline Express — embodied railway operations

**Hub:** walkable depot with locomotive, inspection pit, crew room, signal office, platform, parts shed and route board.

**Main loop:** receive timetable/briefing → inspect train → board cab → operate throttle/brake/safety systems → observe signals and speed limits → stop accurately → complete route → debrief, service and unlock new routes.

**Progression:**

- Tier 0: short local route, manual inspection, one locomotive.
- Tier 1: improved locomotive components, crew locker, maintenance pit.
- Tier 2: additional route, passenger service, dispatcher NPC.
- Tier 3: freight siding, loading crew, second train class.
- Tier 4: regional timetable, multiple depots, crew scheduling.

**Crew/automation:** dispatcher creates the route brief; conductors handle passenger checks; mechanics service trains; yard handlers load freight. Do not auto-drive the player's active train in driving mode. A separate schedule/management mode may automate other trains after the player has earned the route and staff.

**First vertical slice:** one locomotive, one 1–2 km test route, at least three signal aspects, speed restriction, acceleration/coasting/braking, one station stop with stopping tolerance, one fault/maintenance check, route score and debrief.

---

## 10. UX and controls standard

### Desktop

- WASD/arrow keys: move.
- Mouse: camera/aim where appropriate.
- E: interact; hold E for continuous work only when appropriate.
- Shift: sprint or vehicle modifier where applicable.
- Tab/I: inventory; J: journal; M: map; Esc: pause.
- Every binding is shown in a control help panel and can be remapped where practical.

### Mobile

- Left virtual stick: movement.
- Right drag: camera orbit/aim.
- Large contextual action button near right thumb.
- Context prompt auto-targets the nearest valid interactable within a visible reach radius.
- Inventory/build/journal buttons sit in stable thumb-safe corners.
- Do not use tiny radial menus for the main action.
- Offer tap-to-move as an alternative to joystick movement for isometric games.

### Interaction feedback

Every successful action produces at least two feedback channels: animation + sound, sound + UI, or animation + world-state change. Prompts must tell the player the verb and relevant cost/requirement (“E — Load 4 logs”, “Build kiln — $4,000”, “Deliver 20 boards”).

### Accessibility and friction controls

- Auto-chop / hold-to-repeat option after the player has learned the action.
- Reduce camera shake, disable motion blur, adjust camera sensitivity.
- Text scale and high-contrast interaction outlines.
- Optional simplified worker routes for devices with weaker performance.
- Fast travel between discovered hubs/major sites.
- Optional quick-sell and quick-transfer after the player understands the physical loop.

---

## 11. Performance, content, and mobile constraints

Targets are release gates, not excuses to flatten the world:

- 60 FPS target on capable desktop hardware; stable 30 FPS minimum target on supported midrange Android devices.
- No long main-thread stalls during chopping, building, save, or worker updates.
- Use instanced rendering for repeated trees, grass clumps, stacked logs, and distant props.
- Use LOD and culling; reduce shadows/foliage density on mobile before reducing interaction clarity.
- Keep worker simulation separate from render frame rate; distant workers can use low-frequency simulation.
- Bundle all required assets for offline launch; validate a clean airplane-mode boot.
- Profile worst-case scene: max unlocked workers, full factory, highest tree density, active weather, and all machines running.
- Log memory, frame-time percentiles, save duration, and worker stuck events in debug builds.

Do not adopt a hard universal asset-size number before measuring the current APK and delivery constraints. Establish per-game budgets after a representative WebGL build is profiled on the actual target phones.

---

## 12. QA acceptance checklist

### 12.1 Timber Empire — gameplay

- [ ] New save starts with the correct axe, backpack, cash, spawn point, and tutorial state.
- [ ] Tree selection is reliable on mouse, touch, and controller if supported.
- [ ] Chop progress, hit timing, tool power, and tree health remain consistent at variable frame rates.
- [ ] Tree drops exactly the configured amount; no duplicated drops after repeated input or scene transitions.
- [ ] Backpack capacity is enforced; overflow is visible and recoverable.
- [ ] Raw sale and processed sale pay the correct value once.
- [ ] Recipe inputs are consumed only when a cycle starts; outputs are created only when it completes.
- [ ] Machine output buffers stop production when full.
- [ ] Workers cannot harvest from invalid/depleted trees or deliver goods twice.
- [ ] Worker wages, pause, dismissal, and no-funds behavior are transparent and correct.
- [ ] Offline progress obeys the cap and storage limits (if enabled).
- [ ] Buildings cannot overlap, block their own entrance, or be placed outside unlocked land.
- [ ] Replanting/regrowth works and cannot be exploited for duplicate harvest.
- [ ] Quest objectives count valid events only; reload/replay cannot award repeatable one-time rewards.
- [ ] All resources, prices, recipes, capacities, and build costs come from validated data files.

### 12.2 Timber Empire — balance

- [ ] First sale occurs in 2–4 minutes for a new player.
- [ ] First sawmill purchase does not require excessive repetitive trips.
- [ ] Processing yields a clear but not absurd uplift over raw sale.
- [ ] One worker is helpful but does not make active play obsolete.
- [ ] More workers create logistics pressure; they are not free exponential income.
- [ ] Storage and machine buffers create understandable planning, not constant frustrating blockage.
- [ ] A player who spends poorly can recover through basic raw sales and quests.
- [ ] A player who optimizes one product cannot bypass every land permit and chapter.
- [ ] All rewards and wages are inspectable in the finance ledger.

### 12.3 Shared-world QA

- [ ] Avatar movement and camera are usable at all supported resolutions/aspect ratios.
- [ ] No invisible collision traps, unmarked fall/death zones, or inaccessible interactables.
- [ ] Context prompts prioritize the intended object and do not flicker between nearby targets.
- [ ] NPCs/workers do not block the player or critical paths.
- [ ] Every interactable has keyboard and touch affordances.
- [ ] Fast travel and quick-play preserve the correct save state.
- [ ] Hub upgrades visibly appear and remain after reload.
- [ ] Autosave and migration survive forced close and malformed data.
- [ ] Offline launch works without remote fonts, textures, audio, shaders or scripts.
- [ ] Website and APK builds from the same commit have matching progression behavior.

### 12.4 Genre-specific QA must remain

- Chess: legal move engine, castling, en passant, promotion, check/checkmate, stalemate, repetition, fifty-move rule, undo/redo, puzzle truth validation.
- Pool: legal break, called shots where applicable, fouls, ball-in-hand, scratch handling, 8-ball and 9-ball win/loss conditions, collision determinism.
- Ludo: correct turn order, dice rules, entry squares, safe squares, captures, home lane, exact finish, AI legality.
- Fishing: species/season/location consistency, bite timing, line tension, catch storage, fish quality, economy and no duplicate catches.
- Mining: vein depletion, ore grades, cart capacity, shaft access, lift/conveyor throughput, safe recovery.
- Racing: deterministic handling under fixed input, collision recovery, lap validation, checkpoint integrity, pit-service rules, opponent fairness.
- Railway: signal compliance, braking-distance safety, speed restrictions, timetable tolerance, station stop scoring, fault state handling.
- Investigation/exploration: evidence/puzzle state persists, no softlocks, clues remain discoverable, player—not automation—makes the key deduction.

---

## 13. Delivery plan and subagent assignments

### Workstream A — World-runtime owner

Deliver: avatar controller, camera, interaction targeting, save adapter, inventory, objective marker, and a tiny reference hub. Do not build an ambitious framework beyond what Timber and one retrofit prove.

### Workstream B — Timber Empire gameplay owner

Deliver in this order:
1. Avatar movement + camera + one forest stand.
2. Chop → drop → backpack → sell loop.
3. Sawmill with input/output buffers and recipe data.
4. Yard building placement and visible upgrades.
5. One lumberjack worker with debug state display.
6. One hauler and one machine operator.
7. Birch zone, kiln, and first contract.
8. Save/load, economy tests, mobile touch, offline APK.

Do not build all seven factory tiers before the first vertical slice feels good.

### Workstream C — Art/audio owner

Produce a coherent asset set for one complete route:
- Player avatar with idle/walk/run/chop/carry/unload animations.
- Pine tree states: standing, hit reaction, falling, stump, regrowth.
- Log and board props in multiple stack sizes.
- Sawmill with readable moving parts and safe interaction zones.
- Starter yard, forest path, market/depot, worker cabin.
- UI icons for tool, backpack, wood types, build, hire, quest, and storage.
- Ambient forest, axe impact, falling tree, log pickup, sawmill, coin/order, and worker foley.

### Workstream D — QA/balance owner

Build automated tests for chopping, capacity, sale, recipes, worker jobs, wages, save migration, and reward idempotency. Keep a balance sheet in CSV/JSON and run a 30-minute simulated economy soak test.

### Workstream E — Retrofit pilot

Choose one current title whose core loop naturally benefits from an embodied base. Motherlode Mine or Midnight Fishing is the recommended first retrofit. Avoid converting all current games simultaneously. Keep the old game playable until the new world build passes feature parity and save migration.

---

## 14. Definition of done for the new standard

A world-first game is not complete because it has a character walking around. It is complete when all of the following are true:

1. The player can move, explore, interact, and understand what to do without reading a manual.
2. The central action feels responsive and satisfying after 20 repetitions.
3. The return-to-base loop creates a real decision, not a forced loading screen.
4. NPCs/crew are visible, useful, and do not get stuck or create free infinite value.
5. Upgrades change capabilities and visibly transform the environment.
6. Progression has several distinct stages, each introducing a new system or meaningful trade-off.
7. The player can complete a satisfying session, save, leave, and resume without loss or duplication.
8. All genre-specific rules remain correct.
9. The game performs on target mobile devices and runs offline where promised.
10. The game feels like a place worth returning to—not a menu with a 3D background.

**Final directive:** build fewer shallow systems and more connected systems. Timber Empire should prove the standard end-to-end. Then retrofit one existing game, measure the cost and quality, and use what works as the template for the rest of Midnight Arcade.
