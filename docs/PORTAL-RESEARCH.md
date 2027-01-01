# Portal Research — Y8, Miniclip, Poki, CrazyGames, Kongregate, Armor Games

Date: 2027-01-01. Method: public pages/search text only (browser.search/open), no live
play sessions, logins, ad-frequency or load-time measurement. Catalogue counts and
trending lists change; treat as order-of-magnitude. No IP copying: patterns only.

## Verdict in one line

Free Offline Games (31 games) cannot and should not compete on catalogue breadth
(portals: ~1,700 to 100,000+). It wins, if at all, as the opposite product:
**small, curated, quality-gated, free with no ads, no account, works offline,
touch-first, progress that visibly saves.** Every portal pattern worth stealing
serves that promise; every portal weakness (ads, account walls, legacy
keyboard-only games, SEO text walls, fake-feeling scale) is our marketing copy.

## The six portals

| Portal | Catalogue | Model | Discovery | Monetisation | Tech | Lesson for FOG |
|---|---|---|---|---|---|---|
| Y8 | 100,000+ claimed, 30+ languages, Flash archive via Ruffle | Long-tail archive + exclusives, 30M+ monthly players claimed | Top Picks, category rows w/ counts, ratings /10, New badges | Ads via own SDK, rewarded ads, 50% dev share | Unity WebGL, HTML5, Phaser, Godot, Construct, Ruffle | Review gate (loading/controls/instructions/perf, reject reskins) ≈ our council gate; honest per-category counts |
| Miniclip | Web portal shut Jul 2022; now 2 web games (8 Ball Pool, Agar.io), ~10 mobile franchises | Few deep franchises, sports+multiplayer, 70M DAU claimed | "Our Hits" big cards, one-line hooks, no search | Mobile ads + IAP + subscriptions | Mobile-first native; web survivors on own domains | Small catalogue works IF each game is deep/repeatable; depth > shallow count |
| Poki | ~1,700 curated, 100M+ monthly claimed | Highly curated, exclusives, QA before release | Mood rows (trending/friends/challenge/relax), big tiles, game page = related-tile hub | Ads only via Poki SDK (commercial + opt-in rewarded), no IAP, ~50/50 Poki-sourced | HTML5/WebGL/WASM; Unity, Godot, Phaser, Pixi, Babylon etc. | Curation confidence; ≤5MB initial / ≤8MB total guidance, >10s load = players leave; 65%+ play conversion, 5+ min avg (10+ sim) targets |
| CrazyGames | 4,500+ claimed (app numbers conflict) | Open-ish + QA + Basic Launch soft test (7–21d, ≥500 plays) → Full Launch | Category/tag taxonomy, most-played/top/new sorts, mood rows, Originals, leaderboards | SDK midgame (~1/3min cap) + rewarded + banners (≤2, not in gameplay); IAP invited only | HTML5/WebGL; Unity disabled on iOS by default (memory) | Metadata clarity: tech, platform, orientation, save answer, grouped controls, updated date; ≤50MB initial, ≤20MB mobile-homepage |
| Kongregate | 124,000+ archive (submissions closed 2020, reportedly reopened 2026) | Archive + badges/quests/profile progression | Sticky nav, live search suggestions, tags, Featured/New/Popular, Badge of the Day | Banner + loading ads; Kong Plus $29.99/yr removes; Kreds paid currency | Flash/HTML5/Unity legacy, Ruffle emulation | Retention without breadth: daily badge, tiered achievements, personalised top row; responsive hub ≠ touch-playable games |
| Armor Games | 1,000+ curated HTML5 | Curated shelves + quests/rankings | New / Popular / All shelves, category rows, rating% + play counts + quest counts on cards | "Watch ad and play" gate, display ads, paid Ad-Free | HTML5 only now, Unity WebGL wrapper, Ruffle Flash | Closest curated analogue; quest layer over catalogue; ad gate is exactly what we promise never to do |

Sources: y8.com/about, y8.com/upload, y8.com/games/slope, miniclip.com/games,
miniclip.com/games/web, poki.com/en/c/faq, developers.poki.com/guide/{requirements-quality,
easy-access,web-engine,what-we-look-for}, docs.crazygames.com/{requirements/gameplay,sdk/data,faq},
kongregate.com/en/pages/{kong-plus,new-look homepage}, armorgames.com homepage + Kingdom Rush page,
support.armorgames.com, en.wikipedia.org/wiki/{Miniclip,Kongregate,Armor_Games}.
Full URLs in research notes; counts are portal claims, not audited.

## What top games have in common (names/genres only)

Slope (3D skill runner), Moto X3M (bike stunt physics), Smash Karts (multiplayer
kart), Subway Surfers (endless runner), Monkey Mart / AdVenture Capitalist /
Clicker Heroes / Mr.Mine (idle/tycoon), Kingdom Rush (tower defense), 8 Ball Pool
(pool), Agar.io / Paper.io / Bloxd.io (.io multiplayer), Shell Shockers (FPS),
Mahjong (tile puzzle), Retro Bowl (sports management), Bit Heroes (RPG).

