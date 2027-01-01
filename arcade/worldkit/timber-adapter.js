/* Midnight World Kit — Timber Empire adapter shim (WK-05)
   Low-risk wiring: wraps Timber's existing serialize()/deserialize() and
   save key in the shared atomic raw store + offline claim ledger, WITHOUT
   changing the save format, key, or engine. Include AFTER persistence.js
   and economy.js, before game.js:
     <script src="../arcade/worldkit/persistence.js"></script>
     <script src="../arcade/worldkit/economy.js"></script>
     <script src="../arcade/worldkit/timber-adapter.js"></script>
   Then in game.js replace the hand-rolled save/load block with:
     var WK = window.WorldKitTimber.attach(window.TimberEngine);
     var loaded = WK.load();            // {state, offline, migrated, source}
     function save() { WK.save(s); }    // atomic commit + backup
   Offline grant: WK.load() claims the offline token BEFORE deserialize
   grants it; a duplicate claim (rapid reload / second tab) zeroes the
   grant instead of double-paying. Node: require("./timber-adapter.js"). */
(function (global) {
  "use strict";
  var Persistence = global.WorldKitPersistence ||
    (typeof require !== "undefined" ? require("./persistence.js") : null);
  var Economy = global.WorldKitEconomy ||
    (typeof require !== "undefined" ? require("./economy.js") : null);

  function attach(engine, opts) {
    opts = opts || {};
    if (!engine || !engine.SAVE_KEY) throw new Error("WorldKitTimber.attach: TimberEngine required");
    var store = Persistence.createRawStore({
      key: engine.SAVE_KEY, storage: opts.storage,
      validate: function (raw) { return engine.isValidSave(raw); }
    });
    var claims = Persistence.createClaimLedger({ key: engine.SAVE_KEY, storage: opts.storage,
                                                 cooldownMs: opts.cooldownMs });

    function save(state) { return store.commit(engine.serialize(state)); }

    function load() {
      var loaded = store.load();
      var result = engine.deserialize(loaded.raw);
      result.source = loaded.source;
      result.recovered = loaded.recovered;
      if (result.offline > 0) {
        /* deserialize already added the grant to state; if this lastSeen
           stamp was already claimed, claw it back before anyone sees it. */
        var lastSeen = null;
        try { lastSeen = JSON.parse(loaded.raw).lastSeen; } catch (e) {}
        var claim = claims.claimOffline(lastSeen);
        if (!claim.granted) {
          result.state.coins -= result.offline;
          result.state.earned -= result.offline;
          /* deserialize already ledgered the grant; un-ledger it too so
             the crew panel never shows money that was clawed back. */
          var led = result.state.ledger || [];
          for (var i = led.length - 1; i >= 0; i--) {
            if (led[i].reason === "offline" && led[i].delta > 0) {
              led[i].delta -= result.offline;
              if (led[i].delta <= 0) led.splice(i, 1);
              break;
            }
          }
          result.offline = 0;
          result.offlineClaim = claim;
        } else {
          result.offlineClaim = claim;
        }
      }
      return result;
    }

    /* Council cap check for the live derived price surface. */
    function priceCapCheck(state) {
      var d = engine.derived(state);
      return Economy.capPriceMultiplier(d.priceMul);
    }

    return { store: store, claims: claims, save: save, load: load, priceCapCheck: priceCapCheck };
  }

  var api = { attach: attach, VERSION: "wk05-1" };
  global.WorldKitTimber = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
