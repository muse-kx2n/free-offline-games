# G's Midnight Arcade — Production Handoff

**Prepared for:** Muse + builder subagents  
**Product owner:** G  
**Date:** 1 January 2027  
**Status:** Proposed production standard; Lanternwatch and Nightline Express are the first two full briefs.

---

## 0. Executive direction

Build a **cohesive premium arcade**, not a folder of unrelated demos. Every game should feel like a complete product with a real title screen, meaningful mode selection, settings, onboarding, progression, earned-only shop, strong sound/visual feedback, pause/resume, results, and replay hooks.

The arcade already has a useful public foundation: 12 listed games, Apex Drift as a flagship, Arcade Passport, daily challenge entry points, achievements, an earned-token cosmetics shelf, and JSON profile backup/import. Preserve these concepts and improve the underlying contracts rather than rebuilding the hub. The public listing and repository link should be treated as a release-integrity issue: the visible GitHub repository currently presents itself as the original standalone Rocket Jubilee project, not an obvious complete source tree for all games. Audit the actual local/deployment repository and make one canonical source of truth before adding more parallel branches.

### Production principles

1. **A game is not “done” when its core loop works.** It is done when the full menu-to-results-to-replay journey works on desktop and Android, offline where promised.
2. **Shared systems are real products.** Save schema, Passport bridge, economy, settings, audio, pause/resume, input, and build/deploy contracts must be owned centrally.
3. **Data drives content.** Levels, missions, routes, puzzles, dialogue, unlocks, and balance values live in validated data files, not scattered conditional code.
4. **Fairness beats grind.** Earned currencies unlock cosmetics and optional upgrades. No paid currency, paywall, energy timer, or mandatory grind.
5. **Readable beats noisy.** Premium atmosphere must never obscure the next action, signal, ball, hazard, target, or control.
6. **Offline is a feature.** Bundle required assets locally, avoid runtime network dependencies, and verify a cold launch in airplane mode.
7. **Parallelize independent work, not shared foundations.** One owner for shared core and integration; game teams work against a frozen contract and mock bridge.

---

## 1. Roadmap critique and recommended order

### The important gaps to close now

| Priority | Gap / risk | Required action | Exit condition |
|---|---|---|---|
| P0 | Source-of-truth ambiguity between public site, GitHub link, local workspace, and deployed build | Identify canonical repo, production branch, build command, Pages project, APK source, and rollback commit. Update the arcade footer/repo link if needed. | A clean clone builds the exact deployed arcade and APK from documented commands. |
| P0 | Every game may be inventing its own save, reward, settings, and menu behavior | Freeze the shared Game Contract and Passport Bridge before more game integrations. | A reference game can launch, pause, report results, earn a reward once, and return to the hub. |
| P0 | Progress can be lost or corrupted by parallel builds | Version the profile; implement migration, backup validation, import preview, and recovery. | Old profile fixtures migrate; malformed import cannot overwrite a good save. |
| P0 | Offline APK can diverge from website | Use one release pipeline and local asset manifest; test website and APK from the same commit. | No game requires a network request after install; offline smoke test passes. |
| P1 | “Premium” can become inconsistent across games | Publish the art/UI bible below and require a vertical-slice review before content expansion. | Each game passes the shared visual and usability rubric. |
| P1 | Too many concurrent game implementations create integration debt | Limit active feature coding to two game teams plus one shared-platform owner. Run art/audio/QA in parallel. | No overlapping edits to shared files; every branch rebases against the frozen contract. |
| P1 | Campaigns and shops can be built before core gameplay is fun | Require one complete, balanced, replayable vertical slice before producing all levels. | First 2–3 missions feel good and pass input/performance QA before full content production. |
| P2 | Eight queued titles have names but not enough design detail to code safely | Give each one a one-page concept lock: genre, core verb, session loop, modes, progression, art hook, scope. | No builder starts a queued title from its name alone. |

### Recommended production sequence

**Phase A — Stabilize the platform and current in-flight games.**

- Audit all 12 shipped games and the six reported in-progress games: Midnight Chess, Motherlode Mine, Midnight Fishing, Money Tycoon, Midnight Pool Masters, and Midnight Ludo.
- Do not add more features to every title simultaneously. Give each in-flight title a short feature freeze, integration pass, and acceptance run.
- Fix Passport/save/economy/offline contracts centrally. Make a “known issues” board and a repeatable QA build.

**Phase B — Lanternwatch first, then Nightline Express.**

- Lanternwatch validates authored campaign content, atmospheric visuals, resource management, and precision touch input with a contained scope.
- Nightline Express validates a more demanding simulation loop: continuous physics, route data, signals, braking, scoring, and training.
- Build both against the shared contract, but do not let both teams edit shared code. Lanternwatch is the first integration canary; Nightline begins against the same mocked API in parallel after the contract is frozen.

**Phase C — Build the remaining queued titles by reusable system family.**

Provisional grouping only; these genre interpretations should be confirmed in a one-page concept lock before coding:

| Suggested order | Title | Provisional design family | Reuse opportunity |
|---|---|---|---|
| 1 | Shadow Ledger | Narrative investigation / deduction | Dialogue, evidence graph, case-state and notebook UI |
| 2 | Atlas of Echoes | Exploration / environmental puzzle adventure | Campaign, world map, collectibles, puzzle data |
| 3 | Starfall Armada | Arcade space-combat shooter | Projectile, wave, boss, enemy-pattern and score systems |
| 4 | Wildlight | Wildlife exploration / photography | Camera, observation log, collection and biome systems |
| 5 | Moonlight Market | Market / business simulation | Inventory, demand, price, supplier, cashflow systems from Money Tycoon |
| 6 | Crown & Caravan | Turn-based trade / route strategy | Economy, route planning, event and reputation systems |

