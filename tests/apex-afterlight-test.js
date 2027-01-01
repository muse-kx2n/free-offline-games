const D = require('../apex-drift-afterlight/campaign.js');
let pass = 0, fail = 0;
function t(name, cond) { if (cond) { pass++; } else { fail++; console.log('FAIL', name); } }

// structure
t('15 events', D.EVENTS.length === 15);
t('3 districts x5', D.DISTRICTS.every(d => D.EVENTS.filter(e => e.district === d.id).length === 5));
t('harbor playable, rest coming', D.EVENTS.slice(0,5).every(e=>!e.coming) && D.EVENTS.slice(5).every(e=>e.coming));
t('medal thresholds ascending', D.EVENTS.every(e => e.medalScore[0] < e.medalScore[1] && e.medalScore[1] < e.medalScore[2]));
t('story present ch1', D.EVENTS.slice(0,5).every(e => e.storyBefore.length && e.storyAfter.length));
t('finale vs Vex data', D.eventById(15).rival === 'Vex');

// progression
let s = D.defaultSave();
t('event1 unlocked', D.isUnlocked(s, 1));
t('event2 locked initially', !D.isUnlocked(s, 2));
t('coming locked even if prev done', (()=>{ const x=D.defaultSave(); x.completed[5]=true; return !D.isUnlocked(x,6); })());
let r1 = D.applyResult(s, D.eventById(1), {finished:true, progress:1, driftScore:1500, score:2600, beatRival:true});
t('gold medal', r1.medal === 3);
t('event2 unlocked after finish', D.isUnlocked(s, 2));
t('credits paid', s.credits > 300 && r1.pay > 0);
t('best recorded', s.best[1] === 2600);

// fail-forward
let s2 = D.defaultSave();
let dnf = D.applyResult(s2, D.eventById(1), {finished:false, progress:0.5, driftScore:800, score:800, beatRival:false});
t('DNF still pays', dnf.pay >= 25 && s2.credits > 300);
t('DNF no completion', !s2.completed[1] && !D.isUnlocked(s2,2));
t('DNF no medal', dnf.medal === 0);

// below-bronze finish completes
let s3 = D.defaultSave();
let low = D.applyResult(s3, D.eventById(1), {finished:true, progress:1, driftScore:100, score:200, beatRival:false});
t('below bronze completes, medal 0', low.medal === 0 && s3.completed[1] && D.isUnlocked(s3,2));

// medal monotonic (replay worse doesn't downgrade)
D.applyResult(s, D.eventById(1), {finished:true, progress:1, driftScore:0, score:100, beatRival:false});
t('medal never downgrades', s.medals[1] === 3);

// garage economy
let g = D.defaultSave(); g.credits = 10000;
let costs = [];
for (let i=0;i<5;i++){ const b=D.buyUpgrade(g,'engine'); t('buy engine lvl '+(i+1), b.ok); costs.push(b.cost); }
t('costs increase', costs.every((c,i)=> i===0 || c>costs[i-1]));
t('maxed buy fails', !D.buyUpgrade(g,'engine').ok);
let poor = D.defaultSave(); poor.credits = 10;
t('cant afford fails, no charge', !D.buyUpgrade(poor,'turbo').ok && poor.credits===10 && poor.upgrades.turbo===0);
t('unknown upgrade fails', !D.buyUpgrade(g,'warp').ok);

// stats monotonic with upgrades
const base = D.carStats(D.defaultSave().upgrades);
const maxed = D.carStats({tires:5,brakes:5,engine:5,turbo:5,suspension:5});
t('upgrades improve stats', maxed.topSpeed>base.topSpeed && maxed.grip>base.grip && maxed.boostPower>base.boostPower && maxed.offroadLoss<base.offroadLoss);

// save normalize / migration safety
const norm = D.normalizeSave({credits:-50, upgrades:{engine:99, tires:'x'}, medals:{1:2}, junk:true});
t('normalize clamps', norm.credits===0 && norm.upgrades.engine===5 && norm.upgrades.tires===0 && norm.medals[1]===2);
t('normalize null', D.normalizeSave(null).credits === 300);
t('normalize garbage', D.normalizeSave('nope').version === 1);
// regression 2027-01-01: NaN/Infinity + hostile maps must not poison wallet/medals
const hostile = D.normalizeSave({credits:NaN, xp:Infinity, upgrades:{engine:NaN},
  medals:{1:99,2:'x',3:-2}, best:{1:-5,2:NaN,3:1234}, completed:{1:'yes',2:0},
  seenStory:{before1:1}, freeBest:-9, races:NaN});
t('normalize NaN/Infinity -> finite defaults', hostile.credits===300 && hostile.xp===0 && hostile.upgrades.engine===0 && hostile.races===0);
t('normalize medals clamped 0..3, junk dropped', hostile.medals[1]===3 && !('2' in hostile.medals) && hostile.medals[3]===0 && D.totalMedals(hostile)===3);
t('normalize best/completed sanitized', !('1' in hostile.best) || hostile.best[1]===0);
t('normalize best kept, flags boolean', hostile.best[3]===1234 && hostile.completed[1]===true && !hostile.completed[2] && hostile.freeBest===0);

// deterministic economy sanity: full chapter gold earnings cover several upgrades
let sim = D.defaultSave();
for (let id=1; id<=5; id++) {
  const ev = D.eventById(id);
  D.applyResult(sim, ev, {finished:true, progress:1, driftScore:2000, score:ev.medalScore[2], beatRival:true});
}
t('chapter gold: 15 medals', D.totalMedals(sim) === 15);
t('chapter gold earnings meaningful (>2500 total credits)', sim.credits > 2500);
console.log('sim credits after chapter gold:', sim.credits, 'xp:', sim.xp);

console.log(`\n${pass} PASS, ${fail} FAIL`);
process.exit(fail ? 1 : 0);
