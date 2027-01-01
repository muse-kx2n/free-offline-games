/* Midnight World Kit — Motherlode Mine adapter shim (WK-05)
   Low-risk wiring: wraps Motherlode's existing serialize()/deserialize(),
   save key, role table and machine stall vocabulary in the shared modules,
   WITHOUT changing the save format, key, or engine. Include AFTER
   persistence.js, economy.js, crew.js, production.js, before game.js:
     <script src="../arcade/worldkit/persistence.js"></script>
     <script src="../arcade/worldkit/economy.js"></script>
     <script src="../arcade/worldkit/crew.js"></script>
     <script src="../arcade/worldkit/production.js"></script>
     <script src="../arcade/worldkit/motherlode-adapter.js"></script>
   Then in game.js:
     var WK = window.WorldKitMotherlode.attach(window.MotherlodeEngine);
     function saveGame() { WK.save(state); }        // atomic + backup
     var loaded = WK.load();                        // backup recovery
     var grant = WK.claimOffline(state.lastSeen);   // claim BEFORE granting
     if (grant.granted) { ...offlineBreakdown grant... }
   Node: require("./motherlode-adapter.js"). */
(function (global) {
  "use strict";
  function dep(globalName, path) {
    return global[globalName] || (typeof require !== "undefined" ? require(path) : null);
  }
  var Persistence = dep("WorldKitPersistence", "./persistence.js");
  var Economy = dep("WorldKitEconomy", "./economy.js");
  var Crew = dep("WorldKitCrew", "./crew.js");

  function attach(engine, opts) {
    opts = opts || {};
    if (!engine || !engine.SAVE_KEY) throw new Error("WorldKitMotherlode.attach: MotherlodeEngine required");
    var store = Persistence.createRawStore({
      key: engine.SAVE_KEY, storage: opts.storage,
      validate: function (raw) { return engine.isValidSave(raw); }
    });
    var claims = Persistence.createClaimLedger({ key: engine.SAVE_KEY, storage: opts.storage,
                                                 cooldownMs: opts.cooldownMs });

    /* Role registry built from the engine's own ROLES table, so wages and
       capabilities stay single-sourced in the game data. */
    var roles = Crew.createRoleRegistry(engine.ROLE_IDS.map(function (id) {
      var r = engine.ROLES[id];
      return { id: r.id, name: r.name, wagePerMin: r.wage, hireCost: r.hire,
               carryCapacity: r.cap, speed: r.speed, icon: r.icon, color: r.color,
               capabilities: id === "miner" ? ["mine", "carry"]
                           : id === "hauler" ? ["carry", "load-cart"]
                           : ["operate-machine"] };
    }));

    function save(state) { return store.commit(engine.serialize(state)); }

    function load() {
      var loaded = store.load();
      if (!loaded.raw) return { state: null, source: loaded.source, recovered: loaded.recovered };
      return { state: engine.deserialize(loaded.raw), source: loaded.source, recovered: loaded.recovered };
    }

    function claimOffline(lastSeenMs) { return claims.claimOffline(lastSeenMs); }

    /* Council ratio check: crushed/ingot premium vs raw for one ore. */
    function processingRatioCheck(oreId) {
      var ore = engine.ORES[oreId];
      if (!ore) return null;
      return {
        ore: oreId,
        crushed: Economy.processedRatioGuard(ore.price, ore.price * engine.CRUSH_MULT),
        ingot: Economy.processedRatioGuard(ore.price, ore.price * engine.INGOT_MULT)
      };
    }

    return { store: store, claims: claims, roles: roles, save: save, load: load,
             claimOffline: claimOffline, processingRatioCheck: processingRatioCheck };
  }

  var api = { attach: attach, VERSION: "wk05-1" };
  global.WorldKitMotherlode = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
