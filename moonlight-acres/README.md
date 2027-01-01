# Moonlight Acres 🌙

Farming life sim for Free Offline Games (marker `moonlight-acres-1`).

Walk-around world with four areas — farm, village, pine forest, Moon Lake.
Till/plant/water/harvest 16 crops across 4 seasons (7 days each), raise
chickens/cows/sheep/beehives, cook 6 recipes, sell at the village market
(daily fluctuating prices, sell capped at 1.8× seed cost), befriend 6 NPC
villagers with talk/gifts/hearts, 12 restoration quests, house/barn/
sprinkler/tool upgrades, seasonal festivals, day cycle with energy and
weather (rain waters crops; out-of-season crops wither).

- `engine.js` — pure logic (browser global + Node export), economy caps,
  deterministic weather/prices, idempotent quest/festival rewards.
- `game.js` — canvas world, joystick + WASD, WebAudio sounds, localStorage
  save with backup recovery, Arcade Passport reporting.
- Tests: `node hidden_files/moonlight-acres-test.js`
- Works fully offline, no external assets, no purchases ever.
