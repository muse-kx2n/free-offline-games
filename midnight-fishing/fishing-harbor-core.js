/* Fishing Harbor core — proposed additive module for Midnight Fishing.
 * UMD: browser window.FishingHarborCore; Node require().
 * Depends on the public World Kit contracts through dependency injection.
 * It deliberately does NOT replace MidnightFishingData's fish/fight model.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.FishingHarborCore = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this), function () {
  "use strict";

  var PRICE_MULTIPLIER_CAP = 8;
  var PROCESSED_NET_RATIO_CAP = 1.8;
  var DEFAULT_CAPACITY_GRAMS = {
    boatHold: 20000,
    icehouse: 80000,
    market: 150000,
    products: 80000
  };

  var ROLE_DEFS = [
    { id: "deckhand", name: "Deckhand", wagePerMin: 8, hireCost: 280,
      capabilities: ["bait", "line-handling", "net-haul", "fish-transfer"], carryCapacity: 12, speed: 1 },
    { id: "dockhand", name: "Dockhand", wagePerMin: 7, hireCost: 360,
      capabilities: ["unload", "crate", "ice-transfer", "market-delivery"], carryCapacity: 20, speed: 1.05 },
    { id: "market-clerk", name: "Market Clerk", wagePerMin: 6, hireCost: 420,
      capabilities: ["weigh", "sell", "fulfil-contract"], carryCapacity: 0, speed: 1 },
    { id: "icehouse-operator", name: "Icehouse Operator", wagePerMin: 9, hireCost: 620,
      capabilities: ["make-ice", "preserve-fish", "operate-machine"], carryCapacity: 0, speed: 1 },
    { id: "mechanic", name: "Boat Mechanic", wagePerMin: 10, hireCost: 850,
      capabilities: ["repair-boat", "service-engine", "maintain-machine"], carryCapacity: 0, speed: 1 },
    { id: "skipper", name: "Skipper", wagePerMin: 12, hireCost: 1200,
      capabilities: ["navigate", "command-crew", "pilot-vessel"], carryCapacity: 0, speed: 1.1 }
  ];

  function finiteNumber(value, fallback) {
    var n = Number(value);
    return isFinite(n) ? n : fallback;
  }
  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }
  function clone(value) {
    return value == null ? value : JSON.parse(JSON.stringify(value));
  }
  function cleanId(value) {
    return typeof value === "string" && value.trim() ? value.trim() : null;
  }

  function normalizeLot(raw) {
    if (!raw || typeof raw !== "object") return null;
    var id = cleanId(raw.id);
    var weightGrams = Math.floor(finiteNumber(raw.weightGrams, 0));
    if (!id || weightGrams <= 0) return null;
    return {
      id: id,
      itemId: cleanId(raw.itemId) || (raw.speciesId ? "fish:" + raw.speciesId : "product:unknown"),
      speciesId: cleanId(raw.speciesId),
      productId: cleanId(raw.productId),
      weightGrams: weightGrams,
      baseValue: Math.max(0, Math.round(finiteNumber(raw.baseValue, 0))),
      freshness: clamp(finiteNumber(raw.freshness, 1), 0, 1),
      shelfLifeSec: Math.max(1, finiteNumber(raw.shelfLifeSec, 1800)),
      perishable: raw.perishable !== false,
      spoiled: !!raw.spoiled,
      quality: cleanId(raw.quality) || "good",
      zoneId: cleanId(raw.zoneId) || "harbor",
      caughtAtSimSec: Math.max(0, finiteNumber(raw.caughtAtSimSec, 0)),
      processed: !!raw.processed,
      metadata: raw.metadata && typeof raw.metadata === "object" ? clone(raw.metadata) : {}
    };
  }

  /* A catch is a unique, weighted lot. Weight is stored in integer grams so
   * cargo conservation does not depend on floating-point kg arithmetic. */
  function createCatchLot(species, weightKg, meta, fishData) {
    meta = meta || {};
    if (!species || !species.id) throw new Error("createCatchLot: species required");
    var weight = finiteNumber(weightKg, 0);
    if (weight <= 0) throw new Error("createCatchLot: positive weightKg required");
    var rarity = fishData && fishData.RARITY && fishData.RARITY[species.rarity];
    var rarityPrice = rarity ? rarity.price : 6;
    var minW = finiteNumber(species.minW, 0);
    var maxW = Math.max(minW + 0.01, finiteNumber(species.maxW, minW + 0.01));
    var sizeBonus = 1 + ((weight - minW) / (maxW - minW)) * 0.9;
    /* Mirrors the legacy fishValue base formula, intentionally excluding
     * equipment/event price multipliers. All Harbor price surfaces are applied
     * later through the World Kit x8 combined multiplier cap. */
    var baseValue = Math.max(3, Math.round((4 + weight * rarityPrice) * sizeBonus));
    return normalizeLot({
      id: meta.id,
      itemId: "fish:" + species.id,
      speciesId: species.id,
      weightGrams: Math.max(1, Math.round(weight * 1000)),
      baseValue: baseValue,
      freshness: 1,
      shelfLifeSec: meta.shelfLifeSec || 1800,
      perishable: true,
      quality: meta.quality || "good",
      zoneId: meta.zoneId || "pond",
      caughtAtSimSec: meta.simTimeSec || 0,
      metadata: { rarity: species.rarity, fight: species.fight || 0 }
    });
  }

  function createLotStore(options) {
    options = options || {};
    var capacityGrams = Math.max(0, Math.floor(finiteNumber(options.capacityGrams, 0)));
    var lots = Object.create(null);
    var totalGrams = 0;

    function idsFrom(ids) {
      if (!Array.isArray(ids) || !ids.length) return null;
      var seen = Object.create(null), out = [];
      for (var i = 0; i < ids.length; i++) {
        var id = cleanId(ids[i]);
        if (!id || seen[id] || !lots[id]) return null;
        seen[id] = true;
        out.push(id);
      }
      return out;
    }
    function canAcceptBatch(batch) {
      if (!Array.isArray(batch) || !batch.length) return { ok: false, reason: "empty-batch" };
      var batchIds = Object.create(null), grams = 0;
      for (var i = 0; i < batch.length; i++) {
        var lot = normalizeLot(batch[i]);
        if (!lot) return { ok: false, reason: "invalid-lot" };
        if (lots[lot.id] || batchIds[lot.id]) return { ok: false, reason: "duplicate-lot", id: lot.id };
        batchIds[lot.id] = true;
        grams += lot.weightGrams;
      }
      if (totalGrams + grams > capacityGrams) {
        return { ok: false, reason: "capacity", requestedGrams: grams, freeGrams: capacityGrams - totalGrams };
      }
      return { ok: true, grams: grams };
    }
    function acceptBatch(batch) {
      var check = canAcceptBatch(batch);
      if (!check.ok) return check;
      var normalized = batch.map(normalizeLot);
      normalized.forEach(function (lot) { lots[lot.id] = lot; totalGrams += lot.weightGrams; });
      return { ok: true, acceptedGrams: check.grams, acceptedLots: normalized.length };
    }
    function getMany(ids) {
      var clean = idsFrom(ids);
      if (!clean) return { ok: false, reason: "missing-or-duplicate-lot" };
      return { ok: true, lots: clean.map(function (id) { return clone(lots[id]); }) };
    }
    function removeBatch(ids) {
      var clean = idsFrom(ids);
      if (!clean) return { ok: false, reason: "missing-or-duplicate-lot" };
      var removed = clean.map(function (id) { return clone(lots[id]); });
      clean.forEach(function (id) { totalGrams -= lots[id].weightGrams; delete lots[id]; });
      return { ok: true, lots: removed, removedGrams: removed.reduce(function (sum, lot) { return sum + lot.weightGrams; }, 0) };
    }
    function add(lot) { return acceptBatch([lot]); }
    function snapshot() {
      return { capacityGrams: capacityGrams, lots: Object.keys(lots).map(function (id) { return clone(lots[id]); }) };
    }
    function restore(saved) {
      if (!saved || !Array.isArray(saved.lots)) return { ok: false, reason: "invalid-snapshot" };
      var previous = snapshot();
      lots = Object.create(null); totalGrams = 0;
      var incomingCapacity = Math.max(0, Math.floor(finiteNumber(saved.capacityGrams, capacityGrams)));
      if (incomingCapacity > 0) capacityGrams = incomingCapacity;
      var result = saved.lots.length ? acceptBatch(saved.lots) : { ok: true };
      if (!result.ok) {
        lots = Object.create(null); totalGrams = 0; capacityGrams = previous.capacityGrams;
        previous.lots.forEach(function (lot) { lots[lot.id] = lot; totalGrams += lot.weightGrams; });
        return result;
      }
      return { ok: true };
    }
    function advanceFreshness(activeSeconds, coolingFactor) {
      var dt = Math.max(0, finiteNumber(activeSeconds, 0));
      var cooling = clamp(finiteNumber(coolingFactor, 1), 0, 1);
      var newlySpoiled = 0;
      Object.keys(lots).forEach(function (id) {
        var lot = lots[id];
        if (!lot.perishable || lot.spoiled || dt <= 0) return;
        var before = lot.freshness;
        lot.freshness = clamp(lot.freshness - (dt * cooling / lot.shelfLifeSec), 0, 1);
        if (before > 0 && lot.freshness <= 0) { lot.spoiled = true; newlySpoiled++; }
      });
      return { newlySpoiled: newlySpoiled, totalGrams: totalGrams };
    }
    return {
      id: options.id || "lot-store",
      capacityGrams: function () { return capacityGrams; },
      totalGrams: function () { return totalGrams; },
      freeGrams: function () { return capacityGrams - totalGrams; },
      count: function () { return Object.keys(lots).length; },
      has: function (id) { return !!lots[id]; },
      get: function (id) { return lots[id] ? clone(lots[id]) : null; },
      list: function () { return Object.keys(lots).map(function (id) { return clone(lots[id]); }); },
      canAcceptBatch: canAcceptBatch,
      acceptBatch: acceptBatch,
      getMany: getMany,
      add: add,
      removeBatch: removeBatch,
      advanceFreshness: advanceFreshness,
      snapshot: snapshot,
      restore: restore
    };
  }

  function transferLots(source, destination, ids) {
    if (!source || !destination || typeof source.getMany !== "function" || typeof destination.canAcceptBatch !== "function") {
      return { ok: false, reason: "invalid-store" };
    }
    var selected = source.getMany(ids);
    if (!selected.ok) return selected;
    var check = destination.canAcceptBatch(selected.lots);
    if (!check.ok) return check;
    var accepted = destination.acceptBatch(selected.lots);
    if (!accepted.ok) return accepted;
    var removed = source.removeBatch(ids);
    if (!removed.ok) {
      destination.removeBatch(ids); /* defensive rollback; synchronous single-thread path */
      return { ok: false, reason: "source-changed" };
    }
    return { ok: true, movedGrams: removed.removedGrams, movedLots: removed.lots.length };
  }

  function batchBaseValue(lots) {
    return lots.reduce(function (sum, lot) {
      var freshnessFactor = lot.spoiled ? 0.15 : (0.65 + 0.35 * lot.freshness);
      return sum + lot.baseValue * freshnessFactor;
    }, 0);
  }

  function createHarborRuntime(options) {
    options = options || {};
    var deps = options.worldKit || {};
    var E = deps.economy || (typeof window !== "undefined" && window.WorldKitEconomy);
    var C = deps.crew || (typeof window !== "undefined" && window.WorldKitCrew);
    if (!E || typeof E.createLedger !== "function" || typeof E.restoreLedger !== "function") {
      throw new Error("FishingHarborCore requires WorldKitEconomy");
    }
    var initial = options.initial || {};
    var capacities = Object.assign({}, DEFAULT_CAPACITY_GRAMS, options.capacities || {});
    var ledger = initial.ledger ? E.restoreLedger(initial.ledger, { allowNegative: false }) :
      E.createLedger({ balance: finiteNumber(options.startingCoins, 60), allowNegative: false, maxEntries: 120, maxSeenIds: 1000 });
    var stores = {
      boatHold: createLotStore({ id: "boat-hold", capacityGrams: capacities.boatHold, initialLots: null }),
      icehouse: createLotStore({ id: "icehouse", capacityGrams: capacities.icehouse }),
      market: createLotStore({ id: "market", capacityGrams: capacities.market }),
      products: createLotStore({ id: "products", capacityGrams: capacities.products })
    };
    if (initial.stores) {
      Object.keys(stores).forEach(function (name) {
        if (initial.stores[name]) {
          var restored = stores[name].restore(initial.stores[name]);
          if (!restored.ok) throw new Error("Invalid saved store " + name + ": " + restored.reason);
        }
      });
    }
    /* Public store views are read-only. Mutations must use receive/move/sell/process,
     * which apply an idempotency key and commit through the persistence callback. */
    var storeViews = {};
    Object.keys(stores).forEach(function (name) {
      (function (internal) {
        storeViews[name] = {
          id: internal.id,
          capacityGrams: internal.capacityGrams,
          totalGrams: internal.totalGrams,
          freeGrams: internal.freeGrams,
          count: internal.count,
          has: internal.has,
          get: internal.get,
          list: internal.list,
          snapshot: internal.snapshot
        };
      })(stores[name]);
    });
    var seenActions = Array.isArray(initial.seenActions) ? initial.seenActions.slice(-1000) : [];
    var roles = C && typeof C.createRoleRegistry === "function" ? C.createRoleRegistry(ROLE_DEFS) : null;
    var claims = C && typeof C.createClaimTable === "function" ? C.createClaimTable({ ttlMs: 45000, now: options.now }) : null;

    function hasAction(id) { return seenActions.indexOf(id) >= 0; }
    function rememberAction(id) {
      seenActions.push(id);
      if (seenActions.length > 1000) seenActions.splice(0, seenActions.length - 1000);
    }
    function snapshot() {
      var storeSnapshots = {};
      Object.keys(stores).forEach(function (name) { storeSnapshots[name] = stores[name].snapshot(); });
      return { schema: 1, ledger: ledger.serialize(), stores: storeSnapshots, seenActions: seenActions.slice() };
    }
    function restoreSnapshot(saved) {
      if (!saved || !saved.ledger || !saved.stores) return false;
      /* Stores remain stable objects because callers and renderers keep refs. */
      var previous = {};
      Object.keys(stores).forEach(function (name) { previous[name] = stores[name].snapshot(); });
      for (var i = 0, names = Object.keys(stores); i < names.length; i++) {
        var name = names[i];
        var restored = stores[name].restore(saved.stores[name]);
        if (!restored.ok) {
          names.slice(0, i).forEach(function (done) { stores[done].restore(previous[done]); });
          return false;
        }
      }
      ledger = E.restoreLedger(saved.ledger, { allowNegative: false });
      seenActions = Array.isArray(saved.seenActions) ? saved.seenActions.slice(-1000) : [];
      return true;
    }
    function commitOrRollback(before) {
      if (typeof options.commitState !== "function") {
        restoreSnapshot(before);
        return { ok: false, reason: "persistence-not-configured" };
      }
      var result;
      try { result = options.commitState(snapshot()); } catch (e) { result = { ok: false, reason: "commit-threw" }; }
      if (!result || result.ok !== true) {
        restoreSnapshot(before);
        return { ok: false, reason: result && result.reason ? result.reason : "save-failed" };
      }
      return { ok: true };
    }
    function requireStore(name) {
      if (!stores[name]) throw new Error("Unknown Harbor store: " + name);
      return stores[name];
    }
    function receive(storeName, lot, transactionId) {
      var tx = cleanId(transactionId);
      if (!tx) return { ok: false, reason: "transaction-id-required" };
      if (hasAction(tx)) return { ok: false, reason: "duplicate" };
      var norm = normalizeLot(lot);
      if (!norm) return { ok: false, reason: "invalid-lot" };
      for (var sn in stores) if (stores[sn].has(norm.id))
        return { ok: false, reason: "duplicate-lot", id: norm.id, store: sn };
      var before = snapshot();
      var accepted = requireStore(storeName).add(lot);
      if (!accepted.ok) return accepted;
      rememberAction(tx);
      var commit = commitOrRollback(before);
      if (!commit.ok) return commit;
      return { ok: true, transactionId: tx, acceptedGrams: accepted.acceptedGrams,
        acceptedLots: accepted.acceptedLots };
    }
    function landCatch(lot, transactionId) {
      return receive("boatHold", lot, transactionId);
    }
    function move(fromName, toName, ids, transactionId) {
      var tx = cleanId(transactionId);
      if (!tx) return { ok: false, reason: "transaction-id-required" };
      if (hasAction(tx)) return { ok: false, reason: "duplicate" };
      var before = snapshot();
      var result = transferLots(requireStore(fromName), requireStore(toName), ids);
      if (!result.ok) return result;
      rememberAction(tx);
      var commit = commitOrRollback(before);
      if (!commit.ok) return commit;
      result.transactionId = tx;
      return result;
    }
    function sell(storeName, ids, transactionId, multipliers) {
      var tx = cleanId(transactionId);
      if (!tx) return { ok: false, reason: "transaction-id-required" };
      if (hasAction(tx) || ledger.hasPosted(tx)) return { ok: false, reason: "duplicate" };
      var store = requireStore(storeName);
      var selected = store.getMany(ids);
      if (!selected.ok) return selected;
      var baseGross = Math.floor(batchBaseValue(selected.lots));
      if (baseGross <= 0) return { ok: false, reason: "no-sale-value" };
      var capped = E.combineMultipliers(Array.isArray(multipliers) ? multipliers : [1], PRICE_MULTIPLIER_CAP);
      var gross = Math.max(1, Math.floor(baseGross * capped.mul));
      var before = snapshot();
      var posted = ledger.earn(gross, "fish-sale", tx);
      if (!posted.ok) return posted;
      var removed = store.removeBatch(ids);
      if (!removed.ok) { restoreSnapshot(before); return removed; }
      rememberAction(tx);
      var commit = commitOrRollback(before);
      if (!commit.ok) return commit;
      return { ok: true, transactionId: tx, gross: gross, baseGross: baseGross,
        effectiveMultiplier: capped.mul, multiplierCapped: capped.capped,
        soldGrams: removed.removedGrams, balance: ledger.balance() };
    }
    function process(inputName, outputName, ids, transactionId, recipe) {
      recipe = recipe || {};
      var tx = cleanId(transactionId);
      if (!tx) return { ok: false, reason: "transaction-id-required" };
      if (hasAction(tx)) return { ok: false, reason: "duplicate" };
      var input = requireStore(inputName), output = requireStore(outputName);
      var selected = input.getMany(ids);
      if (!selected.ok) return selected;
      var inputGrams = selected.lots.reduce(function (sum, lot) { return sum + lot.weightGrams; }, 0);
      var rawGross = Math.floor(batchBaseValue(selected.lots));
      var rawSaleCost = Math.max(0, Math.round(finiteNumber(recipe.rawSaleCostCoins, 0)));
      var processCost = Math.max(0, Math.round(finiteNumber(recipe.processCostCoins, 0)));
      var rawNet = Math.max(0, rawGross - rawSaleCost);
      if (rawNet <= 0) return { ok: false, reason: "no-positive-raw-benchmark" };
      if (processCost > 0 && !ledger.canAfford(processCost)) return { ok: false, reason: "insufficient-funds" };
      var requestedFactor = clamp(finiteNumber(recipe.valueFactor, 1.45), 1, 2.5);
      var requestedGross = Math.floor(rawGross * requestedFactor);
      var maxProcessedGross = Math.floor(rawNet * PROCESSED_NET_RATIO_CAP + processCost);
      var processedGross = Math.min(requestedGross, maxProcessedGross);
      var processedNet = processedGross - processCost;
      var guard = typeof E.chainRatioGuard === "function" ?
        E.chainRatioGuard(rawNet, processedNet, PROCESSED_NET_RATIO_CAP) :
        { ok: processedNet <= rawNet * PROCESSED_NET_RATIO_CAP + 1e-9, ratio: processedNet / rawNet };
      if (!guard.ok || processedNet <= 0) return { ok: false, reason: "processed-ratio-invalid", guard: guard };
      var yieldPermille = clamp(Math.floor(finiteNumber(recipe.yieldPermille, 620)), 100, 1000);
      var outputGrams = Math.floor(inputGrams * yieldPermille / 1000);
      if (outputGrams <= 0) return { ok: false, reason: "zero-output" };
      var productLot = normalizeLot({
        id: "product:" + tx,
        itemId: "product:" + (recipe.productId || "fillet-pack"),
        productId: recipe.productId || "fillet-pack",
        weightGrams: outputGrams,
        baseValue: processedGross,
        freshness: Math.min.apply(null, selected.lots.map(function (lot) { return lot.freshness; })),
        shelfLifeSec: recipe.productShelfLifeSec || 7200,
        perishable: true,
        processed: true,
        quality: "processed",
        zoneId: "harbor",
        metadata: { inputGrams: inputGrams, rawGross: rawGross, processCost: processCost, netRatio: processedNet / rawNet }
      });
      var destCheck = output.canAcceptBatch([productLot]);
      if (!destCheck.ok) return destCheck;

      var before = snapshot();
      if (processCost > 0) {
        var spent = ledger.spend(processCost, "processing-opex", tx + ":opex");
        if (!spent.ok) return spent;
      }
      var accepted = output.acceptBatch([productLot]);
      if (!accepted.ok) { restoreSnapshot(before); return accepted; }
      var removed = input.removeBatch(ids);
      if (!removed.ok) { restoreSnapshot(before); return removed; }
      rememberAction(tx);
      var commit = commitOrRollback(before);
      if (!commit.ok) return commit;
      return { ok: true, transactionId: tx, inputGrams: inputGrams, outputGrams: outputGrams,
        rawNet: rawNet, processedGross: processedGross, processingCost: processCost,
        processedNet: processedNet, netRatio: processedNet / rawNet, capped: requestedGross > processedGross };
    }
    function advanceFreshness(activeSeconds, storeCooling) {
      var result = {};
      Object.keys(stores).forEach(function (name) {
        var factor = storeCooling && storeCooling[name] != null ? storeCooling[name] : 1;
        result[name] = stores[name].advanceFreshness(activeSeconds, factor);
      });
      return result;
    }

    return {
      stores: storeViews,
      roles: roles,
      claims: claims,
      getLedger: function () { return ledger; },
      snapshot: snapshot,
      restoreSnapshot: restoreSnapshot,
      receive: receive,
      landCatch: landCatch,
      move: move,
      sell: sell,
      process: process,
      advanceFreshness: advanceFreshness,
      hasAction: hasAction
    };
  }

  function createProductionMachine(worldKitProduction, config) {
    if (!worldKitProduction || typeof worldKitProduction.createMachine !== "function") {
      throw new Error("WorldKitProduction.createMachine required");
    }
    config = config || {};
    return worldKitProduction.createMachine({
      id: config.id || "harbor-machine",
      recipe: config.recipe,
      ratePerSec: config.ratePerSec,
      opexPerSec: config.opexPerSec,
      inputCapacity: config.inputCapacity,
      outputCapacity: config.outputCapacity,
      initialInput: config.initialInput,
      initialOutput: config.initialOutput,
      built: config.built !== false
    });
  }

  return {
    PRICE_MULTIPLIER_CAP: PRICE_MULTIPLIER_CAP,
    PROCESSED_NET_RATIO_CAP: PROCESSED_NET_RATIO_CAP,
    DEFAULT_CAPACITY_GRAMS: DEFAULT_CAPACITY_GRAMS,
    ROLE_DEFS: ROLE_DEFS,
    createCatchLot: createCatchLot,
    createLotStore: createLotStore,
    transferLots: transferLots,
    createHarborRuntime: createHarborRuntime,
    createProductionMachine: createProductionMachine,
    batchBaseValue: batchBaseValue,
    VERSION: "harbor-core-1"
  };
});
