/* Free Offline Games save guard sg1 — progress must survive leaving.
   Convention: a game sets window.__saveNow = function(){...persist state...}.
   Guard flushes it on pagehide / visibilitychange(hidden) / beforeunload,
   autosaves every 20s, shows a throttled "Saved ✓" toast on real writes,
   and provides all-saves export/import for web <-> APK portability. */
(function () {
  if (window.SaveGuard) return;
  var hooks = [], lastToast = 0, dirty = false;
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
  try {
    var origSet = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      var r = origSet.call(this, k, v);
      if (this === window.localStorage) { dirty = true; toast(); }
      return r;
    };
  } catch (e) {}
  function flush() {
    var wrote = false;
    try { if (typeof window.__saveNow === "function") { window.__saveNow(); wrote = true; } } catch (e) {}
    for (var i = 0; i < hooks.length; i++) { try { hooks[i](); wrote = true; } catch (e) {} }
    try { window.dispatchEvent(new CustomEvent("save-now")); } catch (e) {}
    if (wrote && dirty) toast();
    dirty = false;
    return wrote;
  }
  window.addEventListener("pagehide", flush);
  window.addEventListener("beforeunload", flush);
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") flush(); });
  setInterval(flush, 20000);
  var SKIP = /secret|token|password|admin|link[-_]?key|session/i;
  function exportAll() {
    flush();
    var data = { app: "free-offline-games", kind: "all-saves", version: 1, exportedAt: new Date().toISOString(), origin: location.origin, saves: {} };
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && !SKIP.test(k)) data.saves[k] = localStorage.getItem(k);
      }
    } catch (e) {}
    return JSON.stringify(data, null, 1);
  }
  function importAll(json) {
    var data = JSON.parse(json);
    var saves = data && data.saves ? data.saves : data;
    if (!saves || typeof saves !== "object") throw new Error("not a saves backup");
    var n = 0;
    Object.keys(saves).forEach(function (k) {
      if (!SKIP.test(k) && typeof saves[k] === "string") { localStorage.setItem(k, saves[k]); n++; }
    });
    return n;
  }
  window.SaveGuard = {
    register: function (fn) { if (typeof fn === "function") hooks.push(fn); },
    flush: flush, toast: toast, exportAll: exportAll, importAll: importAll
  };
})();
