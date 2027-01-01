/* Midnight World Kit — crew.js (WK-05)
   Worker roles + wages, job reservations with expiring claim TTL, and the
   funds-recovery state machine. Zero dependencies.
   Browser: window.WorldKitCrew   Node: require("./crew.js")

   Council rules encoded here:
   - Roles are data (id, wage, capabilities), never hard-coded per game
     (ChatGPT WK-03). Timber lumberjack, Motherlode miner/hauler/operator
     and Money Tycoon cashier/stocker are the same shape.
   - Claims expire (Grok Audit 01: claimedBy orphans). A worker that gets
     stuck, rests, or is removed cannot hold a tree/vein/pile forever.
   - Treasury-empty is a recoverable state, not a soft deadlock:
     ACTIVE -> RESTING -> FUNDS_AVAILABLE -> RESUMED -> ACTIVE, and the
     player always has a one-action recovery (bail-out sell) while RESTING.
   - New hires ramp efficiency so hiring is strategic, not automatic. */
(function (global) {
  "use strict";

  var RECOVERY_STATES = { ACTIVE: "ACTIVE", RESTING: "RESTING",
                          FUNDS_AVAILABLE: "FUNDS_AVAILABLE", RESUMED: "RESUMED" };

  /* ---------------- roles ---------------- */
  function defineRole(def) {
    def = def || {};
    if (!def.id || typeof def.id !== "string") throw new Error("WorldKitCrew.defineRole: id required");
    return {
      id: def.id,
      name: def.name || def.id,
      wagePerMin: Math.max(0, +def.wagePerMin || 0),
      hireCost: Math.max(0, +def.hireCost || 0),
      capabilities: Array.isArray(def.capabilities) ? def.capabilities.slice() : [],
      carryCapacity: Math.max(0, +def.carryCapacity || 0),
      speed: +def.speed || 0,
      icon: def.icon || "", color: def.color || ""
    };
  }

  function createRoleRegistry(defs) {
    var roles = {};
    (defs || []).forEach(function (d) { var r = defineRole(d); roles[r.id] = r; });
    return {
      get: function (id) { return roles[id] || null; },
      has: function (id) { return !!roles[id]; },
      ids: function () { return Object.keys(roles); },
      all: function () { return Object.keys(roles).map(function (id) { return roles[id]; }); },
      can: function (roleId, capability) {
        var r = roles[roleId];
        return !!r && r.capabilities.indexOf(capability) >= 0;
      },
      /* Total wage bill per minute for a worker list [{role}, ...]. */
      wagePerMin: function (workers, multiplier) {
        var total = 0;
        (workers || []).forEach(function (w) {
          var r = roles[w && w.role];
          if (r) total += r.wagePerMin;
        });
        return total * (multiplier == null ? 1 : multiplier);
      }
    };
  }

  /* New-hire efficiency ramp: floor -> 1 over rampSec of tenure.
     Grok: hiring must not be instantly, automatically profitable. */
  function efficiencyRamp(tenureSec, rampSec, floor) {
    rampSec = rampSec == null ? 300 : rampSec;
    floor = floor == null ? 0.6 : floor;
    if (rampSec <= 0) return 1;
    var t = Math.max(0, +tenureSec || 0) / rampSec;
    return floor + (1 - floor) * Math.min(1, t);
  }

  /* ---------------- claim table with TTL ----------------
     One authoritative owner per target. claim() succeeds when the target is
     free, expired, or already owned by the same worker (renewal). Games
     keep their claimedBy fields as a view; this table is the truth that
     prevents orphans. Time is injectable for deterministic tests. */
  function createClaimTable(opts) {
    opts = opts || {};
    var defaultTtlMs = opts.ttlMs == null ? 30000 : opts.ttlMs;
    var now = typeof opts.now === "function" ? opts.now : function () { return Date.now(); };
    var claims = {}; /* targetId -> {workerId, expiresAt} */

    function live(targetId) {
      var c = claims[targetId];
      if (!c) return null;
      if (c.expiresAt <= now()) { delete claims[targetId]; return null; }
      return c;
    }

    function claim(targetId, workerId, ttlMs) {
      if (targetId == null || workerId == null) return { ok: false, reason: "missing-id" };
      var existing = live(targetId);
      if (existing && existing.workerId !== workerId) {
        return { ok: false, reason: "claimed", owner: existing.workerId, expiresAt: existing.expiresAt };
      }
      var ttl = ttlMs == null ? defaultTtlMs : ttlMs;
      claims[targetId] = { workerId: workerId, expiresAt: now() + ttl };
      return { ok: true, targetId: targetId, workerId: workerId,
               expiresAt: claims[targetId].expiresAt, renewed: !!existing };
    }

    function renew(targetId, workerId, ttlMs) {
      var existing = live(targetId);
      if (!existing || existing.workerId !== workerId) return { ok: false, reason: "not-owner" };
      return claim(targetId, workerId, ttlMs);
    }

    function release(targetId, workerId) {
      var existing = live(targetId);
      if (!existing) return { ok: true, released: false };
      if (workerId != null && existing.workerId !== workerId) return { ok: false, reason: "not-owner" };
      delete claims[targetId];
      return { ok: true, released: true };
    }

    /* Worker rests / is fired / gets stuck: free everything it held. */
    function releaseWorker(workerId) {
      var freed = [];
      Object.keys(claims).forEach(function (targetId) {
        if (claims[targetId].workerId === workerId) { delete claims[targetId]; freed.push(targetId); }
      });
      return freed;
    }

    function sweepExpired() {
      var t = now(), freed = [];
      Object.keys(claims).forEach(function (targetId) {
        if (claims[targetId].expiresAt <= t) { delete claims[targetId]; freed.push(targetId); }
      });
      return freed;
    }

    function owner(targetId) { var c = live(targetId); return c ? c.workerId : null; }
    function isClaimed(targetId, exceptWorkerId) {
      var c = live(targetId);
      return !!c && c.workerId !== exceptWorkerId;
    }
    function claimsOf(workerId) {
      return Object.keys(claims).filter(function (t) {
        var c = live(t); return c && c.workerId === workerId;
      });
    }
    function size() { sweepExpired(); return Object.keys(claims).length; }

    return { claim: claim, renew: renew, release: release, releaseWorker: releaseWorker,
             sweepExpired: sweepExpired, owner: owner, isClaimed: isClaimed,
             claimsOf: claimsOf, size: size };
  }

  /* ---------------- funds recovery state machine ----------------
     ACTIVE: crew working, wages payable.
     RESTING: treasury cannot cover wages; crew rests, cargo safe, no debt.
     FUNDS_AVAILABLE: balance recovered past the resume threshold; the game
       shows a one-tap "resume crew" (or auto-resumes, game's choice).
     RESUMED: transient confirmation state, settles to ACTIVE on next update.
     While RESTING, bailout() tells the game a one-action recovery must be
     offered (e.g. emergency stockpile sale) — never a dead end. */
  function createRecovery(opts) {
    opts = opts || {};
    var resumeThreshold = opts.resumeThreshold == null ? 100 : opts.resumeThreshold;
    var state = RECOVERY_STATES.ACTIVE;
    var transitions = [];

    function setState(next, why) {
      if (next === state) return state;
      transitions.push({ from: state, to: next, why: why || "" });
      state = next;
      return state;
    }

    /* Call whenever balance/wageDue changes (each tick is fine).
       wageDue = amount that must be payable to keep crew working. */
    function update(balance, wageDue) {
      balance = +balance || 0; wageDue = Math.max(0, +wageDue || 0);
      if (state === RECOVERY_STATES.RESUMED) setState(RECOVERY_STATES.ACTIVE, "settled");
      if (state === RECOVERY_STATES.ACTIVE && wageDue > 0 && balance < wageDue) {
        setState(RECOVERY_STATES.RESTING, "insufficient-funds");
      } else if (state === RECOVERY_STATES.RESTING && balance >= resumeThreshold && balance >= wageDue) {
        setState(RECOVERY_STATES.FUNDS_AVAILABLE, "funds-recovered");
      } else if (state === RECOVERY_STATES.FUNDS_AVAILABLE && balance < wageDue) {
        setState(RECOVERY_STATES.RESTING, "funds-lost-again");
      }
      return state;
    }

    /* The one player action that ends a rest. Only valid from
       FUNDS_AVAILABLE; from RESTING the game must first raise funds
       (bail-out sell) — resume() then succeeds in the same action chain. */
    function resume(balance, wageDue) {
      update(balance, wageDue);
      if (state !== RECOVERY_STATES.FUNDS_AVAILABLE) {
        return { ok: false, state: state, reason: state === RECOVERY_STATES.RESTING ? "needs-funds" : "not-resting" };
      }
      setState(RECOVERY_STATES.RESUMED, "player-resume");
      return { ok: true, state: state };
    }

    return {
      state: function () { return state; },
      isResting: function () { return state === RECOVERY_STATES.RESTING || state === RECOVERY_STATES.FUNDS_AVAILABLE; },
      canResume: function () { return state === RECOVERY_STATES.FUNDS_AVAILABLE; },
      bailoutNeeded: function () { return state === RECOVERY_STATES.RESTING; },
      update: update, resume: resume,
      transitions: function () { return transitions.slice(); },
      resumeThreshold: resumeThreshold
    };
  }

  var api = {
    RECOVERY_STATES: RECOVERY_STATES,
    defineRole: defineRole, createRoleRegistry: createRoleRegistry,
    efficiencyRamp: efficiencyRamp,
    createClaimTable: createClaimTable, createRecovery: createRecovery,
    VERSION: "wk05-1"
  };
  global.WorldKitCrew = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