Pattern, not titles: **instantly legible loop from thumbnail+title; first action in
seconds; short session OR clear long progression; physics/skill feel; idle/sim
depth; social/competitive hook; relaxing puzzle.** Our flagship worlds already
cover idle/sim/RPG/defense; gaps vs chart patterns: .io-style arena, endless
runner/skill, multiplayer (even local/async ghost), dress-up/creative, horror,
word/trivia, 2-player same-device. Roadmap already lists several; portal evidence
raises priority of: 2-player local, daily/skill short, idle depth in existing
worlds over new shallow genres.

## Hub UX benchmark

- Poki: mood-led rows, visual tiles, curated confidence over filters.
- CrazyGames: taxonomy + sorts + social proof make 4,500 navigable.
- Y8: Top Picks → category rows with counts → ratings/New.
- Kongregate: live search, tags, personalised/fresh top row, unified cards
  (cover/title, hover = dev/tags/rating).
- Armor: New/Popular/All shelves, rating/plays/quests on card.
- Miniclip: "Our Hits", few big cards, one-line hooks.

FOG hub now (post-QA redesign): featured hero, Daily hero, Continue Playing,
search, filter tabs (All/Flagship/Premium/Lab + genres), 2-col grid,
icon/title/5-word hook/genre+tier badges, pre-game control modal, bottom nav,
Passport. That is already portal-grade structure. Remaining gaps:
1. Mood/session rows (5 minutes / Relax / Challenge / Deep worlds / 2-player)
   instead of only tier/genre tabs.
2. Card metadata: session length, players, touch/keyboard, save/offline badge,
   size — portals show rating/plays; we show honest quality/save status instead.
   Never fake ratings/plays.
3. Search by control/device/session, not just title/genre.
4. Recently-played + per-game progress % on Continue cards (portals personalise;
   we do it locally, no account).
5. New/Updated rail with dates (Y8/Kongregate freshness signal).

## Game page / launch benchmark

CrazyGames is the metadata gold standard: rating, dates, technology, platforms,
orientation, description, explicit save/cloud-save answer, controls grouped by
device. Y8 adds difficulty/session/next-game but pads with SEO FAQ text — do not
copy the padding. Poki surrounds player with related tiles + ad slots — copy
related-by-mood, not clutter. Armor/Kongregate: objective, controls, quests/
achievements, related, comments.

FOG standard per game (mostly missing as a page; modal covers part):
play/continue immediately, fullscreen/mute/pause/restart/back consistent;
one-line promise; genre/players/session/devices/orientation; how-to-play in
3 visual steps + full controls by device; save state in plain words
("saves on this device, included offline"); version/updated + quality badge;
related by mood/mechanic. Controls before start AND repeated in-game first
seconds (Poki/CrazyGames: new user in gameplay in ≤1 click, skip splash/menu
walls, gradual visual teaching, device-adapted inputs).

## Save / progress / accounts

All six: account optional-to-pushed; guest = browser-local (cookies/localStorage,
lost on clear/private mode); account = cloud sync, achievements, leaderboards,
friends. CrazyGames SDK data: localStorage guest → sync on sign-in, 1MB cap.
Armor: some games cannot save without account. Kongregate: badges/quests/points
are the retention layer. Y8 SDK: login/cloud save/leaderboards/achievements.

FOG position: **no account, ever, as a feature** — but only credible if local
save is bulletproof and visible: autosave + flush on leave (save-guard sg1
landed), "Saved ✓ time" indicator, Continue shelf, per-game reset, export/import
all-saves (landed) for web↔APK, plain warning that clearing browser data deletes
web progress, Passport achievements local. Do not promise cross-device sync
unless built. Portal lesson: progression visibility (badges/quests/daily) retains
more than catalogue size — Daily Challenge + Passport + per-game quests already
aim here; add Badge-of-the-Day style daily + tiered achievements per flagship.

## Ads / monetisation — stay free, no ads?

Yes. Evidence: portals are ad businesses (pre/mid/rewarded/banners, rev-share
~50%, paid ad-removal $29.99/yr Kong Plus, Armor ad gate). That funds their
scale and developer payouts; it also creates their worst UX (loading ads,
watch-ad-to-play, consent walls) and requires traffic scale we do not have
(rewarded/interstitial economics need ~100k+ sessions/mo to matter; below that
ads earn little and cost trust). FOG has no payout obligation and G's promise is
free/offline. **Recommendation: no ads, no IAP, no paid removal — headline it.**
If money is ever wanted later, portal routes exist (submit flagship to
Poki/CrazyGames/Y8 for rev-share, licensing, donations/cosmetics) — that is a
separate G decision, would break "no ads" inside those builds, and Poki default
is web-exclusive. Do not design reward moments for ads; design them for mastery.

