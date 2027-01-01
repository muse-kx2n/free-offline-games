# Graphics Tech — Council Evaluation (2027-01-01)

Question from G: realistic images / WebGL / Three.js / Next.js / HTML tech —
can games look and feel real?

## Council rulings reconciled

- **Mistral:** stay stylised low-poly; no PBR/shadowmaps/post in v1; Three.js
  vendored, opt-in only; ≤1.5 MB gz/game, ≤5 MB absolute, zero external;
  procedural vertex colours, no image textures v1; pixelRatio cap 1.5;
  quality tiers; blob shadows; trial ONE game and measure.
- **ChatGPT ("Midnight Render"):** Three.js as optional layer, WorldKit/game
  state authoritative, Canvas fallback; semi-realistic not photoreal;
  instancing, atlases 512–1024, baked AO, fog, limited bloom; budgets
  30 fps p95 ≤33 ms, ≤150k tris, ≤120 draws, DPR 1.25, assets ≤10 MiB;
  kill criteria; G acceptance 8/10.
- **Reconciliation (stricter wins):** lab-only prototype, DPR **1.25**,
  Lambert/Phong + vertex colours v1 (PBR/normal-map textures are a v2
  candidate only if G rates the trial ≥8/10 and budgets hold), blob shadows,
  no post, ≤1.5 MB gz, zero external, Canvas 2D games untouched as fallback.

## Options honestly

| Tech | Verdict |
|---|---|
| **Three.js (vendored, bundled)** | ✅ Chosen for trial. Mature, instancing, small enough (see measured). Must bundle to a classic IIFE script: ES modules are CORS-blocked on `file://` in the Android WebView APK. No CDN (offline rule). |
| Raw WebGL | ❌ Weeks of engine work for what Three gives free; only wins on bytes. |
| Babylon.js | ❌ Excellent but ~2–3× Three's bundle; physics/editor weight we don't need. |
| PixiJS | ⚠️ Great 2D WebGL (sprites/particles) — candidate for 2D games' feel, not 3D worlds. |
| Phaser | ⚠️ Full 2D framework; adopting it rewrites working games for little gain. |
| Next.js / React | ❌ Wrong layer: server/SSR framework, build pipeline + hydration weight, breaks single-file offline/APK model. Static export exists but adds nothing a game canvas needs. |
| Generated realistic textures/sprites | ⚠️ Tooling exists (image generation). We generated seamless forest-floor + pine-bark albedo and derived normal maps (~250 KB total at 512²). Held for v2 per Mistral v1 rule; photoreal textures on low-poly geometry usually look *worse* (style clash) — semi-realistic lighting/materials first. |
| JPEG/WebP atlases | ✅ v2 path if needed: 512–1024 atlases, WebP, baked AO in vertex colours. |

## Prototype measured: Timber Empire 3D Lab (`/timber-3d/`, Lab tier)

Stylised low-poly forest: ~140 instanced pines (trunk + 3 cone layers,
per-instance colour), vertex-coloured ground, blob shadows, fog, gradient
sky, cabin + sawmill + truck + 3 workers + 6 cows, avatar walk,
proximity auto-chop/auto-collect/auto-milk/auto-sell, backpack weight,
particles, synth sound, haptics, save-on-leave, Passport hook.

Measured headless (SwiftShader, mobile viewport 390×844):
- **Bundle: 564 KB raw / ~146 KB gz** (Three 0.188 + game) — 10% of budget.
- **~37k triangles, ~47 draw calls** — vs ≤150k / ≤120 budgets.
- Boot OK, 0 console errors, engine 14/14 node tests.
- FPS on real hardware unverified — SwiftShader is software rendering;
  in-game fps meter + auto quality tiers (DPR 1.25 → 1.15 → 1.0 + grass cut)
  protect the 30 fps floor. G's Xiaomi verdict is the real measurement.

## Kill criteria

Kill/park the 3D layer if any: G rates trial <8/10 feel/look; <30 fps on
G's phone after quality tiers; bundle >1.5 MB gz; APK file:// breakage;
save/progress regressions. If it passes: v2 = semi-realistic PBR-ish
materials + generated texture atlases + baked AO on ONE flagship, Canvas
fallback kept, WorldKit state stays authoritative (renderer is a view).

Three.js is MIT-licensed; vendored version 0.188.0, bundled with esbuild.
