/* Free Offline Games save guard sg2 — progress must survive leaving.
   Convention: a game sets window.__saveNow = function(){...persist state...}.
   It must be idempotent: flush runs on pagehide / visibilitychange(hidden) /
   beforeunload and autosaves every 20s, so it can fire several times in a row.
   Shows a throttled "Saved ✓" toast on real writes, and provides all-saves
   export/import for web <-> APK portability. Import is validated, atomic
   (rolls back on quota failure) and undoable via SaveGuard.undoImport(). */
(function () {
  if (window.SaveGuard) return;
  var hooks = [], lastToast = 0, dirty = false, flushing = false, importing = false;
  var BACKUP_KEY = "fog-import-backup-v1"; // pre-import snapshot, excluded from export
  var SKIP = /secret|token|password|passwd|admin|link[-_]?key|session|auth|credential|api[-_]?key|private|cookie|bearer|jwt|fog-import-backup/i;
  var MAX_ENTRIES = 1000, MAX_KEY = 512, MAX_VALUE = 2000000, MAX_TOTAL = 4500000;
  function toast(msg) {
    var now = Date.now(); if (now - lastToast < 8000) return; lastToast = now;
    try {
      var d = document.getElementById("save-toast");
      if (!d) {
        d = document.createElement("div"); d.id = "save-toast";
        d.setAttribute("style", "position:fixed;left:12px;bottom:12px;z-index:99998;background:#10241a;color:#b9f5cd;border:1px solid #2e7d4f;border-radius:999px;padding:7px 14px;font:600 13px system-ui;box-shadow:0 6px 18px rgba(0,0,0,.45);opacity:0;transition:opacity .25s;pointer-events:none");
        (document.body || document.documentElement).appendChild(d);
      }
      d.textContent = msg || "Saved ✓"; d.style.opacity = "1";
      clearTimeout(d._t); d._t = setTimeout(function () { d.style.opacity = "0"; }, 1600);
    } catch (e) {}
  }
  var origSet = null, origRemove = null;
  function isLocal(store) { try { return store === window.localStorage; } catch (e) { return false; } }
  try {
    origSet = Storage.prototype.setItem;
    origRemove = Storage.prototype.removeItem;
    Storage.prototype.setItem = function (k, v) {
      var r = origSet.call(this, k, v);
      if (isLocal(this) && !importing && k !== BACKUP_KEY) { dirty = true; toast(); }
      return r;
    };
    Storage.prototype.removeItem = function (k) {
      var r = origRemove.call(this, k);
      if (isLocal(this) && !importing) dirty = true;
      return r;
    };
  } catch (e) {}
  function rawSet(k, v) { // bypass toast/dirty bookkeeping
    if (origSet) origSet.call(window.localStorage, k, v); else window.localStorage.setItem(k, v);
  }
  function rawRemove(k) {
    if (origRemove) origRemove.call(window.localStorage, k); else window.localStorage.removeItem(k);
  }
  /* Returns true if at least one save hook ran cleanly. On any hook error
     dirty stays set so the next flush retries instead of claiming success. */
  function flush() {
    if (flushing) return false;
    flushing = true;
    var wrote = false, failed = false;
    try { if (typeof window.__saveNow === "function") { window.__saveNow(); wrote = true; } }
    catch (e) { failed = true; }
    for (var i = 0; i < hooks.length; i++) {
      try { hooks[i](); wrote = true; } catch (e) { failed = true; }
    }
    try { window.dispatchEvent(new CustomEvent("save-now")); } catch (e) {}
    flushing = false;
    if (failed) return false;
    if (wrote && dirty) toast();
    dirty = false;
    return wrote;
  }
  window.addEventListener("pagehide", flush);
  window.addEventListener("beforeunload", flush);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") flush(); });
  setInterval(flush, 20000);
  function exportAll() {
    flush();
    var data = { app: "free-offline-games", kind: "all-saves", version: 1, exportedAt: new Date().toISOString(), origin: location.origin, saves: {} };
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || SKIP.test(k)) continue;
        var v = localStorage.getItem(k);
        if (typeof v === "string") data.saves[k] = v;
      }
    } catch (e) {}
    data.count = Object.keys(data.saves).length;
    return JSON.stringify(data, null, 1);
  }
  function importAll(json) {
    var data;
    try { data = JSON.parse(json); } catch (e) { throw new Error("not a saves backup: invalid JSON"); }
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("not a saves backup");
    var saves;
    if (data.app !== undefined || data.kind !== undefined || data.saves !== undefined) {
      // Envelope format (what exportAll writes): validate it strictly so a
      // future/other app's file is never silently half-imported.
      if (data.app !== "free-offline-games" || data.kind !== "all-saves" || data.version !== 1)
        throw new Error("not a Free Offline Games saves backup (or unsupported version)");
      saves = data.saves;
    } else {
      saves = data; // legacy bare {key: value} object
    }
    if (!saves || typeof saves !== "object" || Array.isArray(saves)) throw new Error("not a saves backup");
    var entries = [], total = 0;
    Object.keys(saves).forEach(function (k) {
      if (SKIP.test(k) || typeof saves[k] !== "string") return;
      if (!k || k.length > MAX_KEY || saves[k].length > MAX_VALUE)
        throw new Error("saves backup entry too large: " + k.slice(0, 64));
      total += k.length + saves[k].length;
      entries.push([k, saves[k]]);
    });
    if (!entries.length) throw new Error("no saves found in backup");
    if (entries.length > MAX_ENTRIES || total > MAX_TOTAL) throw new Error("saves backup too large");
    // Snapshot everything we are about to overwrite: in-memory for atomic
    // rollback, persisted (best effort) so the import can be undone later.
    var prev = {};
    entries.forEach(function (e) { prev[e[0]] = localStorage.getItem(e[0]); });
    try { rawSet(BACKUP_KEY, JSON.stringify({ at: new Date().toISOString(), saves: prev })); } catch (e) {}
    importing = true;
    try {
      entries.forEach(function (e) { localStorage.setItem(e[0], e[1]); });
    } catch (err) {
      entries.forEach(function (e) { // roll back: restore old, remove newly added
        try { if (prev[e[0]] === null) rawRemove(e[0]); else rawSet(e[0], prev[e[0]]); } catch (e2) {}
      });
      importing = false;
      throw err;
    }
    importing = false;
    dirty = true; toast("Saves imported ✓");
    return entries.length;
  }
  function undoImport() {
    var raw = null;
    try { raw = localStorage.getItem(BACKUP_KEY); } catch (e) {}
    if (!raw) return false;
    var prev;
    try { prev = JSON.parse(raw).saves; } catch (e) { return false; }
    if (!prev || typeof prev !== "object") return false;
    importing = true;
    try {
      Object.keys(prev).forEach(function (k) {
        if (prev[k] === null) rawRemove(k); else if (typeof prev[k] === "string") rawSet(k, prev[k]);
      });
    } finally { importing = false; }
    try { rawRemove(BACKUP_KEY); } catch (e) {}
    dirty = true;
    return true;
  }
  window.SaveGuard = {
    register: function (fn) {
      if (typeof fn !== "function") return function () {};
      if (hooks.indexOf(fn) < 0) hooks.push(fn);
      return function () { var i = hooks.indexOf(fn); if (i >= 0) hooks.splice(i, 1); };
    },
    flush: flush, toast: toast, exportAll: exportAll, importAll: importAll, undoImport: undoImport
  };
})();
