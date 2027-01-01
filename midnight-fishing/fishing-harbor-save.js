/* Fishing Harbor save adapter.
 * Imports legacy Midnight Fishing v1 progress into a new World Kit envelope.
 * The legacy `midnight-fishing-save-v1` key is never modified or deleted.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.FishingHarborSave = api;
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this), function () {
  "use strict";

  function isObject(value) { return !!value && typeof value === "object" && !Array.isArray(value); }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function finite(value, fallback) { var n = Number(value); return isFinite(n) ? n : fallback; }

  function validateState(state) {
    if (!isObject(state) || state.schema !== 1) return false;
    if (!isObject(state.angler) || !isObject(state.harbor) || !isObject(state.harbor.runtime)) return false;
    if (!isObject(state.harbor.runtime.ledger) || !isObject(state.harbor.runtime.stores)) return false;
    if (!isFinite(Number(state.harbor.runtime.ledger.balance))) return false;
    return Array.isArray(state.harbor.runtime.seenActions) &&
      Array.isArray(state.harbor.runtime.stores.boatHold && state.harbor.runtime.stores.boatHold.lots) &&
      Array.isArray(state.harbor.runtime.stores.icehouse && state.harbor.runtime.stores.icehouse.lots) &&
      Array.isArray(state.harbor.runtime.stores.market && state.harbor.runtime.stores.market.lots) &&
      Array.isArray(state.harbor.runtime.stores.products && state.harbor.runtime.stores.products.lots);
  }

  function blankRuntime() {
    return {
      ledger: { balance: 60, entries: [], seenIds: [] },
      stores: {
        boatHold: { capacityGrams: 12000, lots: [] },
        icehouse: { capacityGrams: 40000, lots: [] },
        market: { capacityGrams: 80000, lots: [] },
        products: { capacityGrams: 40000, lots: [] }
      },
      seenActions: []
    };
  }

  function createInitialState(legacy, importedAt) {
    legacy = legacy || {};
    return {
      schema: 1,
      createdAt: importedAt || Date.now(),
      legacyImport: legacy.imported ? "midnight-fishing-v1" : null,
      angler: {
        xp: Math.max(0, Math.round(finite(legacy.xp, 0))),
        lakeId: legacy.lakeId || "pond",
        gear: clone(legacy.gear || { rod: 0, reel: 0, line: 0, lure: 0 }),
        modulesOwned: Array.isArray(legacy.modulesOwned) ? legacy.modulesOwned.slice() : [],
        moduleEquipped: legacy.moduleEquipped || "",
        eventsOwned: Array.isArray(legacy.eventsOwned) ? legacy.eventsOwned.slice() : [],
        eventActive: legacy.eventActive || "",
        collection: clone(legacy.collection || {}),
        questStage: Math.max(0, Math.round(finite(legacy.questStage, 0))),
        questProgress: Math.max(0, finite(legacy.questProgress, 0)),
        medals: clone(legacy.medals || {}),
        stats: clone(legacy.stats || {}),
        seenIntro: !!legacy.seenIntro,
        oldMidnight: !!legacy.oldMidnight
      },
      harbor: {
        reputation: 0,
        fleetRating: 0,
        currentBoatId: "loaner-dinghy",
        boats: [{ id: "loaner-dinghy", condition: 1, fuel: 1, holdCapacityGrams: 12000, owned: true }],
        buildings: {
          pier3: { tier: 1, built: true },
          baitTackle: { tier: 1, built: true },
          fishMarket: { tier: 1, built: true },
          icehouse: { tier: 0, built: false },
          processingShed: { tier: 0, built: false },
          boatYard: { tier: 1, built: true },
          researchPier: { tier: 0, built: false }
        },
        crew: [],
        contracts: [],
        missions: { completed: [], active: "pier3-again" },
        simSeconds: 0,
        runtime: blankRuntime()
      },
      settings: { muted: !!legacy.muted, reducedMotion: false, textScale: 1, leftHanded: false },
      passport: { submittedRewards: [] }
    };
  }

  function createAdapter(options) {
    options = options || {};
    var P = options.persistence || (typeof window !== "undefined" && window.WorldKitPersistence);
    var D = options.fishingData || (typeof window !== "undefined" && window.MidnightFishingData);
    if (!P || typeof P.createStore !== "function") throw new Error("FishingHarborSave requires WorldKitPersistence");
    if (!D || typeof D.normalizeSave !== "function") throw new Error("FishingHarborSave requires MidnightFishingData.normalizeSave");
    var storage = options.storage || (typeof P.defaultStorage === "function" ? P.defaultStorage() : null);
    if (!storage) throw new Error("FishingHarborSave requires storage");
    var legacyKey = options.legacyKey || "midnight-fishing-save-v1";
    var key = options.key || "midnight-fishing-harbor-save";
    var store = P.createStore({
      key: key,
      version: 1,
      storage: storage,
      now: options.now,
      validate: validateState
    });

    function readLegacy() {
      var raw;
      try { raw = storage.getItem(legacyKey); } catch (e) { return { ok: false, reason: "legacy-read-failed" }; }
      if (!raw) return { ok: true, found: false };
      try {
        var parsed = JSON.parse(raw);
        var normalized = D.normalizeSave(parsed);
        return { ok: true, found: true, raw: raw, normalized: normalized };
      } catch (e) {
        return { ok: false, found: true, reason: "legacy-save-invalid" };
      }
    }

    function load() {
      var loaded = store.load();
      if (loaded.state && validateState(loaded.state)) {
        return { ok: true, state: loaded.state, source: loaded.source, recovered: !!loaded.recovered,
          migratedFrom: loaded.migratedFrom || null, importedLegacy: false };
      }
      /* Never replace a damaged or newer Harbor save with an old legacy save. */
      if (loaded.recovered || loaded.reason) {
        return { ok: false, reason: loaded.reason || "harbor-save-recovery-required",
          source: loaded.source, recovered: !!loaded.recovered };
      }
      var old = readLegacy();
      if (!old.ok) return { ok: false, reason: old.reason };
      var legacy = old.found ? old.normalized : null;
      var state = createInitialState(legacy ? Object.assign({}, legacy, { imported: true }) : null,
        options.now ? options.now() : Date.now());
      if (legacy) {
        state.harbor.runtime.ledger.balance = Math.max(0, Math.round(finite(legacy.coins, 60)));
      }
      var committed = store.commit(state);
      if (!committed.ok) {
        return { ok: false, reason: "initial-save-commit-failed", detail: committed.reason,
          legacyPreserved: old.found };
      }
      return { ok: true, state: state, source: "legacy-import", recovered: false,
        migratedFrom: legacy ? "midnight-fishing-save-v1" : null, importedLegacy: !!legacy,
        legacyKeyPreserved: !!legacy };
    }

    function commit(state) {
      if (!validateState(state)) return { ok: false, reason: "invalid-harbor-state" };
      return store.commit(state);
    }

    return { key: key, legacyKey: legacyKey, store: store, load: load, commit: commit,
      validate: validateState, createInitialState: createInitialState };
  }

  return { createAdapter: createAdapter, createInitialState: createInitialState, validateState: validateState,
    VERSION: "harbor-save-1" };
});
