'use strict';
// Every weapon, bow, crossbow, ammo type and shield in the game, and the player's kit.
// dmg = base damage roll, speed = swing time (1 = the old sword), reach = tiles in front of you.
const Gear = (() => {
  const MELEE = {
    arming:     { name: 'Arming Sword', cost: 0, dmg: [4, 7], speed: 1, reach: 1.35, model: { type: 'blade', len: 0.72, w: 0.042, guard: 0.12 } },
    dagger:     { name: 'Dagger', cost: 25, dmg: [3, 5], speed: 0.6, reach: 1.05, style: 'thrust', note: 'quick, thrusts only', model: { type: 'blade', len: 0.32, w: 0.032, guard: 0.06 } },
    handaxe:    { name: 'Hand Axe', cost: 45, dmg: [5, 8], speed: 1.05, reach: 1.25, note: 'cheap and hard-biting', model: { type: 'axe', len: 0.62 } },
    mace:       { name: 'Flanged Mace', cost: 70, dmg: [5, 9], speed: 1.1, reach: 1.25, stagger: 0.45, note: 'staggers foes', model: { type: 'mace', len: 0.62 } },
    spear:      { name: 'Spear', cost: 90, dmg: [5, 9], speed: 1, reach: 2.05, style: 'thrust', note: 'thrusts only', model: { type: 'spear', len: 1.15 } },
    falchion:   { name: 'Falchion', cost: 120, dmg: [6, 10], speed: 0.85, reach: 1.4, note: 'a heavy chopping blade', model: { type: 'blade', len: 0.66, w: 0.05, guard: 0.1, flare: 1 } },
    morning:    { name: 'Morning Star', cost: 150, dmg: [7, 12], speed: 1.15, reach: 1.35, stagger: 0.35, note: 'spiked, staggers foes', model: { type: 'star', len: 0.64 } },
    rapier:     { name: 'Rapier', cost: 180, dmg: [6, 10], speed: 0.66, reach: 1.75, style: 'thrust', note: 'thrusts only', model: { type: 'blade', len: 0.95, w: 0.017, guard: 0.08, cup: 1 } },
    warhammer:  { name: 'Warhammer', cost: 220, dmg: [11, 16], speed: 1.4, reach: 1.4, two: true, stagger: 0.8, note: 'crushing, staggers foes', model: { type: 'hammer', len: 0.95 } },
    greatsword: { name: 'Greatsword', cost: 280, dmg: [12, 18], speed: 1.35, reach: 1.85, two: true, note: 'the knight\'s blade', model: { type: 'blade', len: 1.08, w: 0.056, guard: 0.19, grip: 2 } },
    battleaxe:  { name: 'Battle Axe', cost: 330, dmg: [13, 20], speed: 1.45, reach: 1.65, two: true, note: 'double-bitted', model: { type: 'axe', len: 1.0, double: 1 } },
    halberd:    { name: 'Halberd', cost: 400, dmg: [12, 18], speed: 1.35, reach: 2.3, two: true, note: 'axe, hook and spike', model: { type: 'halberd', len: 1.5 } },
    maul:       { name: 'Great Maul', cost: 460, dmg: [17, 26], speed: 1.75, reach: 1.45, two: true, stagger: 1, note: 'staggers almost anything', model: { type: 'maul', len: 1.0 } },
    runeblade:  { name: 'Runeblade', cost: 650, dmg: [12, 17], speed: 0.9, reach: 1.55, note: 'glows with old magic', model: { type: 'blade', len: 0.82, w: 0.046, guard: 0.15, rune: 1 } },
  };
  // draw = seconds to draw a bow, or to reload a crossbow (crossbows fire the moment you click)
  const RANGED = {
    shortbow: { name: 'Short Bow', cost: 60, dmg: [3, 6], draw: 0.45, speed: 15, ammo: 'arrow', note: 'cheap and light', model: { type: 'bow', len: 0.36 } },
    hunting:  { name: 'Hunting Bow', cost: 120, dmg: [5, 8], draw: 0.55, speed: 17, ammo: 'arrow', note: 'a steady all-rounder', model: { type: 'bow', len: 0.44, col: '#8a5a30' } },
    recurve:  { name: 'Recurve Bow', cost: 200, dmg: [7, 10], draw: 0.55, speed: 19, ammo: 'arrow', note: 'powerful for its size', model: { type: 'bow', len: 0.4, recurve: 1, col: '#3a2a20' } },
    longbow:  { name: 'Longbow', cost: 300, dmg: [10, 15], draw: 0.95, speed: 22, ammo: 'arrow', note: 'hits very hard', model: { type: 'bow', len: 0.62, col: '#a07848' } },
    xbow:     { name: 'Light Crossbow', cost: 220, dmg: [9, 13], draw: 1.15, speed: 24, ammo: 'bolt', note: 'fires the instant you click', model: { type: 'xbow' } },
    heavyx:   { name: 'Heavy Crossbow', cost: 420, dmg: [15, 22], draw: 1.9, speed: 26, ammo: 'bolt', note: 'brutal, slow to wind', model: { type: 'xbow', heavy: 1 } },
  };
  const AMMO = {
    iron:      { name: 'Iron Arrows', short: 'Iron', for: 'arrow', cost: 8, pack: 15, dmg: 0, head: '#9aa2ac' },
    broad:     { name: 'Broadhead Arrows', short: 'Broadhead', for: 'arrow', cost: 20, pack: 15, dmg: 3, note: '+3 damage', head: '#c4ccd6' },
    bodkin:    { name: 'Bodkin Arrows', short: 'Bodkin', for: 'arrow', cost: 30, pack: 15, dmg: 1, pierce: true, note: 'go through every foe in a line', head: '#5a6068' },
    fire:      { name: 'Fire Arrows', short: 'Fire', for: 'arrow', cost: 40, pack: 10, dmg: 2, burn: true, note: 'set foes alight', head: '#ff8a30', kind: 'fire' },
    frost:     { name: 'Frost Arrows', short: 'Frost', for: 'arrow', cost: 40, pack: 10, dmg: 2, chill: true, note: 'slow foes down', head: '#9ae0ff', kind: 'ice' },
    ironbolt:  { name: 'Iron Bolts', short: 'Iron', for: 'bolt', cost: 10, pack: 12, dmg: 0, head: '#9aa2ac' },
    steelbolt: { name: 'Steel Bolts', short: 'Steel', for: 'bolt', cost: 26, pack: 12, dmg: 4, pierce: true, note: '+4 damage, pierce', head: '#d4dce6' },
    firebolt:  { name: 'Fire Bolts', short: 'Fire', for: 'bolt', cost: 45, pack: 8, dmg: 3, burn: true, note: 'set foes alight', head: '#ff8a30', kind: 'fire' },
  };
  // block = share of every blow the raised shield stops
  const SHIELDS = {
    buckler: { name: 'Buckler', cost: 30, block: 0.15, note: 'small steel disc', model: { shape: 'round', r: 0.15, metal: 1 } },
    round:   { name: 'Round Shield', cost: 50, block: 0.2, note: 'cheap planks and iron', model: { shape: 'round', r: 0.27, cols: ['#2a5a9a', '#d9c690'] } },
    heater:  { name: 'Heater Shield', cost: 0, block: 0.25, model: { shape: 'heater' } },
    kite:    { name: 'Kite Shield', cost: 160, block: 0.34, note: 'long, covers the legs', model: { shape: 'kite', cols: ['#2a6a3a', '#e6d6a2'] } },
    targe:   { name: 'Spiked Targe', cost: 190, block: 0.28, thorns: 3, note: 'hurts whoever strikes it', model: { shape: 'round', r: 0.23, cols: ['#3a2a20', '#5a3e24'], spike: 1 } },
    tower:   { name: 'Tower Shield', cost: 300, block: 0.45, slow: 0.15, note: 'a wall of oak, slows you', model: { shape: 'tower', cols: ['#6a2a2a', '#c4a868'] } },
  };
  const HONE_COST = [30, 70, 140, 250, 400];

  const P = () => Game.player;
  function ensure() {
    const p = P();
    if (!p.owned) p.owned = ['arming', 'heater'];
    if (!p.melee) p.melee = 'arming';
    if (p.shield === undefined) p.shield = 'heater';
    if (!p.ammo) p.ammo = {};
    if (!p.hand) p.hand = 'melee';
    if (p.hand === 'ranged' && !p.ranged) p.hand = 'melee';
  }
  const owns = id => P().owned.includes(id);
  const melee = () => MELEE[P().melee] || MELEE.arming;
  const ranged = () => P().ranged ? RANGED[P().ranged] : null;
  const shield = () => P().shield ? SHIELDS[P().shield] : null;
  const ammoFor = r => Object.keys(AMMO).filter(k => AMMO[k].for === r.ammo);
  function ammoSel() {   // the ammo type in use for the current bow, falling back to any you have
    const r = ranged(); if (!r) return null;
    const p = P(), list = ammoFor(r);
    if (!list.includes(p.ammoSel) || !(p.ammo[p.ammoSel] > 0)) { const k = list.find(k => p.ammo[k] > 0); if (k) p.ammoSel = k; else if (!list.includes(p.ammoSel)) p.ammoSel = list[0]; }
    return p.ammoSel;
  }
  function cycleAmmo() {
    const r = ranged(); if (!r) return null;
    const p = P(), list = ammoFor(r).filter(k => p.ammo[k] > 0);
    if (!list.length) return null;
    p.ammoSel = list[(list.indexOf(p.ammoSel) + 1) % list.length];
    return p.ammoSel;
  }
  const bothHands = () => (P().hand === 'ranged' && ranged()) || (P().hand === 'melee' && melee().two);
  const hone = () => P().weapon || 0;
  const speedWord = s => s <= 0.7 ? 'very fast' : s < 0.95 ? 'fast' : s <= 1.1 ? 'normal' : s <= 1.4 ? 'slow' : 'very slow';
  const reachWord = r => r < 1.2 ? 'short' : r < 1.5 ? 'normal' : r < 1.9 ? 'long' : 'very long';
  function describe(id) {
    if (MELEE[id]) { const w = MELEE[id]; return `${w.dmg[0]}–${w.dmg[1]} dmg · ${speedWord(w.speed)} · ${reachWord(w.reach)} reach${w.two ? ' · two-handed' : ''}`; }
    if (RANGED[id]) { const w = RANGED[id]; return `${w.dmg[0]}–${w.dmg[1]} dmg · ${w.ammo === 'bolt' ? 'reload' : 'draw'} ${w.draw}s · uses ${w.ammo}s`; }
    if (SHIELDS[id]) { const s = SHIELDS[id]; return `blocks ${Math.round(s.block * 100)}%${s.thorns ? ` · ${s.thorns} thorn damage` : ''}${s.slow ? ' · slows you' : ''}`; }
    if (AMMO[id]) { const a = AMMO[id]; return `${a.pack} for ${a.cost} gold${a.note ? ' · ' + a.note : ''}`; }
    return '';
  }
  return { MELEE, RANGED, AMMO, SHIELDS, HONE_COST, ensure, owns, melee, ranged, shield, ammoSel, cycleAmmo, ammoFor, bothHands, hone, describe };
})();
