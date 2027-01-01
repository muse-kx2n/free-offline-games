/* Midnight World Kit — persistence.js (WK-05)
   Versioned saves, atomic commit, migration, backup, recovery and
   idempotency / offline claim tokens. Zero dependencies.
   Browser: <script src="../arcade/worldkit/persistence.js"></script>
            then window.WorldKitPersistence
   Node:    const P = require("./persistence.js");

   Two levels:
   1. Envelope store  — createStore({key, version, migrations, validate})
      wraps a plain-object state in {wk, v, seq, savedAt, checksum, state}.
   2. Raw store       — createRawStore({key, validate}) for games that
      already own serialize()/deserialize() (Timber, Motherlode, Nightline):
      atomic tmp-write + readback validation + backup of last good save,
      without changing the game's save format or key.

   Atomicity on localStorage: write "<key>.tmp", read it back and validate,
   copy the previous valid main save to "<key>-backup", then write main and
   remove tmp. A crash at any point leaves either the old main, the backup,
   or a complete new main — never a half-written only copy. */
(function (global) {
  "use strict";

  function memoryStorage() {
    var data = {};
    return {
      getItem: function (k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
      setItem: function (k, v) { data[k] = String(v); },
      removeItem: function (k) { delete data[k]; },
      _data: data
    };
  }

  function defaultStorage() {
    try {
      if (global.localStorage) {
        var probe = "__worldkit_probe__";
        global.localStorage.setItem(probe, "1");
        global.localStorage.removeItem(probe);
        return global.localStorage;
      }
    } catch (e) { /* private mode / quota / file:// restrictions */ }
    return memoryStorage();
  }

  /* FNV-1a 32-bit, hex. Integrity check, not security. */
  function checksum(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = (h * 0x01000193) >>> 0;
    }
    return ("0000000" + h.toString(16)).slice(-8);
  }

  function safeGet(storage, key) {
    try { return storage.getItem(key); } catch (e) { return null; }
  }
  function safeSet(storage, key, value) {
    try { storage.setItem(key, value); return true; } catch (e) { return false; }
  }
  function safeRemove(storage, key) {
    try { storage.removeItem(key); } catch (e) {}
  }

  /* ---------------- raw (opaque string) store ---------------- */
  function createRawStore(opts) {
    opts = opts || {};
    if (!opts.key) throw new Error("WorldKitPersistence.createRawStore: key required");
    var storage = opts.storage || defaultStorage();
    var validate = typeof opts.validate === "function" ? opts.validate : function (raw) { return !!raw; };
    var key = opts.key, tmpKey = key + ".tmp", backupKey = opts.backupKey || (key + "-backup");

    function isValid(raw) {
      if (!raw || typeof raw !== "string") return false;
      try { return !!validate(raw); } catch (e) { return false; }
    }

    /* Atomic commit of an opaque save string. Returns {ok, backedUp}. */
    function commit(raw) {
      if (!isValid(raw)) return { ok: false, reason: "invalid-save" };
      if (!safeSet(storage, tmpKey, raw)) return { ok: false, reason: "storage-unavailable" };
      if (safeGet(storage, tmpKey) !== raw) { safeRemove(storage, tmpKey); return { ok: false, reason: "readback-mismatch" }; }
      var prev = safeGet(storage, key), backedUp = false;
      if (prev && prev !== raw && isValid(prev)) backedUp = safeSet(storage, backupKey, prev);
      if (!safeSet(storage, key, raw)) { safeRemove(storage, tmpKey); return { ok: false, reason: "storage-unavailable" }; }
      safeRemove(storage, tmpKey);
      return { ok: true, backedUp: backedUp };
    }

    /* Load with recovery: main -> backup -> null. Never throws. */
    function load() {
      var main = safeGet(storage, key);
      if (isValid(main)) return { raw: main, source: "main", recovered: false };
      var backup = safeGet(storage, backupKey);
      if (isValid(backup)) return { raw: backup, source: "backup", recovered: true };
      return { raw: null, source: "fresh", recovered: !!(main || backup) };
    }

    function clear() { safeRemove(storage, key); safeRemove(storage, backupKey); safeRemove(storage, tmpKey); }

    return { key: key, backupKey: backupKey, tmpKey: tmpKey, storage: storage,
             commit: commit, load: load, clear: clear, isValid: isValid };
  }

  /* ---------------- envelope (versioned object) store ---------------- */
  function createStore(opts) {
    opts = opts || {};
    if (!opts.key) throw new Error("WorldKitPersistence.createStore: key required");
    var version = opts.version || 1;
    var migrations = opts.migrations || {}; /* {fromVersion: function(state){return stateAtFromVersion+1}} */
    var validateState = typeof opts.validate === "function" ? opts.validate : function () { return true; };
    var now = typeof opts.now === "function" ? opts.now : function () { return Date.now(); };
    var seq = 0;

    function envelopeValid(raw) {
      if (!raw) return false;
      try {
        var env = JSON.parse(raw);
        if (!env || env.wk !== 1 || typeof env.v !== "number" || !("state" in env)) return false;
        return env.checksum === checksum(env.v + ":" + JSON.stringify(env.state));
      } catch (e) { return false; }
    }

    var rawStore = createRawStore({ key: opts.key, backupKey: opts.backupKey,
                                    storage: opts.storage, validate: envelopeValid });

    function commit(state) {
      if (!state || typeof state !== "object") return { ok: false, reason: "invalid-state" };
      try { if (!validateState(state)) return { ok: false, reason: "validation-failed" }; }
      catch (e) { return { ok: false, reason: "validation-failed" }; }
      seq += 1;
      var env = { wk: 1, v: version, seq: seq, savedAt: now(),
                  checksum: checksum(version + ":" + JSON.stringify(state)), state: state };
      var res = rawStore.commit(JSON.stringify(env));
      if (!res.ok) seq -= 1;
      res.seq = seq;
      return res;
    }

    function migrate(state, fromVersion) {
      var v = fromVersion, migratedFrom = null;
      while (v < version) {
        var step = migrations[v];
        if (typeof step !== "function") return { ok: false, reason: "missing-migration:" + v };
        state = step(state);
        if (!state || typeof state !== "object") return { ok: false, reason: "migration-failed:" + v };
        if (migratedFrom === null) migratedFrom = fromVersion;
        v += 1;
      }
      return { ok: true, state: state, migratedFrom: migratedFrom };
    }

    /* Returns {state|null, source, recovered, migratedFrom, seq, savedAt}.
       A save from a NEWER schema version is refused (never silently
       downgraded/wiped): state null, reason "newer-version". */
    function load() {
      var loaded = rawStore.load();
      if (!loaded.raw) return { state: null, source: loaded.source, recovered: loaded.recovered, migratedFrom: null };
      var env;
      try { env = JSON.parse(loaded.raw); } catch (e) {
        return { state: null, source: loaded.source, recovered: true, migratedFrom: null, reason: "corrupt" };
      }
      if (env.v > version) {
        return { state: null, source: loaded.source, recovered: false, migratedFrom: null, reason: "newer-version" };
      }
      seq = Math.max(seq, env.seq || 0);
      var mig = migrate(env.state, env.v);
      if (!mig.ok) return { state: null, source: loaded.source, recovered: loaded.recovered,
                            migratedFrom: null, reason: mig.reason };
      return { state: mig.state, source: loaded.source, recovered: loaded.recovered,
               migratedFrom: mig.migratedFrom, seq: env.seq || 0, savedAt: env.savedAt || null };
    }

    return { key: opts.key, version: version, storage: rawStore.storage,
             commit: commit, load: load, clear: rawStore.clear, rawStore: rawStore };
  }

  /* ---------------- idempotency / offline claim tokens ----------------
     claimOnce(id): true exactly once per id (persisted), false on repeats.
     claimOffline(lastSeenMs): one grant per lastSeen stamp, plus a cooldown
     so rapid reload / multi-tab races cannot farm offline grants. This is
     the shared fix for the "deserialize twice grants twice" race: the game
     claims BEFORE granting, and stamps lastSeen in the same commit. */
  function createClaimLedger(opts) {
    opts = opts || {};
    if (!opts.key) throw new Error("WorldKitPersistence.createClaimLedger: key required");
    var storage = opts.storage || defaultStorage();
    var now = typeof opts.now === "function" ? opts.now : function () { return Date.now(); };
    var cooldownMs = opts.cooldownMs == null ? 60000 : opts.cooldownMs;
    var maxClaims = opts.maxClaims || 200;
    var key = opts.key + "-claims";

    function read() {
      try {
        var parsed = JSON.parse(safeGet(storage, key) || "null");
        if (parsed && typeof parsed === "object" && parsed.claims) return parsed;
      } catch (e) {}
      return { claims: {}, lastGrantAt: 0 };
    }
    function write(data) {
      var ids = Object.keys(data.claims);
      if (ids.length > maxClaims) { /* prune oldest */
        ids.sort(function (a, b) { return data.claims[a] - data.claims[b]; });
        for (var i = 0; i < ids.length - maxClaims; i++) delete data.claims[ids[i]];
      }
      return safeSet(storage, key, JSON.stringify(data));
    }

    function claimOnce(id) {
      if (!id) return { granted: false, reason: "missing-id" };
      var data = read();
      if (data.claims[id]) return { granted: false, reason: "duplicate", claimedAt: data.claims[id] };
      data.claims[id] = now();
      data.lastGrantAt = data.claims[id];
      if (!write(data)) return { granted: false, reason: "storage-unavailable" };
      return { granted: true, claimedAt: data.claims[id] };
    }

    function claimOffline(lastSeenMs) {
      if (!lastSeenMs || !(lastSeenMs > 0)) return { granted: false, reason: "no-last-seen" };
      var data = read(), t = now();
      var id = "offline:" + Math.round(lastSeenMs);
      if (data.claims[id]) return { granted: false, reason: "duplicate", claimedAt: data.claims[id] };
      if (cooldownMs > 0 && data.lastGrantAt && t - data.lastGrantAt < cooldownMs) {
        return { granted: false, reason: "cooldown", retryAfterMs: cooldownMs - (t - data.lastGrantAt) };
      }
      data.claims[id] = t;
      data.lastGrantAt = t;
      if (!write(data)) return { granted: false, reason: "storage-unavailable" };
      return { granted: true, token: id, claimedAt: t };
    }

    function hasClaimed(id) { return !!read().claims[id]; }
    function clear() { safeRemove(storage, key); }

    return { claimOnce: claimOnce, claimOffline: claimOffline, hasClaimed: hasClaimed, clear: clear };
  }

  var api = { createStore: createStore, createRawStore: createRawStore,
              createClaimLedger: createClaimLedger, memoryStorage: memoryStorage,
              defaultStorage: defaultStorage, checksum: checksum, VERSION: "wk05-1" };
  global.WorldKitPersistence = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
