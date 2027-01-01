# Midnight Arcade Council Packet — Next Builds and Cross-Review

**Date:** January 1, 2027  
**Council:** Muse · ChatGPT · Grok  
**Purpose:** Lock the next three build priorities, acceptance gates, independent Grok review, and corrections to the World Kit direction.

---

## Council decision

The World Kit is a reusable set of capabilities, not a mandatory genre template. The player should inhabit a responsive world wherever that improves the game. Do not force every title into a harvesting / workers / factory / idle-income loop.

The next three builds are:

1. **Timber Empire — Gold Master / reference vertical slice**
2. **Motherlode Mine — vertical resource-world validation**
3. **Nightline Express — vehicle-simulation validation**

Money Tycoon is fourth, after the shared runtime is proven across resource and vehicle gameplay.

Do not begin broad retrofits until Build 01's release gate is passed and the shared interfaces have been extracted from actual working code.

---

# Build 01 — Timber Empire Gold Master

## Objective

Make Timber Empire the reference implementation of a complete world-first economic game. This is a quality and architecture hardening pass, not an excuse to add endless features before the base loop is reliable.

## Required gameplay loop

1. Player explores a forest and selects a tree.
2. Player chops with visible tool animation, impact, sound and tree reaction.
3. Logs enter a capacity-limited backpack or a nearby physical collection point.
4. Player returns to base and unloads into a visible stockpile.
5. Player chooses immediate sale or processing.
6. Machines consume valid inputs and create products over time.
7. Workers perform assigned jobs through readable navigation and job states.
8. Vehicles move goods through a physical depot / delivery flow.
9. Player fulfils orders, earns currency, invests, expands and unlocks further production.

## Required acceptance tests

### Core loop and feel
- A first-time player can complete the first harvest, unload and sale without outside instructions.
- Chopping has anticipation, impact, hit reaction, falling-tree response, material landing and collection feedback.
- Every action has distinct visual, audio and haptic feedback where supported.
- The player can move, turn, interact and operate the camera without accidental interaction lockups.
- No essential action is hidden behind a management menu when it should be an in-world interaction.

### Logistics and production
- Logs have a single authoritative owner/location at all times: player inventory, ground pickup, storage, machine input, machine output, vehicle cargo, or delivered.
- A resource cannot exist in two inventories due to a transfer race or duplicate interaction.
- Machines refuse or pause cleanly when input is missing, output is full, power/staff requirements are unmet, or machine is disabled.
- Conveyors and trucks transfer the correct quantity; a transfer is atomic and cannot dupe or delete goods.
- The factory visibly changes as stock, machines and buildings are added.
- The player can inspect why a production line is stalled.

### Worker AI
- Worker state machine has explicit states such as Idle, AcquireJob, NavigateToTarget, PerformWork, Collect, NavigateToDestination, Unload, Recover, and ReturnHome.
- Jobs and targets are reserved so two workers do not harvest the same node or claim the same single-capacity station.
- Workers repath around temporary obstructions and recover from invalid / unreachable targets.
- Workers do not teleport goods, cross blocked terrain, or keep working after storage is full.
- Worker actions are observable via status text / icons and a compact assignment panel.
- Run a 10-minute mixed workload with at least 5 workers and no stuck worker, lost cargo, duplicate cargo, or unbounded job retry loop.

### Economy
- All money changes pass through a transaction ledger with a reason code.
- Production has explicit recipes, durations, input/output capacities and operating costs.
- Worker wages, machine operating costs, transport costs and maintenance are included in profit reporting.
- No upgrade or multiplier can create value without an explicit source and cost.
- `Double Everything` must be inspected carefully: clarify whether it is a permanent upgrade, temporary boost, or add-on. It must not silently multiply harvest, inventory, machine output, sale price and worker output simultaneously. Prefer clearly scoped, priced, earned upgrades with diminishing returns or bottleneck constraints.
- No premium / real-money shortcuts. Purchases use earned in-game currency only.
- Save/load cannot duplicate transactions, rewards, stock or quests.

