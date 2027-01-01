/* Lanternwatch — authored content (data-driven per production handoff §3).
   Bearings: degrees, 0 = north (up), clockwise. Positions: normalised sea
   chart, lighthouse at (0,0), x east, y south, chart radius ~1. */
(function (global) {
  "use strict";

  var LENSES = {
    gold:    { id: "gold",    name: "Gold",    icon: "●", color: "#ffd98a", signal: "Routine passage", key: "1" },
    teal:    { id: "teal",    name: "Teal",    icon: "▲", color: "#5fe3c8", signal: "Requesting guidance", key: "2" },
    crimson: { id: "crimson", name: "Crimson", icon: "◆", color: "#ff7a6b", signal: "Distress", key: "3" }
  };

  var NIGHTS = [
    { n: 1,  title: "First Light",        teach: "Bearings, beam focus, lens colours, bell & rescue boat" },
    { n: 2,  title: "Northbound",         teach: "Two vessels and beam timing" },
    { n: 3,  title: "The Red Buoy",       teach: "Buoy identification and channel hazards" },
    { n: 4,  title: "Static on the Line", teach: "Radio response and controlled foghorn use" },
    { n: 5,  title: "Three Bells",        teach: "Signal pattern recognition" },
    { n: 6,  title: "The Empty Signal",   teach: "False signal — verify before responding" },
    { n: 7,  title: "Black Tide",         teach: "Rain, low visibility, resource pressure" },
    { n: 8,  title: "The Far Lantern",    teach: "A second light complicates bearings" },
    { n: 9,  title: "No Wake",            teach: "Conflicting priorities" },
    { n: 10, title: "The Broken Lens",    teach: "Repair under pressure" },
    { n: 11, title: "A Signal Home",      teach: "Every system combined" },
    { n: 12, title: "The Last Watch",     teach: "Final storm — the pattern resolves" }
  ];

  /* Night 1 — "First Light". A compact ~2.5 minute watch teaching every
     core verb once, in order, before combining them. */
  var NIGHT_1 = {
    id: "night-01", title: "First Light", chapter: 1,
    briefing: "Blackwater Reach, your first watch. Harbour Control expects a routine northbound passage before midnight — and the fog is coming in behind it.",
    weather: { preset: "clear-to-haze", visibility: 0.62, windKph: 12 },
    resources: { oil: 100, heat: 0, crew: 100, lens: 100, repairActions: 1 },
    medalThresholds: { bronze: 450, silver: 750, gold: 1000 },
    salvageBase: 30,
    encounters: [
      { id: "cargo-01", at: 2,   type: "cargo",   name: "SS Alder",       lens: "gold",
        bearing: 38,  dist: 0.92, speed: 0.020, hold: 2.6, deadline: 55, reward: 150,
        radio: "Harbour Control: “Alder northbound, routine passage. Show her the gold lens, keeper.”",
        teach: "Drag on the sea (or ◀ ▶) to aim the beam at the ship. Gold lens = routine passage. Hold the beam on her until the ring fills." },
      { id: "fishing-01", at: 26, type: "fishing", name: "FV Petrel",      lens: "teal",
        bearing: 305, dist: 0.95, speed: 0.024, hold: 3.0, deadline: 50, reward: 170,
        radio: "Petrel: “Blackwater light, we’ve lost the channel in this murk. Requesting guidance.”",
        teach: "Teal ▲ means she is requesting guidance. Switch lens (tap Teal or press 2), then hold the beam on her. Narrow focus guides faster — but heats the lamp." },
      { id: "sloop-01", at: 54,  type: "sloop",   name: "SY Wren",        lens: "crimson", distress: true,
        bearing: 140, dist: 0.78, speed: 0.006, hold: 2.2, deadline: 60, reward: 220,
        radio: "Wren: “Mayday — taking on water off the south rocks. Crimson flare away!”",
        teach: "Crimson ◆ = distress. Hold the crimson beam on her to mark her position, then launch the rescue boat (🚤 or R). The boat needs crew — watch the Crew meter." },
      { id: "cargo-02", at: 84, type: "cargo",   name: "SS Brine",       lens: "gold", rockRisk: true,
        bearing: 242, dist: 0.95, speed: 0.026, hold: 3.2, deadline: 48, reward: 180,
        radio: "Harbour Control: “Brine is standing into the west rocks. Ring the warning bell, then guide her clear.”",
        teach: "She is drifting onto the rocks. Ring the bell (🔔 or B) to warn her off, then guide her with the gold lens. Bells cost crew and draw attention…" },
      { id: "dark-01", at: 112, type: "dark",    name: "The Dark Vessel", lens: null, dark: true,
        bearing: 85,  dist: 0.98, speed: 0.022, hold: 0, deadline: 45, reward: 200,
        radio: "…static… a shape with no lights, answering no hail. It turns toward your beam.",
        teach: "No lights. No answer. Do NOT hold the beam on it — light draws it in. Ring the bell when it is close to drive it off." },
      { id: "cargo-03", at: 140, type: "cargo",   name: "SS Last Ferry",  lens: "gold",
        bearing: 350, dist: 0.96, speed: 0.024, hold: 3.4, deadline: 50, reward: 200,
        radio: "Last Ferry: “Coming home through the haze, keeper. Keep that light on us.”",
        teach: "Fog is thick now — ships vanish beyond the beam. Wide focus reveals more sea; narrow focus guides faster. Balance information against oil and heat." }
    ],
    debriefWin: "Dawn. Every light that asked, answered. In the logbook, under your first entry, someone has written in pencil: “It notices the bell.”",
    debriefLose: "Dawn, and a hard lesson in the logbook. The Reach forgives a new keeper once. Light the lamp again tonight."
  };

  var UPGRADES = [
    { id: "reserve1", name: "Reserve Canister I", icon: "🛢️", cost: 60,  desc: "+15 starting oil every night." },
    { id: "reserve2", name: "Reserve Canister II", icon: "🛢️", cost: 120, desc: "+15 more starting oil.", requires: "reserve1" },
    { id: "lens1", name: "Lens Polish I", icon: "🔍", cost: 70, desc: "Wider aim tolerance; ships revealed further in fog." },
    { id: "servo1", name: "Servo Bearings", icon: "⚙️", cost: 70, desc: "Beam turns faster with less inertia." },
    { id: "workshop", name: "Workshop Kit", icon: "🧰", cost: 130, desc: "+1 repair action per night." },
    { id: "crew1", name: "Second Keeper", icon: "🧑‍🤝‍🧑", cost: 110, desc: "Crew recovers twice as fast." }
  ];

  var COSMETICS = [
    { id: "paint-crimson", name: "Crimson Bands", icon: "🎨", cost: 40, desc: "Repaint the tower bands crimson." },
    { id: "paint-teal", name: "Harbour Teal Bands", icon: "🎨", cost: 40, desc: "Repaint the tower bands harbour teal." },
    { id: "dial-brass", name: "Brass Compass Dial", icon: "🧭", cost: 80, desc: "A polished brass bearing dial." }
  ];

  global.LanternData = { LENSES: LENSES, NIGHTS: NIGHTS, NIGHT_1: NIGHT_1, UPGRADES: UPGRADES, COSMETICS: COSMETICS };
  if (typeof module !== "undefined" && module.exports) module.exports = global.LanternData;
})(typeof window !== "undefined" ? window : globalThis);
