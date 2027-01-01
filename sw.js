/* Free Offline Games service worker — versioned cache, offline after first load.
   Bump VERSION on hub/manifest changes; old caches are deleted on activate. */
var VERSION = "fog-hub3-v1";
var CORE = ["./", "./arcade/", "./arcade/games.json", "./arcade/passport.js?v=qa1",
  "./arcade/boot.js?v=qa1", "./arcade/save-guard.js?v=sg1", "./404.html"];
self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return c.addAll(CORE).catch(function () { /* partial precache ok; runtime fills in */ });
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (req.url.indexOf(".apk") >= 0) return; /* never cache the app binary */
  e.respondWith(caches.match(req, { ignoreSearch: false }).then(function (hit) {
    var net = fetch(req).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(VERSION).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () { return hit; });
    /* Navigations: network-first (fresh hub), cache fallback offline.
       Assets/games: cache-first (instant + offline), refreshed in background. */
    return req.mode === "navigate" ? net.then(function (r) { return r || hit; }) : (hit || net);
  }));
});
