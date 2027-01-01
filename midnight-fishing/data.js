/* Midnight Fishing — pure data + logic (browser + Node testable). No DOM. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MidnightFishingData = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var num = function (v, d) { v = Number(v); return isFinite(v) ? v : d; };

  var RARITY = {
    common:   { label: 'Common',   base: 100, price: 6,   xp: 6,   color: '#9fd8c9' },
    uncommon: { label: 'Uncommon', base: 34,  price: 12,  xp: 12,  color: '#6ec6ff' },
    rare:     { label: 'Rare',     base: 12,  price: 26,  xp: 28,  color: '#c792ff' },
    epic:     { label: 'Epic',     base: 4,   price: 70,  xp: 65,  color: '#ffb347' },
    legendary:{ label: 'Legendary',base: 0.9, price: 300, xp: 260, color: '#ffe45e' }
  };

  /* family drives the procedural sprite; colors [body, belly, accent] */
  function S(id, name, family, rarity, lakes, minW, maxW, fight, zone, colors, pattern, desc) {
    return { id: id, name: name, family: family, rarity: rarity, lakes: lakes,
      minW: minW, maxW: maxW, fight: fight, zone: zone, colors: colors, pattern: pattern, desc: desc };
  }
  var SPECIES = [
    S('silver-minnow','Silver Minnow','minnow','common',['pond','river'],0.05,0.4,0.12,'shallow',['#c7d8e2','#eef6fa','#7fa6ba'],'scales','A flash of moonlight with fins. Small, but it always pays for bait.'),
    S('bluegill','Bluegill','perch','common',['pond'],0.1,0.8,0.22,'shallow',['#4a7fa5','#d8e6c8','#2b4d6e'],'stripes','Pond regular. Brave for its size, fond of lily shade.'),
    S('moon-perch','Moon Perch','perch','common',['pond','river'],0.2,1.4,0.3,'mid',['#7d9bb5','#e8eef2','#3d5a73'],'stripes','Pale bands that glow faintly under a full moon.'),
    S('golden-carp','Golden Carp','carp','uncommon',['pond'],0.8,4.5,0.42,'mid',['#d9a441','#f6dd9a','#a8731f'],'scales','Old Bram swears one of these once paid his rent.'),
    S('pond-catfish','Pond Catfish','catfish','uncommon',['pond','river'],1,7,0.55,'deep',['#4c5a63','#9aa7a3','#2c363c'],'plain','Whiskers first, questions later. Pulls like a wet anchor.'),
    S('lily-pike','Lily Pike','pike','rare',['pond'],1.5,6,0.68,'mid',['#5d7d4a','#cfd8a8','#33482a'],'spots','Ambush hunter of the lily pads. Watch the jump.'),
    S('koi-dream','Dream Koi','koi','epic',['pond'],2,8,0.6,'deep',['#e8e2d4','#ffffff','#d94f4f'],'patches','Nobody stocked it. Nobody can explain it. Everyone wants it.'),
    S('rainbow-trout','Rainbow Trout','trout','common',['river','alpine'],0.3,2.5,0.4,'mid',['#7fae9b','#f2e3d5','#d96a8a'],'spots','Riverbend silver with a sunset stripe.'),
    S('brown-trout','Brown Trout','trout','common',['river'],0.4,3.5,0.45,'deep',['#8a6a45','#e6d3ae','#5a4028'],'spots','Wary, strong, and smarter than most anglers.'),
    S('river-barbel','River Barbel','carp','uncommon',['river'],0.8,5,0.52,'deep',['#9a8a6a','#e2d8bc','#66583e'],'scales','Hugs the current and uses every kilo of it.'),
    S('glass-eel','Glass Eel','eel','uncommon',['river','ocean'],0.3,2.2,0.5,'deep',['#a8c8c0','#e4f2ec','#5f8a80'],'plain','Half fish, half ribbon, all trouble on the line.'),
    S('river-salmon','River Salmon','salmon','rare',['river','alpine'],2,9,0.72,'mid',['#b5c4cc','#f4ece2','#c45a4a'],'scales','Runs upstream and straight through weak drag settings.'),
    S('old-sturgeon','Old Sturgeon','sturgeon','epic',['river'],6,28,0.85,'deep',['#6a7378','#c2c8c4','#3d454a'],'plates','Armoured river elder. Bring a serious line.'),
    S('alpine-char','Alpine Char','trout','common',['alpine','fjord'],0.3,2.8,0.44,'mid',['#5d7d8a','#f0dcc8','#d97a4a'],'spots','Cold-water jewel from under the peaks.'),
    S('glacier-trout','Glacier Trout','trout','uncommon',['alpine','fjord'],0.6,4,0.55,'deep',['#8fc4d8','#eef8fc','#4a86a8'],'spots','Blue as meltwater, cold as the lake it rules.'),
    S('crystal-perch','Crystal Perch','perch','uncommon',['alpine'],0.4,2,0.4,'shallow',['#b8d8e8','#ffffff','#6aa8c4'],'stripes','Scales like cut ice. Sells beautifully at market.'),
    S('ice-pike','Ice Pike','pike','rare',['alpine','fjord'],2,9,0.75,'mid',['#7a9aa8','#e2eef2','#44626e'],'spots','Strikes through the cold like a thrown spear.'),
    S('snow-salmon','Snow Salmon','salmon','rare',['alpine','fjord'],2.5,11,0.78,'deep',['#c8d4dc','#ffffff','#8ab4cc'],'scales','Silver over snowmelt. A long, honest fight.'),
    S('aurora-koi','Aurora Koi','koi','epic',['alpine','fjord'],2,9,0.66,'deep',['#3d5a7a','#c8e8d8','#5ee8a8'],'patches','Its colours move like the northern lights. Bram cried once.'),
    S('midnight-mackerel','Midnight Mackerel','tuna','common',['ocean','reef'],0.4,2.5,0.42,'shallow',['#3d6a8a','#d8e8ee','#1f4258'],'stripes','Fast, plentiful, and the ocean pays well for them.'),
    S('lantern-fish','Lantern Fish','angler','uncommon',['ocean','reef'],0.5,3,0.48,'deep',['#3a3d5e','#8a90c4','#ffe45e'],'plain','Carries its own lamp into the dark. So should you.'),
    S('moon-tuna','Moon Tuna','tuna','uncommon',['ocean'],4,22,0.8,'mid',['#2f5a7d','#dfeaf0','#16334a'],'plain','A torpedo with opinions. Reel in bursts.'),
    S('sailfish','Star Sailfish','marlin','rare',['ocean','reef'],8,38,0.88,'mid',['#4a5aa8','#d8e2f4','#8a6ee8'],'stripes','Leaps like it is trying to reach the stars. Sometimes nearly does.'),
    S('reef-shark','Reef Shark','shark','rare',['ocean','reef'],6,30,0.9,'deep',['#7d8a94','#eef2f2','#4a565e'],'plain','Respect it, tire it, and mind the final run.'),
    S('abyss-angler','Abyss Angler','angler','epic',['ocean'],3,14,0.82,'deep',['#2c2440','#6a5a94','#5ee8d8'],'plain','The light you see down there is not a star.'),
    S('star-marlin','Star Marlin','marlin','epic',['ocean'],12,55,0.95,'deep',['#2c3d7d','#c8d8f4','#ffe45e'],'stripes','The ocean\'s comet. Landing one makes a season.'),
    S('coral-grouper','Coral Grouper','perch','uncommon',['reef'],1,8,0.6,'mid',['#c46a4a','#f4d8b8','#8a4028'],'spots','ADD-ON reef local. Grumpy, heavy, valuable.'),
    S('neon-clownfish','Neon Clownfish','perch','rare',['reef'],0.1,0.6,0.3,'shallow',['#e87a2c','#ffffff','#2c2c3d'],'stripes','Tiny reef celebrity. Collectors pay absurd coins.'),
    S('fjord-cod','Fjord Cod','catfish','common',['fjord'],0.8,6,0.5,'deep',['#6a7d6a','#d8e2cc','#42503e'],'spots','ADD-ON fjord staple. Honest weight, honest fight.'),
    S('aurora-eel','Aurora Eel','eel','rare',['fjord'],0.8,4.5,0.62,'deep',['#2c4a5e','#a8e8cc','#5ee8a8'],'plain','A ribbon of northern light that bites.'),
    S('old-midnight','Old Midnight','catfish','legendary',['ocean'],18,42,1,'deep',['#1c2438','#5a6a94','#ffe45e'],'stars','THE legend. Fifty years of stories, one impossible fish.')
  ];
  var SPECIES_BY_ID = {}; SPECIES.forEach(function (s) { SPECIES_BY_ID[s.id] = s; });

  var LAKES = [
    { id:'pond', name:'Moonlit Pond', season:'Late Spring', unlockLevel:1, addon:false,
      desc:'Lily pads, fireflies and forgiving fish. Where every legend starts.',
      sky:['#0b1e3a','#1d3a5f','#3a5a7d'], far:'#16283f', near:'#0d1c2c', water:['#14344d','#0a2236','#061826'],
      accent:'#ffe9a8', feature:'lilies' },
    { id:'river', name:'Riverbend', season:'High Summer', unlockLevel:3, addon:false,
      desc:'Fast current, trout runs and something armoured in the deep pool.',
      sky:['#101c3d','#27355e','#7d5a6e'], far:'#1c2a44', near:'#101e30', water:['#173d52','#0c283c','#071a29'],
      accent:'#ffb37d', feature:'current' },
    { id:'alpine', name:'Alpine Lake', season:'First Snow', unlockLevel:6, addon:false,
      desc:'Mirror water under white peaks. Cold, clear, and quietly epic.',
      sky:['#0a1830','#1c3460','#4a6a94'], far:'#2c4468', near:'#16263e', water:['#16384f','#0b2538','#061826'],
      accent:'#bfe8ff', feature:'snow' },
    { id:'ocean', name:'Midnight Ocean', season:'Storm Season', unlockLevel:10, addon:false,
      desc:'Open water, huge fish, and the home of Old Midnight himself.',
      sky:['#060f26','#12244a','#2c4468'], far:'#0e1e38', near:'#081426', water:['#0e2c47','#081e33','#04121f'],
      accent:'#8ad8ff', feature:'waves' },
    { id:'reef', name:'Lantern Reef', season:'ADD-ON · Coral Bloom', unlockLevel:8, addon:true,
      desc:'ADD-ON expansion: a glowing coral reef. Neon fish, rich buyers.',
      sky:['#0a1430','#1c2c5e','#5e3a6e'], far:'#182448', near:'#0e1834', water:['#123a52','#0a263c','#051826'],
      accent:'#ff9ad8', feature:'coral' },
    { id:'fjord', name:'Aurora Fjord', season:'ADD-ON · Polar Night', unlockLevel:12, addon:true,
      desc:'ADD-ON expansion: black water under dancing aurora. Rare cold giants.',
      sky:['#050e24','#0e2c44','#1c5a52'], far:'#12283c', near:'#0a1a28', water:['#0e3047','#082033','#04141f'],
      accent:'#5ee8a8', feature:'aurora' }
  ];
  var LAKES_BY_ID = {}; LAKES.forEach(function (l) { LAKES_BY_ID[l.id] = l; });

  var GEAR = {
    rod:  { label:'Rod', icon:'🎣', tiers:[
      {name:'Bamboo Rod',cost:0,cast:0.72},{name:'Willow Rod',cost:120,cast:0.84},
      {name:'Carbon Rod',cost:380,cast:0.96},{name:'Moonweave Rod',cost:950,cast:1.1},
      {name:'Old Bram\'s Rod',cost:3300,cast:1.28}]},
    reel: { label:'Reel', icon:'🌀', tiers:[
      {name:'Wooden Reel',cost:0,reel:0.8,control:0},{name:'Brass Reel',cost:110,reel:0.95,control:1},
      {name:'Smooth Reel',cost:340,reel:1.12,control:2},{name:'Tournament Reel',cost:880,reel:1.32,control:3},
      {name:'Midnight Reel',cost:3000,reel:1.55,control:4}]},
    line: { label:'Line', icon:'🧵', tiers:[
      {name:'Twine Line',cost:0,strength:0.82},{name:'Nylon Line',cost:90,strength:0.94},
      {name:'Braided Line',cost:300,strength:1.08},{name:'Silksteel Line',cost:760,strength:1.24},
      {name:'Starlight Line',cost:2600,strength:1.45}]},
    lure: { label:'Lure', icon:'✨', tiers:[
      {name:'Bread Crumb',cost:0,rare:1,bite:1},{name:'Worm & Hook',cost:100,rare:1.35,bite:0.92},
      {name:'Silver Spoon',cost:330,rare:1.8,bite:0.84},{name:'Glow Lure',cost:820,rare:2.5,bite:0.76},
      {name:'Moon Pearl Lure',cost:2850,rare:3.6,bite:0.66}]}
  };

  /* ADD-ON equipment modules: equip one, all earned with coins/levels. No real money. */
  var MODULES = [
    { id:'glow-bobber', name:'Glow Bobber', icon:'🔮', cost:250, unlockLevel:2,
      desc:'ADD-ON module: bite window +35%, bites come a little sooner.', biteWindow:1.35, biteSpeed:0.9 },
    { id:'reinforced-drag', name:'Reinforced Drag', icon:'⚙️', cost:600, unlockLevel:5,
      desc:'ADD-ON module: tension rises 22% slower while reeling.', tensionRate:0.78 },
    { id:'lucky-charm', name:'Lucky Charm', icon:'🍀', cost:900, unlockLevel:7,
      desc:'ADD-ON module: rare+ fish 60% more likely.', rare:1.6 },
    { id:'sonar', name:'Pocket Sonar', icon:'📡', cost:1400, unlockLevel:9,
      desc:'ADD-ON module: shows fish size before the hook; deep fish +50%.', deep:1.5, sonar:true }
  ];
  /* Seasonal / event ADD-ONs: unlock once, activate one at a time. Earned only. */
  var EVENTS = [
    { id:'lantern-festival', name:'Lantern Festival', icon:'🏮', cost:500, unlockLevel:4,
      desc:'ADD-ON event: floating lanterns, rare+ chance +45%, sell price +15%.', rare:1.45, price:1.15 },
    { id:'frost-fair', name:'Frost Fair', icon:'❄️', cost:800, unlockLevel:6,
      desc:'ADD-ON event: winter market pays +35% for every fish.', price:1.35 },
    { id:'meteor-night', name:'Meteor Night', icon:'☄️', cost:1500, unlockLevel:11,
      desc:'ADD-ON event: shooting stars stir the deep. Epic+ chance doubled.', rare:2, price:1.1 }
  ];

  var PHASES = [
    { id:'dusk', name:'Dusk', rare:1, tint:'rgba(255,150,90,0.10)' },
    { id:'midnight', name:'Midnight', rare:1.25, tint:'rgba(40,60,140,0.12)' },
    { id:'deepnight', name:'Deep Night', rare:1.45, tint:'rgba(10,10,50,0.20)' },
    { id:'dawn', name:'First Dawn', rare:1.1, tint:'rgba(255,200,140,0.12)' }
  ];

  var QUESTS = [
    { id:'q1', title:'First Casts', goal:3, reward:80, kind:'catches',
      bram:'“Name\'s Bram. Fished these waters fifty years. Catch me three fish from the pond and I\'ll tell you about the one that got away — for fifty years.”' },
    { id:'q2', title:'Something Shiny', goal:1, reward:180, kind:'rare',
      bram:'“Good hands. Now land something rare — silver spoon helps, perfect casts help more. Old Midnight only respects anglers the rare ones respect first.”' },
    { id:'q3', title:'River Weight', goal:10, reward:350, kind:'weight-river',
      bram:'“Riverbend\'s open to you now. Bring in 10 kg from the river. Mind the current — and whatever that armoured shadow is.”' },
    { id:'q4', title:'Cold Water', goal:1, reward:700, kind:'epic-alpine',
      bram:'“Alpine Lake. Land an epic up there in the snowmelt and you\'ll be ready for open water. Dress warm. Reel patient.”' },
    { id:'q5', title:'Open Water', goal:25, reward:1200, kind:'weight-ocean',
      bram:'“The Midnight Ocean, lad. 25 kg of ocean fish to prove your line — then I\'ll show you where HE sleeps.”' },
    { id:'q6', title:'Old Midnight', goal:1, reward:5000, kind:'legendary',
      bram:'“Tonight. Deep water, perfect cast, steady hands. When he jumps, DON\'T reel. Land Old Midnight and the story is yours.”' },
    { id:'q7', title:'The Story Is Yours', goal:0, reward:0, kind:'done',
      bram:'“Fifty years I chased him. You landed him under a midnight moon. The dock is yours now, legend. Keep fishing — tournaments, add-ons, the whole dark water.”' }
  ];

  function xpForLevel(level) { return Math.round(90 * Math.pow(level - 1, 1.55)); } // cumulative xp to reach level
  function levelForXp(xp) {
    var lv = 1; while (lv < 30 && xp >= xpForLevel(lv + 1)) lv++; return lv;
  }

  function defaultSave() {
    return { v:1, coins:60, xp:0, lakeId:'pond', gear:{rod:0,reel:0,line:0,lure:0},
      modulesOwned:[], moduleEquipped:'', eventsOwned:[], eventActive:'',
      collection:{}, questStage:0, questProgress:0, medals:{}, muted:false, phase:1,
      stats:{casts:0,catches:0,escapes:0,breaks:0,totalWeight:0,coinsEarned:0,
             tournaments:0,bestTournament:0,perfectCasts:0,newSpecies:0},
      seenIntro:false, oldMidnight:false };
  }
  function normalizeSave(raw) {
    var s = defaultSave(); if (!raw || typeof raw !== 'object') return s;
    s.coins = clamp(Math.round(num(raw.coins, s.coins)), 0, 9999999);
    s.xp = clamp(Math.round(num(raw.xp, 0)), 0, 9999999);
    if (LAKES_BY_ID[raw.lakeId] && levelForXp(s.xp) >= LAKES_BY_ID[raw.lakeId].unlockLevel) s.lakeId = raw.lakeId;
    ['rod','reel','line','lure'].forEach(function (k) {
      s.gear[k] = clamp(Math.round(num(raw.gear && raw.gear[k], 0)), 0, GEAR[k].tiers.length - 1);
    });
    var modIds = MODULES.map(function(m){return m.id;}), evIds = EVENTS.map(function(e){return e.id;});
    s.modulesOwned = Array.isArray(raw.modulesOwned) ? raw.modulesOwned.filter(function(id){return modIds.indexOf(id)>=0;}) : [];
    s.eventsOwned = Array.isArray(raw.eventsOwned) ? raw.eventsOwned.filter(function(id){return evIds.indexOf(id)>=0;}) : [];
    s.moduleEquipped = s.modulesOwned.indexOf(raw.moduleEquipped) >= 0 ? raw.moduleEquipped : '';
    s.eventActive = s.eventsOwned.indexOf(raw.eventActive) >= 0 ? raw.eventActive : '';
    if (raw.collection && typeof raw.collection === 'object') {
      Object.keys(raw.collection).forEach(function (id) {
        var c = raw.collection[id]; if (!SPECIES_BY_ID[id] || !c || typeof c !== 'object') return;
        s.collection[id] = { count: clamp(Math.round(num(c.count,0)),0,99999),
          best: clamp(num(c.best,0),0,999), total: clamp(num(c.total,0),0,999999) };
        if (s.collection[id].count <= 0) delete s.collection[id];
      });
    }
    s.questStage = clamp(Math.round(num(raw.questStage,0)), 0, QUESTS.length - 1);
    s.questProgress = clamp(num(raw.questProgress,0), 0, 99999);
    if (raw.medals && typeof raw.medals === 'object') {
      Object.keys(raw.medals).forEach(function(k){ s.medals[k]=clamp(Math.round(num(raw.medals[k],0)),0,3); });
    }
    s.muted = !!raw.muted; s.seenIntro = !!raw.seenIntro; s.oldMidnight = !!raw.oldMidnight;
    s.phase = clamp(Math.round(num(raw.phase,1)), 0, PHASES.length - 1);
    if (raw.stats && typeof raw.stats === 'object') {
      Object.keys(s.stats).forEach(function(k){ s.stats[k]=clamp(num(raw.stats[k],0),0,99999999); });
    }
    return s;
  }

  function moduleOf(save){ return MODULES.filter(function(m){return m.id===save.moduleEquipped;})[0] || null; }
  function eventOf(save){ return EVENTS.filter(function(e){return e.id===save.eventActive;})[0] || null; }
  function gearStats(save) {
    var rod = GEAR.rod.tiers[save.gear.rod], reel = GEAR.reel.tiers[save.gear.reel],
        line = GEAR.line.tiers[save.gear.line], lure = GEAR.lure.tiers[save.gear.lure],
        mod = moduleOf(save), ev = eventOf(save);
    return {
      castPower: rod.cast, reelSpeed: reel.reel, control: reel.control,
      lineStrength: line.strength,
      rareMult: lure.rare * (mod && mod.rare ? mod.rare : 1) * (ev && ev.rare ? ev.rare : 1),
      biteSpeed: lure.bite * (mod && mod.biteSpeed ? mod.biteSpeed : 1),
      biteWindow: 0.95 * (mod && mod.biteWindow ? mod.biteWindow : 1),
      tensionRate: (mod && mod.tensionRate ? mod.tensionRate : 1),
      deepMult: (mod && mod.deep ? mod.deep : 1),
      priceMult: (ev && ev.price ? ev.price : 1),
      sonar: !!(mod && mod.sonar)
    };
  }

  /* Weighted catch table for a lake. cast01 = cast distance fraction (0 short, 1 far). */
  function catchWeights(save, lakeId, cast01, perfect) {
    var stats = gearStats(save), phase = PHASES[save.phase] || PHASES[1];
    var zone = cast01 < 0.38 ? 'shallow' : (cast01 < 0.72 ? 'mid' : 'deep');
    return SPECIES.filter(function (sp) { return sp.lakes.indexOf(lakeId) >= 0; }).map(function (sp) {
      var w = RARITY[sp.rarity].base;
      if (sp.rarity !== 'common') w *= Math.pow(stats.rareMult, sp.rarity === 'uncommon' ? 0.7 : 1.35);
      w *= phase.rare && sp.rarity !== 'common' ? Math.pow(phase.rare, 0.7) : 1;
      if (sp.zone === zone) w *= 1.9; else if ((sp.zone==='deep'&&zone==='shallow')||(sp.zone==='shallow'&&zone==='deep')) w *= 0.35;
      if (sp.zone === 'deep') w *= stats.deepMult;
      if (perfect && sp.rarity !== 'common') w *= 1.7;
      if (sp.id === 'old-midnight') {
        /* The legend: vanishingly rare until Bram's final quest, then a real hunt. */
        w = save.questStage >= 5 ? (perfect ? 30 : 9) : 0.12;
        if (save.oldMidnight) w *= 0.4;
      }
      return { species: sp, weight: Math.max(0.001, w) };
    });
  }
  function pickSpecies(save, lakeId, cast01, perfect, rand) {
    var table = catchWeights(save, lakeId, cast01, perfect);
    var total = table.reduce(function (a, e) { return a + e.weight; }, 0);
    var r = (rand == null ? Math.random() : rand) * total;
    for (var i = 0; i < table.length; i++) { r -= table[i].weight; if (r <= 0) return table[i].species; }
    return table[table.length - 1].species;
  }
  function rollWeight(sp, rand, perfect) {
    var r = rand == null ? Math.random() : rand;
    var skew = Math.pow(r, 1.7); // most fish modest, trophies rare
    if (perfect) skew = Math.min(1, skew * 1.25 + 0.06);
    return Math.round((sp.minW + (sp.maxW - sp.minW) * skew) * 100) / 100;
  }
  function fishValue(sp, weight, save) {
    var sizeBonus = 1 + (weight - sp.minW) / Math.max(0.01, (sp.maxW - sp.minW)) * 0.9;
    var mult = save ? gearStats(save).priceMult : 1;
    return Math.max(3, Math.round((4 + weight * RARITY[sp.rarity].price) * sizeBonus * mult));
  }
  function fishXp(sp, weight, isNew) {
    return Math.round(RARITY[sp.rarity].xp * (0.7 + Math.min(1, weight / sp.maxW) * 0.8) + (isNew ? 18 : 0));
  }

  /* ---- Reel / tension model (pure) ----
     state: {tension 0..100, distance m, over s, slack s}
     input: {holding, fishPower 0..1, mode: calm|struggle|run|jump} */
  function tensionStep(state, input, dt, stats) {
    var s = { tension: state.tension, distance: state.distance, over: state.over || 0, slack: state.slack || 0 };
    var power = clamp(num(input.fishPower, 0.4), 0, 1);
    var modeMult = { calm: 0.55, struggle: 1, run: 1.35, jump: 1.9 }[input.mode] || 1;
    var inZone = s.tension >= 32 && s.tension <= 78;
    if (input.holding) {
      var rise = (17 + power * 30 * modeMult - stats.control * 2.2) * stats.tensionRate / stats.lineStrength;
      s.tension += rise * dt;
      var gain = stats.reelSpeed * (inZone ? 4.2 : 2.7) * (1.25 - power * 0.6) * (input.mode === 'run' ? 0.25 : 1);
      s.distance -= gain * dt;
    } else {
      s.tension -= (34 + stats.control * 2) * dt;
      var run = power * 2.4 * (input.mode === 'run' ? 2.1 : input.mode === 'struggle' ? 1.1 : 0.35);
      s.distance += run * dt;
    }
    s.tension = clamp(s.tension, 0, 100);
    s.distance = clamp(s.distance, 0, 60);
    s.over = s.tension > 90 ? s.over + dt : Math.max(0, s.over - dt * 2);
    s.slack = s.tension < 10 && s.distance > 2 ? s.slack + dt : Math.max(0, s.slack - dt * 2);
    return { state: s, inZone: inZone,
      broken: s.tension >= 100 || s.over > 0.75,
      escaped: s.slack > 2.6,
      caught: s.distance <= 0.01 };
  }
  function fishModeAt(t, fight, seed) {
    /* Deterministic-ish fight choreography: calm -> struggle -> run/jump cycles. */
    var cycle = 3.6 - fight * 1.1;
    var p = ((t + (seed || 0)) % cycle) / cycle;
    if (p < 0.42) return 'calm';
    if (p < 0.72) return 'struggle';
    if (p < 0.88) return 'run';
    return 'jump';
  }

  /* ---- Tournament ---- */
  var AI_ANGLERS = ['Bram','Marina','Old Finn','Pip','Sable','Jonas'];
  function aiTournamentScores(lakeId, seconds, rand) {
    var r = rand || Math.random;
    var lakeBoost = { pond:1, river:1.7, alpine:2.4, ocean:4.2, reef:2.8, fjord:3.2 }[lakeId] || 1;
    return AI_ANGLERS.slice(0, 5).map(function (name, i) {
      var skill = 0.55 + r() * 0.75 - i * 0.04;
      return { name: name, total: Math.round(seconds / 18 * lakeBoost * skill * (0.7 + r() * 0.8) * 10) / 10, fish: 0 };
    });
  }
  function tournamentResult(playerTotal, aiScores) {
    var board = aiScores.map(function(a){return {name:a.name,total:a.total,you:false};})
      .concat([{ name:'You', total: Math.round(playerTotal*10)/10, you:true }])
      .sort(function(a,b){ return b.total - a.total; });
    var rank = board.findIndex(function(e){return e.you;}) + 1;
    var medal = rank === 1 ? 3 : rank === 2 ? 2 : rank === 3 ? 1 : 0;
    var coins = [40, 150, 320, 650][medal] + Math.round(playerTotal * 4);
    return { board: board, rank: rank, medal: medal, coins: coins };
  }
  function medalName(m){ return ['—','🥉 Bronze','🥈 Silver','🥇 Gold'][m] || '—'; }

  /* Quest progress from one landed fish. Returns {progress, complete}. */
  function questOnCatch(save, sp, weight, lakeId) {
    var q = QUESTS[save.questStage]; if (!q || q.kind === 'done') return { progress: 0, complete: false };
    var add = 0;
    if (q.kind === 'catches') add = 1;
    else if (q.kind === 'rare') add = (sp.rarity !== 'common') ? 1 : 0;
    else if (q.kind === 'weight-river') add = lakeId === 'river' ? weight : 0;
    else if (q.kind === 'epic-alpine') add = (lakeId === 'alpine' && (sp.rarity === 'epic' || sp.rarity === 'legendary')) ? 1 : 0;
    else if (q.kind === 'weight-ocean') add = lakeId === 'ocean' ? weight : 0;
    else if (q.kind === 'legendary') add = sp.id === 'old-midnight' ? 1 : 0;
    var progress = Math.round((save.questProgress + add) * 100) / 100;
    return { progress: progress, complete: progress >= q.goal };
  }

  return { RARITY:RARITY, SPECIES:SPECIES, SPECIES_BY_ID:SPECIES_BY_ID, LAKES:LAKES, LAKES_BY_ID:LAKES_BY_ID,
    GEAR:GEAR, MODULES:MODULES, EVENTS:EVENTS, PHASES:PHASES, QUESTS:QUESTS, AI_ANGLERS:AI_ANGLERS,
    clamp:clamp, xpForLevel:xpForLevel, levelForXp:levelForXp, defaultSave:defaultSave,
    normalizeSave:normalizeSave, gearStats:gearStats, moduleOf:moduleOf, eventOf:eventOf,
    catchWeights:catchWeights, pickSpecies:pickSpecies, rollWeight:rollWeight,
    fishValue:fishValue, fishXp:fishXp, tensionStep:tensionStep, fishModeAt:fishModeAt,
    aiTournamentScores:aiTournamentScores, tournamentResult:tournamentResult, medalName:medalName,
    questOnCatch:questOnCatch };
});