### Campaign and onboarding
- The 10 existing quests are playable in order and each reward is idempotent.
- Objectives communicate target, progress and completion.
- First 5 minutes teach chopping, capacity, unloading and sale through interaction, not a wall of text.
- Player can pause, adjust settings, view objectives, access accessibility controls and resume.

### Technical and device quality
- Save schema is versioned and migration tested.
- Corrupt or interrupted save writes recover to the last valid snapshot.
- Test clean start, existing save, reload, browser refresh, tab close and offline APK restart.
- Target stable 60 fps on supported desktop baseline and stable 30 fps on agreed low/mid-range mobile baseline; record actual device / browser / resolution in reports.
- No severe frame spikes during chopping, tree fall, worker pathfinding or conveyor operation.
- Touch targets and camera controls work in portrait/landscape choices selected by the design.
- Audio has master/music/SFX/ambience controls and does not clip or stack indefinitely.

## Definition of done

A new player can complete a full harvest-to-sale-to-investment-to-expansion loop without help. A returning player reloads the same empire without lost or duplicated state. Five workers and the production chain operate for 10 minutes without intervention or resource corruption. G can identify the next meaningful goal without opening a developer console.

---

# Build 02 — Motherlode Mine: Deep Mining World

## Objective

Validate that the World Kit is reusable in a vertical, spatially constrained resource world. Preserve mining as the core fantasy; do not reskin Timber Empire.

## Minimum playable scope

- Three distinct depth zones: surface camp, upper mine, deep mine.
- At least four resource families (for example: coal, copper, iron, and a rare deep ore).
- Pickaxe / tool progression with different mining times and access requirements.
- Finite or regenerating ore-node rules that are clearly communicated and save correctly.
- Carry inventory plus mine carts / lift cargo transport.
- Physical movement between tunnels, work faces, lifts and surface processing.
- Two processing stages, e.g. crushing / sorting and smelting / refining.
- Three worker roles: miner, hauler, operator. Optional geologist role identifies promising deposits.
- Storage capacity and machine input/output capacity.
- A compact surface base that visibly expands with processing, storage and transport upgrades.
- Twelve authored missions with a restoration / discovery arc.

## Distinctive gameplay

- Geological discovery and choosing which vein to pursue.
- Vertical route planning and access to deeper deposits.
- Narrow tunnels, lift capacity, cart routing and machinery placement.
- Tool durability / maintenance only if it creates an interesting decision; avoid punitive busywork.
- Environmental hazards must be telegraphed, avoid random unavoidable losses, and support recovery.
- Rare discoveries should create memorable events, not just a larger number popup.

## Acceptance tests

- Player can mine, collect, transport, process and sell/refine all four resource families.
- Ore is never duplicated or lost during cart, lift, storage or machine transfers.
- Three depth zones are explorable and each has a meaningful unlock condition.
- Lifts enforce capacity and destination logic; carts cannot pass through blocked tunnels.
- Workers navigate vertical routes and recover from blocked / full destinations.
- At least one production chain has a meaningful bottleneck the player can resolve by building or rerouting infrastructure.
- Missions teach the mining loop, discovery, logistics, processing and expansion.
- The world saves node state, discovered veins, built structures, worker jobs, stock and mission flags.
- A 15-minute mixed mining / worker / transport test produces no deadlock, resource duplication or unreachable critical objective.
- Mining sound, pickaxe impact, ore break, cart movement, lift machinery and cavern ambience are distinct and spatially appropriate.

## Explicit non-goals

- Do not build a giant open world before the three-zone loop is fun.
- Do not make every mine node a static click target; mining must have readable action and feedback.
- Do not require the player to manually babysit every cart once automation is unlocked.
- Do not copy Timber's factory UI and rename its materials.

---

# Build 03 — Nightline Express: Railway World

## Objective

Validate World Kit support for a vehicle-first simulation. The player's primary embodied experience is the locomotive and its cab; walking around depots is supporting gameplay, not a mandatory substitute for the train simulation.

## Minimum playable scope