Do not overbuild generic frameworks for all six in advance. Extract a reusable system only after at least two games genuinely need it.

### Parallel-subagent rules

- **Platform owner:** sole owner of `core/`, Passport bridge, global profile, wallet, build scripts, and shell integration.
- **Game owner:** one owner per game folder; may work independently against the approved API.
- **Art/audio lane:** can generate and review assets in parallel, but must use the asset manifest and naming rules.
- **QA lane:** writes test matrices and tests release candidates; does not silently patch game logic on another team's branch.
- Every branch must declare files it owns. No two agents edit the same shared module without explicit handoff.

---

## 2. Shared technical architecture

This is an **architecture target**, not an instruction to rewrite a working stack. First audit what exists. Keep the current engine/tooling if it can meet these contracts; migrate only where a measurable problem demands it.

### Suggested repository layout

```text
midnight-arcade/
  apps/
    arcade-shell/               # hub, Passport UI, iframe/game launcher, global menus
    web/                        # deployment entry if separate from shell
  packages/
    arcade-contract/            # manifest types, event schemas, validation
    passport-core/              # profile, XP, achievements, reward ledger, migrations
    ui-kit/                     # shared buttons, panels, typography, modal, toasts
    audio-core/                 # audio settings, sound bus, mute/duck/pause
    input-core/                 # keyboard, pointer, touch, gamepad normalization
    test-fixtures/              # profiles, sample runs, save migration fixtures
  games/
    lanternwatch/
      game.json
      src/
      data/
      assets/
      tests/
    nightline-express/
      game.json
      src/
      data/
      assets/
      tests/
    ...
  assets/
    shared/                     # shell-only shared assets; game art stays game-local
  scripts/
    validate-manifests.*
    validate-content.*
    build-web.*
    build-apk.*
    smoke-test.*
  docs/
    production-standard.md
    game-contract.md
    art-bible.md
    qa-matrices.md
```

### Game manifest contract

Every game exposes a manifest the hub can validate and render. Example:

```json
{
  "id": "lanternwatch",
  "slug": "lanternwatch",
  "title": "Lanternwatch",
  "version": "1.0.0",
  "protocolVersion": 1,
  "engine": "canvas-2d",
  "entry": "index.html",
  "orientation": "landscape",
  "minViewport": { "width": 800, "height": 450 },
  "supportedInputs": ["touch", "pointer", "keyboard", "gamepad"],
  "modes": ["story", "endless-watch", "training", "free-watch"],
  "saveSchemaVersion": 1,
  "offlineReady": true,
  "assetManifest": "assets/manifest.json",
  "contentManifest": "data/manifest.json"
}
```

### Hub ↔ game bridge

Use a small, versioned message contract. Games must not directly modify global Passport storage or global wallet values. The shell owns global state and validates all incoming messages.

Required lifecycle:

1. Shell opens the game and passes a profile snapshot + settings snapshot.
2. Game sends `game:ready` with its ID and protocol version.
3. Shell sends `session:start` when a run begins.
4. Game sends progress events and a final result payload.
5. Shell computes/validates the award, applies it once using a unique `runId`, persists the profile, and returns the award receipt.
6. Game displays the result; exit returns to the hub without losing a pending save.

Suggested event envelope:

```json
{
  "protocolVersion": 1,
  "gameId": "lanternwatch",
  "runId": "lw-2027-000001",
  "event": "run:complete",
  "sentAt": 1798761600000,
  "payload": {
    "mode": "story",
    "levelId": "night-01",
    "score": 840,
    "stars": 3,
    "elapsedSeconds": 412,
    "completed": true
  }
}
```

**Security/robustness:** accept messages only from the active game frame and expected same origin; validate protocol, event allowlist, payload shape, ID, and number ranges. Ignore duplicate `runId`s. Do not trust a client-supplied `tokenAmount`; the shell applies the reward table. In offline builds this is not tamper-proof anti-cheat, but it does prevent accidental duplication and inconsistent game code.

### Global profile schema

Use a schema version and pure migration functions. Keep game-local save data namespaced by game ID.

```json
{
  "schemaVersion": 4,
  "profileId": "local-profile-1",
  "displayName": "Player",
  "createdAt": "2027-01-01T00:00:00.000Z",
  "updatedAt": "2027-01-01T00:00:00.000Z",
  "xp": 0,
  "level": 1,
  "wallet": { "arcadeTokens": 0 },
  "ledger": [],
  "achievements": {},
  "gameProgress": {
    "lanternwatch": { "schemaVersion": 1, "unlockedNight": 1, "completed": {}, "upgrades": {} }
  },
  "daily": { "challengeDate": "2027-01-01", "challengeId": null, "claimedRunIds": [] },
  "settings": {
    "masterVolume": 0.8,
    "musicVolume": 0.65,
    "sfxVolume": 0.9,
    "reducedMotion": false,
    "screenShake": true,
    "leftHandedControls": false,
    "haptics": true
  }
}
```

Use `localStorage` only for small profile/index metadata. Use IndexedDB for larger game saves, local content packs, and settings that grow. Export a single portable JSON backup with a checksum/version header. Import must parse and validate first, show a preview, preserve a rollback copy, and only then commit. A malformed or older unsupported profile must never erase the current profile.

### Global economy rules

