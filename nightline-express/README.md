# Nightline Express: Railway World (railway-world-1)

Build 03 of the AI Council plan. One complete route (Northgate → Pineglass →
Meridian Junction → Coastmere, 5.6 km), walkable Northgate Depot, 12 timetable
assignments, cab / exterior chase / cinematic trackside cameras, clear / rain /
storm / fog, dawn / day / dusk / night.

- `sim.js` — preserved fixed-step SI physics (traction/mass/gradient/rolling/aero,
  jerk smoothing) + wheel slip, brake slide, reverser, block sections with
  occupancy-driven signal aspects, controlled opposing AI freight train that
  occupies the junction block and clears into the Meridian passing loop.
  Red = stop: SPAD zeroes safety and caps grade at D; authority to pass a
  failed signal is refused while the section ahead is occupied.
- `world.js` — assignments, locomotives, crew, upgrades/buildings, reason-coded
  ledger economy (replay pay 60%, heritage contract is prices-only ×1.25),
  condition/fuel, repair/refuel with broke-driver goodwill (no softlock),
  save v2 with v1 migration + backup recovery.
- `game.js` — depot avatar (joystick/WASD, inspect/repair/fuel/crew/route/
  equipment/signal-box/cab), driving HUD, passengers boarding/alighting,
  speed-layered audio (traction motor, wheel-rail roar, 25 m track-joint
  clacks, brake squeal, switches, doors, horn), haptics, Passport guarded.
- Tests: `hidden_files/nightline-express-test.js` (68 checks incl. assignment bot + DOM smoke).
