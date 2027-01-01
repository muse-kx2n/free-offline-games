/* Midnight World Kit — production.js (WK-05)
   Machine input/output buffers with capacity, throughput and stall states.
   Inventory is conserved: a machine consumes whole recipe inputs only when
   the output buffer can accept the whole output, so items are never
   duplicated or destroyed by a tick, a stall, or a save/reload.
   Zero dependencies. Browser: window.WorldKitProduction
   Node: require("./production.js")

   Stall vocabulary shared with Timber/Motherlode machineStatus():
   "running" | "running-slow" | "no-input" | "output-full" |
   "paused-no-funds" | "not-built"                                        */
(function (global) {
  "use strict";

  var STALLS = ["running", "running-slow", "no-input", "output-full", "paused-no-funds", "not-built"];

  function cleanQty(q) { q = Math.floor(+q || 0); return q > 0 ? q : 0; }

  /* A capacity-limited item buffer. add() is partial-accept and reports how
     much actually landed; remove() never goes negative. Callers that need
     all-or-nothing use transfer() / machine ticks, which validate both
     ends before moving anything. */
  function createBuffer(capacity, initial) {
    capacity = Math.max(0, cleanQty(capacity));
    var items = {};
    var total = 0;
    if (initial) Object.keys(initial).forEach(function (item) {
      var q = Math.min(cleanQty(initial[item]), capacity - total);
      if (q > 0) { items[item] = q; total += q; }
    });

    function count(item) { return item ? (items[item] || 0) : total; }
    function free() { return capacity - total; }
    function add(item, qty) {
      qty = cleanQty(qty);
      var accepted = Math.min(qty, free());
      if (accepted > 0) { items[item] = (items[item] || 0) + accepted; total += accepted; }
      return { accepted: accepted, rejected: qty - accepted, total: total };
    }
    function remove(item, qty) {
      qty = cleanQty(qty);
      var removed = Math.min(qty, items[item] || 0);
      if (removed > 0) {
        items[item] -= removed; total -= removed;
        if (items[item] === 0) delete items[item];
      }
      return { removed: removed, shortfall: qty - removed, total: total };
    }
    function canAccept(qty) { return free() >= cleanQty(qty); }
    function snapshot() {
      var copy = {};
      Object.keys(items).forEach(function (k) { copy[k] = items[k]; });
      return copy;
    }
    return { capacity: capacity, count: count, free: free, add: add, remove: remove,
             canAccept: canAccept, snapshot: snapshot,
             isFull: function () { return total >= capacity; },
             isEmpty: function () { return total === 0; } };
  }

  /* Atomic transfer between buffers: moves min(requested, available,
     destination free) and reports it; the sum across both buffers is
     invariant. With {allOrNothing:true} moves 0 unless the full quantity
     can move. */
  function transfer(from, to, item, qty, opts) {
    qty = cleanQty(qty);
    var movable = Math.min(qty, from.count(item), to.free());
    if (opts && opts.allOrNothing && movable < qty) {
      return { moved: 0, requested: qty, reason: from.count(item) < qty ? "insufficient-source" : "destination-full" };
    }
    if (movable > 0) { from.remove(item, movable); to.add(item, movable); }
    return { moved: movable, requested: qty };
  }

  /* A machine: recipe {in:{item:qty}, out:{item:qty}} per cycle,
     ratePerSec cycles at full staffing, opexPerSec while running.
     tick(dt, {staffed:0..1, funds}) -> {produced:{item:qty}, stall, opex}
     - staffed 0.4 = Motherlode unstaffed rate, 1 = operator present.
     - Fractional progress accumulates; items move only on whole cycles,
       and only after output space for the whole cycle is confirmed.
     - funds, when provided, is the payable balance: if it cannot cover
       this tick's opex the machine stalls "paused-no-funds" and consumes
       nothing. The caller debits result.opex through the ledger. */
  function createMachine(opts) {
    opts = opts || {};
    var recipeIn = (opts.recipe && opts.recipe.in) || {};
    var recipeOut = (opts.recipe && opts.recipe.out) || {};
    var inItems = Object.keys(recipeIn), outItems = Object.keys(recipeOut);
    var input = createBuffer(opts.inputCapacity == null ? 100 : opts.inputCapacity, opts.initialInput);
    var output = createBuffer(opts.outputCapacity == null ? 100 : opts.outputCapacity, opts.initialOutput);
    var ratePerSec = Math.max(0, +opts.ratePerSec || 0);
    var opexPerSec = Math.max(0, +opts.opexPerSec || 0);
    var built = opts.built !== false;
    var progress = 0;
    var stall = built ? "no-input" : "not-built";
    var totalConsumed = {}, totalProduced = {};

    function inputReady() {
      return inItems.every(function (item) { return input.count(item) >= recipeIn[item]; });
    }
    function outputRoom() {
      var need = outItems.reduce(function (sum, item) { return sum + recipeOut[item]; }, 0);
      return output.canAccept(need);
    }
    function status(staffed) {
      if (!built) return "not-built";
      if (!inputReady()) return "no-input";
      if (!outputRoom()) return "output-full";
      if (staffed != null && staffed < 1) return "running-slow";
      return "running";
    }

    function tick(dt, env) {
      env = env || {};
      var staffed = env.staffed == null ? 1 : Math.max(0, Math.min(1, +env.staffed || 0));
      var produced = {};
      if (!built) { stall = "not-built"; return { produced: produced, stall: stall, opex: 0, cycles: 0 }; }
      if (staffed <= 0 || ratePerSec <= 0) {
        stall = inputReady() ? "running-slow" : "no-input";
        return { produced: produced, stall: stall, opex: 0, cycles: 0 };
      }
      var opexDue = opexPerSec * dt;
      if (env.funds != null && env.funds < opexDue) {
        stall = "paused-no-funds";
        return { produced: produced, stall: stall, opex: 0, cycles: 0 };
      }
      progress += ratePerSec * staffed * dt;
      var cycles = 0;
      while (progress >= 1) {
        if (!inputReady()) { stall = "no-input"; progress = Math.min(progress, 1); break; }
        if (!outputRoom()) { stall = "output-full"; progress = Math.min(progress, 1); break; }
        /* Whole cycle, both ends validated above: conserve inventory. */
        inItems.forEach(function (item) {
          input.remove(item, recipeIn[item]);
          totalConsumed[item] = (totalConsumed[item] || 0) + recipeIn[item];
        });
        outItems.forEach(function (item) {
          output.add(item, recipeOut[item]);
          produced[item] = (produced[item] || 0) + recipeOut[item];
          totalProduced[item] = (totalProduced[item] || 0) + recipeOut[item];
        });
        progress -= 1;
        cycles += 1;
        stall = staffed < 1 ? "running-slow" : "running";
      }
      if (cycles === 0 && stall !== "no-input" && stall !== "output-full") {
        stall = status(staffed);
      }
      return { produced: produced, stall: stall, opex: cycles > 0 || progress > 0 ? opexDue : 0, cycles: cycles };
    }

    return {
      id: opts.id || "machine",
      input: input, output: output,
      tick: tick,
      status: function (staffed) { return status(staffed); },
      stall: function () { return stall; },
      progress: function () { return progress; },
      isBuilt: function () { return built; },
      setBuilt: function (v) { built = !!v; if (!built) { stall = "not-built"; progress = 0; } },
      totals: function () {
        var c = {}, p = {};
        Object.keys(totalConsumed).forEach(function (k) { c[k] = totalConsumed[k]; });
        Object.keys(totalProduced).forEach(function (k) { p[k] = totalProduced[k]; });
        return { consumed: c, produced: p };
      },
      serialize: function () {
        return { input: input.snapshot(), output: output.snapshot(),
                 progress: progress, built: built };
      }
    };
  }

  var api = { STALLS: STALLS, createBuffer: createBuffer, transfer: transfer,
              createMachine: createMachine, VERSION: "wk05-1" };
  global.WorldKitProduction = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
