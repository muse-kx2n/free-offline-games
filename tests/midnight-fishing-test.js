/* Midnight Fishing logic + balance simulation tests. Run: node midnight-fishing-test.js */
'use strict';
const D = require('../files/arcade/midnight-fishing/data.js');
let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  ok  ' + name + (extra ? '  [' + extra + ']' : '')); }
  else { fail++; console.log('FAIL  ' + name + (extra ? '  [' + extra + ']' : '')); }
}
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

/* ---- species / lakes / add-ons table ---- */
console.log('== content ==');
ok(D.SPECIES.length >= 24, '24+ species', D.SPECIES.length + ' species');
ok(new Set(D.SPECIES.map(s => s.id)).size === D.SPECIES.length, 'species ids unique');
ok(D.LAKES.length >= 4 && ['pond','river','alpine','ocean'].every(id => D.LAKES_BY_ID[id]), '4 core lakes present');
ok(D.LAKES.filter(l => l.addon).length >= 2, 'ADD-ON expansion lakes', D.LAKES.filter(l=>l.addon).map(l=>l.name).join(', '));
ok(D.MODULES.length >= 3 && D.EVENTS.length >= 3, 'ADD-ON modules + seasonal events', D.MODULES.length + ' modules, ' + D.EVENTS.length + ' events');
for (const L of D.LAKES) {
  const pool = D.SPECIES.filter(s => s.lakes.includes(L.id));
  ok(pool.length >= 5, L.name + ' has a real pool', pool.length + ' species');
  ok(pool.some(s => s.rarity === 'common') && pool.some(s => s.rarity !== 'common'), L.name + ' mixes common + better');
}
ok(D.SPECIES.every(s => s.minW > 0 && s.maxW > s.minW && s.fight > 0 && s.fight <= 1 && s.colors.length === 3), 'species stats sane');
ok(D.SPECIES_BY_ID['old-midnight'].rarity === 'legendary', 'Old Midnight is legendary');
ok(D.QUESTS.length >= 6 && D.QUESTS.every(q => q.bram.length > 20), 'Bram quest chain with dialogue', D.QUESTS.length + ' steps');
for (const k of ['rod','reel','line','lure']) {
  const tiers = D.GEAR[k].tiers;
  ok(tiers.length === 5 && tiers.every((t,i) => i === 0 || t.cost > tiers[i-1].cost), k + ' shop: 5 tiers, rising cost');
}

/* ---- catch odds by lure / lake / cast ---- */
console.log('== catch odds ==');
function rareShare(save, lake, cast01, perfect) {
  const t = D.catchWeights(save, lake, cast01, perfect);
  const tot = t.reduce((a,e) => a + e.weight, 0);
  const rare = t.filter(e => e.species.rarity !== 'common').reduce((a,e) => a + e.weight, 0);
  const epic = t.filter(e => ['epic','legendary'].includes(e.species.rarity)).reduce((a,e) => a + e.weight, 0);
  return { rare: rare/tot, epic: epic/tot, tot };
}
const fresh = D.defaultSave();
const maxed = D.defaultSave(); maxed.gear = { rod:4, reel:4, line:4, lure:4 }; maxed.xp = 99999;
ok(rareShare(maxed,'pond',0.6,false).rare > rareShare(fresh,'pond',0.6,false).rare * 1.8,
   'best lure >> starter lure for rare+', (rareShare(fresh,'pond',0.6,false).rare*100).toFixed(0)+'% -> '+(rareShare(maxed,'pond',0.6,false).rare*100).toFixed(0)+'%');
ok(rareShare(fresh,'pond',0.6,true).rare > rareShare(fresh,'pond',0.6,false).rare, 'perfect cast boosts rare+');
const deepShare = (save,lake,cast01) => { const t=D.catchWeights(save,lake,cast01,false);
  return t.filter(e=>e.species.zone==='deep').reduce((a,e)=>a+e.weight,0)/t.reduce((a,e)=>a+e.weight,0); };
ok(deepShare(fresh,'ocean',0.95) > deepShare(fresh,'ocean',0.1) * 1.8, 'long cast finds deep fish',
   (deepShare(fresh,'ocean',0.1)*100).toFixed(0)+'% -> '+(deepShare(fresh,'ocean',0.95)*100).toFixed(0)+'%');
const legendShare = (stage, perfect) => { const s=D.defaultSave(); s.questStage=stage;
  const t=D.catchWeights(s,'ocean',0.9,perfect); const tot=t.reduce((a,e)=>a+e.weight,0);
  return t.find(e=>e.species.id==='old-midnight').weight/tot; };
ok(legendShare(5,true) > legendShare(0,true) * 10, 'Old Midnight huntable only on final quest',
   (legendShare(0,true)*100).toFixed(2)+'% -> '+(legendShare(5,true)*100).toFixed(1)+'%');