- One complete route with at least three stations and a depot.
- A controllable locomotive with throttle, brake, reverser and horn.
- Distinct cab, chase / exterior and cinematic camera modes.
- Track segments, gradients, speed restrictions, signal blocks and station stopping zones.
- A timetable with scheduled departures / arrivals and passenger boarding / alighting.
- Basic locomotive inspection, repairs and upgrade interactions in the depot.
- Ten operating assignments using the same route in different operating conditions.
- A small career progression: trainee driver → qualified driver → route specialist.
- Crew / dispatcher / mechanic support only where it adds meaningful operational gameplay.

## Simulation model

Use a fixed-step simulation with an explicit unit system. At minimum, train motion should account for:

- traction / power input;
- train mass and consist length;
- gradient / gravity;
- rolling resistance;
- braking force and braking delay;
- speed limits and signal restrictions.

A more advanced adhesion / weather model can follow after the basic dynamics are stable. Do not fake physics with an unconstrained speed slider.

## Acceptance tests

- Train accelerates and brakes consistently for the same input and conditions.
- Uphill and downhill gradients produce visible and measurable differences.
- Stop distance increases appropriately with speed / mass and decreases with stronger braking, within the selected model.
- Red / restrictive signals cause meaningful consequences and cannot be ignored without a recorded violation.
- Player can stop within a marked platform zone; stopping precision is scored consistently.
- Passenger dwell time and timetable departure logic work.
- Route completion, penalties, score, unlocks and locomotive configuration persist after restart.
- At least 10 assignments vary route goals, timing, weather or operating restrictions without changing the route geometry every time.
- Vehicle sounds respond to speed, throttle, braking, track and environment; cab audio is not just a global loop.
- A full 15-minute run can be completed without physics tunnelling, signal desync, UI loss or save corruption.

## Explicit non-goals

- Do not claim real-world certification or exact rail physics without a validated model.
- Do not build a huge map before one route is satisfying.
- Do not make all train systems menus; controls and signals should be legible in the cab and in-world.
- Do not force factory / worker automation into the driving loop.

---

# Shared World Kit contract

The runtime should be modular. A game opts into capabilities it needs; it does not inherit all of them.

## Core modules

1. **World scene and streaming:** zones, collision, navigation, time-of-day, environment state.
2. **Player embodiment:** avatar controller, vehicle controller, seated / interaction modes, camera rig, input mapping.
3. **Interaction system:** contextual targets, range checks, interaction progress, feedback and accessibility alternatives.
4. **Entity state:** unique IDs, authoritative ownership/location, lifecycle, persistence.
5. **Inventory and logistics:** typed items, stack rules, capacity, reservations, atomic transfers, transport containers.
6. **Economy ledger:** currency transactions, costs, revenue, reason codes, idempotent rewards.
7. **Agent framework:** optional workers / NPCs with job reservations, navigation, state machines, recovery and scheduling.
8. **Production graph:** optional recipes, machine state, throughput, input/output buffers, power / staff requirements.
9. **Build system:** plot ownership, placement validation, footprint / collision, costs, construction states, upgrades.
10. **Quest and campaign:** data-driven objectives, prerequisites, triggers, rewards, chapter flags, replay rules.
11. **Save and migration:** schema version, snapshots, migration, recovery, checksum / validation.
12. **Presentation:** shared UI language, audio buses, event feedback, settings, accessibility.

## Required architectural rules

- Simulation state is separate from rendering state.
- Use fixed-step updates for economy, agents and vehicles where deterministic behavior matters.
- Use stable unique entity IDs; never use array position as persistent identity.
- All inventory transfers are atomic and validated on both ends.
- All reward grants are idempotent.
- Save data has a version and migration path.
- Workers and machines expose inspectable status and failure reasons.
- UI panels are views over authoritative game state, not independent state stores.
- Every feature can be disabled or omitted by games that do not need it.
- World Kit updates must not silently break released games; run contract tests across all integrated titles.

## Suggested TypeScript contracts

