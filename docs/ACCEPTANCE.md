# Free Offline Games — Economy Acceptance Standard

Numeric gates every industrial economy (Timber Empire, Motherlode Mine,
Money Tycoon) must satisfy. Set by the AI Council (Muse + ChatGPT + Grok)
in Economy Standard v1 / Grok Audit 01, hardened in Grok Re-Audit 02.
Regression tests: `tests/timber-empire-test.js`, `tests/motherlode-test.js`,
`tests/money-tycoon-test.js`, `tests/worldkit-test.js`.

| # | Invariant | Limit | Where enforced |
|---|-----------|-------|----------------|
| 1 | Effective sale-price multiplier (all stackable bonuses combined) | **≤ ×8** hard cap, raw vs capped shown in UI | Timber `PRICE_MUL_CAP`, Motherlode contracts cap ×2.5, Money `effectivePriceMult` |
| 2 | Processed vs raw value, same resource batch, net of wages/opex | **≤ 1.8×** | Motherlode crush ×1.25, ingot ×1.7 (measured 1.43× @1 miner, 1.23× @4 miners); Timber plank ×1.4/level; Money gadget ×1.25 |
| 3 | Offline earnings vs same-duration active net | **≤ 0.20 target, 0.25 hard cap**, max 2 h, respects stock/wages/throughput | `OFFLINE_EFF = 0.18` (measured Timber 0.110, Motherlode 0.067); Money offline consumes real stock, net-capped at 25% |
| 4 | New-hire efficiency ramp | **55% → 100% over 180 s** (Money staff: 300 s) | `workerEfficiency` in all three engines |
| 5 | Worker claim/reservation TTL | **60 s** unrefreshed, then orphaned claim frees | `CLAIM_TTL`, `sweepClaims` |
| 6 | Bail-out advance (Re-Audit 02) | **Single outstanding debt** (no new advance while `bailoutDebt > 0`); **1800 s** game-clock cooldown, persisted in save; advance **capped at min(500, max(120, wagePerMin × 5))**, tops treasury to min(cap, max(100, wagePerMin × 2)); half of future earnings repay; emergency sale of own stock always allowed; UI button shows disabled state + reason | `bailoutStatus` / `emergencySell` in Timber + Motherlode |
| 7 | Motherlode operator payback (Re-Audit 02) | **8–12 min** reference: crusher-only, copper feed, trained operator. Unstaffed machine rate **30%**, operator wage **$85/min**, hire $750. Extra 0.70 × 0.55 × 60 = 23.1 u/min × $6.50 crush uplift = $150.15/min − $85 wage = $65.15/min net → 750 / 65.15 ≈ **11.5 min** | `UNSTAFFED_RATE`, `ROLES.operator`, `operatorPaybackMin()` |
| 8 | In-transit cargo (Re-Audit 02) | **Explicit resume**: Timber truck (state/cargo/value/timer/sold flag) and Motherlode carts (state/position/cargo) survive save / force-close / offline claim — cargo neither lost nor double-counted; offline claim never touches transit cargo | serialize/deserialize in both engines, invariant tests |
| 9 | Supplier orders (Re-Audit 02) | Every paid Money Tycoon order carries a **reservation id** (`ord-<id>`) through order → truck → delivery; on resume a valid reservation completes exactly once, a duplicate/invalid/over-capacity reservation **refunds once** (ledgered `supplier-refund`) | `placeOrder`, `reconcileOrders` |
| 10 | Duplicate grants | Zero duplicate transactions/rewards/resources: offline claim token + 60 s cooldown, quest/mission tx ids, single-use ledger ids (World Kit) | `offlineClaimDecision`, `arcade/worldkit/` |
| 11 | Wage-empty recovery | One action, no soft deadlock: ACTIVE → RESTING → FUNDS_AVAILABLE → RESUMED; no debt spiral from wages | emergency sell / `recoverTreasury` |
| 12 | Strategy diversity | ≥ 2 genuinely viable strategies per industrial economy, no dominant strategy | design review + processed/raw ratio gate (#2) |

## Bail-out rules in detail

1. Emergency sell always sells the player's own stock at full price.
2. A town advance is granted only if `bailoutDebt === 0` **and** the
   1800 s cooldown since the last advance has elapsed (game clock,
   persisted as `bailoutReadyAt` in the save).
3. Advance amount = top-up to `min(cap, max(100, wagePerMin × 2))`,
   never more than `cap = min(500, max(120, wagePerMin × 5))`.
4. Half of all future earnings repay the debt before reaching the treasury.
5. Wages throttle to half for 120 s after a recovery.
6. The Crew-panel button is disabled with the reason shown when no advance
   is available and there is nothing left to sell.

## Transit policy in detail

- **Timber truck**: an away truck resumes away, with cargo, cargo value,
  trip timer, wait and sold flag restored. The town sale fires exactly
  once when the timer crosses half-trip; a second reload cannot re-sell.
- **Motherlode carts**: a cart resumes in its saved state
  (loading / to-shaft / rising / waiting-space / returning) at its saved
  position with its cargo; delivery into the ore yard conserves units.
- **Money supplier trucks**: see invariant #9 (complete-or-refund).
