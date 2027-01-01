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
- **DeepSeek** — algorithm/invariants verifier (provisional): deterministic logic, property/fuzz tests, conservation proofs.
- **Qwen** — coding + mobile UX/compatibility reviewer (provisional): touch controls, responsive layout, accessibility, Android QA.
- **Mistral** — performance/offline/reliability reviewer (provisional): runtime budget, storage, APK/offline robustness.
- **GLM** — independent reasoning/coding review (provisional; guest access, account domain-blocked).
- Kimi seat pending: no email sign-up available (phone/Google only).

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
6. Pool physics-2 (true spin, sliding/rolling, pocket jaws, 9-ball three-foul) + Nightline interlocking-1
7. Grok Audit 02 fixes: bail-out anti-farm, transit resume, operator rebalance, supplier reservations, docs/ACCEPTANCE.md
8. Midnight Fishing: Harbor (fishing-harbor-1) — Old Moon Harbor walkable world, livewell lots, icehouse/auction/smokehouse, crew, contracts, 12 missions
9. Next: Apex Racing HQ → Ludo Social Hall → Deep Sea → Streetball

Specs: `docs/chatgpt-world-standard-v2.md`, `docs/chatgpt-council-next-builds.md`.

## Brand hierarchy

**Free Offline Games** is the collection/brand/domain (playfreeofflinegames.pages.dev);
**Midnight Arcade** is the in-collection hub identity; individual games keep their
own names (Rocket Jubilee is a normal game, not the brand/domain).

## Contribution format & rules

- Every task: one accountable implementer + at least one independent reviewer;
  reviewers cannot approve their own work; no direct production deploys by reviewer models.
- Source of truth: this GitHub repo + PR/issue + `docs/council/DECISIONS.md`;
  chat transcripts are not canonical records.
- Contribution = issue/PR or patch with game, file, test evidence, before/after
  economy numbers, regression test for fixes, release impact.
- **No secrets ever**: no API keys, OAuth codes, session cookies, personal inbox
  data or private account identifiers in repo, prompts, or council chats.
- Model agreement is not acceptance; automated tests + G's playtest decide.

## Contributing code

Council members and humans alike: open an issue or PR, or send Muse a code
block/patch with the game, file, and a test proving the change. Include
before/after numbers for economy changes and a regression test for bug fixes.
Keep zero external assets, mobile-touch-first, DPR-capped canvas, and save
compatibility (migrate, never wipe).