ok(legendShare(5,true) > 0.01 && legendShare(5,true) < 0.15, 'final-quest legend odds exciting but not guaranteed');
/* module / event effects */
const modSave = D.defaultSave(); modSave.modulesOwned=['lucky-charm']; modSave.moduleEquipped='lucky-charm';
ok(rareShare(modSave,'river',0.6,false).rare > rareShare(fresh,'river',0.6,false).rare, 'ADD-ON Lucky Charm boosts rare+');
const evSave = D.defaultSave(); evSave.eventsOwned=['frost-fair']; evSave.eventActive='frost-fair';
ok(D.fishValue(D.SPECIES_BY_ID['moon-perch'],1,evSave) > D.fishValue(D.SPECIES_BY_ID['moon-perch'],1,fresh), 'ADD-ON Frost Fair raises prices');
ok(D.gearStats(maxed).castPower > D.gearStats(fresh).castPower &&
   D.gearStats(maxed).lineStrength > D.gearStats(fresh).lineStrength &&
   D.gearStats(maxed).biteWindow >= D.gearStats(fresh).biteWindow, 'gear stats improve with upgrades');

/* ---- weight / value / xp ---- */
console.log('== rewards ==');
const r1 = rng(42); let wSum=0, wMax=0;
for (let i=0;i<4000;i++){ const w=D.rollWeight(D.SPECIES_BY_ID['golden-carp'], r1()); wSum+=w; wMax=Math.max(wMax,w); }
ok(wSum/4000 > 0.8 && wSum/4000 < 3.2, 'carp average weight modest', (wSum/4000).toFixed(2)+' kg');
ok(wMax <= 4.5, 'weight never exceeds species max');
ok(D.fishValue(D.SPECIES_BY_ID['silver-minnow'],0.1,fresh) >= 3, 'fail-forward: tiniest fish still pays');
ok(D.fishValue(D.SPECIES_BY_ID['star-marlin'],40,fresh) > 3000, 'trophy marlin is a payday', D.fishValue(D.SPECIES_BY_ID['star-marlin'],40,fresh)+' coins');
ok(D.fishXp(D.SPECIES_BY_ID['koi-dream'],5,true) > D.fishXp(D.SPECIES_BY_ID['bluegill'],0.5,false)*3, 'epic + new species XP >> common');
ok(D.levelForXp(0)===1 && D.levelForXp(D.xpForLevel(3))===3 && D.levelForXp(D.xpForLevel(10))===10, 'level curve consistent');
ok(D.xpForLevel(3) < 400 && D.xpForLevel(10) < 6000, 'unlock levels reachable', 'Lv3='+D.xpForLevel(3)+'xp Lv10='+D.xpForLevel(10)+'xp');

/* ---- tension model ---- */
console.log('== tension model ==');
function simulateFight(sp, weight, save, skill, seed) {
  const st = D.gearStats(save), rand = rng(seed);
  let state = { tension: 45, distance: 8 + 0.7*15 + weight*0.45, over: 0, slack: 0 };
  const power = sp.fight * (0.55 + Math.min(0.7, weight/sp.maxW));
  for (let t=0; t<90; t+=1/30) {
    const mode = D.fishModeAt(t, sp.fight, seed % 3);
    /* policy: reel unless tension high or fish jumping; skill = reaction threshold noise */
    const limit = skill === 'good' ? 72 : skill === 'mid' ? 84 : 200; // 'bad' never lets go
    const holding = skill === 'idle' ? false : (state.tension < limit && !(skill==='good' && mode==='jump'));
    const res = D.tensionStep(state, { holding, fishPower: power, mode }, 1/30, st);
    state = res.state;
    if (res.caught) return { result:'caught', time:t };
    if (res.broken) return { result:'broken', time:t };
    if (res.escaped) return { result:'escaped', time:t };
  }
  return { result:'timeout', time:90 };
}
const bluegill = D.SPECIES_BY_ID['bluegill'];
ok(simulateFight(bluegill, 0.5, fresh, 'good', 7).result === 'caught', 'good play lands a bluegill on starter gear',
   simulateFight(bluegill,0.5,fresh,'good',7).time.toFixed(1)+'s');