```ts
type EntityId = string;
type ItemId = string;
type CurrencyId = string;

type WorldTransform = {
  position: [number, number, number];
  rotation: [number, number, number, number]; // quaternion
};

type ItemStack = {
  itemId: ItemId;
  quantity: number;
  quality?: number;
};

type Inventory = {
  id: EntityId;
  capacity: number;
  stacks: ItemStack[];
};

type TransferResult =
  | { ok: true; transferred: ItemStack[] }
  | { ok: false; reason: "insufficient-source" | "insufficient-capacity" | "invalid-item" | "reserved" };

type AgentState =
  | "idle" | "acquire-job" | "navigate" | "work" | "collect"
  | "deliver" | "unload" | "recover" | "return-home";

type Job = {
  id: EntityId;
  kind: string;
  targetId: EntityId;
  destinationId?: EntityId;
  priority: number;
  reservedBy?: EntityId;
  status: "open" | "reserved" | "active" | "blocked" | "complete";
};

type Recipe = {
  id: string;
  inputs: ItemStack[];
  outputs: ItemStack[];
  durationSeconds: number;
  operatingCostPerCycle: number;
};

type CurrencyTransaction = {
  id: EntityId;
  currencyId: CurrencyId;
  delta: number;
  reason: string;
  sourceEntityId?: EntityId;
  idempotencyKey: string;
  simulationTick: number;
};
```

The shared contract must be adapted to the existing codebase before implementation. Do not create a parallel framework just to match this example.

---

# Grok: independent review assignment

## Review objective

Grok should act as an independent red-team reviewer and systems critic, not as another feature brainstormer. Its best contribution is adversarial testing of assumptions, economy exploits, system complexity, realism and player motivation.

## Review order

1. **Timber Empire live build:** play / inspect it independently. Separate verifiable observations from assumptions. Try to break the loop and find exploits.
2. **Timber economy simulation:** calculate worker throughput, carry capacity, storage, machine capacity, transport, wages, operating costs and selling. Identify snowballing or dead economies.
3. **World Kit architecture:** challenge whether the proposed shared modules are genuinely reusable or whether the design is over-generalized.
4. **Build order:** independently accept or replace Timber → Motherlode → Nightline, with reasons and a better sequence if appropriate.
5. **Nightline realism:** challenge the minimum train motion model and identify what is necessary for believable driving without pretending to be a certified railway simulator.
6. **Pool Masters realism:** independently assess whether quaternion rotation, sliding / grip, english, collision response, camera and sound actually create believable play; identify rules gaps.
7. **Whole arcade:** identify where world-first design would damage the core genre and where a social venue / career hub is the correct solution.

## Grok must deliver

- Top 10 findings ranked Critical / High / Medium / Low.
- Evidence: exact screen, state, action sequence, calculation or code location where possible.
- Reproduction steps for every reported bug.
- A revised build priority if its recommendation differs.
- At least five economy / progression exploits or failure scenarios.
- A table of shared modules it would keep, change or remove.
- A proposed test plan with measurable pass/fail conditions.
- Clear distinction between confirmed defect, design concern and speculation.
- No generic feedback such as "add more polish" without describing the exact change and its acceptance test.

## Copy/paste prompt for Grok