## Realistic look / tech benchmark

Portals run HTML5/WebGL/WASM from Unity, Godot, Phaser, Pixi, Babylon, Construct,
PlayCanvas, Defold, custom JS. "Realistic" portal hits are mostly stylised 3D /
clean 2.5D, not photoreal: Unity WebGL is heavy (CrazyGames disables Unity on
iOS for memory; Poki budget ≤5MB initial). Loading discipline beats fidelity:
progressive load, loading art/bar, 16:9 scaling, fill mobile screen, portrait
support, relative paths only, bundle everything (external requests blocked on
Poki), localStorage try/catch, run on 4GB Chromebook / mid Android.

FOG translation (aligns Mistral verdict): vendored Three.js opt-in for worlds
that benefit, stylised low-poly + strong lighting/materials/textures, blob
shadows, pixelRatio cap, quality tiers, ≤1.5MB gz/game target, zero external
fetches, boot-ok after first frame, context-lost overlay. Generated realistic
textures/sprites for 2D/2.5D surfaces are cheaper than photoreal 3D and keep
offline APK small. Next.js is wrong tool (server framework; we are static
offline). Real feeling = physics, sound, haptics, particles, auto-interaction,
camera — portals' skill/physics hits prove feel > fidelity.

## Mobile benchmark

Portals are majority-mobile but legacy catalogues are uneven: Kongregate/Armor
hubs responsive, many Flash-era games keyboard/mouse-only. Poki requires
desktop+mobile+tablet, fill screen, tablet = mobile controls. CrazyGames mobile
optional-but-touch; app downloads selected games offline. Poki web cannot play
offline. FOG opening: **every featured game touch-tested on Xiaomi-class Android,
offline APK whole collection, portrait/landscape + safe-area handled, labels
(Touch ready / Keyboard recommended / 2P same device).** That is a claim no
portal above can make for its whole catalogue.

## FOG gaps, ranked

1. First-30-seconds: some games still menu/text-wall before play; portal standard
   ≤1 click to gameplay, visual gradual teaching. (Polish pass 2 in flight.)
2. Save trust: fixed in code (flush/autosave/export), needs G device verification
   + visible Saved/Continue progress everywhere.
3. Card/page metadata: session/players/input/save/offline/size + updated date.
4. Mood rows + New/Updated + recently-played personalisation (local).
5. Retention layer: daily badge, tiered achievements, per-flagship quests visible
   on hub; leaderboards only local/ghost (no account/server).
6. Genre chart gaps: 2P local, skill/endless short, .io-style arena (vs AI),
   creative/dress-up, word/trivia — after quality freeze, per roadmap order.
7. Multiplayer/social: portals' top is multiplayer; ours is solo. Local 2P +
   ghost/rival async is the offline-compatible step; real online is a later
   architecture decision.
8. Thumbnail promise: portal tiles sell loop instantly; our icons are pretty but
   not always legible gameplay. Screenshot/animated tiles for flagships.
9. Loading: show per-game size + loading progress; enforce Poki-like budget in CI.
10. Ratings/social proof: none — use council quality badge + G playtest verdict,
    never invented numbers.

## Ranked steal-worthy patterns (no IP copying)

1. **≤1 click to gameplay + visual first-action teaching** (Poki/CrazyGames).
2. **Continue/Recently played first, mood rows, honest counts** (all).
3. **CrazyGames metadata block** on modal/page: controls by device, save answer,
   session, orientation, updated, quality badge.
4. **Daily badge + tiered achievements + quests over catalogue** (Kongregate/Armor).
5. **Poki loading budget + curation gate metrics** (conversion to play, avg session;
   hide/fix failures, Lab tier already does this).
6. **Miniclip depth rule:** fewer, deeper, repeatable; expand systems in flagships
   (auto-interact, animals/meat, contracts) over new shallow titles.
7. **Card = promise:** gameplay-legible thumbnail, hook ≤5 words, session/input/
   save badges; search/filter by those fields.
8. **Related by mood/mechanic + next-game rail** after finish (Y8/Poki, minus ads).
9. **Freshness rail** New/Updated with dates; rotating featured (Y8 Top Picks).
10. **Local personalisation without account** (Kongregate top row, done locally).
11. **2-player same-device + ghost rivals** as offline social (Miniclip/Poki chart).
12. **"Free, no ads, no account, works offline"** as explicit anti-portal banner.

## Could not verify

Live visual layout/search behaviour/personalisation, ad frequency/consent walls,
load times/FPS/touch feel, per-game cloud-save coverage, exact catalogue counts,
current trending order, Miniclip web account/save requirements, Armor search UI.
Fetched text strips interactive UI; a live-browser pass on G's Xiaomi + desktop
would be needed for those, and G playtest outranks this document.
