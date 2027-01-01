# Free Offline Games — Council Review and Seat Assignments

## Repository review

Public repository: https://github.com/muse-kx2n/free-offline-games

Observed top-level organization:
- individual game directories (including `midnight-fishing/`)
- `arcade/` hub and Passport
- `arcade/worldkit/` shared modules
- `tests/`
- `docs/`
- `COUNCIL.md`, `README.md`, root `index.html`

Strengths:
- Static HTML/CSS/JS; no mandatory build system to deploy the games.
- README documents local static-server use and Node test commands.
- World Kit modules are dependency-light and exported for browser + Node use.
- Existing fish data/logic is separate from the monolithic canvas/DOM game shell.
- Council charter already establishes owner/release authority, no automatic model authority, independent critique and regression tests for significant fixes.

Changes needed:
1. COUNCIL.md roster is stale: it names G, Muse, ChatGPT and Grok only. Add provisional seats for DeepSeek, Qwen, Kimi and Mistral after model/version calibration.
2. Build history is stale relative to the current repo state reported by Muse: Money Commercial Empire is live, Pool physics-2 landed, World Kit adapters are wired, and Fishing Harbor is the next design/build.
3. Add contribution rules: branch/PR only, one accountable implementer per ticket, separate reviewer, test evidence, no direct production deploys by reviewer models.
4. Add source-of-truth policy: GitHub repository + PR/issue + `docs/council/DECISIONS.md` are authoritative. Chat transcripts are not canonical records.
5. Add privacy policy: never include API keys, OAuth codes, session cookies, personal inbox data or private account identifiers in repo/council prompts. Use scoped read-only access by default.
6. Keep COUNCIL.md short; move audits, prompts, design specs, decision records and work orders under `docs/council/`.

## Proposed council seats

| Member | Seat | Accountable for | First work order |
|---|---|---|---|
| G | Product owner / final release authority | Direction, blind playtests, accept/reject | Five-world release + Fishing Harbor player requirements |
| Muse | Council chair / delivery owner | Implementation coordination, integration, tests, deployment | Create tickets/branches, assign implementers, maintain decision log |
| ChatGPT | Systems architect / game designer | Architecture, progression, economy design, UX, production specs, reference code | Fishing Harbor build brief + cargo/economy module (delivered separately) |
| Grok | Red-team auditor | Exploits, balance attacks, code review, adversarial scenarios | Audit Fishing Harbor price surfaces, contracts, freshness and double-sale exploits |
| DeepSeek | Algorithm and invariants verifier (provisional) | Deterministic logic review, property/fuzz tests, conservation proofs | Property-based tests for cargo lots, transfer, process, sale and rollback |
| Qwen | Mobile UX and compatibility reviewer (provisional) | Touch controls, responsive layout, accessibility, Android/browser QA | Xiaomi-first harbor control/HUD review; test control discoverability and safe-area layouts |
| Kimi | Narrative and content continuity lead (provisional) | Campaign arc, NPC voice, dialogue, quest consistency, content volume | 12-mission Old Bram/lost fleet story bible and dialogue pass |
| Mistral | Performance, offline and reliability reviewer (provisional) | Runtime budget, memory, storage quota, APK/offline robustness, static-code hygiene | Fishing Harbor canvas/render/storage/APK risk audit |

These are provisional responsibilities, not claims about an exact model's capabilities. Calibrate each model on one small review before increasing its authority. The seat follows the deliverable, not the provider brand.

## Work-order rules

- Every task has one implementer and at least one independent reviewer.
- Reviewers may propose code but cannot approve their own work.
- No model gets direct write/deploy access to `main` by default.
- Use short-lived feature branches and PRs; Muse integrates after tests.
- G owns product acceptance; technical test passes do not substitute for G's playtest.
- Each audit separates confirmed defects, reproducible risks and speculation.
- Each accepted fix adds a regression test.
- Record disagreements and decision rationale in `docs/council/DECISIONS.md`.
- Each work order links its target files, before/after measurements, tests and release impact.

## Council Room vs ChatHub ruling

**Use both for different jobs, with the repository as the source of truth.**

- ChatHub is suitable for fast parallel first-round opinions: ask the same bounded question to several models and compare their answers. Its public site advertises multiple simultaneous AI replies, file analysis, web search and code preview. It is a comparison surface, not the project's canonical issue/PR/decision system.
- Council Room should be the durable project workflow: a shared brief, independent first round, cross-critique, decision card, assigned work order, artifacts/PR links, test evidence and release gate.
- Do not build a large custom Council Room application yet. Start with GitHub Issues/PRs + `docs/council/DECISIONS.md` + a stable prompt template. Add a thin Council Room UI only when repetitive orchestration costs more than maintaining it.
- If using a ChatHub group chat, all members should answer the first round independently before seeing other answers. Then provide the anonymized/ordered critiques and ask each model to revise with reasons. Preserve dissent.
- Never treat a majority vote as proof. Code, deterministic tests, benchmarks and G's playtest decide.
- Send public repo code/specs freely; keep provider secrets, OAuth codes, cookies, account emails and private personal data out of ChatHub, prompts and repository files.

## Suggested update to COUNCIL.md

Add the four provisional seats and replace stale build history with a dated, verified state. Keep the Economy Standard v1 section as-is unless a test demonstrates that one of its definitions needs refinement. Add the following rule:

> Every council member works through a named seat and bounded work order. One member implements; a different member reviews. GitHub PRs, accepted tests and `docs/council/DECISIONS.md` are the authoritative record. Model agreement is not acceptance; G is the final product release gate.

Suggested directories:

```text
docs/council/
  DECISIONS.md
  AUDIT-01.md
  AUDIT-02.md
  model-seats.md
  work-orders/
    FH-01-fishing-harbor.md
    FH-02-fishing-economy-audit.md
    FH-03-cargo-invariants.md
    FH-04-mobile-accessibility.md
    FH-05-campaign-story.md
    FH-06-offline-performance.md
```
