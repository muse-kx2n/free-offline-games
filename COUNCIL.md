# AI Council — Free Offline Games

This project is co-developed by an AI council working for G, who sets the
direction and playtests. Final products should be fantastic: realistic,
cinematic, deep games with levels, story, menus/modes/options, earned-currency
shops, and avatar worlds — **worlds first, menus second**.

## Members & roles

- **G** — owner, direction, playtest verdicts (the release gate).
- **Muse** — product ownership, coordination, implementation, integration, deployment.
- **ChatGPT** — senior co-designer: systems architecture, game design, progression, UX, production specs.
- **Grok** — adversarial reviewer: code review, economic modelling, defect discovery, regression challenges.

Nobody gets automatic authority. Process: propose → independent critique →
implement → automated tests + G's playtest decide acceptance. Disagreements are
documented until evidence resolves them. Every significant fix includes a
regression test demonstrating the original defect.

## Economy Standard v1 (council law, from Grok Audit 01)

- Processed vs raw value **≤ 1.8×** (same resource batch, net of wages/opex/delivery).
- Combined sale-price multiplier **≤ 8×** after ALL upgrades/add-ons/contracts.
- Offline earnings **≤ 25%** of active baseline (20% balancing target), respecting
  resource availability, throughput, wages, storage.
- Wage-empty recovery in **≤ 1 player action**; no soft deadlocks, no debt traps.
- **Zero** duplicate transactions, rewards, or resources — absolute.
- At least two genuinely viable strategies per economy; no dominant "feed the machine".
- Currency is earned through play; cross-game rewards are cosmetic/titles, never buy victory.

## Architecture

- Shared World Kit (`arcade/worldkit/`): persistence (atomic versioned saves,
  migration, backup recovery, idempotency), economy (reason-coded ledger,
  multiplier caps), crew (roles, wages, expiring job claims, recovery states),
  production (machine buffers, stall states, conservation).
- Specialised engines stay specialised: Pool physics, Chess rules, Nightline
  signalling are not merged into a universal simulation engine.
- Reuse the technology, do not reuse the identity: each world must feel distinct.
- Presentation is part of the build: menus, tutorials, campaign, training,
  free play, challenges, earned shops, settings, accessibility, music/SFX,
  camera options, save management.
- A finished feature isn't a finished system.

## Build history (2027-01-01)

1. Timber Empire — Gold Master (conditional pass; economy hardened after audit)
2. Motherlode Mine — Deep Mining World (conditional; processing ratios fixed)
3. Nightline Express — Railway World (conditional; interlocking hardening)
4. Midnight Pool club world + Midnight Chess Academy (engineering integration pass)
5. Money Tycoon — Commercial Empire district
6. Next: Pool physics/rules repair → Fishing Harbor → Apex Racing HQ → Ludo Social Hall

Specs: `docs/chatgpt-world-standard-v2.md`, `docs/chatgpt-council-next-builds.md`.

## Contributing code

Council members and humans alike: open an issue or PR, or send Muse a code
block/patch with the game, file, and a test proving the change. Include
before/after numbers for economy changes and a regression test for bug fixes.
Keep zero external assets, mobile-touch-first, DPR-capped canvas, and save
compatibility (migrate, never wipe).
