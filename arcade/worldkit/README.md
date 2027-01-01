# Midnight World Kit (WK-05)

Shared interfaces extracted from Timber Empire, Motherlode Mine and
Nightline Express. **Modular runtime, not a universal engine** (ChatGPT) and
**no copy-paste economy/crew/machine/persist per game** (Grok Audit 01).
A game opts into the modules it needs; proven physics/rules engines stay
game-specific.

| Module | Global | Contract |
|---|---|---|
| `persistence.js` | `WorldKitPersistence` | Versioned envelope saves, atomic tmp+readback commit, backup recovery, stepwise migration, newer-version refusal, raw-string store for games with their own serialize(), idempotency + offline claim tokens with cooldown |
| `economy.js` | `WorldKitEconomy` | Reason-coded ledger, single-use transaction ids (duplicate grants rejected), no-negative-balance debits, price-multiplier cap **×8**, processed/raw ratio guard **≤1.8×** |
| `crew.js` | `WorldKitCrew` | Data-driven roles + wage bill, job claim table with **expiring TTL** (no orphaned reservations), funds-recovery machine `ACTIVE → RESTING → FUNDS_AVAILABLE → RESUMED`, new-hire efficiency ramp |
| `production.js` | `WorldKitProduction` | Capacity buffers, atomic transfers, machines with recipe/throughput/opex and stall states (`running`, `running-slow`, `no-input`, `output-full`, `paused-no-funds`, `not-built`); whole-cycle conversion conserves inventory |

All modules: zero dependencies, browser-global + Node `module.exports`
(same pattern as `../passport.js`), injectable clock/storage for tests.

## Include order (game page)

```html
<script src="../arcade/passport.js"></script>
<script src="../arcade/worldkit/persistence.js"></script>
<script src="../arcade/worldkit/economy.js"></script>
<script src="../arcade/worldkit/crew.js"></script>
<script src="../arcade/worldkit/production.js"></script>
<script src="../arcade/worldkit/timber-adapter.js"></script>      <!-- or motherlode-adapter.js -->
<script src="engine.js"></script>
<script src="game.js"></script>
```

## Integration status (WK-05)

- **Adapters shipped, games not yet rewired.** An economy-hardening builder
  was editing Timber/Motherlode concurrently, so WK-05 deliberately made
  **zero edits** to those games to avoid clobbering its Grok ratio fixes.
  `timber-adapter.js` / `motherlode-adapter.js` wrap each game's existing
  serialize()/save-key in the atomic raw store + offline claim ledger and
  are contract-tested against the real engines. Wiring a game = add the
  script tags above and replace its hand-rolled save/load block with
  `adapter.save(state)` / `adapter.load()` (exact snippets in each adapter
  header). Save format and keys are unchanged, so existing saves keep working.
- **Next integration step** (after the economy builder lands): wire Timber
  and Motherlode save/load through the adapters, move their `ledgerPush`
  onto `WorldKitEconomy.createLedger` with transaction ids for quest/
  mission/offline grants, replace `claimedBy` bookkeeping with
  `WorldKitCrew.createClaimTable`, and drive crusher/smelter/sawmill from
  `WorldKitProduction.createMachine`. Money Tycoon should consume the
  modules directly instead of re-implementing them.
- Nightline already has save-v2 + backup + ledger; it can adopt the raw
  store and ledger ids the same way. Its signal/block authority stays
  game-specific (Grok: promote it as the reference, don't generalize it).

## Contract tests

`hidden_files/worldkit-test.js` — persistence migration/backup/atomicity/
idempotency, ledger duplicate rejection + caps, claim expiry/recovery,
machine buffer conservation, adapter round-trips against the real
Timber/Motherlode engines, source/deploy copies identical.