ok(simulateFight(bluegill, 0.5, fresh, 'bad', 7).result === 'broken', 'never releasing snaps the line');
ok(simulateFight(bluegill, 0.5, fresh, 'idle', 7).result === 'escaped', 'never reeling = slack escape');
let modes = new Set(); for (let t=0;t<20;t+=0.1) modes.add(D.fishModeAt(t,0.8,1));
ok(['calm','struggle','run','jump'].every(m=>modes.has(m)), 'fish fights: calm/struggle/run/jump all occur');
/* big fish: starter gear hard, upgraded gear landable */
function landRate(sp, weight, save, skill, n=60) {
  let caught=0, time=0;
  for (let i=0;i<n;i++){ const r=simulateFight(sp,weight,save,skill,1000+i*17); if(r.result==='caught'){caught++; time+=r.time;} }
  return { rate: caught/n, avgTime: caught? time/caught : 0 };
}
const marlin = D.SPECIES_BY_ID['star-marlin'];
const marlinStarter = landRate(marlin, 30, fresh, 'good');
const marlinMaxed = landRate(marlin, 30, maxed, 'good');
ok(marlinMaxed.rate >= 0.8, 'maxed gear lands a 30kg marlin with good play', Math.round(marlinMaxed.rate*100)+'% in ~'+marlinMaxed.avgTime.toFixed(0)+'s');
ok(marlinStarter.rate < marlinMaxed.rate, 'starter gear struggles with marlin (upgrade incentive)',
   Math.round(marlinStarter.rate*100)+'% vs '+Math.round(marlinMaxed.rate*100)+'%');
const legendFight = landRate(D.SPECIES_BY_ID['old-midnight'], 30, maxed, 'good');
ok(legendFight.rate >= 0.6, 'Old Midnight landable with endgame gear + good play', Math.round(legendFight.rate*100)+'%');
const pondRate = landRate(bluegill, 0.5, fresh, 'mid');
ok(pondRate.rate >= 0.9 && pondRate.avgTime < 25, 'early game forgiving + snappy', Math.round(pondRate.rate*100)+'% in ~'+pondRate.avgTime.toFixed(0)+'s');

/* ---- tournament ---- */
console.log('== tournament ==');
const ai = D.aiTournamentScores('pond', 75, rng(9));
ok(ai.length === 5 && ai.every(a => a.total > 0), '5 AI rivals with scores', ai.map(a=>a.total).join(', '));
const aiOcean = D.aiTournamentScores('ocean', 75, rng(9));
ok(Math.max(...aiOcean.map(a=>a.total)) > Math.max(...ai.map(a=>a.total)), 'ocean rivals score bigger');
const win = D.tournamentResult(999, ai), lose = D.tournamentResult(0, ai);
ok(win.rank === 1 && win.medal === 3 && lose.rank === 6 && lose.medal === 0, 'rank + medals correct');
ok(win.coins > lose.coins && lose.coins >= 40, 'tournament always pays (fail-forward)', lose.coins+'..'+win.coins+' coins');
ok(D.tournamentResult(10, ai).board.length === 6, 'leaderboard has you + 5 rivals');

/* ---- quest logic ---- */
console.log('== quests ==');
let qs = D.defaultSave();
ok(D.questOnCatch(qs, bluegill, 0.5, 'pond').progress === 1, 'q1 counts pond catches');
qs.questStage = 1;
ok(D.questOnCatch(qs, bluegill, 0.5, 'pond').complete === false &&
   D.questOnCatch(qs, D.SPECIES_BY_ID['lily-pike'], 3, 'pond').complete === true, 'q2 needs rare+');
qs.questStage = 2; qs.questProgress = 8;
ok(D.questOnCatch(qs, D.SPECIES_BY_ID['rainbow-trout'], 2.5, 'river').complete === true, 'q3 river weight accumulates');
ok(D.questOnCatch(qs, D.SPECIES_BY_ID['rainbow-trout'], 2.5, 'pond').progress === 8, 'q3 ignores wrong lake');
qs.questStage = 5;
ok(D.questOnCatch(qs, D.SPECIES_BY_ID['old-midnight'], 30, 'ocean').complete === true, 'q6 legendary completes chain');

/* ---- save normalization ---- */
console.log('== save ==');
ok(D.normalizeSave(null).coins === 60, 'null save -> defaults');
ok(D.normalizeSave('garbage').lakeId === 'pond', 'garbage save -> defaults');
const dirty = D.normalizeSave({ coins:-50, xp:'lots', lakeId:'ocean', gear:{rod:99,reel:-3},
  collection:{ 'bluegill':{count:3,best:0.7,total:1.5}, 'fake-fish':{count:9,best:9,total:9}, 'moon-perch':{count:0,best:1,total:1} },
  modulesOwned:['lucky-charm','nope'], moduleEquipped:'nope', eventsOwned:['frost-fair'], eventActive:'frost-fair',
  questStage:99, phase:99, stats:{catches:'12'} });
