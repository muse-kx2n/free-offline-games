/* Midnight World Kit — economy.js (WK-05)
   Reason-coded ledger with anti-duplication transaction ids, the council
   price-multiplier cap (x8, Grok Audit 01) and the processed/raw ratio
   guard (processed net <= 1.8x raw). Zero dependencies.
   Browser: window.WorldKitEconomy   Node: require("./economy.js")

   Council law encoded here (ChatGPT + Grok):
   - Every money move has a reason code and, for grants/rewards, a unique
     transaction id. Re-posting the same id is rejected, never double-paid.
   - Price multipliers stack only up to x8 effective, whatever the add-ons.
   - Processing may premium-price, but processed value stays <= 1.8x raw
     value for the same input unit, so "feed the machine" cannot dominate. */
(function (global) {
  "use strict";

  var PRICE_MULTIPLIER_CAP = 8;
  var PROCESSED_RATIO_CAP = 1.8;
  var REASON_RE = /^[a-z][a-z0-9:_-]*$/;

  function isValidReason(reason) {
    return typeof reason === "string" && REASON_RE.test(reason);
  }

  var txCounter = 0;
  function makeTxId(prefix) {
    txCounter += 1;
    return (prefix || "tx") + ":" + Date.now().toString(36) + ":" + txCounter.toString(36) +
           ":" + Math.floor(Math.random() * 0xffffff).toString(36);
  }

  /* Cap a single multiplier. Returns {mul, capped, cap}. */
  function capPriceMultiplier(mul, cap) {
    cap = cap == null ? PRICE_MULTIPLIER_CAP : cap;
    var m = typeof mul === "number" && isFinite(mul) && mul > 0 ? mul : 1;
    return { mul: Math.min(m, cap), capped: m > cap, cap: cap, uncapped: m };
  }

  /* Combine stacked price multipliers under the cap. This is the exact
     Timber x16-x40 stacking hole: double x factory x warehouse x festival
     must land at x8 effective, and the UI can show "capped". */
  function combineMultipliers(muls, cap) {
    var product = 1;
    (muls || []).forEach(function (m) {
      if (typeof m === "number" && isFinite(m) && m > 0) product *= m;
    });
    return capPriceMultiplier(product, cap);
  }

  /* Guard a processed price against its raw input price.
     Returns {ratio, ok, cap, maxProcessedPrice, clampedPrice}. */
  function processedRatioGuard(rawPrice, processedPrice, cap) {
    cap = cap == null ? PROCESSED_RATIO_CAP : cap;
    var raw = Math.max(0, +rawPrice || 0), proc = Math.max(0, +processedPrice || 0);
    var maxProcessed = raw * cap;
    return {
      ratio: raw > 0 ? proc / raw : (proc > 0 ? Infinity : 1),
      ok: proc <= maxProcessed + 1e-9,
      cap: cap,
      maxProcessedPrice: maxProcessed,
      clampedPrice: Math.min(proc, maxProcessed)
    };
  }

  /* Net-per-minute ratio guard for whole chains (Grok's acceptance form):
     processed chain net/min must stay <= cap x raw-sale net/min. */
  function chainRatioGuard(rawNetPerMin, processedNetPerMin, cap) {
    cap = cap == null ? PROCESSED_RATIO_CAP : cap;
    var raw = +rawNetPerMin || 0, proc = +processedNetPerMin || 0;
    return {
      ratio: raw > 0 ? proc / raw : (proc > 0 ? Infinity : 1),
      ok: raw > 0 ? proc <= raw * cap + 1e-9 : proc <= 0,
      cap: cap,
      maxProcessedNetPerMin: Math.max(0, raw * cap)
    };
  }

  /* Reason-coded ledger.
     createLedger({balance, maxEntries, allowNegative, seenIds, entries})
     post({id, delta, reason, meta}) -> {ok, balance, entry} |
       {ok:false, reason:"duplicate"|"insufficient"|"invalid-reason"|"invalid-delta"}
     - id is optional for continuous flows (wages/opex ticks); when given it
       is single-use forever within the ledger's seen-id window, which the
       game persists in its save (serialize()/restore()).
     - Debits that would take the balance negative are rejected whole
       (no partial debit, no debt spiral) unless allowNegative. */
  function createLedger(opts) {
    opts = opts || {};
    var balance = +opts.balance || 0;
    var maxEntries = opts.maxEntries || 80;
    var maxSeenIds = opts.maxSeenIds || 500;
    var allowNegative = !!opts.allowNegative;
    var now = typeof opts.now === "function" ? opts.now : function () { return Date.now(); };
    var entries = Array.isArray(opts.entries) ? opts.entries.slice() : [];
    var seen = {};
    var seenOrder = [];
    (opts.seenIds || []).forEach(function (id) { if (!seen[id]) { seen[id] = true; seenOrder.push(id); } });
    var seq = entries.length ? (entries[entries.length - 1].seq || entries.length) : 0;

    function remember(id) {
      seen[id] = true; seenOrder.push(id);
      while (seenOrder.length > maxSeenIds) delete seen[seenOrder.shift()];
    }

    function post(tx) {
      tx = tx || {};
      var delta = +tx.delta;
      if (!isFinite(delta) || delta === 0) return { ok: false, reason: "invalid-delta", balance: balance };
      if (!isValidReason(tx.reason)) return { ok: false, reason: "invalid-reason", balance: balance };
      if (tx.id && seen[tx.id]) return { ok: false, reason: "duplicate", balance: balance };
      if (!allowNegative && balance + delta < 0) {
        return { ok: false, reason: "insufficient", balance: balance, shortfall: -(balance + delta) };
      }
      balance += delta;
      seq += 1;
      var entry = { seq: seq, t: now(), delta: delta, reason: tx.reason, balance: balance };
      if (tx.id) { entry.id = tx.id; remember(tx.id); }
      if (tx.meta) entry.meta = tx.meta;
      entries.push(entry);
      if (entries.length > maxEntries) entries.splice(0, entries.length - maxEntries);
      return { ok: true, balance: balance, entry: entry };
    }

    /* Convenience wrappers keeping the games' existing call shapes. */
    function earn(amount, reason, id) { return post({ id: id, delta: Math.abs(+amount || 0), reason: reason || "sale" }); }
    function spend(amount, reason, id) { return post({ id: id, delta: -Math.abs(+amount || 0), reason: reason || "purchase" }); }
    function canAfford(amount) { return allowNegative || balance >= (+amount || 0); }
    function hasPosted(id) { return !!seen[id]; }

    function totalsByReason() {
      var totals = {};
      entries.forEach(function (e) { totals[e.reason] = (totals[e.reason] || 0) + e.delta; });
      return totals;
    }

    /* Persist inside the game save: {balance, entries, seenIds}. */
    function serialize() {
      return { balance: balance, entries: entries.slice(), seenIds: seenOrder.slice() };
    }

    return {
      post: post, earn: earn, spend: spend, canAfford: canAfford, hasPosted: hasPosted,
      totalsByReason: totalsByReason, serialize: serialize,
      balance: function () { return balance; },
      entries: function () { return entries.slice(); }
    };
  }

  function restoreLedger(saved, opts) {
    opts = opts || {};
    if (saved && typeof saved === "object") {
      opts.balance = saved.balance; opts.entries = saved.entries; opts.seenIds = saved.seenIds;
    }
    return createLedger(opts);
  }

  var api = {
    PRICE_MULTIPLIER_CAP: PRICE_MULTIPLIER_CAP,
    PROCESSED_RATIO_CAP: PROCESSED_RATIO_CAP,
    isValidReason: isValidReason, makeTxId: makeTxId,
    capPriceMultiplier: capPriceMultiplier, combineMultipliers: combineMultipliers,
    processedRatioGuard: processedRatioGuard, chainRatioGuard: chainRatioGuard,
    createLedger: createLedger, restoreLedger: restoreLedger, VERSION: "wk05-1"
  };
  global.WorldKitEconomy = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
