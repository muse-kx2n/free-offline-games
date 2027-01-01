# Timber Empire Realistic Lab (timber-3d-2 sprite pivot)

G rejected the Three.js low-poly screenshot ("sooo bad", must look real
life, not toyish/modelish). Grok council verdict: kill Timber3D realism,
pivot 2D realistic sprite/atlas. ChatGPT emergency spec demanded a hero
corner screenshot gate 8/10, primitives banned. The 3D v2 attempt scored
~5/10 self-inspected, so this build pivots to 2.5D photorealistic
generated sprites (pine, oak, log cabin, sawmill, cow, lumberjack,
logging truck, mountain backdrop) + generated grass/forest-floor ground
textures, y-sorted Canvas2D, soft contact shadows, parallax backdrop,
golden-hour grade. No cones, no flat ground, no blob cows.

- Walk (joystick/WASD). Walk near trees = auto-chop + auto-collect logs,
  near cows = auto-milk, near base cabin = auto-sell. No buttons.
- Workers chop/haul to the sawmill; truck hauls planks when stocked.
- Backpack weight slows you. Save flushes on leave (`__saveNow` + save-guard).
- Zero CDN/external refs, file:// APK-safe. Total ~849KB incl. sprites.
- Engine logic is pure + node-tested (`tests/timber-3d-test.js`).
- Sprite sources + chroma-key pipeline in the build folder (sprites-src).
