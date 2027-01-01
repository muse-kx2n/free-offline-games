/* Midnight Ludo — catalogue: themes, dice, pawns, league rivals. */
(function (root) {
  'use strict';
  root.LudoData = {
    THEMES: [
      { id: 'midnight', name: 'Midnight Gold', price: 0,   desc: 'The house board. Deep navy, brass trim.' },
      { id: 'emerald',  name: 'Emerald Marble', price: 300, desc: 'Green marble with gold veining.' },
      { id: 'sapphire', name: 'Royal Sapphire', price: 500, desc: 'Blue velvet and silver inlay.' },
      { id: 'rosewood', name: 'Rosewood Parlour', price: 750, desc: 'Warm polished rosewood, cream squares.' },
      { id: 'obsidian', name: 'Obsidian Neon', price: 1100, desc: 'Black glass, neon edge-light.' }
    ],
    DICE: [
      { id: 'ivory',   name: 'Ivory',        price: 0,   desc: 'Classic casino ivory.' },
      { id: 'gold',    name: 'Solid Gold',   price: 250, desc: 'Heavy, lucky, loud.' },
      { id: 'ruby',    name: 'Ruby Glass',   price: 450, desc: 'Cut-glass crimson.' },
      { id: 'galaxy',  name: 'Galaxy',       price: 700, desc: 'A die full of stars.' },
      { id: 'diamond', name: 'Diamond',      price: 1200, desc: 'For champions only.' }
    ],
    PAWNS: [
      { id: 'classic', name: 'Classic Gloss', price: 0,    glyph: '',  desc: 'Glossy tournament pawns.' },
      { id: 'crown',   name: 'Crown',         price: 350,  glyph: '♛', desc: 'Royalty on every square.' },
      { id: 'gem',     name: 'Gemstone',      price: 600,  glyph: '◆', desc: 'Faceted jewel pawns.' },
      { id: 'star',    name: 'Starlight',     price: 900,  glyph: '★', desc: 'Midnight stars, captured.' },
      { id: 'neon',    name: 'Neon Ring',     price: 1000, glyph: '◎', desc: 'Glowing arcade rings.' }
    ],
    /* League: story progression through venues against named rivals. */
    LEAGUE: [
      { name: 'The Back Room', venue: 'Velvet Alley Social Club', rival: 'Nico the Novice', players: 2, difficulty: 'easy',   personality: 'balanced',   stake: 0,   prize: 120,
        story: 'Every legend starts somewhere. Nico guards the back room table and a pocketful of small coins.' },
      { name: 'Café Circuit', venue: 'Café Lumière', rival: 'Priya the Patient', players: 2, difficulty: 'easy', personality: 'defensive', stake: 40, prize: 200,
        story: 'Priya never rushes and never blunders twice. Outlast her patience over espresso.' },
      { name: 'Harbour Lights', venue: 'The Gilded Anchor', rival: 'Marco the Marauder', players: 3, difficulty: 'normal', personality: 'aggressive', stake: 80, prize: 340,
        story: 'Marco captures first and asks questions never. Two rivals, one harbour, no mercy.' },
      { name: 'The Conservatory', venue: 'Glasshouse Gardens', rival: 'Elena the Swift', players: 3, difficulty: 'normal', personality: 'rusher', stake: 120, prize: 480,
        story: 'Elena races for home like the glass is closing. Slow her down or watch her vanish.' },
      { name: 'Casino Floor', venue: 'Casino Royale Midnight', rival: 'Viktor the Vault', players: 4, difficulty: 'normal', personality: 'defensive', stake: 200, prize: 750,
        story: 'Four seats, bright lights, and Viktor — a fortress of safe squares and blockades.' },
      { name: 'Rooftop Royale', venue: 'The Skyline Terrace', rival: 'Zara the Storm', players: 4, difficulty: 'hard', personality: 'aggressive', stake: 300, prize: 1100,
        story: 'Above the city, Zara plays like weather: sudden, total, and impossible to shelter from.' },
      { name: 'The Vault Final', venue: 'Beneath the Old Bank', rival: 'The Cartographer', players: 4, difficulty: 'hard', personality: 'rusher', stake: 450, prize: 1600,
        story: 'He has mapped every square and every shortcut. Beat him to the centre of the map.' },
      { name: 'Midnight Championship', venue: 'The Grand Midnight Hall', rival: 'Madame Midnight', players: 4, difficulty: 'hard', personality: 'aggressive', stake: 600, prize: 2500,
        story: 'The champion herself. Win here and the Arcade crowns a new Midnight Ludo legend.' }
    ],
    RIVAL_NAMES: ['Nico', 'Priya', 'Marco', 'Elena', 'Viktor', 'Zara', 'Felix', 'Amara', 'Otto', 'Ines'],
    MEDALS: [
      { id: 'first-win',  name: 'First Victory',  desc: 'Win any game',            test: function (s) { return s.wins >= 1; } },
      { id: 'hunter',     name: 'Pawn Hunter',    desc: '25 captures',             test: function (s) { return s.captures >= 25; } },
      { id: 'six-machine',name: 'Six Machine',    desc: 'Roll 50 sixes',           test: function (s) { return s.sixes >= 50; } },
      { id: 'homeward',   name: 'Homeward Bound', desc: 'Bring 40 pawns home',     test: function (s) { return s.finished >= 40; } },
      { id: 'streak',     name: 'On Fire',        desc: 'Win 3 in a row',          test: function (s) { return s.bestStreak >= 3; } },
      { id: 'league',     name: 'League Champion',desc: 'Clear the Midnight League', test: function (s, p) { return p.league >= 8; } },
      { id: 'collector',  name: 'Collector',      desc: 'Own 6 shop items',        test: function (s, p) { return p.owned.length >= 6; } },
      { id: 'veteran',    name: 'Veteran',        desc: 'Play 25 games',           test: function (s) { return s.games >= 25; } }
    ]
  };
})(typeof self !== 'undefined' ? self : this);
