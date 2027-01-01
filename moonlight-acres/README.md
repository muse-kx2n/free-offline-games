# Moonlight Acres 🌙

Farming life sim for Free Offline Games (marker `moonlight-acres-1`, expansion 2).

Walk-around world with four areas — farm, village, pine forest, Moon Lake.
Till/plant/water/harvest 16 crops across 4 seasons (7 days each), raise
chickens/cows/sheep/beehives/**pigs**, cook 9 recipes, sell at the village
market (daily fluctuating prices, sell capped at 1.8× seed cost), befriend
8 NPC villagers with talk/gifts/hearts, 15 restoration quests, house/barn/
sprinkler/tool upgrades, seasonal festivals, day cycle with energy and
weather (rain waters crops; out-of-season crops wither).

**Expansion 2 — proximity & village growth**

- **Walk near = collect/feed.** Ripe crops, eggs, milk, wool, honey and
  truffles pop into your bag as you pass (floating label, particles, pop
  sound with combo pitch, haptic buzz). Hungry animals auto-feed from hay/
  wheat you carry. Talk and sell are one-tap prompts at villagers/market
  (sell-all keeps hay/wood/stone); optional auto-sell toggle in the market.
- **Animals wander and graze** in their pens with weighty speeds, bobbing,
  shadows and facing; they gain weight and happiness when fed.
- **Cheese press & shop** (build): 2 milk → cheese (1 day) → aged cheese
  (2 days), collected by walking past the press or village cheese shop.
- **Village butcher** (Otto, build): cows → beef, pigs → pork (fee + 1 day,
  heavier animals yield more), pork → smoked bacon.
- **Pig pen** (build): pigs root up truffles every 3 days.
- **Sprinklers** auto-water every planted plot inside their spray radius,
  with rotating spray arcs and droplets; level 2 widens the radius.
- **Expanded plots** (build): +16 plots (64 total). New villagers Otto the
  butcher and Clover the cheesemonger, plus 3 new quests.
- Economy caps: processed/cooked sell ≤ 1.8× cumulative raw value, combined
  price multiplier ≤ 8×, butcher max yield net of fee < animal price.

- `engine.js` — pure logic (browser global + Node export), economy caps,
  deterministic weather/prices, idempotent quest/festival rewards, proximity
  auto-collect/feed, animal movement, processing/butcher queues. Save v2
  migrates v1 saves in place (coins/inventory/animals/plots preserved).
- `game.js` — canvas world, joystick + WASD, WebAudio sounds, guarded
  `navigator.vibrate` haptics, localStorage save with backup recovery,
  Arcade Passport reporting.
- Tests: `node hidden_files/moonlight-acres-test.js`
- Works fully offline, no external assets, no purchases ever.
