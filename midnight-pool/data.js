/* Midnight Pool Masters — data: rivals, cues, chalks, venues/themes, medals, trick shots */
(function (root) {
  'use strict';
  var VENUES = [
    { id: 'bar',    name: "Smoky Joe's Bar",   tier: 0, price: 0,    felt: '#1d6b4a', feltDark: '#144d34', rail: '#5a3a22', railDark: '#3a2413', bg1: '#2a1a10', bg2: '#120a06', lamp: 'rgba(255,190,90,.20)', desc: 'Neon buzz, sticky floor, honest felt.' },
    { id: 'club',   name: 'The Velvet Club',   tier: 1, price: 900,  felt: '#14506e', feltDark: '#0d3a52', rail: '#4a2c18', railDark: '#2c1a0d', bg1: '#101c2c', bg2: '#070d16', lamp: 'rgba(150,200,255,.18)', desc: 'Blue tournament cloth under brass lamps.' },
    { id: 'casino', name: 'Casino Royale Room',tier: 2, price: 2600, felt: '#6e1430', feltDark: '#4d0d21', rail: '#3d2410', railDark: '#241407', bg1: '#24101c', bg2: '#10060c', lamp: 'rgba(255,170,200,.18)', desc: 'Wine-red felt, gold trim, high stakes.' },
    { id: 'hall',   name: 'The Midnight Hall', tier: 3, price: 6000, felt: '#232a5e', feltDark: '#161b40', rail: '#2a1c10', railDark: '#170f07', bg1: '#0c0e26', bg2: '#04050f', lamp: 'rgba(190,200,255,.22)', desc: 'Where legends rack at midnight.' }
  ];
  /* skill 0..1 (aim error), pos = position play, safety tendency, personality flavour */
  var RIVALS = [
    { id: 'r1',  name: 'Dusty Dan',        venue: 0, skill: .34, pos: .2, safety: .05, stake: 40,  mode: '8ball', emoji: '🤠', quote: 'Rack em, kid. Loser buys the round.' },
    { id: 'r2',  name: 'Marla the Shark',  venue: 0, skill: .44, pos: .3, safety: .15, stake: 70,  mode: '8ball', emoji: '🦈', quote: 'I only smile when the 8 drops.' },
    { id: 'r3',  name: 'One-Eye Pete',     venue: 0, skill: .52, pos: .35, safety: .2, stake: 110, mode: '9ball', emoji: '👁️', quote: 'Depth perception is overrated.' },
    { id: 'r4',  name: 'Vera Velvet',      venue: 1, skill: .58, pos: .5, safety: .3,  stake: 180, mode: '8ball', emoji: '💃', quote: 'Darling, chalk up. You will need it.' },
    { id: 'r5',  name: 'Professor Angle',  venue: 1, skill: .64, pos: .65, safety: .45, stake: 260, mode: '9ball', emoji: '🎓', quote: 'Geometry never misses. I rarely do.' },
    { id: 'r6',  name: 'Silent Kenji',     venue: 1, skill: .70, pos: .6, safety: .35, stake: 380, mode: '8ball', emoji: '🥷', quote: '…' },
    { id: 'r7',  name: 'Croupier Cole',    venue: 2, skill: .74, pos: .7, safety: .4,  stake: 550, mode: '9ball', emoji: '🎩', quote: 'The house always banks.' },
    { id: 'r8',  name: 'Madame Roulette',  venue: 2, skill: .79, pos: .75, safety: .5, stake: 800, mode: '8ball', emoji: '🎰', quote: 'Spin the cue, spin your luck.' },
    { id: 'r9',  name: 'The Banker',       venue: 2, skill: .84, pos: .8, safety: .55, stake: 1150, mode: '9ball', emoji: '🏦', quote: 'I collect interest in racks.' },
    { id: 'r10', name: 'Nova Reyes',       venue: 3, skill: .88, pos: .85, safety: .5, stake: 1700, mode: '8ball', emoji: '🌟', quote: 'You climbed far. The view ends here.' },
    { id: 'r11', name: 'Old Man Midnight', venue: 3, skill: .92, pos: .9, safety: .65, stake: 2500, mode: '9ball', emoji: '🌙', quote: 'I was racking before your grandfather.' },
    { id: 'r12', name: 'THE CHAMPION',     venue: 3, skill: .96, pos: .95, safety: .6, stake: 4000, mode: '8ball', emoji: '👑', quote: 'One rack. One legend. Yours or mine.' }
  ];
  /* stats 1..10: force=max power & break, aim=guide length/accuracy aid, spin=english amount, time=power-bar steadiness (slower wobble / finer control) */
  var CUES = [
    { id: 'house',    name: 'House Cue',        price: 0,    force: 4, aim: 4, spin: 4, time: 4, color: '#c8a06a', wrap: '#7a5a34', desc: 'Slightly warped. Slightly loved.' },
    { id: 'maple',    name: 'Canadian Maple',   price: 350,  force: 5, aim: 6, spin: 5, time: 6, color: '#e0bc82', wrap: '#3f6b4f', desc: 'Straight, honest, forgiving.' },
    { id: 'ebony',    name: 'Ebony Striker',    price: 900,  force: 7, aim: 6, spin: 7, time: 6, color: '#8a5c38', wrap: '#161616', desc: 'Heavy butt, thunderous break.' },
    { id: 'ivory',    name: 'Ivory Inlay Pro',  price: 2000, force: 7, aim: 8, spin: 8, time: 8, color: '#e8dcc0', wrap: '#6e1430', desc: 'Hand-inlaid. Sings on contact.' },
    { id: 'carbon',   name: 'Carbon Phantom',   price: 4200, force: 9, aim: 9, spin: 9, time: 9, color: '#3a3f4a', wrap: '#101820', desc: 'Zero deflection. Zero excuses.' },
    { id: 'midnight', name: 'Midnight Legend',  price: 9000, force: 10, aim: 10, spin: 10, time: 10, color: '#5a4a8a', wrap: '#0c0e26', desc: 'Forged for the Hall. Perfect balance.' }
  ];
  var CHALKS = [
    { id: 'basic',   name: 'Bar Chalk',      price: 0,    spinBonus: 0,    miscue: .10, color: '#4a7ab5', desc: 'Blue dust, honest grip.' },
    { id: 'pro',     name: 'Pro Grip Chalk', price: 500,  spinBonus: .15,  miscue: .05, color: '#7a4ab5', desc: '+15% english, fewer miscues.' },
    { id: 'diamond', name: 'Diamond Dust',   price: 1600, spinBonus: .30,  miscue: .02, color: '#bfe8ff', desc: '+30% english. Bites like frost.' }
  ];
  var THEMES = [
    { id: 'classic', name: 'Classic Felt', price: 0,    felt: null,      desc: 'The venue cloth, as intended.' },
    { id: 'emerald', name: 'Emerald Speed',price: 700,  felt: '#0f7a4d', desc: 'Fast green tournament cloth.' },
    { id: 'royal',   name: 'Royal Purple', price: 1400, felt: '#4a2a7a', desc: 'Regal violet, gold diamonds.' },
    { id: 'carbon',  name: 'Carbon Black', price: 2400, felt: '#23262b', desc: 'Stealth cloth. Balls glow.' },
    { id: 'sunset',  name: 'Sunset Coral', price: 3200, felt: '#9a4a2a', desc: 'Warm dusk under the lamps.' }
  ];
  var MEDALS = [
    { id: 'firstWin',   name: 'First Blood',    emoji: '🩸', desc: 'Win your first league match' },
    { id: 'breakRun',   name: 'Break & Run',    emoji: '💥', desc: 'Pocket 3+ balls in one visit' },
    { id: 'bankShot',   name: 'Banker',         emoji: '🏦', desc: 'Pocket a ball off a cushion' },
    { id: 'combo9',     name: 'Combo King',     emoji: '👑', desc: 'Win 9-ball on a combination' },
    { id: 'golden',     name: 'Golden Break',   emoji: '🌟', desc: 'Pocket the 9 (or 8) on the break' },
    { id: 'champion',   name: 'Midnight Champion', emoji: '🏆', desc: 'Beat THE CHAMPION' },
    { id: 'rich',       name: 'High Roller',    emoji: '💰', desc: 'Hold 5,000 coins at once' },
    { id: 'tourney',    name: 'Tournament Pro', emoji: '🎖️', desc: 'Win a tournament' },
    { id: 'collector',  name: 'Collector',      emoji: '🎱', desc: 'Own 3 cues' },
    { id: 'sharpshooter', name: 'Sharpshooter', emoji: '🎯', desc: 'Pocket 100 balls total' }
  ];
  /* trick shots: balls [num,x,y] in table coords (360x720), cue [x,y], goal text */
  var TRICKSHOTS = [
    { name: 'The Straight Cut', desc: 'Pocket the 8 in the top corner.', cue: [180, 540], balls: [[8, 150, 300]], target: 8 },
    { name: 'Bank It Home', desc: 'Bank the 9 off a side cushion into a corner.', cue: [90, 560], balls: [[9, 180, 360]], target: 9 },
    { name: 'Combo Platter', desc: 'Combo the 3 into the 9.', cue: [180, 600], balls: [[3, 180, 430], [9, 180, 300]], target: 9 },
    { name: 'Cluster Buster', desc: 'Break the cluster and pocket any ball.', cue: [180, 580], balls: [[1, 170, 300], [2, 193, 300], [3, 181, 280]], target: 0 },
    { name: 'Long Rail Runner', desc: 'The full-table long shot. Pocket the 7.', cue: [60, 660], balls: [[7, 300, 90]], target: 7 },
    { name: 'Draw Shot Drill', desc: 'Pocket the 5 and draw the cue back past the line.', cue: [180, 520], balls: [[5, 180, 330]], target: 5, draw: true }
  ];
  var BALL_COLORS = { 1: '#f7c948', 2: '#2456c8', 3: '#d92b2b', 4: '#6b2fa0', 5: '#f07d18', 6: '#1a7a4a', 7: '#8a2a2a', 8: '#151515', 9: '#f7c948', 10: '#2456c8', 11: '#d92b2b', 12: '#6b2fa0', 13: '#f07d18', 14: '#1a7a4a', 15: '#8a2a2a' };
  var api = { VENUES: VENUES, RIVALS: RIVALS, CUES: CUES, CHALKS: CHALKS, THEMES: THEMES, MEDALS: MEDALS, TRICKSHOTS: TRICKSHOTS, BALL_COLORS: BALL_COLORS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PoolData = api;
})(typeof window !== 'undefined' ? window : globalThis);