Keep these currencies separate:

- **Arcade Tokens:** global Passport currency. Earn from meaningful play. Spend only on cross-arcade cosmetics (profile frames, hub themes, badges, decorative effects, etc.).
- **Game-local currency:** game-specific progression and upgrades (for example Keeper's Salvage or Rail Credits). Never convert it into Arcade Tokens.
- **XP:** account progression only; not spendable.

Proposed starting balance (tune after observing real session completion rates):

| Reward event | Arcade Tokens | XP | Rule |
|---|---:|---:|---|
| First meaningful session in a game each day | 4 | 15 | Once per game/day |
| Completed standard run | 3–6 | 10 | Based on validated performance tier |
| First clear of a campaign chapter | 18 | 40 | One-time milestone |
| First daily challenge completion | 20 | 35 | One claim per calendar challenge |
| Earn a major game achievement | 5–12 | 20–50 | One-time achievement award |
| Replay of an already-claimed easy activity | 0–2 | 3–5 | Avoid farming trivial loops |

Initial target: a normal active player earns roughly **8–12 Arcade Tokens per meaningful session**, with a soft daily repeat-play ceiling around **60–80 tokens**. One-off first clears and major achievements sit outside the repeat-play ceiling. Do not tune the economy by gut feel alone: record test-session duration, completion rate, average reward, and time to first cosmetic.

Suggested cosmetic price bands:

| Item class | Price range |
|---|---:|
| Small profile accent / badge | 60–100 |
| Hub background / card treatment | 120–220 |
| Game livery / themed cosmetic set | 220–400 |
| Premium animated frame / rare hub theme | 400–600 |

Do not sell gameplay power in the global shop. Keep all purchases earned-only and confirm spends before committing. Show price, owned state, and the exact token balance change.

### Shared UX requirements

Every game must include:

- Title screen with clear Play, Modes, How to Play, Settings, and Credits/About.
- Mode selection with short descriptions and unlock requirements shown honestly.
- First-run tutorial that can be replayed from the menu.
- Pause, resume, restart, quit-to-hub, and safe handling of browser/app backgrounding.
- Results screen with score, grade/stars, mission feedback, rewards, unlocks, and next/retry options.
- Audio controls: master, music, effects, mute; remember settings.
- Control settings where relevant: sensitivity, invert, left-handed layout, vibration, button size.
- Keyboard, pointer, and touch support where applicable; visible controls on touch devices.
- No dead buttons, hidden modes, fake unlocks, or decorative controls that do nothing.

---

## 3. Lanternwatch — builder handoff

### One-sentence pitch

**Lanternwatch** is a cinematic lighthouse-keeper adventure where the player guides ships through a dangerous coast by reading the sea, aiming the beam, managing the lamp and generator, and decoding increasingly mysterious signals across a 12-night story.

### Creative direction and player fantasy

- Setting: Blackwater Reach, a fictional rocky island and shipping channel. It should feel lonely, beautiful, and dangerous—not horror-gore.
- Player character: the new keeper taking over a failing lighthouse. The story is about responsibility, isolation, and a pattern of signals that should not be there.
- Visual hook: warm Fresnel beam sweeping through cold fog, wet stone, distant ship lights, rain on glass, and a richly detailed keeper's room.
- Tone: grounded coastal realism with a restrained mystery. Story is delivered through short radio exchanges, logbook entries, and environmental clues; no long unskippable exposition.

### Core loop

A night is a compact watch shift of approximately 7–10 minutes:

1. **Prepare:** inspect weather, lamp condition, generator fuel, lens calibration, and the night's shipping forecast.
2. **Observe:** detect ships, buoys, distress flares, and signal patterns against the sea and fog.
3. **Guide:** rotate/aim the lighthouse beam with a dial or drag control, hold the correct bearing, and illuminate the safe channel long enough for the vessel to confirm the route.
4. **Respond:** select a foghorn or radio response when requested; decode simple signal patterns in later nights.
5. **Maintain:** spend a limited number of parts/fuel actions repairing the lamp, generator, lens, or foghorn between encounters.
6. **Debrief:** review safe arrivals, missed signals, resource use, logbook clue, stars, and unlocks.

### Primary gameplay systems

**Beam alignment**

- Sea chart is centred on the lighthouse; display 12 clearly readable compass sectors and a 0–359° bearing dial.
- Player rotates the beam using drag, left/right keys, a gamepad stick, or two large touch arrows. Add optional fine-adjust buttons.
- A target ship has a bearing and a safe-channel confirmation window. Default aim tolerance: ±8°; hold target for 1.2 seconds to register guidance.
- Beam motion has a little inertia, but the response must be learnable and consistent. Provide a calibration tutorial before introducing tight windows.
- Do not make success depend on a tiny pixel-perfect hit. Use a visible reticle, projected beam wedge, and clear “acquired / guiding / confirmed” states.

**Weather and visibility**

- Weather presets: clear, sea haze, dense fog, crosswind rain, heavy storm.
- Fog reduces visual range; it must not hide a target before the player has a fair chance to detect it. Use radar/sonar-like bearings, radio static, buoy flashes, and warning indicators as alternate clues.
- Wind and wave motion are visual/gameplay modifiers, not random excuses for missed input. A storm should change strategy, not make the game arbitrary.

**Lamp and generator**

- Lamp heat rises while using high intensity; too much sustained intensity forces a short cooldown.
- Generator fuel is a per-night planning resource. Baseline night should be comfortably completable with sensible use and at least one mistake.
- Lens condition affects clarity/lock time. Damage is telegraphed and repairable.
- Foghorn has a cooldown and limited high-power uses. It is a tactical fallback in fog, not a required spam button.

**Signal decoding**

- Early missions teach three unambiguous vessel patterns: routine passage, request for guidance, and distress.
- Later missions add false/misdirected signals and a short Morse-like pattern. Teach every pattern before testing it under pressure.
- Never make story-critical information rely on colour alone. Combine icon, rhythm, label, and audio cue.

### Modes and content

- **Story Campaign:** 12 nights, three acts, each night 7–10 minutes; target total first-play campaign length 90–120 minutes.
- **Endless Watch:** procedurally scheduled traffic and weather, with an increasing threat/traffic budget; high score and longest safe-watch records.
- **Training School:** Beam Calibration, Bearings & Compass, Fog Signals, Generator Management, Distress Response, Storm Procedures.
- **Free Watch:** sandbox with selectable weather, traffic density, and unlimited practice resources.
- **Daily Watch:** fixed seeded conditions; submit a result to Passport once per date.

Suggested story arc:

| Night | Title | New teaching / twist |
|---:|---|---|
| 1 | First Light | Basic bearings and one safe passage |
| 2 | Northbound | Two vessels and beam timing |
| 3 | The Red Buoy | Buoy identification and channel hazards |
| 4 | Static on the Line | Radio response and controlled foghorn use |
| 5 | Three Bells | Signal pattern recognition |
| 6 | The Empty Signal | False signal; verify before responding |
| 7 | Black Tide | Rain, low visibility, resource pressure |
| 8 | The Far Lantern | A second light source complicates bearings |
| 9 | No Wake | Multiple vessels with conflicting priorities |
| 10 | The Broken Lens | Repair under pressure |
| 11 | A Signal Home | Combine all learned systems |
| 12 | The Last Watch | Final multi-stage storm and story resolution |

### Progression and economy

Game-local currency: **Keeper's Salvage**. Award approximately 25–45 per completed night based on safe arrivals, signal accuracy, and resource discipline. Do not reward reckless high lamp output or random button spam.

Suggested upgrades (each has 2–3 levels; upgrades should reduce frustration, not invalidate skill):

| Upgrade | Effect | Cost |
|---|---|---:|
| Reserve Canister I / II | +10% / +20% starting generator reserve | 100 / 180 |
| Lens Polish I / II | Slightly clearer target indicator in fog | 120 / 220 |
| Servo Bearings I / II | Slightly less beam input inertia | 120 / 220 |
| Workshop Kit | One additional repair action per night | 260 |

Cosmetics: lighthouse paint, brass dial styles, keeper-room decor, beam tint (must preserve signal readability), logbook covers. All earned with Keeper's Salvage. No paid item and no gameplay-exclusive power.

### Level data example

Content must be data-driven. Example `data/nights/night-01.json`:

```json
{
  "id": "night-01",
  "title": "First Light",
  "chapter": 1,
  "briefing": "A routine northbound passage is due before midnight.",
  "durationTargetSeconds": 480,
  "weather": { "preset": "clear", "visibilityKm": 8, "windKph": 12, "rain": 0.0 },
  "resources": { "fuel": 100, "lampIntegrity": 100, "lensCondition": 100, "repairActions": 1, "foghornCharges": 1 },
  "objectives": [
    { "id": "safe-arrivals", "type": "safe-arrivals", "target": 1, "required": true },
    { "id": "no-false-response", "type": "false-response-count", "target": 0, "required": false }
  ],
  "encounters": [
    {
      "id": "cargo-01",
      "startSecond": 45,
      "vesselType": "coastal-cargo",
      "bearingDeg": 34,
      "bearingToleranceDeg": 8,
      "holdSeconds": 1.2,
      "signal": "routine-passage",
      "safeChannel": "east-buoy-channel",
      "deadlineSeconds": 80,
      "rewardSalvage": 24
    }
  ],
  "storyBeat": { "type": "radio", "speaker": "Harbour Control", "lineId": "night01-radio01" },
  "medalThresholds": { "bronze": 60, "silver": 80, "gold": 95 }
}
```

### Acceptance criteria

- A first-time player understands beam aiming and safe-channel confirmation in under two minutes.
- A complete night contains preparation, at least one meaningful guidance event, resource decisions, and a debrief.
- All 12 nights can be completed without an upgrade; upgrades are optional assistance.
- A missed encounter has a clear explanation and a recoverable consequence; no single random event can make a night unwinnable.
- Story flags, night unlocks, upgrades, and best medals persist after app restart.
- Endless mode is seedable and deterministic for a given seed.
- Every touch target is comfortable on a phone; no critical control requires hover.
- Night result submits one validated Passport run and one reward receipt.

---

## 4. Nightline Express — builder handoff

### One-sentence pitch

**Nightline Express** is a premium night-rail driving simulator with accessible but grounded train handling: drive a passenger service through mountain, forest, and coastal routes while obeying signals, speed limits, braking curves, station stops, weather, and the timetable.

### Creative direction and player fantasy

- Setting: Meridian Line, a fictional rail network running through a northern coastal region. Fictionalize the railway rulebook so the game does not falsely claim to teach a real operator's regulations.
- Player fantasy: sit at the controls of a powerful night train, read the line ahead, manage momentum, make smooth stops, and deliver passengers safely and on schedule.
- Visual hook: realistic cab lighting, instrument glow, reflective rails, signal lamps in rain, distant station platforms, tunnel transitions, and dawn at the end of a service.
- Tone: calm, focused, atmospheric; tension comes from speed, braking, visibility, and schedule pressure rather than combat.

### Core loop

A service run lasts approximately 4–8 minutes:

1. Read the service card: route, timetable, stopping pattern, weather, locomotive, and special notices.
2. Depart only when the platform/door state and signal permit.
3. Apply throttle progressively; watch speed, gradient, and upcoming restrictions.
4. Read signal aspects and plan braking early. The game should reward anticipation, not last-second reflex braking.
5. Sound horn at designated crossings/approaches; use lights appropriately.
6. Brake to the station stopping marker, select the correct door side, and hold the dwell requirement.
7. Complete the run; receive a service grade, passenger comfort score, punctuality, safety report, and Rail Credits.

### Driving and simulation model

Use SI units internally (`metres`, `seconds`, `kg`, `m/s`, `m/s²`). Display `km/h` and `m` to players. Use a fixed simulation timestep (for example 1/60 s) with accumulated frame time; do not tie physics to render FPS.

Starting reference train for balance:

| Parameter | Starting value |
|---|---:|
| Consist | 1 locomotive + 5 passenger coaches |
| Total mass | 345,000 kg |
| Maximum speed | 120 km/h |
| Low-speed traction acceleration cap | 0.45 m/s² |
| Service brake deceleration target | 0.65 m/s² |
| Emergency brake target | 0.90 m/s² |
| Comfortable passenger acceleration | ≤0.25 m/s² |
| Comfortable jerk target | ≤0.35 m/s³ |
| Default station stop tolerance | ±5 m |
| Default dwell | 20 s (accelerated presentation allowed) |

Use a simplified but coherent longitudinal model:

- `vNext = max(0, v + a * dt)`
- `distance += average(v, vNext) * dt`
- `a = tractionAcceleration(throttle, speed) - brakeDeceleration(brake) - gradeAcceleration - rollingDrag - aerodynamicDrag`
- `gradeAcceleration = 9.81 * gradeRatio` (positive grade ratio means uphill resistance; downhill is negative)
- traction falls with speed and is capped by the locomotive curve; brakes should feel progressive and predictable.
- clamp speed at zero; never allow reverse motion unless a specific shunting mode is deliberately added.
- use jerk/acceleration smoothing so a one-frame input does not instantly throw passengers around.

Avoid pretending this is a full railway physics engine. The objective is internally consistent handling with readable feedback and believable momentum.

### Fictional signal rulebook

Publish the in-game rulebook in Training and on the pause screen. This is a simplified rule set for Meridian Line, not real-world operator certification.

| Aspect | Meaning | Gameplay requirement |
|---|---|---|
| Clear (green) | Route clear to next signal | Respect the posted line speed |
| Approach (yellow) | Prepare for a possible stop | Be at or below 60 km/h by the next signal |
| Caution (double yellow) | Stop signal may follow | Be at or below 40 km/h by the next signal and be prepared to stop |
| Stop (red) | Do not pass the stop marker | Stop before the marker; passing it ends the safety grade |
| Restricted (white marker) | Special low-speed authority | Obey the route-specific restricted speed shown in the service card |

Signal distances and braking curves must be authored so a train obeying the previous aspect can stop safely. At the reference service-brake rate of 0.65 m/s², 120 km/h requires roughly 850 m of braking distance before adding reaction/comfort margin. Do not place an unavoidable stop signal inside an impossible braking envelope.

### Controls

**Desktop:** W/S or arrow up/down for throttle/brake; Space for service brake; X for emergency brake; H horn; L lights; C camera; Tab route map; Esc pause. Keep rebindable controls.

**Touch:** large vertical combined power/brake lever, separate clearly guarded emergency brake, horn and light buttons, optional simplified “hold to brake” control, and a route preview. Controls must not cover the speedometer, next signal, or stopping marker.

**Gamepad:** left stick or D-pad for power/brake; face button for horn; shoulder for camera; menu for pause.

### Modes and content

- **Career:** 10 authored services, 3 route regions, increasing operational complexity; story comes through dispatch messages and passenger/service events.
- **Free Drive:** choose route, time, weather, locomotive, stopping pattern, and traffic density.
- **Timetable Challenge:** fixed route/seed and stricter punctuality/safety targets; leaderboard is local unless an online service is intentionally built later.
- **Training:** six lessons—Cab Basics, Smooth Acceleration, Service Braking, Signal Reading, Station Stops, Wet Rails & Gradients.
- **Replay / Ghost:** replay the player's own best run and compare speed/brake application points. Do not require an online opponent.

Suggested career progression:

| Service | Route / lesson | New element |
|---:|---|---|
| 1 | Harbour Terminal | Controls, departure, simple stop |
| 2 | Pineglass Local | Timetable and two stops |
| 3 | North Cut | Signal approach and braking |
| 4 | Rainline | Wet rails and longer stopping distance |
| 5 | Summit Pass | Sustained gradients and speed zones |
| 6 | The Long Tunnel | Visibility, lights, and route anticipation |
| 7 | Freight Crossing | Crossing horn and restricted speed |
| 8 | Late Connection | Tight but fair timetable, multiple stops |
| 9 | Storm Coast | Adverse weather and signal sequence |
| 10 | Last Train Home | Combined systems and story finale |

### Route data example

Example `data/routes/harbour-terminal.json`:

```json
{
  "id": "harbour-terminal",
  "title": "Harbour Terminal",
  "lengthMetres": 6200,
  "defaultTrainId": "meridian-mk1",
  "environment": { "timeOfDay": "night", "weather": "clear", "ambientVisibilityMetres": 1800 },
  "segments": [
    { "fromM": 0, "toM": 900, "gradePercent": 0.0, "speedLimitKph": 40, "surface": "standard" },
    { "fromM": 900, "toM": 3200, "gradePercent": 0.4, "speedLimitKph": 80, "surface": "standard" },
    { "fromM": 3200, "toM": 5000, "gradePercent": -0.6, "speedLimitKph": 100, "surface": "wet-risk" },
    { "fromM": 5000, "toM": 6200, "gradePercent": 0.0, "speedLimitKph": 40, "surface": "platform-approach" }
  ],
  "signals": [
    { "id": "S01", "atM": 700, "aspect": "clear", "nextAspect": "approach" },
    { "id": "S02", "atM": 2600, "aspect": "approach", "nextAspect": "stop" },
    { "id": "S03", "atM": 4400, "aspect": "stop", "nextAspect": "clear" }
  ],
  "stations": [
    { "id": "harbour-platform", "atM": 5900, "stopToleranceM": 5, "dwellSeconds": 20, "doorSide": "left", "required": true }
  ],
  "events": [
    { "id": "crossing-01", "type": "horn-marker", "atM": 3700, "leadMetres": 300 }
  ],
  "timetable": { "departAtSeconds": 0, "arrivalTargetSeconds": 390 }
}
```

### Scoring and economy

Game-local currency: **Rail Credits**. Award for safe operation, punctuality, smooth handling, correct horn/light use, and stopping accuracy. Penalize unsafe actions clearly and proportionately.

Suggested service score out of 100:

- Safety and signal compliance: 40 points
- Speed-limit compliance: 20 points
- Station stopping and dwell: 15 points
- Timetable performance: 15 points
- Passenger comfort / smoothness: 10 points

Suggested grades: A 90–100; B 80–89; C 65–79; D below 65. A red-signal violation or emergency stop abuse caps the grade at D; it should not silently erase all progression.

Rail Credits reward: approximately 30 for a completed service, +0–20 for grade, +0–10 for optional challenge objectives. Use credits for liveries, cab décor, headlight styles, horn packs, and optional locomotive variants. Any locomotive with different handling must be unlockable through play and have an explicit spec card; no paid upgrades.

### Acceptance criteria

- Fixed-timestep simulation behaves consistently at 30, 60, and 120 render FPS.
- Train cannot accelerate through a stop state, travel at negative speed, or pass a red marker without a clear violation state.
- Every signal sequence is physically brakeable from the preceding legal approach state.
- A new player can complete the first training lesson without reading a wall of text.
- The route map always shows current position, next restriction, next signal, and next station.
- Stop grade is calculated from signed distance to the platform marker, not a vague visual estimate.
- Wet weather changes braking/adhesion transparently and is introduced in training before career use.
- Career progress, best service grades, unlocked routes, settings, and purchases persist.
- A run's score/reward payload is deterministic for a fixed route seed and recorded input trace.

---

## 5. Premium art direction bible

### The Midnight Arcade identity

The shared identity is **cinematic nocturne with tactile warmth**: dark environments, precise points of light, rich materials, deliberate typography, and strong gameplay readability. Individual games may have their own accent palette, but their UI and presentation should still feel like the same arcade family.

### Visual pillars

1. **Grounded materials:** brushed metal, worn paint, glass, wet stone, leather, paper, wood, water, and fabric should have distinct responses to light. Avoid generic glossy plastic everywhere.
2. **Lighting with purpose:** use a few strong motivated light sources, local pools of warm illumination, controlled bloom, and atmospheric depth. Gameplay-critical objects receive a clarity treatment so they remain legible.
3. **Layered environments:** foreground / gameplay plane / background separation, subtle parallax, depth haze, environmental motion, and small animated details.
4. **Premium restraint:** use particles, glow, camera shake, and screen flashes sparingly. Every effect needs a gameplay or emotional purpose.
5. **Readable silhouettes:** ball, cue, train, signal, ship, hazard, card, and button silhouettes must read instantly at phone size.

### Palette system

- Shared base: midnight navy, charcoal, blue-black, slate, and warm off-white.
- Shared highlight: restrained amber / brass for reward, interactable, and warm practical light.
- Shared informational states: distinct green / amber / red plus shape/icon/label—not colour alone.
- Each game's accent can vary, but reserve high-saturation hues for actionable items, hazards, and important feedback.
- Avoid placing low-contrast grey text on busy art. Put critical text on quiet surfaces or use a subtle opaque plate.

### UI and typography

- The shell owns consistent button geometry, panel treatment, corner radius, icon family, focus rings, modal behavior, toasts, and sound feedback.
- Use one display face for game titles and one highly legible UI face for controls/body. Prefer bundled/openly licensed fonts and record the license in the asset manifest.
- Title hierarchy: game title → mode → primary action → supporting information. Do not put five equally loud buttons on one screen.
- Minimum touch target: 44×44 CSS px; aim for 48–56 px for primary in-game controls.
- Provide keyboard focus, clear selected/disabled states, text labels for icon-only controls, and a reduced-motion option.

### Asset production standards

- Every asset has a stable ID, source file, output file, dimensions, format, license/source note, and owning game in a manifest.
- Generate a coherent asset pack, not isolated images with drifting styles. Produce character/vehicle/environment turnarounds and lighting references before mass generation.
- Keep UI text out of generated art; render text as UI so it stays sharp, localized, and accessible.
- Use transparent PNG/WebP for sprites and UI, optimized WebP/AVIF for backgrounds where supported, and vector SVG for icons/diagrams.
- Bundle fallback/placeholder assets so one missing optional image never blocks boot.
- Ship game-local art with each game and include it in the offline package; avoid remote image URLs at runtime.

### Performance targets

- 60 FPS target on a representative mid-range Android device; stable 30 FPS fallback is acceptable for visually heavier scenes.
- Cap device pixel ratio at 2 by default; allow adaptive render scale if frame time exceeds budget.
- Avoid large per-frame allocations; pool particles/projectiles; pause simulation and audio when backgrounded.
- Set per-game compressed initial asset budgets. Suggested starting target: 8–20 MB per game, with larger packs justified by visible quality and APK constraints. Lazy-load nonessential content on web; bundle all required content for offline APK.
- Test at 360×640, 390×844, 412×915, 800×450, 1280×720, and ultrawide. Respect safe areas and orientation locks.

### Sound bible

- Each game needs a distinct ambient bed, readable gameplay cues, menu navigation sound, success/failure feedback, and a satisfying results sting.
- Support master/music/SFX levels and mute; remember settings.
- Duck music under critical instructions and radio/dispatch dialogue. Avoid clipping and repetitive high-frequency tones.
- Keep a no-audio path fully playable: all vital cues need a visual counterpart.

### Game-specific accents

- **Lanternwatch:** deep ocean blue, fog silver, lamp gold, weathered brass, amber cabin light; volumetric-style beam and wet glass, with a calm but tense soundscape.
- **Nightline Express:** graphite, instrument green, signal red/amber/green, steel blue, warm station sodium lights; realistic cab panel and rail reflections, restrained mechanical sound.

---

## 6. QA and balance checklists

### Shared release gate — every game

- [ ] Cold start from hub; no console-breaking errors or missing assets.
- [ ] All menu buttons work; every advertised mode is selectable or clearly marked locked.
- [ ] How-to-play covers every required input and can be reopened.
- [ ] Keyboard, mouse/pointer, touch, and gamepad behavior are correct where claimed.
- [ ] Pause/resume, app backgrounding, orientation change, and return-to-hub do not corrupt state.
- [ ] Every settings option actually changes behavior and persists after restart.
- [ ] Sound works after a user gesture; mute/master volume are respected.
- [ ] Save survives reload, APK restart, and offline launch.
- [ ] Duplicate completion events do not duplicate tokens, XP, local credits, or achievements.
- [ ] Import/export validates schema and malformed JSON cannot damage an existing profile.
- [ ] No critical gameplay information depends only on colour, audio, or vibration.
- [ ] UI is readable at small phone sizes; no control is obscured by the notch, gesture bar, or game viewport.
- [ ] Performance is stable on a lower/mid-range Android device; long sessions do not leak memory.
- [ ] A fresh profile can complete the opening content without a softlock.
- [ ] Results page accurately reports the score, grade, rewards, unlocks, and next step.
- [ ] Offline test confirms no required runtime network calls.

### Lanternwatch — genre-specific QA

- [ ] Bearing readout, target bearing, compass sectors, and beam direction use the same coordinate convention.
- [ ] Aim tolerance and hold duration are forgiving in training and scale only after teaching.
- [ ] Beam reticle remains visible against fog, rain, waves, and light bloom.
- [ ] A target never spawns already outside the viable response window.
- [ ] Signal patterns are taught before they are tested; false signals are distinguishable through evidence.
- [ ] Fuel, heat, lens wear, repair parts, and foghorn cooldown have clear meters and thresholds.
- [ ] No resource combination can make a required campaign objective impossible.
- [ ] Failure explains what went wrong; retry preserves legitimate progression but doesn't double-award currency.
- [ ] Procedural endless mode uses seeded event schedules and has no impossible encounter chains.
- [ ] Story flags and logbook clues are consistent after replaying an earlier night.
- [ ] Visual effects do not hide ship silhouettes, buoys, bearing cues, or confirmation state.

### Nightline Express — simulator QA

- [ ] Fixed timestep and accumulated delta keep simulation stable under frame drops.
- [ ] Speed never becomes negative; braking never increases speed; acceleration and jerk stay bounded.
- [ ] Grade sign convention is documented and applied consistently.
- [ ] Service/emergency brake response is predictable and shown in training.
- [ ] Signal sequence, signal distance, speed restriction, and braking envelope are validated automatically.
- [ ] No authored stop is impossible from the last legal approach point.
- [ ] Overspeed checks include segment boundaries and do not miss brief violations between frames.
- [ ] Station stop scoring uses distance to stop marker and door-side state.
- [ ] Timetable scoring allows a small realistic tolerance and cannot reward unsafe speeding.
- [ ] Wet rail and gradient effects are taught and communicated before they affect a score.
- [ ] Horn/light markers are visible far enough in advance to be actionable.
- [ ] Route restart and replay reset every simulation variable, signal state, and timetable clock.

### Chess QA

- [ ] All legal/illegal moves, check, checkmate, stalemate, castling, en passant, promotion, repetition, 50-move rule, insufficient material, and draw offers are handled.
- [ ] Board coordinates, orientation flip, drag/drop, tap-to-select, undo, hints, and promotion UI work on touch and desktop.
- [ ] Puzzle solutions validate exact move sequence or acceptable equivalent lines; no false-positive win state.
- [ ] Campaign difficulty curve is measured by actual puzzle/engine strength, not just chapter labels.
- [ ] Training position can be reset and hint penalties are explained.

### Pool QA — 8-ball / 9-ball

- [ ] Ball collision, cushion response, pocket detection, spin, cue elevation, and friction are stable across frame rates.
- [ ] No ball tunnelling at high speed; collision ordering is deterministic enough for repeatable shots.
- [ ] 8-ball rules: break, open table, group assignment, legal object ball, called pocket policy, fouls, scratch, 8-ball early pot, and 8-ball on break are explicitly specified.
- [ ] 9-ball rules: lowest-ball-first, push-out (if supported), fouls, ball-in-hand, 9-ball on break, and combo pots are explicitly specified.
- [ ] Turn changes and ball-in-hand placement cannot leave a ball overlapping another ball or pocket geometry.
- [ ] Cue aim, power, spin, and shot preview remain usable on a phone.
- [ ] League tables, match progression, and shop purchases persist without duplicate rewards.

### Ludo QA

- [ ] Token entry, safe squares, home lane, exact-count finish, captures, blockades (if supported), bonus rolls, and turn order match the selected ruleset.
- [ ] Rules variant is documented; do not mix house rules silently.
- [ ] AI takes legal turns, doesn't stall, and has difficulty levels that change strategy rather than dice fairness.
- [ ] Undo is disabled after a committed move unless the mode explicitly permits it.
- [ ] Online play is not advertised unless networking and disconnect recovery exist.

### Simulator QA — Motherlode Mine, Midnight Fishing, Money Tycoon

- [ ] Every activity has a clear collect → process/prepare → sell/bank → reinvest loop.
- [ ] Input/resource costs are visible before confirming an action.
- [ ] All production, yield, sale, durability, and upgrade formulas are bounded and tested with min/max inputs.
- [ ] No negative inventory, duplicated item, infinite-money loop, or sale-before-ownership exploit.
- [ ] Save is atomic across inventory, cash, upgrades, and mission state.
- [ ] Offline progress (if offered) has a documented cap and cannot create absurd time-skip rewards when the device clock changes.
- [ ] Progression has meaningful choices; upgrades should create new decisions, not only larger numbers.
- [ ] The first useful upgrade arrives quickly; late game does not become a repetitive click wall.
- [ ] Fishing species/ore/value tables are data-driven and rarity is communicated fairly.
- [ ] Tycoon income, upkeep, wages, demand, and stock are shown clearly enough to explain profit/loss.

### Economy and shop QA — all genres

- [ ] Global Tokens, local currency, and XP never get mixed or silently converted.
- [ ] Every transaction has a unique ID and is idempotent.
- [ ] Price is shown before purchase; double taps cannot double-buy.
- [ ] No paid currency, real-money purchase, paywall, energy timer, or cash-only shortcut.
- [ ] Cosmetics never obscure playfield information or reduce accessibility.
- [ ] Reward tables are tested at poor, average, and excellent performance.
- [ ] Repeatable low-effort loops do not outperform intended meaningful play.

---

## 7. Required handoff packet for every builder subagent

Each game branch must include:

1. `game.json` manifest and protocol version.
2. One-page concept lock and core-loop diagram.
3. Mode/menu map including all settings.
4. Data schema plus at least two authored sample content files.
5. Asset manifest with source/license notes and offline paths.
6. Save schema and migration strategy for that game.
7. Economy table with reward rates, costs, and unlock gates.
8. Controls matrix for desktop/touch/gamepad.
9. QA checklist and automated tests for critical rules.
10. A vertical-slice build with first mission complete, results screen, and Passport integration.
11. Known issues list; never mark an untested feature as complete.

### Definition of done

A game is release-ready only when the vertical slice expands into the advertised content, all menu paths work, all modes described in the UI exist, the complete campaign or progression loop is finishable, the economy has been tested, the save is resilient, the visual/audio polish is coherent, and web + offline APK builds pass the same acceptance suite.

---

## 8. Immediate task tickets

### Platform / integration owner

- [ ] Audit current repo(s), deployment settings, and APK build path; name the canonical source of truth.
- [ ] Inventory all shipped and in-progress game folders and list their actual engine, entry point, persistence, and missing systems.
- [ ] Publish `arcade-contract` v1, manifest validator, message allowlist, and mock Passport host.
- [ ] Add profile schema versioning, migration tests, duplicate-reward protection, and safe JSON import/export.
- [ ] Add automated web/offline APK smoke tests and a single release manifest.

### Lanternwatch owner

- [ ] Implement first-light tutorial and Night 1 only.
- [ ] Build beam aiming, one ship event, channel confirmation, fuel/heat, and results.
- [ ] Add a complete title/menu/settings/pause/results path before making Night 2–12.
- [ ] Run the acceptance criteria and record a 60–90 second gameplay capture for review.

### Nightline Express owner

- [ ] Implement cab UI and a 1 km test track with throttle, service brake, speed limit, and station marker.
- [ ] Validate fixed-step physics and signal/braking-envelope calculations in unit tests.
- [ ] Build one complete Harbour Terminal service and six training lessons before expanding the route map.
- [ ] Capture a 60–90 second gameplay run with a stop and results screen for review.

### Art/audio owner

- [ ] Produce one shared UI sample screen, one Lanternwatch environment key art sheet, one Nightline cab key art sheet, and corresponding asset manifests.
- [ ] Agree on title lockup, font pairing, panel/button system, lighting reference, and audio loudness targets before generating full asset packs.

---

**End of handoff.** Treat the numbers as initial tuning values, not sacred truths; instrument playtests and adjust based on observed completion rates, device performance, and player comprehension.