ok(dirty.coins === 0 && dirty.xp === 0, 'negative/NaN coins+xp clamped');
ok(dirty.lakeId === 'pond', 'locked lake in save falls back to pond');
ok(dirty.gear.rod === 4 && dirty.gear.reel === 0, 'gear tiers clamped');
ok(!!dirty.collection.bluegill && !dirty.collection['fake-fish'] && !dirty.collection['moon-perch'], 'collection filtered to real caught species');
ok(dirty.modulesOwned.length === 1 && dirty.moduleEquipped === '' && dirty.eventActive === 'frost-fair', 'add-on ownership/equip validated');
ok(dirty.questStage === D.QUESTS.length-1 && dirty.phase === D.PHASES.length-1, 'quest/phase clamped');
ok(dirty.stats.catches === 12, 'numeric strings coerced');

/* ---- BALANCE SIM: a full session, collect -> sell -> upgrade -> bigger ---- */
console.log('== balance sim (session) ==');
function simulateSession(minutes, seed) {
  const rand = rng(seed); const save = D.defaultSave();
  let t = 0, casts = 0, landed = 0, earned = 0, upgrades = 0, unlocks = [];
  const seenLakes = new Set(['pond']);
  while (t < minutes * 60) {
    /* pick best unlocked lake */
    const lakes = D.LAKES.filter(l => D.levelForXp(save.xp) >= l.unlockLevel);
    const L = lakes[lakes.length - 1];
    if (!seenLakes.has(L.id)) { seenLakes.add(L.id); unlocks.push(L.name + '@' + Math.round(t/60) + 'm'); }
    save.lakeId = L.id;
    casts++;
    const perfect = rand() < 0.35, cast01 = D.clamp((0.45 + rand()*0.5) * D.gearStats(save).castPower, 0.05, 1);
    t += 1.2 + (2.2 + rand()*3.6) * D.gearStats(save).biteSpeed;      // charge+flight+wait
    if (rand() < 0.12) { t += 1; continue; }                            // missed hook
    const sp = D.pickSpecies(save, L.id, cast01, perfect, rand());
    const w = D.rollWeight(sp, rand(), perfect);
    const fight = simulateFight(sp, w, save, 'good', Math.floor(rand()*1e6));
    t += fight.time + 2.5;                                              // fight + result screen
    if (fight.result !== 'caught') { save.xp += 2; continue; }
    landed++;
    const isNew = !save.collection[sp.id];
    save.collection[sp.id] = { count: (save.collection[sp.id]?.count||0)+1, best: Math.max(save.collection[sp.id]?.best||0, w), total: w };
    save.xp += D.fishXp(sp, w, isNew);
    const value = D.fishValue(sp, w, save); save.coins += value; earned += value;
    /* quest rewards roughly */
    const qr = D.questOnCatch(save, sp, w, L.id); save.questProgress = qr.progress;
    if (qr.complete && D.QUESTS[save.questStage].kind !== 'done') {
      save.coins += D.QUESTS[save.questStage].reward; save.questStage++; save.questProgress = 0; }
    /* buy cheapest next upgrade whenever affordable (keep small buffer) */
    let bought = true;
    while (bought) { bought = false;
      for (const k of ['lure','line','reel','rod']) {
        const next = D.GEAR[k].tiers[save.gear[k]+1];
        if (next && save.coins >= next.cost + 20) { save.coins -= next.cost; save.gear[k]++; upgrades++; bought = true; }
      }
    }
  }
  return { casts, landed, earned, upgrades, level: D.levelForXp(save.xp),
           species: Object.keys(save.collection).length, gear: {...save.gear},
           quest: save.questStage, unlocks, coins: save.coins };
}
const s10 = simulateSession(10, 1234);
console.log('  10-min session:', JSON.stringify(s10));
ok(s10.landed >= 18, 'satisfying catch rate in 10 min', s10.landed + ' fish / ' + s10.casts + ' casts');
ok(s10.upgrades >= 2, 'first upgrades affordable within 10 min', s10.upgrades + ' upgrades, gear ' + JSON.stringify(s10.gear));
ok(s10.level >= 3, 'Riverbend unlocks in first session', 'level ' + s10.level + ', unlocks ' + s10.unlocks.join(' '));
ok(s10.species >= 6, 'collection grows fast early', s10.species + ' species');
const s60 = simulateSession(60, 777);
console.log('  60-min session:', JSON.stringify(s60));
ok(s60.level >= 8, 'an hour reaches late lakes', 'level ' + s60.level + ', unlocks ' + s60.unlocks.join(' '));
ok(s60.species >= 14, 'an hour fills half the book', s60.species + '/' + D.SPECIES.length);
ok(Object.values(s60.gear).reduce((a,b)=>a+b,0) >= 10, 'gear progression keeps pace', JSON.stringify(s60.gear));
const s10b = simulateSession(10, 999);
ok(s10b.landed >= 12 && s10b.earned > 300, 'economy robust across seeds', s10b.landed + ' fish, ' + s10b.earned + ' coins earned');

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