> You are the independent red-team game systems reviewer for Midnight Arcade. The council is Muse, ChatGPT and Grok. Do not agree for politeness. Challenge the current plans and provide evidence.
>
> Current reported state: Timber Empire is live with walking, chopping, backpack, selling, workers, sawmill, factory, truck depot, conveyors, a Double Everything feature, 10 quests and 49 reported tests. Midnight Pool Masters has a realism update with quaternion ball rotation, sliding / grip, english, cinematic camera / slow motion, hall reverb and 102 reported tests. Also live: Midnight Chess, Motherlode Mine, Midnight Fishing, Money Tycoon, Lanternwatch Night 1, Nightline Express first route, Midnight Ludo, Passport hub, icons and offline APK. These are user-reported facts; independently verify anything you can access and label what you cannot verify.
>
> Proposed next builds: (1) Timber Empire Gold Master, (2) Motherlode Mine deep mining world, (3) Nightline Express railway world. Money Tycoon is fourth.
>
> Your assignment:
> 1. Independently inspect and critique Timber Empire. Try to break the harvest → carry → sell → hire → process → transport → expand loop.
> 2. Audit the economy mathematically. Model unit throughput, storage, worker output, wages, machine cycle time, transport, selling and upgrade payback. Find runaway multipliers, dominant strategies, deadlocks and pointless upgrades. Specifically investigate Double Everything.
> 3. Red-team worker AI: blocked paths, full inventory, full storage, invalid targets, job contention, unload races, paused machines, offline time and save/reload.
> 4. Critique the World Kit architecture. Which systems are truly reusable? Which are over-generalized? What should remain game-specific?
> 5. Decide whether Timber → Motherlode → Nightline is the best validation order. Propose a better order if justified.
> 6. Critique Nightline's minimum vehicle model: traction, mass, gradient, rolling resistance, brakes, signals, timetable and stopping accuracy. Identify the smallest believable model and what tests prove it.
> 7. Independently inspect Pool Masters' actual rules and physical feel. Do not assume the reported feature list means realism is achieved.
> 8. Review all genres. State where a walkable world, base, workers or automation enriches the game, and where it would damage the core experience.
>
> Return: (a) top 10 ranked findings, (b) reproduced bugs with steps, (c) economy calculations and exploits, (d) keep/change/remove decisions for the shared kit, (e) revised three-build order, (f) measurable acceptance criteria. Separate observations, inferences and speculation. Be blunt and specific. No generic praise.

---

# Corrections to current direction

1. **Do not use one identical loop everywhere.** Timber's gather / process / sell / expand loop belongs in resource and business games. Chess, Pool and Ludo need walkable academies / clubs / venues, while the actual games remain the focus.
2. **World Kit is a modular runtime, not a universal game engine rewrite.** Keep the existing proven physics / rules code and integrate through clear contracts.
3. **Do not confuse photorealism with realism.** Responsive controls, consistent physics, credible NPC decisions, readable rules, sound propagation and consequences matter more than high polygon counts.
4. **Do not build huge worlds before one dense playable zone is excellent.** A compact, reactive world beats empty square kilometres.
5. **Workers must create trade-offs, not eliminate play.** Early work is hands-on; later automation frees the player to solve logistics, research, contracts and expansion.
6. **Do not let multipliers erase bottlenecks.** `Double Everything` needs a clear scope, price, explanation and balance tests. Avoid stacking hidden multipliers across every production stage.
7. **Menus remain necessary.** Use them for settings, inventory detail, research, staff assignment, map, save and accessibility. Put harvesting, driving, playing, building and repairs in the world whenever practical.
8. **Separate account progression from local economies.** Arcade Passport rewards and global cosmetics remain separate from timber dollars, mine ore value, railway career funds or venue cash.
9. **Do not add offline income without explicit rules.** Use capped, explainable production summaries and prevent clock manipulation / duplicate catch-up grants. The player's local save remains authoritative unless a trusted backend is introduced.
10. **Quality gates precede content count.** A small, replayable, polished first chapter is more valuable than 20 unfinished levels.
11. **Make modes and accessibility first-class.** Campaign, free play, challenge, tutorial / training, settings, camera options, control remapping, readable UI, audio sliders and motion reduction should be planned at the start.
12. **Treat the reported automated test count as one signal only.** Require human playtest notes, device matrix, defect severity, regression coverage and a reproducible release checklist.

---

# Council operating protocol

For every major build:

1. Muse supplies the implementation status, playable build, test report and open questions.
2. ChatGPT reviews architecture, gameplay loop, progression, content structure, UX and acceptance criteria.
3. Grok independently attacks balance, edge cases, realism, performance assumptions and design originality.
4. Muse returns both reviews and builder responses.
5. The council records decisions as **Accepted / Rejected / Deferred / Needs evidence**.
6. A change is not accepted because two models agree. It is accepted when the build demonstrates it through a reproducible test or player experience.

## Definition of a Midnight Arcade release

A release is ready only when a player can understand the fantasy, enter the world, learn the controls, experience meaningful progression, complete a satisfying session, save, return and continue. It must work on the declared supported devices and offline where promised. Rules and physics must be testable. Rewards must be earned. Sound, controls, accessibility and presentation must be finished—not postponed as polish.
