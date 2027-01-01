/* Nightline Express — Route 1 "The Harbour Night Mail" (Meridian Line, fictional).
   Data-driven per ChatGPT production handoff §4. SI units: metres, km/h limits. */
(function (root) {
  "use strict";
  var ROUTE = {
    id: "harbour-night-mail",
    title: "The Harbour Night Mail",
    service: "2N41 · Northgate → Coastmere",
    lengthMetres: 5550,
    train: { id: "meridian-mk1", name: "Meridian Mk I + 5 coaches", massKg: 345000, lengthM: 145,
             maxSpeedKph: 120, tractionCap: 0.55, serviceBrake: 0.70, emergencyBrake: 0.95 },
    environment: { timeOfDay: "night", weather: "light-rain", adhesion: 0.85, visibilityM: 1400 },
    // gradePercent: + uphill. speedLimitKph: posted line speed.
    segments: [
      { fromM: 0,    toM: 600,  gradePercent: 0.0,  speedLimitKph: 40,  surface: "station-throat", scene: "city" },
      { fromM: 600,  toM: 1580, gradePercent: 0.4,  speedLimitKph: 100, surface: "standard",       scene: "forest" },
      { fromM: 1580, toM: 2180, gradePercent: 0.0,  speedLimitKph: 60,  surface: "platform-approach", scene: "village" },
      { fromM: 2180, toM: 2480, gradePercent: -0.5, speedLimitKph: 100, surface: "standard",       scene: "forest" },
      { fromM: 2480, toM: 2960, gradePercent: -0.3, speedLimitKph: 30,  surface: "tsr-wet-leaves", scene: "cutting", tsr: true },
      { fromM: 2960, toM: 3410, gradePercent: 0.2,  speedLimitKph: 90,  surface: "standard",       scene: "coast" },
      { fromM: 3410, toM: 4010, gradePercent: 0.0,  speedLimitKph: 40,  surface: "junction",       scene: "junction" },
      { fromM: 4010, toM: 4200, gradePercent: 0.6,  speedLimitKph: 100, surface: "standard",       scene: "hill" },
      { fromM: 4200, toM: 4690, gradePercent: 0.6,  speedLimitKph: 100, surface: "tunnel",         scene: "tunnel" },
      { fromM: 4690, toM: 5100, gradePercent: -0.4, speedLimitKph: 100, surface: "coastal",        scene: "coast" },
      { fromM: 5100, toM: 5550, gradePercent: 0.0,  speedLimitKph: 40,  surface: "platform-approach", scene: "harbour" }
    ],
    // aspect: clear | approach (≤60 by next) | caution (≤40 by next) | stop | restricted (white, ≤25)
    signals: [
      { id: "NG1", atM: 90,  aspect: "clear",    label: "Northgate starter" },
      { id: "S12", atM: 1120, aspect: "clear",    label: "Pineglass distant" },
      { id: "S14", atM: 1540, aspect: "approach", label: "Pineglass home", nextLimitKph: 60 },
      { id: "S16", atM: 2290, aspect: "caution",  label: "Wet-leaf TSR distant", nextLimitKph: 40 },
      { id: "S18", atM: 2960, aspect: "clear",    label: "TSR exit" },
      { id: "MJ2", atM: 3300, aspect: "stop",     label: "Meridian Junction home", failed: true },
      { id: "MJ4", atM: 4050, aspect: "clear",    label: "Junction exit" },
      { id: "S22", atM: 4910, aspect: "approach", label: "Coastmere distant", nextLimitKph: 60 },
      { id: "CM1", atM: 5440, aspect: "stop",     label: "Coastmere buffers", buffer: true }
    ],
    stations: [
      { id: "northgate", name: "Northgate",        atM: 0,    stopToleranceM: 5, dwellSeconds: 20, doorSide: "right", required: true, depart: true },
      { id: "pineglass", name: "Pineglass",        atM: 1910, stopToleranceM: 5, dwellSeconds: 20, doorSide: "left",  required: true },
      { id: "junction",  name: "Meridian Junction",atM: 3710, stopToleranceM: 5, dwellSeconds: 20, doorSide: "right", required: true },
      { id: "coastmere", name: "Coastmere",        atM: 5360, stopToleranceM: 5, dwellSeconds: 20, doorSide: "left",  required: true, terminus: true }
    ],
    events: [
      { id: "crossing-01", type: "horn", atM: 1010, leadMetres: 350, label: "Level crossing — sound horn" },
      { id: "tunnel-01",   type: "lights", atM: 4200, leadMetres: 400, label: "Long Tunnel — lights on" },
      { id: "crossing-02", type: "horn", atM: 4840, leadMetres: 350, label: "Harbour crossing — sound horn" }
    ],
    timetable: { departAtSeconds: 0, arrivalTargetSeconds: 480,
                 stops: [ { station: "pineglass", atSeconds: 150 },
                          { station: "junction",  atSeconds: 300 },
                          { station: "coastmere", atSeconds: 480 } ] },
    notices: [
      "Light rain all night — adhesion 85%, braking distances ~18% longer.",
      "Temporary speed restriction 30 km/h, 2.48–2.96 km (wet leaves).",
      "Signal MJ2 reported faulty — expect to stop and await dispatch authority.",
      "Junction turnout limited to 40 km/h. Horn at both crossings; lights for the Long Tunnel."
    ]
  };
  if (typeof module !== "undefined" && module.exports) module.exports = ROUTE;
  else root.NightlineRoute = ROUTE;
})(typeof window !== "undefined" ? window : this);
