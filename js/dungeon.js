'use strict';
// First-person dungeon: grid raycaster with billboard sprites, rendered at low res and scaled up.
const Dungeon = (() => {
  const H = 270, FOV = 0.66, TEXN = 64;
  let W = 480, buf, bctx, img, px, zbuf, dbuf;

  function resize(aspect) {
    W = Math.max(320, Math.min(640, Math.round(H * aspect)));
    buf = makeCanvas(W, H); bctx = buf.getContext('2d');
    img = bctx.createImageData(W, H); px = new Uint32Array(img.data.buffer);
    zbuf = new Float32Array(W); dbuf = new Float32Array(W * H);
    angOff = new Float32Array(W);
    for (let x = 0; x < W; x++) angOff[x] = Math.atan((2 * x / W - 1) * FOV);
  }

  const EXIT = 2, ENTRANCE = 3;
  // Town mode: daylight, two-storey walls (upper + lower texture), townsfolk instead of monsters.
  const TT = Art.town;
  const TOWN_UP = [null, TT.plainUp, TT.winUp, TT.townStone, TT.gateUp, TT.signs.smith, TT.signs.alchemist, TT.signs.armour, TT.signs.inn, TT.winUp];
  const TOWN_LO = [null, TT.plainLo, TT.winLo, TT.townStone, TT.gateLo, TT.doorLo, TT.doorLo, TT.doorLo, TT.doorLo, TT.doorLo];
  const GATE = 4, HR = 196, HG = 214, HB = 228;   // haze colour for distance in daylight
  let mode = 'dungeon', things = [], lookThing = null, angOff = new Float32Array(1);
  const NOFRAME = { w: 20, h: 40, data: new Uint32Array(800) };   // invisible stand-in so solid props can still be looked at

  const DEFS = {
    slug:     { name: 'Mire Slug',    hp: 9,  dmg: [2, 4], speed: 1.15, reach: 0.95, windup: 0.6,  strike: 0.3, recover: 0.55, h: 0.42, stagger: 1.0, gold: [1, 4] },
    skeleton: { name: 'Bone Rattler', hp: 15, dmg: [3, 6], speed: 1.55, reach: 1.05, windup: 0.5,  strike: 0.3, recover: 0.65, h: 0.68, stagger: 0.4, gold: [3, 8] },
    rat:      { name: 'Gnawer',       hp: 5,  dmg: [1, 3], speed: 2.1,  reach: 0.85, windup: 0.35, strike: 0.25, recover: 0.5, h: 0.5,  stagger: 1.0, gold: [1, 3] },
    bat:      { name: 'Gloom Bat',    hp: 4,  dmg: [1, 3], speed: 2.4,  reach: 0.9,  windup: 0.3,  strike: 0.25, recover: 0.7, h: 0.45, stagger: 1.0, gold: [1, 3], fly: 0.42 },
    husk:     { name: 'Drowned Husk', hp: 18, dmg: [4, 7], speed: 0.95, reach: 1.05, windup: 0.85, strike: 0.35, recover: 0.8, h: 0.84, stagger: 0.25, gold: [4, 9] },
    shambler: { name: 'Spore Shambler', hp: 14, dmg: [3, 6], speed: 1.1, reach: 1.0, windup: 0.7,  strike: 0.35, recover: 0.7, h: 0.8,  stagger: 0.5, gold: [3, 8] },
    imp:      { name: 'Cinder Imp',   hp: 8,  dmg: [2, 4], speed: 1.8,  reach: 0.9,  windup: 0.45, strike: 0.3,  recover: 0.6, h: 0.6,  stagger: 0.8, gold: [3, 7], ranged: { min: 2.2, max: 7, cool: 2.8, n: 1, dmg: [2, 4], kind: 'fire' } },
    wraith:   { name: 'Frost Wraith', hp: 13, dmg: [4, 7], speed: 1.6,  reach: 1.05, windup: 0.5,  strike: 0.3,  recover: 0.6, h: 0.88, stagger: 0.5, gold: [4, 9], fly: 0.12 },
  };
  // Every 5 levels the dungeon changes biome (and loops round after 25, tougher each time).
  // Level 5, 15, 25... has a mini boss guarding the stairs; level 10, 20, 30... is a boss arena.
  const BIOMES = [
    { key: 'crypt', name: 'Moss Halls', tint: [1, 0.92, 0.8], roster: { slug: 3, skeleton: 3, rat: 2 },
      mini: { base: 'slug', name: 'The Grubmother', art: 'slug_m', scale: 1.8, hp: 6 },
      boss: { base: 'skeleton', name: 'The Bone King', art: 'skeleton_b', scale: 1.7, hp: 9, summon: { type: 'skeleton', n: 2 } } },
    { key: 'cistern', name: 'Drowned Cistern', tint: [0.8, 0.92, 1], roster: { rat: 3, husk: 2, bat: 2, slug: 1 },
      mini: { base: 'rat', name: 'The Rat Mother', art: 'rat_m', scale: 2.2, hp: 9, summon: { type: 'rat', n: 3 } },
      boss: { base: 'husk', name: 'The Drowned King', art: 'husk_b', scale: 1.7, hp: 8, summon: { type: 'husk', n: 2 } } },
    { key: 'fungal', name: 'Fungal Hollows', tint: [0.86, 0.84, 1], roster: { shambler: 3, bat: 2, slug: 2, rat: 1 },
      mini: { base: 'shambler', name: 'The Rotcap', art: 'shambler_m', scale: 1.7, hp: 6 },
      boss: { base: 'shambler', name: 'The Mycelord', art: 'shambler_b', scale: 2, hp: 9, summon: { type: 'shambler', n: 2 } } },
    { key: 'cinder', name: 'Cinder Deeps', tint: [1, 0.76, 0.6], roster: { imp: 3, skeleton: 2, husk: 1, bat: 1 },
      mini: { base: 'skeleton', name: 'Ashbone Champion', art: 'skeleton_m', scale: 1.6, hp: 6 },
      boss: { base: 'imp', name: 'The Cinder Tyrant', art: 'imp_b', scale: 2.2, hp: 12, ranged: { min: 1.8, max: 9, cool: 2.2, n: 3, dmg: [3, 5], kind: 'fire' } } },
    { key: 'frost', name: 'Frost Vaults', tint: [0.8, 0.9, 1], roster: { wraith: 3, skeleton: 2, bat: 2 },
      mini: { base: 'wraith', name: 'The Pale Widow', art: 'wraith_m', scale: 1.6, hp: 6 },
      boss: { base: 'wraith', name: 'The Frost Queen', art: 'wraith_b', scale: 1.9, hp: 10, summon: { type: 'wraith', n: 2 }, ranged: { min: 1.8, max: 9, cool: 2.6, n: 3, dmg: [3, 5], kind: 'ice' } } },
  ];
  const biomeOf = n => BIOMES[((n - 1) / 5 | 0) % BIOMES.length];
  const isBossLevel = n => n % 10 === 0, isMiniLevel = n => n % 10 === 5, isWayLevel = n => n > 1 && n % 5 === 1;
  let biome = BIOMES[0], WT = [null], TINT = BIOMES[0].tint, bossRef = null, bolts = [];
  function setBiome(n) {
    biome = biomeOf(n); TINT = biome.tint; FOGK = isBossLevel(n) ? 0.085 : 0.125;
    const t = Art.biomes[biome.key];
    WT = [null, t.wall, t.exit, t.entrance, t.accent]; WT.floor = t.floor; WT.ceil = t.ceil;
  }
  function cardFor(n) {
    const b = biomeOf(n);
    if (isBossLevel(n)) return { title: 'LEVEL ' + n + ' — BOSS', sub: b.boss.name + ' waits in the ' + b.name };
    if (isMiniLevel(n)) return { title: 'LABYRINTH · LEVEL ' + n, sub: b.name + ' · something large guards the stairs' };
    return { title: 'LABYRINTH · LEVEL ' + n, sub: (n % 5 === 1 && n > 1 ? 'You enter the ' + b.name + ' · a waystone hums nearby' : b.name) };
  }

  let map, MW = 0, MH = 0, explored, rooms, level = 1, rng;
  let enemies = [], props = [], pickups = [], floaters = [];
  let flow = null, flowTile = -1;
  const P = { x: 2, y: 2, z: 0, ez: 0.5, a: 0, bob: 0, moving: false, hurt: 0, shake: 0, stepT: 0 };
  const SW_DUR = 0.6, SW_HIT = 0.255;   // hit lands as the blade crosses the centre
  const sw = { t: -1, dir: 1, queued: false, dur: 0.6 };
  const rb = { phase: 'idle', t: 0, loaded: true, nag: 0 };   // bow / crossbow state
  let time = 0, horizon = H / 2, lookType = 0, lookDist = 99;

  // ---------- Generation ----------
  // Every tile has a floor plane and a ceiling plane (height at the tile centre + slope in x and y), so the
  // dungeon can have stairs, ramps, sunken pits, raised daises and tall pillared halls - not just flat halls.
  const STEP = 0.25, CLIMB = 0.3, HEAD = 0.8;   // stair rise; tallest step you can climb; headroom needed
  let FB, FSX, FSY, CB, CSX, CSY, reach, genTries = 0, genWhy = '', exitR = null;
  function allocHeights(ceil) {
    const n = MW * MH;
    FB = new Float32Array(n); FSX = new Float32Array(n); FSY = new Float32Array(n);
    CB = new Float32Array(n).fill(ceil); CSX = new Float32Array(n); CSY = new Float32Array(n);
  }
  const tileOf = (x, y) => clamp(y | 0, 0, MH - 1) * MW + clamp(x | 0, 0, MW - 1);
  const floorI = (i, x, y) => FB[i] + FSX[i] * (x - (i % MW) - 0.5) + FSY[i] * (y - ((i / MW) | 0) - 0.5);
  const ceilI = (i, x, y) => CB[i] + CSX[i] * (x - (i % MW) - 0.5) + CSY[i] * (y - ((i / MW) | 0) - 0.5);
  const floorAt = (x, y) => floorI(tileOf(x, y), x, y);
  const ceilAt = (x, y) => ceilI(tileOf(x, y), x, y);
  // can something walk from tile a into its neighbour b (dx,dy = direction)?
  function canStep(a, b, dx, dy) {
    if (map[b] !== 0) return false;
    const ex = (a % MW) + 0.5 + dx * 0.5, ey = ((a / MW) | 0) + 0.5 + dy * 0.5;
    const za = floorI(a, ex, ey), zb = floorI(b, ex, ey);
    if (zb - za > CLIMB) return false;
    return Math.min(ceilI(a, ex, ey), ceilI(b, ex, ey)) - Math.max(za, zb) >= HEAD;
  }

  function generate(lvl) {
    level = lvl;
    rng = mulberry32((Math.random() * 1e9) | 0);
    setBiome(lvl);
    let ok = false;
    for (let k = 0; k < 60 && !ok; k++) { ok = build(lvl); genTries = k + 1; }

    enemies = []; props = []; pickups = []; floaters = []; bolts = []; bossRef = null;
    const others = rooms.slice(1);
    const count = isBossLevel(lvl) ? 0 : 4 + Math.min(lvl, 12) * 2;
    const roster = Object.entries(biome.roster), wsum = roster.reduce((a, r) => a + r[1], 0);
    const pick = () => { let k = rng() * wsum; for (const [t, w] of roster) if ((k -= w) < 0) return t; return roster[0][0]; };
    for (let i = 0, tries = 0; i < count && tries < 400; tries++) {
      const r = others[randInt(rng, 0, others.length - 1)];
      const x = r.x + 0.5 + rng() * (r.w - 1), y = r.y + 0.5 + rng() * (r.h - 1), ti = tileOf(x, y);
      if (map[ti] !== 0 || !reach[ti] || solidAt(x, y, 0.26)) continue;
      if (Math.hypot(x - P.x, y - P.y) < 7) continue;
      if (enemies.some(e => Math.hypot(e.x - x, e.y - y) < 1)) continue;
      const type = pick(), PACK = { slug: [3, 5], shambler: [2, 4], rat: [3, 4] }[type];
      if (PACK && rng() < 0.55) {
        const want = randInt(rng, PACK[0], PACK[1]), mem = [], pid = enemies.length + 1;
        for (let k = 0; k < want * 6 && mem.length < want; k++) {
          const a = rng() * Math.PI * 2, rr = mem.length ? 0.7 + rng() * 1.2 : 0, ex = x + Math.cos(a) * rr, ey = y + Math.sin(a) * rr, ei = tileOf(ex, ey);
          if (map[ei] !== 0 || !reach[ei] || solidAt(ex, ey, 0.26) || mem.some(e => Math.hypot(e.x - ex, e.y - ey) < 0.75)) continue;
          mem.push(makeEnemy(type, ex, ey, rollSize()));
        }
        mem.forEach((e, k) => { e.pack = pid; e.packI = k; e.packN = mem.length; });
        enemies.push(...mem); i += mem.length;
        continue;
      }
      enemies.push(makeEnemy(type, x, y, rollSize()));
      i++;
    }
    for (const r of rooms) {
      if (r.w < 4 || r.h < 4) continue;
      if (r.kind === 'arena') {
        for (const [fx, fy] of [[0.6, 0.6], [r.w - 0.6, 0.6], [0.6, r.h - 0.6], [r.w - 0.6, r.h - 0.6], [0.6, r.h / 2], [r.w - 0.6, r.h / 2]]) addProp('brazier', r.x + fx, r.y + fy, rng() * 6);
        continue;
      }
      for (let k = 0; k < (r.kind === 'room' ? 1 : 3); k++) {
        const cx = rng() < 0.5 ? r.x + 0.6 : r.x + r.w - 0.6, cy = rng() < 0.5 ? r.y + 0.6 : r.y + r.h - 0.6;
        if (map[tileOf(cx, cy)] === 0 && !props.some(p => Math.hypot(p.x - cx, p.y - cy) < 1)) addProp('brazier', cx, cy, rng() * 6);
      }
    }
    if (isBossLevel(lvl) || isMiniLevel(lvl)) {
      const spec = isBossLevel(lvl) ? biome.boss : biome.mini, r = exitR;
      let bx = r.x + r.w / 2, by = r.y + r.h / 2;
      for (let k = 0; k < 60 && (map[tileOf(bx, by)] !== 0 || solidAt(bx, by, 0.45)); k++) { bx = r.x + 1 + rng() * (r.w - 2); by = r.y + 1 + rng() * (r.h - 2); }
      bossRef = makeBoss(spec, bx, by, isBossLevel(lvl));
      enemies.push(bossRef);
    }
    // every floor just past a guardian is a safe landing with a waystone: home and back again
    if (isWayLevel(lvl)) {
      const r = rooms[0];
      let wx = P.x + Math.cos(P.a) * 1.6, wy = P.y + Math.sin(P.a) * 1.6;
      for (let k = 0; k < 80 && (map[tileOf(wx, wy)] !== 0 || solidAt(wx, wy, 0.35) || Math.hypot(wx - P.x, wy - P.y) < 1.2); k++) { wx = r.x + 0.8 + rng() * (r.w - 1.6); wy = r.y + 0.8 + rng() * (r.h - 1.6); }
      const wt = Art.wayTex(biome.key);
      things.push({ kind: 'waystone', x: wx, y: wy, z0: floorAt(wx, wy), h: 1.1, r: 0.32, solid: 0.36, name: 'Waystone', prompt: 'Touch the waystone', dot: '#7ad8ff',
        frame: () => NOFRAME, use: () => Town.waystone('deep'),
        boxes: [   // plinth, step, rune-carved shaft, and a stepped cap
          { h: 0.36, z0: 0, z1: 0.1, side: wt.plinth, top: wt.stone },
          { h: 0.28, z0: 0.1, z1: 0.17, side: wt.plinth, top: wt.stone },
          { h: 0.17, z0: 0.17, z1: 0.98, side: wt.shaft, top: wt.stone },
          { h: 0.13, z0: 0.98, z1: 1.05, side: wt.stone, top: wt.stone },
          { h: 0.07, z0: 1.05, z1: 1.11, side: wt.stone, top: wt.stone }] });
      enemies = enemies.filter(e => e.boss || Math.hypot(e.x - P.x, e.y - P.y) > 9);
    }
    decorate();
    flowTile = -1;
  }

  // ---------- Furnishing: 3D props (models.js) along the walls, scattered on floors and cobwebs in corners ----------
  const DECOR = {
    // the crypt is a burial place: coffins, funeral urns and candles, a reliquary chest, no stores of food
    crypt:   { wall: { sarcophagus: 3, urn: 6, candles: 4, rubble: 1, bones: 1 }, floor: { bones: 4, rubble: 1, candles: 1 }, store: { urn: 5, candles: 2 }, heap: { sarcophagus: 1 }, web: 0.55 },
    // the cistern: a flooded store-house, barrels and crates washed in, weed hanging off them
    cistern: { wall: { barrel: 4, crate: 4, kelp: 3, sack: 1, rubble: 1 }, floor: { bones: 1, kelp: 3, rubble: 1 }, store: { barrel: 3, crate: 3 }, web: 0.3 },
    // the fungal hollows: foragers' sacks and a few crates, all of it overgrown
    fungal:  { wall: { mushrooms: 6, sack: 4, crate: 1, rubble: 2, bones: 1 }, floor: { mushrooms: 3, bones: 2, rubble: 1 }, store: { sack: 4, crate: 1 }, web: 0.15 },
    // the cinder deeps: a forge-works, iron-bound crates and barrels, cages, scorched by the heat
    cinder:  { wall: { embers: 3, cage: 2, crate: 3, barrel: 2, rubble: 1 }, floor: { bones: 3, embers: 1, rubble: 1 }, store: { crate: 3, barrel: 2 }, web: 0 },
    // the frost vaults: sealed vaults of urns and coffins, a few supply crates, all rimed with ice
    frost:   { wall: { crystals: 4, urn: 4, sarcophagus: 2, crate: 1, rubble: 1, bones: 1 }, floor: { bones: 2, crystals: 1, rubble: 1 }, store: { urn: 3, crate: 2 }, heap: { sarcophagus: 1, urn: 1 }, web: 0.25 },
  };
  // things you can search: how long the lid takes, the prompt, the chance it is empty and how rich it is
  const LOOT = {
    sack:        { dur: 0.55, say: 'Search the sack', empty: 0.3, gold: 0.8 },
    urn:         { dur: 0.6, say: 'Unstop the urn', empty: 0.3, gold: 1 },
    barrel:      { dur: 0.65, say: 'Open the barrel', empty: 0.35, gold: 0.7 },
    crate:       { dur: 0.75, say: 'Pry open the crate', empty: 0.3, gold: 1 },
    sarcophagus: { dur: 1.3, say: 'Push the coffin lid', empty: 0.15, gold: 2.5 },
    chest:       { dur: 0.9, say: 'Open the chest', empty: 0, gold: 5 },
    locker:      { dur: 0.7, say: 'Open the footlocker', empty: 0.3, gold: 1.1 },
    quiver:      { dur: 0.5, say: 'Take the arrows', empty: 0.15, gold: 0.2 },
    coins:       { dur: 0.7, say: 'Gather the coins', empty: 0, gold: 3 },
    altar:       { dur: 0.6, say: 'Take the offering', empty: 0, gold: 2.2 },
  };
  // how each depth weathers what lies in it (models.js dress()) and tints its wood and clay
  const DRESS = { cistern: 'kelp', fungal: 'sprout', cinder: 'soot', frost: 'rime' };
  const WOOD_TINT = { crypt: [0.85, 0.8, 0.75], cistern: [0.72, 0.84, 0.82], fungal: [0.9, 0.82, 0.88], cinder: [0.62, 0.52, 0.48], frost: [0.84, 0.94, 1.12] };
  // what turns up in them, by depth: a share of gold, potions and ammunition, and which arrows / bolts
  const BIOME_LOOT = {
    crypt:   { gold: 1.3, potion: 0.8, ammo: 0.7, arrow: 'broad', bolt: 'steelbolt' },   // grave goods and old soldiers' kit
    cistern: { gold: 0.8, potion: 1, ammo: 2, arrow: 'iron', bolt: 'ironbolt' },        // a guard store washed down
    fungal:  { gold: 0.7, potion: 2.5, ammo: 0.8, arrow: 'iron', bolt: 'ironbolt' },    // foragers' tonics
    cinder:  { gold: 1, potion: 1, ammo: 1.3, arrow: 'fire', bolt: 'firebolt' },        // the forge's own stock
    frost:   { gold: 1.2, potion: 1, ammo: 1.2, arrow: 'frost', bolt: 'steelbolt' },
  };
  const SOLID = { chest: 0.21, barrel: 0.17, crate: 0.19, sack: 0.15, urn: 0.12, cage: 0.27, mushrooms: 0.12, embers: 0.12, crystals: 0.11, brazier: 0.17 };
  const STONE_TINT = { crypt: [1, 0.95, 0.86], cistern: [0.82, 0.94, 1], fungal: [0.95, 0.82, 1], cinder: [0.72, 0.62, 0.6], frost: [0.9, 1, 1.15] };
  const STONY = { sarcophagus: 1, rubble: 1, altar: 1, hearth: 1 };
  const CLUSTER = { barrel: 1, crate: 1, sack: 1, urn: 1 };
  function weighted(tab) { const e = Object.entries(tab), sum = e.reduce((a, r) => a + r[1], 0); let k = rng() * sum; for (const [t, w] of e) if ((k -= w) < 0) return t; return e[0][0]; }
  function addProp(kind, x, y, face, extra) {
    const p = Object.assign({ kind, x, y, face, seed: rng(), z: floorAt(x, y), cache: {}, col: SOLID[kind] ? [[0, 0, SOLID[kind]]] : null, rt: curRT }, extra);
    if (STONY[kind]) p.tint = STONE_TINT[biome.key];
    if (WOODY[kind]) p.tint = WOOD_TINT[biome.key];
    if (DRESSABLE[kind] && rng() < DRESSABLE[kind]) p.dress = DRESS[biome.key] || null;
    if (LOOT[kind]) { p.loot = LOOT[kind]; p.open = 0; }
    props.push(p); return p;
  }
  // ---------- Room types ----------
  // Every room is given a use, drawn from what each depth would plausibly hold. Sources: the Dungeon Master's Guide
  // chamber-purpose tables (armoury, barracks, chapel, guardroom, cells, treasure vault) and the rooms of a real
  // castle (great hall, kitchen, buttery and cellar, larder, solar library, chapel). It sets the furniture, what lies in
  // the containers, and the name you see on walking in.
  const RT = {
    plain:    { },
    tomb:     { name: 'Burial Vault' },
    ossuary:  { name: 'Ossuary', wall: { shelf: 5, bones: 3, urn: 2, candles: 2 }, v: { shelf: { fill: 'skulls' } }, floor: { bones: 5, candles: 1 }, store: { urn: 2, candles: 1 }, centre: ['bones', 'candles', 'bones'], loot: { gold: 1.2 } },
    chapel:   { name: 'Chapel', min: 5, wall: { banner: 2, candles: 3, urn: 2 }, floor: { candles: 1 }, centre: 'pews', loot: { gold: 1.5, potion: 1.4 } },
    library:  { name: 'Library', wall: { shelf: 7, candles: 1, chest: 0.3 }, v: { shelf: { fill: 'books' }, table: { set: 'study', dark: 1 }, bench: { dark: 1 } }, floor: { candles: 0.5 }, centre: 'tables', tables: 2, loot: { gold: 1.2, potion: 1.3 } },
    armory:   { name: 'Armoury', wall: { rack: 5, armorstand: 3, quiver: 2, crate: 1, locker: 1, banner: 1 }, store: { quiver: 2, crate: 2 }, centre: ['armorstand', 'quiver'], loot: { ammo: 3, gold: 0.8 } },
    barracks: { name: 'Barracks', wall: { bed: 6, locker: 3, rack: 1, banner: 1, straw: 1 }, v: { table: { set: 'guard' } }, floor: { straw: 1 }, centre: 'tables', tables: 1, loot: { ammo: 1.6, gold: 1 } },
    kitchen:  { name: 'Kitchen', once: ['hearth'], wall: { shelf: 2, barrel: 3, sack: 3, crate: 1 }, v: { shelf: { fill: 'jars' }, hearth: { pot: 1 }, table: { set: 'kitchen' } }, store: { sack: 2, barrel: 2 }, centre: ['table', 'cauldron'], loot: { potion: 2.2, gold: 0.5 } },
    larder:   { name: 'Storeroom', wall: { shelf: 3, barrel: 4, crate: 4, sack: 4 }, v: { shelf: { fill: 'jars' } }, store: { barrel: 3, crate: 3, sack: 3 }, centre: 'heap', loot: { potion: 1.4, gold: 0.7 } },
    cellar:   { name: 'Wine Cellar', wall: { shelf: 3, barrel: 6 }, v: { shelf: { fill: 'bottles' } }, store: { barrel: 4 }, centre: 'heap', loot: { gold: 1, potion: 1.6 } },
    dining:   { name: 'Dining Hall', min: 6, wall: { banner: 3, shelf: 1, barrel: 1, candles: 1 }, v: { shelf: { fill: 'jars' }, table: { set: 'dine', cloth: 1 } }, centre: 'tables', tables: 8, loot: { gold: 1.1 } },
    treasury: { name: 'Treasury', wall: { chest: 2, coins: 3, urn: 2, armorstand: 1 }, store: { coins: 2, urn: 1 }, centre: ['coins', 'chest', 'coins', 'coins'], loot: { gold: 2.2 } },
    prison:   { name: 'Cells', wall: { chains: 5, cage: 2, straw: 2, bones: 2 }, floor: { bones: 3, straw: 1 }, store: { bones: 1 }, loot: { gold: 0.5 } },
    forge:    { name: 'Forge', once: ['hearth'], wall: { rack: 3, crate: 2, barrel: 2, quiver: 1, embers: 1 }, v: { hearth: { forge: 1 } }, store: { crate: 2, barrel: 1 }, centre: ['anvil', 'barrel', 'embers'], loot: { ammo: 2.2 } },
    lab:      { name: "Alchemist's Workshop", wall: { shelf: 4, sack: 2, urn: 1, candles: 1 }, v: { shelf: { fill: 'jars' }, cauldron: { brew: 1 }, table: { set: 'alch', dark: 1 } }, store: { sack: 2, urn: 1 }, centre: ['cauldron', 'table'], loot: { potion: 3, gold: 0.8 } },
  };
  const ROOM_MIX = {
    crypt:   { room: { tomb: 3, ossuary: 3, library: 2, chapel: 1.5, armory: 1, prison: 1, treasury: 0.6 }, hall: { chapel: 3, dining: 1, tomb: 1, library: 1 }, pit: { ossuary: 2, tomb: 1 } },
    cistern: { room: { larder: 3, cellar: 2, barracks: 2, armory: 2, prison: 2, kitchen: 1.5, plain: 1.5, treasury: 0.5 }, hall: { dining: 2, barracks: 1, larder: 2 }, pit: { prison: 1, plain: 2 } },
    fungal:  { room: { lab: 3, larder: 3, kitchen: 2, barracks: 1, library: 1, prison: 1, plain: 2, treasury: 0.4 }, hall: { dining: 1, lab: 1, larder: 2 }, pit: { plain: 2, lab: 1 } },
    cinder:  { room: { forge: 4, armory: 3, barracks: 2, prison: 2, kitchen: 1, larder: 1, treasury: 0.5 }, hall: { forge: 2, armory: 1, dining: 1, barracks: 1 }, pit: { prison: 1, forge: 1 } },
    frost:   { room: { tomb: 3, library: 2, larder: 2, chapel: 1, armory: 1, cellar: 1, treasury: 0.8 }, hall: { chapel: 2, tomb: 1, dining: 1, library: 1 }, pit: { tomb: 2 } },
  };
  // each depth leaves its mark in every room, and the crypt keeps no stores of food
  const FLAVOUR = { fungal: { mushrooms: 1 }, frost: { crystals: 1 }, cinder: { embers: 0.6 }, cistern: { kelp: 1 }, crypt: { candles: 0.6 } };
  const BAN = { crypt: { barrel: 1, crate: 1, sack: 1 } };
  // how a piece sits against a wall: how far toward the wall from the tile centre, its collision circles (model
  // space: x along the wall, y out into the room) and how much room it wants
  const WF = {
    shelf: { off: 0.39, col: [[-0.17, 0, 0.12], [0.17, 0, 0.12]], r: 0.6 }, rack: { off: 0.37, col: [[-0.15, 0, 0.1], [0.15, 0, 0.1]], r: 0.55 },
    armorstand: { off: 0.28, col: [[0, 0, 0.12]], r: 0.5 }, bed: { off: 0.12, col: [[0, -0.18, 0.16], [0, 0.14, 0.16]], r: 0.6 },
    locker: { off: 0.3, col: [[0, 0, 0.16]], r: 0.45 }, hearth: { off: 0.34, col: [[-0.22, 0, 0.16], [0, 0, 0.16], [0.22, 0, 0.16]], r: 0.8 },
    chains: { off: 0.47, r: 0.45 }, banner: { off: 0.47, r: 0.4 }, straw: { off: 0.2, r: 0.5 },
    quiver: { off: 0.27, col: [[0, 0, 0.12]], r: 0.4 }, coins: { off: 0.26, col: [[0, 0, 0.12]], r: 0.4 }, chest: { off: 0.25, col: [[0, 0, 0.21]], r: 0.6 },
  };
  const TALL = { shelf: 1, hearth: 1, rack: 1, chains: 1, banner: 1 };
  const WOODY = { crate: 1, barrel: 1, chest: 1, sack: 1, locker: 1, quiver: 1, table: 1, bench: 1, bed: 1, shelf: 1 };
  const DRESSABLE = { crate: 1, barrel: 1, chest: 1, sack: 1, urn: 1, sarcophagus: 1, locker: 1, quiver: 1, table: 0.4, bed: 0.5, shelf: 0.5 };
  let curRT = null;
  function decorate() {
    const D = DECOR[biome.key], inRoom = new Uint8Array(MW * MH), ban = BAN[biome.key] || {}, flav = FLAVOUR[biome.key] || {};
    const wallT = i => map[i] === 1 || map[i] === 4, door = i => map[i] === EXIT || map[i] === ENTRANCE;
    const busy = (x, y, r) => props.some(p => Math.hypot(p.x - x, p.y - y) < r) || things.some(t => Math.hypot(t.x - x, t.y - y) < r + 0.5)
      || enemies.some(e => Math.hypot(e.x - x, e.y - y) < 0.6) || Math.hypot(P.x - x, P.y - y) < 1.4;
    const flat = i => map[i] === 0 && !FSX[i] && !FSY[i];
    const fit = tab => { const o = {}; for (const k in tab) if (!ban[k]) o[k] = tab[k]; return o; };
    // place a piece; col is in model space (x across, y forward) and turned to the world here
    const place = (kind, x, y, face, v, col, extra) => {
      const fx = Math.cos(face), fy = Math.sin(face);
      return addProp(kind, x, y, face, Object.assign({ v: v || null, col: col ? col.map(([mx, my, cr]) => [fy * mx + fx * my, -fx * mx + fy * my, cr]) : (SOLID[kind] ? [[0, 0, SOLID[kind]]] : null) }, extra));
    };
    const vOf = (T, kind) => kind === 'bed' ? { bunk: rng() < 0.45 } : (T.v && T.v[kind]) || null;
    // a treasure chest or two, in rooms well away from the way in
    const far = rooms.filter(r => r.kind !== 'arena' && Math.hypot(r.cx - P.x, r.cy - P.y) > 7);
    for (let i = far.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; [far[i], far[j]] = [far[j], far[i]]; }
    const chestRooms = new Set(far.slice(0, 1 + (rng() < 0.5 ? 1 : 0) + (level % 5 === 0 ? 1 : 0)));
    // what each room is for
    const base = ROOM_MIX[biome.key] || ROOM_MIX.crypt, mix = {}; let vaults = 0;
    for (const k in base) mix[k] = Object.assign({}, base[k]);
    for (const r of rooms) {
      r.type = null; r.seen = false;
      if (r.kind === 'arena') continue;
      const home = P.x >= r.x - 1 && P.x < r.x + r.w + 1 && P.y >= r.y - 1 && P.y < r.y + r.h + 1;
      for (let k = 0; k < 8 && !r.type; k++) {
        const t = weighted(mix[r.kind] || mix.room), T = RT[t];
        if (t === 'treasury' && (home || vaults || !far.includes(r))) continue;
        if (T.min && (r.w < T.min || r.h < T.min)) continue;
        r.type = t;
      }
      r.type = r.type || 'plain';
      for (const k in mix) if (mix[k][r.type]) mix[k][r.type] *= 0.4;   // the next room is likely something else
      if (r.type === 'treasury') { vaults++; chestRooms.add(r); }
    }
    for (const r of rooms) {
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) inRoom[y * MW + x] = 1;
      if (r.kind === 'arena') continue;
      const T = RT[r.type], own = !T.wall;   // plain rooms and tombs keep the depth's own furnishing
      curRT = r.type;
      const WALL = own ? D.wall : fit(Object.assign({}, T.wall, flav)), STORE = own ? D.store : T.store ? fit(T.store) : null;
      const FLOOR = own ? D.floor : Object.assign({}, D.floor, T.floor || {});
      const spots = [], corners = [];
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
        const i = y * MW + x; if (!flat(i)) continue;
        const ws = [];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const n = i + dy * MW + dx; if (!wallT(n)) continue;
          const q = -dy + dx * MW;   // one tile along the wall
          if (!wallT(n + q) || !wallT(n - q) || door(i + q) || door(i - q)) continue;   // keep clear of doorways and corridor mouths
          ws.push([dx, dy]); spots.push({ tx: x, ty: y, dx, dy });
        }
        const wx = ws.find(w => w[0]), wy = ws.find(w => w[1]);
        if (wx && wy) corners.push({ x: x + 0.5 + wx[0] * 0.49, y: y + 0.5 + wy[1] * 0.49, ix: -wx[0], iy: -wy[1] });
      }
      const wallPiece = (kind, sp) => {
        const f = WF[kind], { dx, dy } = sp, x = sp.tx + 0.5 + dx * f.off, y = sp.ty + 0.5 + dy * f.off, face = Math.atan2(-dy, -dx);
        if (kind === 'banner') { if (props.some(p => TALL[p.kind] && Math.hypot(p.x - x, p.y - y) < 0.8)) return false; }
        else if (busy(x, y, f.r)) return false;
        if (kind === 'bed') { const fx = sp.tx + 0.5 - dx * 0.3, fy = sp.ty + 0.5 - dy * 0.3; if (!flat(tileOf(fx, fy)) || busy(fx, fy, 0.35)) return false; }
        if (kind === 'chest' && (r.chests = (r.chests || 0) + 1) > 3) return false;
        place(kind, x, y, face, vOf(T, kind), f.col, { h: ceilAt(x, y) - floorAt(x, y) });
        return true;
      };
      let want = Math.round(spots.length * (r.kind === 'hall' ? 0.62 : 0.55) * (0.75 + rng() * 0.5));
      for (let tries = 0; chestRooms.has(r) && tries < 30 && spots.length; tries++) {
        const sp = spots[(rng() * spots.length) | 0], { dx, dy } = sp, x = sp.tx + 0.5 + dx * 0.25, y = sp.ty + 0.5 + dy * 0.25;
        if (busy(x, y, 0.6)) continue;
        addProp('chest', x, y, Math.atan2(-dy, -dx)); r.chests = 1; break;
      }
      for (const k of T.once || []) for (let tries = 0; tries < 40 && spots.length; tries++) if (wallPiece(k, spots[(rng() * spots.length) | 0])) { want--; break; }
      // the middle of the room: rows of tables, pews before an altar, or a working centrepiece
      if (T.centre === 'tables') tableRows(r, T); else if (T.centre === 'pews') pews(r, T); else if (Array.isArray(T.centre)) centrePieces(r, T);
      for (let tries = 0; want > 0 && tries < 200; tries++) {
        const sp = spots[(rng() * spots.length) | 0]; if (!sp) break;
        const kind = weighted(WALL), { dx, dy } = sp;
        if (kind === 'sarcophagus') {
          const x = sp.tx + 0.5 + dx * 0.27, y = sp.ty + 0.5 + dy * 0.27;
          if (busy(x, y, 0.75)) continue;
          addProp(kind, x, y, Math.atan2(dx, -dy), { col: [[-dy * 0.24, dx * 0.24, 0.19], [dy * 0.24, -dx * 0.24, 0.19], [0, 0, 0.19]] });
          want--; continue;
        }
        if (WF[kind]) { if (wallPiece(kind, sp)) want--; continue; }
        const x = sp.tx + 0.5 + dx * 0.24, y = sp.ty + 0.5 + dy * 0.24;
        if (busy(x, y, 0.55)) continue;
        addProp(kind, x, y, Math.atan2(-dy, -dx) + (rng() - 0.5) * 0.9); want--;
        if (CLUSTER[kind]) for (const sd of [1, -1]) {   // stores come in little groups
          if (rng() < 0.3) continue;
          const k2 = rng() < 0.6 ? kind : weighted(WALL), x2 = x - dy * 0.4 * sd + dx * (rng() - 0.5) * 0.06, y2 = y + dx * 0.4 * sd + dy * (rng() - 0.5) * 0.06;
          if (k2 === 'sarcophagus' || WF[k2] || !flat(tileOf(x2, y2)) || solidAt(x2, y2, 0.15) || busy(x2, y2, 0.36)) continue;
          addProp(k2, x2, y2, Math.atan2(-dy, -dx) + (rng() - 0.5) * 1.2);
        }
      }
      // a store pile or two heaped into the corners
      if (STORE) for (const c of corners) {
        if (rng() > 0.6) continue;
        for (const [a, b] of [[0.27, 0.27], [0.66, 0.25], [0.25, 0.66], [0.62, 0.62], [1.02, 0.26]]) {
          if (rng() < 0.25) continue;
          const x = c.x + c.ix * a, y = c.y + c.iy * b;
          if (!flat(tileOf(x, y)) || solidAt(x, y, 0.18) || busy(x, y, 0.34)) continue;
          addProp(weighted(STORE), x, y, Math.atan2(c.iy, c.ix) + (rng() - 0.5) * 1.4);
        }
      }
      // bigger rooms of stores (and the depth's own rooms) get a heap out in the open too
      if (own || T.centre === 'heap') for (let n = r.w >= 6 && r.h >= 6 ? 1 + (r.w * r.h > 60 ? 1 : 0) : 0; n > 0; n--) {
        const cx = r.x + 2 + rng() * (r.w - 4), cy = r.y + 2 + rng() * (r.h - 4);
        if (busy(cx, cy, 0.9)) continue;
        if (own && D.heap) {   // a burial chamber: one coffin out in the middle, candles at its foot
          const k = weighted(D.heap), a = rng() < 0.5 ? 0 : Math.PI / 2;
          if (!flat(tileOf(cx, cy)) || solidAt(cx, cy, 0.5)) continue;
          addProp(k, cx, cy, a, k === 'sarcophagus' ? { col: [[-Math.sin(a) * 0.24, Math.cos(a) * 0.24, 0.19], [Math.sin(a) * 0.24, -Math.cos(a) * 0.24, 0.19], [0, 0, 0.19]] } : null);
          if (biome.key === 'crypt') for (const sd of [1, -1]) addProp('candles', cx + Math.cos(a) * 0.32 * sd - Math.sin(a) * 0.45, cy + Math.sin(a) * 0.32 * sd + Math.cos(a) * 0.45, 0);
          continue;
        }
        for (let j = 0, m = 3 + (rng() * 3 | 0); j < m; j++) {
          const a = j / m * 6.28 + rng() * 0.6, d = j ? 0.36 + rng() * 0.1 : 0, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
          if (!flat(tileOf(x, y)) || solidAt(x, y, 0.18) || busy(x, y, 0.32)) continue;
          addProp(weighted(STORE || D.store), x, y, rng() * 6.3);
        }
      }
      for (let k = Math.round(r.w * r.h / 10 * (own ? 0.5 + rng() : 0.2 + rng() * 0.4)); k > 0; k--) {
        const x = r.x + 0.6 + rng() * (r.w - 1.2), y = r.y + 0.6 + rng() * (r.h - 1.2);
        if (!flat(tileOf(x, y)) || solidAt(x, y, 0.2) || busy(x, y, 0.6)) continue;
        const kind = weighted(FLOOR); addProp(kind, x, y, rng() * 6.3);
      }
      for (const c of corners) if (rng() < D.web * (r.type === 'plain' || r.type === 'tomb' || r.type === 'prison' || r.type === 'ossuary' ? 1 : 0.5)) addProp('web', c.x, c.y, c.ix === c.iy ? Math.atan2(0, c.ix) : Math.atan2(c.iy, 0), { h: ceilAt(c.x, c.y) - floorAt(c.x, c.y) });
    }
    curRT = null;
    // now and then something lies in a passage
    for (let i = 0; i < MW * MH; i++) if (!inRoom[i] && flat(i) && reach[i] && rng() < 0.05) {
      const x = (i % MW) + 0.5 + (rng() - 0.5) * 0.4, y = ((i / MW) | 0) + 0.5 + (rng() - 0.5) * 0.4;
      if (!busy(x, y, 0.8)) addProp(rng() < 0.6 ? 'bones' : 'rubble', x, y, rng() * 6.3);
    }

    // ---- centre layouts ----
    // (along, across) tile steps in a room, along its longer side
    function axes(r) {
      const alongX = r.w >= r.h, A = alongX ? r.w : r.h, C = alongX ? r.h : r.w;
      const at = (a, c) => alongX ? [r.x + a, r.y + c] : [r.x + c, r.y + a];
      return { alongX, A, C, at, face: alongX ? Math.PI / 2 : 0 };   // a face that turns a model's x along the room
    }
    // rows of tables with a bench either side, kept two tiles in from the walls so the edges stay walkable
    function tableRows(r, T) {
      const { alongX, A, C, at, face } = axes(r), dine = T.v && T.v.table && T.v.table.set === 'dine';
      let left = T.tables || 1;
      const rowsC = []; for (let c = 2; c <= C - 3; c++) rowsC.push(c);
      if (!dine) rowsC.sort((a, b) => Math.abs(a - (C - 1) / 2) - Math.abs(b - (C - 1) / 2));   // a guardroom's table goes in the middle
      const used = [];
      for (const c of rowsC) {
        if (left <= 0) break;
        if (used.some(u => Math.abs(u - c) < 2)) continue;
        let a = 2, made = false;
        while (a <= A - 3 && left > 0) {
          const [tx, ty] = at(a, c), i0 = ty * MW + tx;
          if (!flat(i0) || busy(tx + 0.5, ty + 0.5, 0.75) || (r.kind === 'hall' && FB[i0] !== r.z)) { a++; continue; }
          let b = a; const lim = dine ? A - 3 : Math.min(A - 3, a + 1);
          while (b + 1 <= lim) { const [ux, uy] = at(b + 1, c), i = uy * MW + ux; if (!flat(i) || FB[i] !== FB[i0] || busy(ux + 0.5, uy + 0.5, 0.75)) break; b++; }
          for (let s = a; s <= b; s += 2) {   // two tiles to a table; a long hall gets them end to end
            const e = Math.min(b, s + 1), n = e - s + 1, mid = (s + e + 1) / 2, L = n / 2 - (n === 1 ? 0.12 : 0.03);
            const cx = alongX ? r.x + mid : r.x + c + 0.5, cy = alongX ? r.y + c + 0.5 : r.y + mid;
            const col = []; for (let q = -L + 0.15; q <= L - 0.1; q += 0.3) col.push([q, 0, 0.22]);
            place('table', cx, cy, face, Object.assign({ len: L }, T.v && T.v.table), col);
            for (const sd of [1, -1]) {
              const bx = cx + (alongX ? 0 : sd * 0.33), by = cy + (alongX ? sd * 0.33 : 0);
              const bc = []; for (let q = -L + 0.2; q <= L - 0.15; q += 0.3) bc.push([q, 0, 0.09]);
              place('bench', bx, by, face + (sd > 0 ? 0 : Math.PI), Object.assign({ len: L - 0.06 }, T.v && T.v.bench), bc);
            }
            made = true; left--;
            if (left <= 0) break;
          }
          a = b + 1;
        }
        if (made) used.push(c);
      }
    }
    // an altar at the head of the room (the raised end of a hall) and rows of pews facing it, an aisle up the middle
    function pews(r, T) {
      const { alongX, A, C, at } = axes(r), mc = (C - 1) / 2 | 0;
      const f0 = FB[at(0, mc)[1] * MW + at(0, mc)[0]], f1 = FB[at(A - 1, mc)[1] * MW + at(A - 1, mc)[0]];
      const head = f0 > f1 ? 0 : f1 > f0 ? A - 1 : (rng() < 0.5 ? 0 : A - 1), dir = head === 0 ? 1 : -1;
      const aw = head === 0 ? 0.33 : A - 0.33, ac = C / 2;
      const wx = alongX ? r.x + aw : r.x + ac, wy = alongX ? r.y + ac : r.y + aw;
      const face = alongX ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
      if (flat(tileOf(wx, wy)) && !busy(wx, wy, 0.5)) {
        place('altar', wx, wy, face, null, [[-0.2, 0, 0.18], [0.2, 0, 0.18]]);
        for (const sd of [1, -1]) { const cx = wx + (alongX ? 0 : sd * 0.62), cy = wy + (alongX ? sd * 0.62 : 0); if (flat(tileOf(cx, cy))) addProp('candles', cx, cy, 0); }
        for (const sd of [1, -1]) { const cx = wx + (alongX ? -dir * 0.14 : sd * 0.42), cy = wy + (alongX ? sd * 0.42 : -dir * 0.14); if (rng() < 0.7) place('banner', alongX ? (head === 0 ? r.x + 0.03 : r.x + r.w - 0.03) : cx, alongX ? cy : (head === 0 ? r.y + 0.03 : r.y + r.h - 0.03), face, null, null, { h: ceilAt(wx, wy) - floorAt(wx, wy) }); }
      }
      const pf = face + Math.PI;   // a pew's back is away from the altar
      for (let k = 2; k <= A - 2; k++) {
        const a = head === 0 ? k : A - 1 - k;
        for (const side of [-1, 1]) {
          const c0 = side < 0 ? 1 : C / 2 + 0.5, c1 = side < 0 ? C / 2 - 0.5 : C - 1, L = Math.min(0.45, (c1 - c0) / 2 - 0.05);
          if (L < 0.2) continue;
          const cm = (c0 + c1) / 2, px = alongX ? r.x + a + 0.5 : r.x + cm, py = alongX ? r.y + cm : r.y + a + 0.5;
          const ends = [-L, 0, L].map(q => tileOf(px + (alongX ? 0 : q), py + (alongX ? q : 0)));
          if (ends.some(i => !flat(i) || FB[i] !== FB[ends[1]]) || busy(px, py, 0.45)) continue;
          place('bench', px, py, pf, { len: L, back: 1, dark: 1 }, [[-L * 0.6, 0, 0.12], [L * 0.6, 0, 0.12]]);
        }
      }
    }
    // a working centrepiece and what goes with it: an anvil, a cook's table and cauldron, coin heaps
    function centrePieces(r, T) {
      const cx = r.x + r.w / 2, cy = r.y + r.h / 2, i0 = tileOf(cx, cy);
      for (const kind of T.centre) {
        if (ban[kind]) continue;
        for (let t = 0; t < 24; t++) {
          const a = t * 2.4 + rng() * 0.5, d = t ? 0.45 + t * 0.06 : 0, x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
          if (x < r.x + 1.4 || x > r.x + r.w - 1.4 || y < r.y + 1.4 || y > r.y + r.h - 1.4) continue;
          const tbl = kind === 'table', rr = tbl ? 0.65 : kind === 'cauldron' || kind === 'chest' ? 0.5 : 0.42, i = tileOf(x, y);
          if (!flat(i) || FB[i] !== FB[i0] || busy(x, y, rr)) continue;
          const face = tbl ? (rng() < 0.5 ? 0 : Math.PI / 2) : rng() * 6.3;
          if (tbl && [-0.42, 0.42].some(q => { const j = tileOf(x + Math.sin(face) * q, y - Math.cos(face) * q); return !flat(j) || FB[j] !== FB[i0]; })) continue;
          place(kind, x, y, face, Object.assign(tbl ? { len: 0.38 } : {}, vOf(T, kind)), tbl ? [[-0.2, 0, 0.2], [0.2, 0, 0.2]] : kind === 'cauldron' ? [[0, 0, 0.2]] : kind === 'anvil' ? [[0, 0, 0.14]] : kind === 'armorstand' ? [[0, 0, 0.12]] : null);
          break;
        }
      }
    }
  }
  // ---------- Looting ----------
  let lootLook = null;
  function findLoot() {
    lootLook = null; let best = 1.5;
    for (const p of props) {
      if (!p.loot || p.open > 0) continue;
      const dx = p.x - P.x, dy = p.y - P.y, d = Math.hypot(dx, dy); if (d > best) continue;
      let a = Math.atan2(dy, dx) - P.a; a = Math.atan2(Math.sin(a), Math.cos(a));
      if (Math.abs(a) < 0.22 + 0.22 / Math.max(0.4, d)) { best = d; lootLook = p; }
    }
    if (lootLook && !lootLook.ref) { const p = lootLook; p.ref = { prompt: p.loot.say, use: () => { if (!p.open) { p.open = 0.001; Sfx.creak(); } } }; }
  }
  function updateLoot(dt) {
    for (const p of props) {
      if (!p.loot || !p.open || p.open >= 1) continue;
      p.open = Math.min(1, p.open + dt / p.loot.dur);
      if (!p.given && p.open >= 0.55) { p.given = true; giveLoot(p); }
      if (p.open >= 1) p.cache = {};   // keep the opened shape
    }
  }
  function giveLoot(p) {
    const L = p.loot, R = Math.random, chest = p.kind === 'chest', B0 = BIOME_LOOT[biome.key] || BIOME_LOOT.crypt, RL = (RT[p.rt] && RT[p.rt].loot) || {};
    // the depth decides the kind of arrow, the room what is likely inside: an armoury's ammunition, a kitchen's tonics
    const B = Object.assign({}, B0, { gold: B0.gold * (RL.gold || 1), potion: B0.potion * (RL.potion || 1), ammo: B0.ammo * (RL.ammo || 1) });
    const quiv = p.kind === 'quiver', hoard = p.kind === 'coins' || p.kind === 'altar';
    // things tumble out toward you
    const ox = P.x - p.x, oy = P.y - p.y, od = Math.hypot(ox, oy) || 1, at = (k) => ({ x: p.x + ox / od * (0.36 + k * 0.05) + (R() - 0.5) * 0.25, y: p.y + oy / od * (0.36 + k * 0.05) + (R() - 0.5) * 0.25, t: R() * 6 });
    if (R() < L.empty) { floaters.push({ x: p.x, y: p.y, z: 0.4, text: 'Empty', color: '#a8a090', t: 0 }); return; }
    let n = 0;
    if (!quiv && (chest || hoard || R() < 0.75)) pickups.push(Object.assign({ type: 'gold', amount: Math.max(1, Math.round((2 + level * 1.4) * L.gold * B.gold * (0.5 + R()))) }, at(n++)));
    if (!quiv && p.kind !== 'coins' && R() < Math.min(0.9, (chest ? 0.6 : p.kind === 'sarcophagus' || p.kind === 'altar' ? 0.3 : 0.1) * B.potion)) pickups.push(Object.assign({ type: 'potion', amount: 10 }, at(n++)));
    const r = Gear.ranged();
    if (r && !hoard && (quiv || R() < Math.min(0.9, (chest ? 0.7 : 0.16) * B.ammo))) {
      // the depth's own kind now and then (a chest more often), plain otherwise
      const special = R() < (chest ? 0.6 : 0.3), k = r.ammo === 'bolt' ? (special ? B.bolt : 'ironbolt') : (special ? B.arrow : 'iron');
      const c = Math.max(2, Math.round(((chest || quiv ? 8 : 3) + (R() * 5 | 0)) * (Gear.AMMO[k].pack < 12 ? 0.6 : 1))), pl = Game.player;
      pl.ammo[k] = (pl.ammo[k] || 0) + c; if (!pl.ammoSel) pl.ammoSel = k;
      floaters.push({ x: p.x, y: p.y, z: 0.5, text: `+${c} ${Gear.AMMO[k].name}`, color: '#d8d0b8', t: 0 });
      n++;
    }
    if (chest && R() < 0.5) pickups.push(Object.assign({ type: 'gold', amount: Math.round((4 + level * 2) * (0.5 + R())) }, at(n++)));
    if (quiv && !r && R() < 0.5) pickups.push(Object.assign({ type: 'gold', amount: Math.max(1, Math.round(1 + level * 0.5)) }, at(n++)));
    if (!n) floaters.push({ x: p.x, y: p.y, z: 0.4, text: 'Empty', color: '#a8a090', t: 0 });
  }
  // solid props shove things out of themselves (each prop is one or more circles)
  function pushProps(o, r) {
    for (const p of props) {
      if (!p.col || Math.abs(o.x - p.x) > 1.6 || Math.abs(o.y - p.y) > 1.6) continue;
      for (const [cx, cy, cr] of p.col) {
        const ax = p.x + cx, ay = p.y + cy, dx = o.x - ax, dy = o.y - ay, d = Math.hypot(dx, dy) || 0.001, m = cr + r;
        if (d < m) tryMove(o, ax + dx / d * m, ay + dy / d * m, r);
      }
    }
  }

  function build(lvl) {
    const bossLvl = isBossLevel(lvl);
    MW = MH = bossLvl ? 42 : 46 + Math.min(14, lvl * 2);
    const n = MW * MH;
    map = new Uint8Array(n).fill(1);
    explored = new Uint8Array(n);
    allocHeights(1.5);
    const fixed = new Uint8Array(n), style = new Uint8Array(n);
    rooms = [];
    const nHall = 1 + (rng() < 0.5 ? 1 : 0), nPit = rng() < 0.75 ? 1 : 0, want = 8 + Math.min(4, lvl);
    if (bossLvl) {
      // a small antechamber, a long stair down, and a great sunken arena ringed with pillars
      rooms.push({ x: 18, y: 3, w: 6, h: 5, kind: 'room' });
      rooms.push({ x: 12, y: 18, w: 17, h: 17, kind: 'arena' });
      for (const r of rooms) { r.cx = r.x + (r.w >> 1); r.cy = r.y + (r.h >> 1); }
    }
    for (let t = 0; t < 2000 && !bossLvl && rooms.length < want; t++) {
      const kind = rooms.length < nHall ? 'hall' : rooms.length < nHall + nPit ? 'pit' : 'room';
      let w, h;
      if (kind === 'hall') { w = randInt(rng, 10, 14); h = randInt(rng, 8, 11); if (rng() < 0.5) [w, h] = [h, w]; }
      else if (kind === 'pit') { w = randInt(rng, 9, 11); h = randInt(rng, 9, 11); }
      else { w = randInt(rng, 4, 8); h = randInt(rng, 4, 8); }
      const x = randInt(rng, 2, MW - w - 3), y = randInt(rng, 2, MH - h - 3);
      if (rooms.some(r => x < r.x + r.w + 3 && x + w + 3 > r.x && y < r.y + r.h + 3 && y + h + 3 > r.y)) continue;
      rooms.push({ x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1), kind });
    }
    if (rooms.length < (bossLvl ? 2 : 5)) { genWhy = 'rooms'; return false; }
    // link each room to its nearest earlier room (a tree), plus a couple of loops
    const links = [];
    for (let i = 1; i < rooms.length; i++) {
      let best = 0, bd = 1e9;
      for (let j = 0; j < i; j++) { const d = Math.abs(rooms[i].cx - rooms[j].cx) + Math.abs(rooms[i].cy - rooms[j].cy); if (d < bd) { bd = d; best = j; } }
      links.push([i, best]);
    }
    // each room sits higher or lower than the one it hangs off, as far as the corridor between can climb
    rooms[0].z = 0;
    for (const [i, j] of links) {
      const a = rooms[i], b = rooms[j];
      const gap = Math.max(0, Math.abs(a.cx - b.cx) - (a.w + b.w) / 2) + Math.max(0, Math.abs(a.cy - b.cy) - (a.h + b.h) / 2);
      const maxD = Math.floor(STEP * Math.max(0, gap - 1) / 0.5) * 0.5;
      const opts = [-1, -0.5, 0, 0.5, 1].filter(d => Math.abs(d) <= maxD);
      a.z = a.kind === 'arena' ? b.z - Math.min(1.5, maxD) : clamp(b.z + opts[randInt(rng, 0, opts.length - 1)], -2, 2);
    }
    for (let k = 0; k < (bossLvl ? 0 : 2); k++) { const i = randInt(rng, 0, rooms.length - 1), j = randInt(rng, 0, rooms.length - 1); if (i !== j) links.push([i, j]); }

    for (const r of rooms) {
      const ceil = r.kind === 'arena' ? 4.2 : r.kind === 'hall' ? 3 : r.kind === 'pit' ? 2.6 : 1.6 + ((rng() * 4) | 0) * 0.2;
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
        const i = y * MW + x; map[i] = 0; fixed[i] = 1; FB[i] = r.z; CB[i] = r.z + ceil;
      }
      const set = (x, y, dh) => { FB[y * MW + x] = r.z + dh; };
      if (r.kind === 'arena') {
        // stepped gallery round the edge, pillars in a ring, open floor in the middle
        for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
          const d = Math.min(x - r.x, r.x + r.w - 1 - x, y - r.y, r.y + r.h - 1 - y);
          if (d < 3) set(x, y, 0.25 * (3 - d));
        }
        for (const [ox, oy] of [[4, 4], [4, 8], [4, 12], [8, 4], [8, 12], [12, 4], [12, 8], [12, 12]]) map[(r.y + oy) * MW + r.x + ox] = 1;
      } else if (r.kind === 'hall') {
        // raised dais with a step in front at one end, pillars down the length
        const alongX = r.w >= r.h, far = rng() < 0.5;
        for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
          const k = alongX ? (far ? r.x + r.w - 1 - x : x - r.x) : (far ? r.y + r.h - 1 - y : y - r.y);
          if (k < 2) set(x, y, 0.5); else if (k === 2) set(x, y, 0.25);
        }
        if (rng() < 0.85) for (let y = r.y + 2; y < r.y + r.h - 2; y += 3) for (let x = r.x + 2; x < r.x + r.w - 2; x += 3) map[y * MW + x] = 1;
      } else if (r.kind === 'pit') {
        // terraced pit stepping down towards the middle
        for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
          const d = Math.min(x - r.x, r.x + r.w - 1 - x, y - r.y, r.y + r.h - 1 - y);
          if (d >= 2) set(x, y, -STEP * Math.min(4, d - 1));
        }
      } else if (r.w >= 5 && r.h >= 5 && rng() < 0.45) {
        // half the room is a raised platform with one step up
        const alongX = r.w >= r.h, mid = alongX ? r.x + (r.w >> 1) : r.y + (r.h >> 1);
        for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
          const k = alongX ? x : y;
          if (k > mid) set(x, y, 0.5); else if (k === mid) set(x, y, 0.25);
        }
      } else if (r.w >= 5 && r.h >= 5 && rng() < 0.4) {
        for (let y = r.y + 1; y < r.y + r.h - 1; y++) for (let x = r.x + 1; x < r.x + r.w - 1; x++) set(x, y, -STEP);
      }
    }
    // corridors: stairs or ramps, sometimes two wide
    for (const [i, j] of links) {
      const a = rooms[i], b = rooms[j], st = rng() < 0.4 ? 1 : 2, wide = (a.kind !== 'room' || b.kind !== 'room') && (bossLvl || rng() < 0.4);
      let x = a.cx, y = a.cy;
      const carve = () => {
        for (const [ox, oy] of wide ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]]) {
          const t = (y + oy) * MW + x + ox; if (x + ox >= MW - 1 || y + oy >= MH - 1) continue;
          if (fixed[t]) { if (map[t] === 1) map[t] = 0; continue; }   // cut through a pillar if we must
          map[t] = 0; if (!style[t]) style[t] = st;
        }
      };
      if (rng() < 0.5) { while (x !== b.cx) { carve(); x += Math.sign(b.cx - x); } while (y !== b.cy) { carve(); y += Math.sign(b.cy - y); } }
      else { while (y !== b.cy) { carve(); y += Math.sign(b.cy - y); } while (x !== b.cx) { carve(); x += Math.sign(b.cx - x); } }
      carve();
    }
    // corridor heights: relax towards the rooms they join (smooth gradients), then cut into stairs or ramps
    const free = [];
    for (let i = 0; i < n; i++) if (map[i] === 0 && !fixed[i]) free.push(i);
    for (let it = 0; it < 2500; it++) for (const i of free) {
      let sum = 0, c = 0;
      if (map[i - 1] === 0) { sum += FB[i - 1]; c++; } if (map[i + 1] === 0) { sum += FB[i + 1]; c++; }
      if (map[i - MW] === 0) { sum += FB[i - MW]; c++; } if (map[i + MW] === 0) { sum += FB[i + MW]; c++; }
      if (c) FB[i] = sum / c;
    }
    const hl = FB.slice();
    for (const i of free) {
      let done = false;
      if (style[i] === 1) {
        const gx = map[i - 1] === 0 && map[i + 1] === 0 ? (hl[i + 1] - hl[i - 1]) / 2 : 0;
        const gy = map[i - MW] === 0 && map[i + MW] === 0 ? (hl[i + MW] - hl[i - MW]) / 2 : 0;
        if (Math.abs(gx) > 0.02 || Math.abs(gy) > 0.02) {
          if (Math.abs(gx) >= Math.abs(gy)) FSX[i] = gx; else FSY[i] = gy;
          done = true;
        }
      }
      if (!done) FB[i] = Math.round(hl[i] / STEP) * STEP;
      CB[i] = FB[i] + 1.3; CSX[i] = FSX[i]; CSY[i] = FSY[i];
    }
    for (let i = 0; i < n; i++) if (map[i] === 1 && rng() < 0.2) map[i] = 4;

    const start = rooms[0];
    let exitRoom = rooms[1], fd = -1;
    for (const r of rooms) { const d = Math.hypot(r.cx - start.cx, r.cy - start.cy); if (d > fd) { fd = d; exitRoom = r; } }
    const ent = placeDoor(start, ENTRANCE);
    let ex;
    if (bossLvl) {   // the way on is in the far wall of the arena
      const r = rooms[1]; map[(r.y + r.h) * MW + r.cx] = EXIT; ex = { x: r.cx, y: r.y + r.h, ix: r.cx, iy: r.y + r.h - 1 };
      exitRoom = r;
    } else ex = placeDoor(exitRoom, EXIT);
    exitR = exitRoom;
    // everything important must be walkable from the entrance
    reach = new Uint8Array(n);
    const s0 = ent.iy * MW + ent.ix, q = [s0]; reach[s0] = 1;
    for (let qi = 0; qi < q.length; qi++) {
      const c = q[qi];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nb = c + dy * MW + dx;
        if (!reach[nb] && canStep(c, nb, dx, dy)) { reach[nb] = 1; q.push(nb); }
      }
    }
    let open = 0; for (let i = 0; i < n; i++) if (map[i] === 0) open++;
    if (!reach[ex.iy * MW + ex.ix] || q.length < open * 0.8) { genWhy = 'reach ' + q.length + '/' + open + ' exit ' + reach[ex.iy * MW + ex.ix]; return false; }
    P.x = ent.ix + 0.5; P.y = ent.iy + 0.5; P.a = Math.atan2(ent.iy - ent.y, ent.ix - ent.x);
    P.z = floorAt(P.x, P.y); P.ez = P.z + 0.5;
    return true;
  }
  function placeDoor(room, type) {
    const c = [];
    for (let x = room.x; x < room.x + room.w; x++) { c.push([x, room.y - 1, x, room.y]); c.push([x, room.y + room.h, x, room.y + room.h - 1]); }
    for (let y = room.y; y < room.y + room.h; y++) { c.push([room.x - 1, y, room.x, y]); c.push([room.x + room.w, y, room.x + room.w - 1, y]); }
    for (let i = c.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; [c[i], c[j]] = [c[j], c[i]]; }
    for (const [x, y, ix, iy] of c) if (map[y * MW + x] !== 0 && map[iy * MW + ix] === 0) { map[y * MW + x] = type; return { x, y, ix, iy }; }
    const [x, y, ix, iy] = c[0]; map[y * MW + x] = type; map[iy * MW + ix] = 0; return { x, y, ix, iy };
  }
  // Most monsters come in a range of sizes: a runt is small, quick and frail; a hulk is tall, slow and hits hard.
  function rollSize() { const r = Math.random(); return r < 0.17 ? 0.7 + Math.random() * 0.14 : r > 0.8 ? 1.2 + Math.random() * 0.24 : 0.9 + Math.random() * 0.2; }
  function makeEnemy(type, x, y, sz) {
    const base = DEFS[type], s = sz || 1;
    const d = s === 1 ? base : Object.assign({}, base, {
      name: (s < 0.86 ? 'Runt ' : s > 1.18 ? 'Hulking ' : '') + base.name, h: base.h * s,
      speed: base.speed / Math.pow(s, 0.45), reach: base.reach * (0.8 + 0.2 * s), windup: base.windup * (0.85 + 0.15 * s),
      stagger: Math.min(1, base.stagger / (s * s)), gold: [Math.round(base.gold[0] * s), Math.round(base.gold[1] * s * s)] });
    const mult = (1 + (level - 1) * 0.18) * Math.pow(s, 1.8), dm = (1 + (level - 1) * 0.1) * Math.pow(s, 1.2);
    return { type, art: type, d, sz: s, r: Math.max(0.18, Math.min(0.34, 0.25 * s)), x, y, z: floorAt(x, y), hp: Math.round(d.hp * mult), maxHp: Math.round(d.hp * mult), mult, dm, state: 'idle', t: 0, anim: Math.random() * 2, hurt: 0, deadT: 0, showHp: 0, cool: 1 + Math.random() * 2 };
  }
  // a mini boss or boss: a bigger, tougher version of one of the biome's monsters
  function makeBoss(spec, x, y, big) {
    const b = DEFS[spec.base], sc = spec.scale;
    const d = Object.assign({}, b, {
      name: spec.name, hp: (big ? 50 : 30) * spec.hp / (big ? 9 : 6), h: b.h * sc * (big ? 38 / 32 : 1), reach: b.reach + (sc - 1) * 0.45, speed: Math.max(1.3, b.speed * 0.9),
      windup: b.windup * 1.15, stagger: 0, gold: [12 + level * 3, 20 + level * 5], dmg: [Math.round(b.dmg[0] * 1.6), Math.round(b.dmg[1] * 1.6)],
      ranged: spec.ranged || null, summon: spec.summon || null, fly: b.fly ? b.fly * 0.6 : 0,
    });
    const e = makeEnemy(spec.base, x, y);
    Object.assign(e, { d, art: spec.art, r: big ? 0.42 : 0.36, boss: big ? 'boss' : 'mini', hp: Math.round(d.hp * e.mult), maxHp: Math.round(d.hp * e.mult), sumI: 0, cool: 2 });
    return e;
  }

  // ---------- World queries ----------
  const solidTile = (x, y) => x < 0 || y < 0 || x >= MW || y >= MH || map[(y | 0) * MW + (x | 0)] !== 0;
  const solidAt = (x, y, r) => solidTile(x - r, y - r) || solidTile(x + r, y - r) || solidTile(x - r, y + r) || solidTile(x + r, y + r);
  // blocked by walls, by ledges too tall to climb from height z, or by a ceiling too low to fit under
  function blockedAt(x, y, r, z) {
    for (const [ox, oy] of [[-r, -r], [r, -r], [-r, r], [r, r]]) {
      const cx = x + ox, cy = y + oy;
      if (solidTile(cx, cy)) return true;
      const i = tileOf(cx, cy), f = floorI(i, cx, cy);
      if (f > z + CLIMB) return true;
      if (ceilI(i, cx, cy) - Math.max(f, z) < HEAD) return true;
    }
    return false;
  }
  function tryMove(o, nx, ny, r) {
    const z = o.z != null ? o.z : floorAt(o.x, o.y);
    if (!blockedAt(nx, o.y, r, z)) o.x = nx;
    if (!blockedAt(o.x, ny, r, z)) o.y = ny;
    o.z = floorAt(o.x, o.y);
  }
  // line of sight between two standing figures, at roughly chest height, over steps and under ceilings
  function hasLOS(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 0.2);
    const z0 = floorAt(x0, y0) + 0.45, z1 = floorAt(x1, y1) + 0.45;
    for (let i = 1; i < n; i++) {
      const k = i / n, x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k, z = z0 + (z1 - z0) * k;
      if (solidTile(x, y) || floorAt(x, y) > z || ceilAt(x, y) < z) return false;
    }
    return true;
  }
  function computeFlow(from) {
    flowTile = from;
    flow = new Int32Array(MW * MH).fill(1e9);
    const q = [from]; flow[from] = 0;
    for (let qi = 0; qi < q.length; qi++) {
      const c = q[qi], cx = c % MW, cy = (c / MW) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + dx, ny = cy + dy, ni = ny * MW + nx;
        if (nx < 0 || ny < 0 || nx >= MW || ny >= MH || map[ni] !== 0 || flow[ni] <= flow[c] + 1) continue;
        if (!canStep(ni, c, -dx, -dy)) continue;     // a monster on ni must be able to step into c
        flow[ni] = flow[c] + 1; q.push(ni);
      }
    }
  }

  // ---------- Combat ----------
  function startSwing() { const W = Gear.melee(); sw.t = 0; sw.dur = SW_DUR * W.speed; if (W.style === 'thrust') sw.dir = -1; Sfx.swing(); }
  function damage(e, n, color, quiet) {
    e.hp -= n; e.hurt = 0.18; e.showHp = 3;
    floaters.push({ x: e.x, y: e.y, z: e.d.h * 0.9 + (e.d.fly || 0), text: String(n), color: color || '#ffe08a', t: 0 });
    if (e.state === 'idle') { e.state = 'chase'; e.t = 0; }
    if (e.hp <= 0) kill(e); else if (!quiet) Sfx.hit();
  }
  function doHit() {
    const dX = Math.cos(P.a), dY = Math.sin(P.a), W = Gear.melee();
    let any = false;
    for (const e of enemies) {
      if (e.state === 'dead') continue;
      const dx = e.x - P.x, dy = e.y - P.y, d = Math.hypot(dx, dy);
      if (d > W.reach + e.r || Math.abs(e.z - P.z) > 0.8 + (e.boss ? 0.4 : 0)) continue;
      if (d > 0.45 && (dx * dX + dy * dY) / d < 0.7) continue;
      if (!hasLOS(P.x, P.y, e.x, e.y)) continue;
      const dmg = randInt(Math.random, W.dmg[0], W.dmg[1]) + Gear.hone() * 2, kb = 0.35 + (W.stagger || 0) * 0.3;
      any = true;
      if (!e.boss) tryMove(e, e.x + dx / d * kb, e.y + dy / d * kb, e.r);
      if (e.state === 'windup' && Math.random() < e.d.stagger + (W.stagger || 0) * (e.boss ? 0.25 : 1)) { e.state = 'recover'; e.t = 0; }
      damage(e, dmg, '#ffe08a', true);
    }
    if (any) { Sfx.hit(); P.shake = Math.max(P.shake, 0.06); }
  }
  function kill(e) {
    e.state = 'dead'; e.deadT = 0; e.hp = 0; Sfx.die();
    Quests.onKillAt(e.type, biome.key, !!e.boss, level);
    const g = randInt(Math.random, e.d.gold[0], e.d.gold[1]) + level - 1;
    pickups.push({ type: 'gold', amount: g, x: e.x + 0.15, y: e.y + 0.1, t: Math.random() * 6 });
    if (e.boss) {
      for (let k = 0; k < (e.boss === 'boss' ? 3 : 1); k++) pickups.push({ type: 'potion', amount: 10, x: e.x - 0.3 + k * 0.3, y: e.y - 0.25, t: Math.random() * 6 });
      floaters.push({ x: e.x, y: e.y, z: e.d.h, text: e.boss === 'boss' ? 'VICTORY' : 'The way is open', color: '#9cf0a0', t: -0.6 });
    } else if (Math.random() < 0.22) pickups.push({ type: 'potion', amount: 10, x: e.x - 0.2, y: e.y - 0.15, t: Math.random() * 6 });
  }
  function hurtPlayer(n) {
    const pl = Game.player;
    const s = Gear.shield();
    if (s && shieldUp()) n = Math.max(1, Math.round(n * (1 - s.block)));   // the shield takes some of the blow
    pl.hp = Math.max(0, pl.hp - n);
    P.hurt = 0.5; P.shake = 0.3; Sfx.hurt();
    if (pl.hp <= 0) Game.playerDied();
  }

  function summon(e) {
    const s = e.d.summon;
    for (let k = 0, tries = 0; k < s.n && tries < 40; tries++) {
      const a = Math.random() * Math.PI * 2, r = 1.2 + Math.random() * 1.5, x = e.x + Math.cos(a) * r, y = e.y + Math.sin(a) * r;
      if (map[tileOf(x, y)] !== 0 || blockedAt(x, y, 0.25, floorAt(x, y)) || !hasLOS(e.x, e.y, x, y)) continue;
      const m = makeEnemy(s.type, x, y); m.state = 'chase'; m.hurt = 0.3; enemies.push(m); k++;
    }
    floaters.push({ x: e.x, y: e.y, z: e.d.h + 0.2, text: 'Rise!', color: '#ff9a6a', t: 0 });
  }
  function shoot(e, rg) {
    const z = floorAt(e.x, e.y) + (e.d.fly || 0) + e.d.h * 0.6, tz = P.z + 0.45;
    const base = Math.atan2(P.y - e.y, P.x - e.x), dist = Math.hypot(P.x - e.x, P.y - e.y);
    for (let k = 0; k < rg.n; k++) {
      const a = base + (k - (rg.n - 1) / 2) * 0.22, sp = 4.2;
      bolts.push({ x: e.x + Math.cos(a) * (e.r + 0.1), y: e.y + Math.sin(a) * (e.r + 0.1), z, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: (tz - z) / (dist / sp),
        dmg: Math.round(randInt(Math.random, rg.dmg[0], rg.dmg[1]) * e.dm), kind: rg.kind, t: 0 });
    }
    Sfx.swing();
  }
  // loose an arrow or bolt straight ahead; it rises or dips to meet a foe near the crosshair
  function loose(r, am) {
    const a = Gear.AMMO[am], pl = Game.player, dX = Math.cos(P.a), dY = Math.sin(P.a), z = P.ez - 0.08;
    pl.ammo[am]--;
    let vz = 0, best = 0.16;
    for (const e of enemies) {
      if (e.state === 'dead') continue;
      const dx = e.x - P.x, dy = e.y - P.y, d = Math.hypot(dx, dy);
      if (d < 0.3 || d > 22) continue;
      const off = Math.abs(Math.atan2(dX * dy - dY * dx, dX * dx + dY * dy));
      if (off < best && hasLOS(P.x, P.y, e.x, e.y)) { best = off; vz = (e.z + (e.d.fly || 0) + e.d.h * 0.55 - z) / (d / r.speed); }
    }
    bolts.push({ x: P.x + dX * 0.25, y: P.y + dY * 0.25, z, vx: dX * r.speed, vy: dY * r.speed, vz, mine: true, hit: [],
      dmg: randInt(Math.random, r.dmg[0], r.dmg[1]) + a.dmg + Gear.hone(), kind: a.kind || 'arrow', ammo: a, t: 0 });
    Sfx.swing(); P.shake = Math.max(P.shake, r.ammo === 'bolt' ? 0.08 : 0.03);
    if (!(pl.ammo[am] > 0)) { const n = Gear.ammoSel(); Game.toast(n && pl.ammo[n] > 0 ? `Out of ${a.name}. Switching to ${Gear.AMMO[n].name}` : `That was your last ${r.ammo}`); }
  }
  function updateRanged(dt, armed) {
    const r = Gear.ranged(), pl = Game.player, am = Gear.ammoSel(), have = am && pl.ammo[am] > 0;
    rb.t += dt; rb.nag -= dt;
    const empty = () => { if (rb.nag <= 0) { rb.nag = 2; Game.toast(`No ${r.ammo}s left. Wren the bowyer in Brackenford sells them.`); } };
    if (r.ammo === 'bolt') {
      if (rb.phase === 'reload' && rb.t >= r.draw) { rb.phase = 'idle'; rb.loaded = true; Sfx.step(); }
      if (input.attack && armed && rb.phase === 'idle') { if (have && rb.loaded) { loose(r, am); rb.loaded = false; rb.phase = 'reload'; rb.t = 0; } else if (!have) empty(); }
    } else {
      if (rb.phase === 'idle' && input.attack && armed) { if (have) { rb.phase = 'draw'; rb.t = 0; Sfx.step(); } else empty(); }
      if (rb.phase === 'draw' && rb.t >= r.draw) { loose(r, am); rb.phase = 'after'; rb.t = 0; }
      if (rb.phase === 'after' && rb.t >= 0.3) rb.phase = 'idle';
    }
  }
  function updateBolts(dt) {
    for (const b of bolts) {
      b.t += dt;
      for (let k = 0; k < 3; k++) {
        b.x += b.vx * dt / 3; b.y += b.vy * dt / 3; b.z += b.vz * dt / 3;
        if (solidTile(b.x, b.y) || floorAt(b.x, b.y) > b.z || ceilAt(b.x, b.y) < b.z) { b.dead = true; break; }
        if (b.mine) {
          for (const e of enemies) {
            if (e.state === 'dead' || b.hit.includes(e)) continue;
            const fz = e.z + (e.d.fly || 0);
            if (Math.hypot(e.x - b.x, e.y - b.y) < e.r + 0.14 && b.z > fz - 0.08 && b.z < fz + e.d.h + 0.05) {
              b.hit.push(e);
              if (b.ammo.burn) e.burn = 3; if (b.ammo.chill) e.chill = 3.5;
              damage(e, b.dmg, b.ammo.burn ? '#ffb060' : b.ammo.chill ? '#a8ecff' : '#ffe08a');
              if (!b.ammo.pierce) { b.dead = true; break; }
            }
          }
          if (b.dead) break;
        } else if (Math.hypot(b.x - P.x, b.y - P.y) < 0.38 && b.z > P.z - 0.1 && b.z < P.z + 1) { hurtPlayer(b.dmg); b.dead = true; break; }
      }
      if (b.t > 4) b.dead = true;
    }
    bolts = bolts.filter(b => !b.dead);
  }

  function stepToward(e, dt) {
    const dx = P.x - e.x, dy = P.y - e.y, d = Math.hypot(dx, dy);
    let tx, ty;
    if (hasLOS(e.x, e.y, P.x, P.y)) {
      tx = dx / d; ty = dy / d;
      if (e.pack && e.flank != null && d > 1.5) {   // pack hunters fan out round you instead of queueing in a line
        const gx = P.x + Math.cos(e.flank) * 1.1 - e.x, gy = P.y + Math.sin(e.flank) * 1.1 - e.y, gl = Math.hypot(gx, gy) || 1;
        if (!blockedAt(e.x + gx / gl * 0.3, e.y + gy / gl * 0.3, e.r, e.z || 0) && hasLOS(e.x + gx / gl * 0.3, e.y + gy / gl * 0.3, P.x, P.y)) { tx = gx / gl; ty = gy / gl; }
      }
    }
    else {
      const ex = e.x | 0, ey = e.y | 0;
      let best = flow[ey * MW + ex], bx = ex, by = ey;
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const v = flow[(ey + oy) * MW + ex + ox];
        if (v < best) { best = v; bx = ex + ox; by = ey + oy; }
      }
      tx = bx + 0.5 - e.x; ty = by + 0.5 - e.y;
      const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    }
    e.hx = tx; e.hy = ty;
    const sp = e.d.speed * dt * (e.chill > 0 ? 0.45 : 1);
    tryMove(e, e.x + tx * sp, e.y + ty * sp, e.r);
    e.anim += dt * e.d.speed * 2.4;
  }

  function updateEnemies(dt) {
    for (const e of enemies) if (e.state !== 'dead' && !e.d.fly) pushProps(e, e.r * 0.8);
    const safe = things.some(t => t.kind === 'waystone' && Math.hypot(t.x - P.x, t.y - P.y) < 3.2);   // monsters won't come near a waystone
    for (const e of enemies) {
      if (e.state === 'dead') { e.deadT += dt; e.hurt = Math.max(0, e.hurt - dt); continue; }
      e.hurt = Math.max(0, e.hurt - dt); e.showHp = Math.max(0, e.showHp - dt); e.t += dt;
      const d = Math.hypot(P.x - e.x, P.y - e.y), reachE = e.d.reach + e.r - 0.25, rg = e.d.ranged;
      e.cool -= dt;
      if (e.burn > 0) { e.burn -= dt; e.burnT = (e.burnT || 0) + dt; if (e.burnT >= 0.5) { e.burnT = 0; damage(e, 1 + ((level / 6) | 0), '#ff9a40', true); if (e.state === 'dead') continue; } }
      if (e.chill > 0) e.chill -= dt;
      if (e.d.summon && e.sumI < 2 && e.hp / e.maxHp < [0.66, 0.33][e.sumI]) { e.sumI++; summon(e); }
      switch (e.state) {
        case 'idle':
          e.anim += dt * 0.6;
          if (!safe && (d < (e.boss ? 11 : 8) && hasLOS(e.x, e.y, P.x, P.y) || e.pack && enemies.some(o => o.pack === e.pack && (o.state === 'chase' || o.state === 'windup' || o.hp < o.maxHp) && o.state !== 'dead'))) {
            e.state = 'chase'; e.t = 0;
            if (e.pack && e.flank == null) { const lead = Math.atan2(e.y - P.y, e.x - P.x); for (const o of enemies) if (o.pack === e.pack) o.flank = lead + (o.packI - (o.packN - 1) / 2) * 0.95; }
          }
          break;
        case 'chase':
          if (safe && !e.boss) e.state = 'idle';
          else if (d <= reachE) { e.state = 'windup'; e.t = 0; e.shoot = false; }
          else if (rg && e.cool <= 0 && d >= rg.min && d <= rg.max && hasLOS(e.x, e.y, P.x, P.y)) { e.state = 'windup'; e.t = 0; e.shoot = true; }
          else if (d > 18 && !e.boss) e.state = 'idle';
          else stepToward(e, dt);
          break;
        case 'windup':
          if (e.t >= e.d.windup) {
            e.state = 'strike'; e.t = 0;
            if (e.shoot) { e.cool = rg.cool; shoot(e, rg); }
            else if (d <= reachE + 0.45 && Math.abs(e.z - P.z) < 0.8 + (e.boss ? 0.4 : 0) && hasLOS(e.x, e.y, P.x, P.y)) { hurtPlayer(Math.round(randInt(Math.random, e.d.dmg[0], e.d.dmg[1]) * e.dm)); const s = Gear.shield(); if (s && s.thorns && shieldUp() && e.state !== 'dead') damage(e, s.thorns, '#c4ccd6'); }
          }
          break;
        case 'strike': if (e.t >= e.d.strike) { e.state = 'recover'; e.t = 0; } break;
        case 'recover': if (e.t >= e.d.recover) { e.state = 'chase'; e.t = 0; } break;
      }
    }
    // keep monsters apart from each other and from the player
    const live = enemies.filter(e => e.state !== 'dead');
    for (let i = 0; i < live.length; i++) {
      const a = live[i];
      for (let j = i + 1; j < live.length; j++) {
        const b = live[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        const m = a.r + b.r + 0.05;
        if (d < m && d > 0.0001) { const p = (m - d) / 2; tryMove(a, a.x - dx / d * p, a.y - dy / d * p, a.r); tryMove(b, b.x + dx / d * p, b.y + dy / d * p, b.r); }
      }
      const dx = a.x - P.x, dy = a.y - P.y, d = Math.hypot(dx, dy), m = a.r + 0.35;
      if (d < m && d > 0.0001) tryMove(a, a.x + dx / d * (m - d), a.y + dy / d * (m - d), a.r);
    }
  }

  // ---------- Update ----------
  function start(n) {
    mode = 'dungeon'; things = []; lookThing = null;
    Gear.ensure(); generate(n); sw.t = -1; sw.queued = false; rb.phase = 'idle'; rb.loaded = true; eq.sword = Game.player.swordOn ? 1 : 0; eq.shield = shieldWanted() ? 1 : 0; P.hurt = 0; P.shake = 0; time = 0;
    Quests.onDepth(n);
    if (isWayLevel(n)) Game.attune(n);
  }
  function startTown(at) {
    mode = 'town'; lookThing = null;
    const t = Town.build();
    map = t.map; MW = t.MW; MH = t.MH; explored = new Uint8Array(MW * MH).fill(1); allocHeights(99); reach = new Uint8Array(MW * MH).fill(1);
    enemies = []; props = []; pickups = []; floaters = []; things = t.things;
    P.x = t.start.x; P.y = t.start.y; P.a = t.start.a; P.z = 0; P.ez = 0.5;
    flowTile = -1; sw.t = -1; sw.queued = false; P.hurt = 0; P.shake = 0; time = 0;
  }
  // villagers stroll about the square and stop when you're close
  function updateFolk(dt) {
    for (const t of things) {
      const w = t.wander; if (!w) continue;
      t.anim = t.anim || 0;
      if (Math.hypot(P.x - t.x, P.y - t.y) < 1.1) { t.moving = false; continue; }
      if (w.wait > 0) { w.wait -= dt; t.moving = false; continue; }
      if (w.tx == null) {
        for (let k = 0; k < 20; k++) {
          const x = w.x0 + Math.random() * (w.x1 - w.x0), y = w.y0 + Math.random() * (w.y1 - w.y0);
          if (!solidAt(x, y, 0.3) && !things.some(o => o !== t && o.r && Math.hypot(o.x - x, o.y - y) < o.r + 0.4)) { w.tx = x; w.ty = y; break; }
        }
        if (w.tx == null) { w.wait = 1; continue; }
      }
      const dx = w.tx - t.x, dy = w.ty - t.y, d = Math.hypot(dx, dy);
      if (d < 0.15) { w.tx = null; w.wait = 1.5 + Math.random() * 3; t.moving = false; continue; }
      const sp = 0.75 * dt, nx = t.x + dx / d * sp, ny = t.y + dy / d * sp;
      if (things.some(o => o !== t && o.r && Math.hypot(o.x - nx, o.y - ny) < o.r + 0.25)) { w.tx = null; w.wait = 0.5; continue; }
      const ox = t.x, oy = t.y;
      tryMove(t, nx, ny, 0.25);
      if (Math.hypot(t.x - ox, t.y - oy) < sp * 0.3) { w.tx = null; w.wait = 0.5; }
      t.moving = true; t.anim += dt * 2.2;
    }
  }

  function update(dt, input) {
    time += dt;
    if (!input) return;
    P.hurt = Math.max(0, P.hurt - dt); P.shake = Math.max(0, P.shake - dt);
    const k = input.keys;
    const turn = ((k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0)) * 2.6 * dt + input.mouseDX * 0.0024;
    P.a += turn;
    // free look: mouse / right thumb up and down, or Page Up / Page Down (Home levels the view)
    P.pitch = clamp((P.pitch || 0) - (input.mouseDY || 0) * 0.0022 + ((k.PageUp ? 1 : 0) - (k.PageDown ? 1 : 0)) * 1.4 * dt, -0.5, 0.5);
    if (k.Home) P.pitch = 0;
    const f = clamp((k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) - (input.stickY || 0), -1, 1);
    const s = clamp((k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0) + (input.stickX || 0), -1, 1);
    const dX = Math.cos(P.a), dY = Math.sin(P.a);
    let mx = dX * f - dY * s, my = dY * f + dX * s;
    const ml = Math.hypot(mx, my);
    P.moving = ml > 0;
    if (ml > 0) {
      const sh = Gear.shield(), sp = 3.0 * dt * Math.min(1, ml) / ml * (mode !== 'town' && sh && sh.slow && shieldUp() ? 1 - sh.slow : 1);
      const nx = P.x + mx * sp, ny = P.y + my * sp;
      const blocked = (x, y) => enemies.some(e => e.state !== 'dead' && Math.hypot(e.x - x, e.y - y) < 0.5) || things.some(t => t.r && Math.hypot(t.x - x, t.y - y) < t.r + 0.22);
      if (!blocked(nx, P.y)) tryMove(P, nx, P.y, 0.22);
      if (!blocked(P.x, ny)) tryMove(P, P.x, ny, 0.22);
      P.bob += dt * 9;
      P.stepT += dt; if (P.stepT > 0.42) { P.stepT = 0; Sfx.step(); }
    }
    for (const t of things) if (t.solid) {
      const dx = P.x - t.x, dy = P.y - t.y, dd = Math.hypot(dx, dy) || 0.001, m = t.solid + 0.22;
      if (dd < m) tryMove(P, t.x + dx / dd * m, t.y + dy / dd * m, 0.22);
    }
    if (mode !== 'town') {
      pushProps(P, 0.2); findLoot(); updateLoot(dt);
      for (const r of rooms) if (r.type && !r.seen && P.x >= r.x + 0.3 && P.x < r.x + r.w - 0.3 && P.y >= r.y + 0.3 && P.y < r.y + r.h - 0.3) { r.seen = true; if (RT[r.type].name) Game.toast(RT[r.type].name); }
    }
    P.ez += (P.z + 0.5 - P.ez) * Math.min(1, dt * 11);    // eye glides up and down steps
    if (mode === 'town') {
      if (input.pressed.KeyE && canUse()) { if (lookThing) Town.interact(lookThing); else Game.leaveTown(); return; }
      updateFolk(dt);
      return;
    }
    if (input.pressed.KeyQ) Game.drinkPotion();
    // sword (only while drawn)
    updateEquip(dt);
    const armed = Game.player.swordOn && eq.sword > 0.95;
    if (input.attack && !armed && eq.nag <= 0) { eq.nag = 2; Game.toast(Game.touch.on ? 'Tap the weapon button to draw it' : 'Press 1 to draw your weapon, 3 for your bow'); }
    if (Game.player.hand === 'ranged' && Gear.ranged()) updateRanged(dt, armed);
    else {
      if (input.attack && armed) { if (sw.t < 0) startSwing(); else if (sw.t > sw.dur * 0.4) sw.queued = true; }
      if (sw.t >= 0) {
        const prev = sw.t, hitAt = SW_HIT / SW_DUR * sw.dur; sw.t += dt;
        if (prev < hitAt && sw.t >= hitAt) doHit();
        if (sw.t >= sw.dur) { sw.t = -1; sw.dir *= -1; if (sw.queued) { sw.queued = false; startSwing(); } }
      }
    }
    // doors
    if (input.pressed.KeyE && canUse()) {
      if (lookThing && lookThing.use) { lookThing.use(); return; }
      if (lookType === EXIT) { if (bossAlive()) { P.shake = 0.15; Sfx.hurt(); } else Game.descend(level + 1); return; }
      if (lookType === ENTRANCE) { Game.surface(); return; }
    }
    const pt = (P.y | 0) * MW + (P.x | 0);
    if (pt !== flowTile) computeFlow(pt);
    updateEnemies(dt);
    updateBolts(dt);
    // pickups
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i]; p.t += dt;
      if (Math.hypot(p.x - P.x, p.y - P.y) < 0.55) {
        const pl = Game.player;
        if (p.type === 'gold') { pl.gold += p.amount; Sfx.coin(); floaters.push({ x: p.x, y: p.y, z: 0.3, text: '+' + p.amount + ' gold', color: '#ffd84a', t: 0 }); }
        else if (pl.hp >= pl.maxHp && pl.potions < Game.POTION_MAX) { pl.potions++; Sfx.coin(); floaters.push({ x: p.x, y: p.y, z: 0.3, text: '+1 potion', color: '#7ae08a', t: 0 }); }
        else { pl.hp = Math.min(pl.maxHp, pl.hp + p.amount); Sfx.potion(); floaters.push({ x: p.x, y: p.y, z: 0.3, text: '+' + p.amount + ' hp', color: '#ff8a7a', t: 0 }); }
        pickups.splice(i, 1);
      }
    }
    for (let i = floaters.length - 1; i >= 0; i--) { floaters[i].t += dt; if (floaters[i].t > 1.1) floaters.splice(i, 1); }
    // auto-map
    const r = 3;
    for (let y = Math.max(0, (P.y | 0) - r); y <= Math.min(MH - 1, (P.y | 0) + r); y++)
      for (let x = Math.max(0, (P.x | 0) - r); x <= Math.min(MW - 1, (P.x | 0) + r); x++) explored[y * MW + x] = 1;
  }

  // ---------- Rendering ----------
  let FOGK = 0.125;
  const fogF = d => clamp(1.18 - d * FOGK, 0, 1);

  // Monsters are 3D models (models.js). Pose comes from what each is doing; it turns to face where it's going,
  // or you when it attacks.
  const smooth = k => k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
  function poseOf(e) {
    const st = { t: time + e.seed * 10, ph: e.anim * Math.PI, wind: 0, hit: 0, dead: 0, mv: e.state === 'chase' ? 1 : 0, seed: e.seed };
    if (e.state === 'windup') st.wind = smooth(e.t / e.d.windup);
    else if (e.state === 'strike') { st.hit = Math.min(1, e.t / e.d.strike * 2.5); st.wind = 1 - st.hit; }
    else if (e.state === 'recover') st.hit = 1 - smooth(e.t / e.d.recover);
    else if (e.state === 'dead') st.dead = Math.min(1, e.deadT / 0.5);
    return st;
  }
  let lastMT = 0;
  function drawModels(dirX, dirY, plX, plY, flick) {
    const dt = clamp(time - lastMT, 0, 0.1), items = []; lastMT = time;
    for (const e of enemies) {
      if (e.seed == null) e.seed = Math.random();
      if (e.face == null) e.face = Math.atan2(P.y - e.y, P.x - e.x) + (e.seed - 0.5) * 2;
      let want = null;
      if (e.state === 'windup' || e.state === 'strike' || e.state === 'recover') want = Math.atan2(P.y - e.y, P.x - e.x);
      else if (e.state === 'chase' && e.hx != null) want = Math.atan2(e.hy, e.hx);
      if (want != null) { const df = Math.atan2(Math.sin(want - e.face), Math.cos(want - e.face)); e.face += df * Math.min(1, dt * 9); }
      e.proj = null;
      const dx = e.x - P.x, dy = e.y - P.y, dep = dirX * dx + dirY * dy;
      if (dep < -1.5 || dx * dx + dy * dy > 110) continue;
      const V = Models.variant(e.art || e.type), fly = e.d.fly && e.state !== 'dead' ? e.d.fly + Math.sin(time * 4 + e.anim) * 0.04 : 0;
      items.push({ e, kind: V.base, tint: V.tint, crown: V.crown, x: e.x, y: e.y, z0: e.z, z: e.z + fly, s: e.d.h, face: e.face, st: poseOf(e), flash: e.hurt > 0.06, minFog: e.boss ? 0.45 : 0, dep });
    }
    for (const p of props) {
      const dx = p.x - P.x, dy = p.y - P.y, dep = dirX * dx + dirY * dy;
      if (dep < -0.7 || dx * dx + dy * dy > 100 || (dep > 0.6 && Math.abs(dirX * dy - dirY * dx) > dep * FOV + 0.7)) continue;
      items.push({ kind: p.kind, tint: p.tint || null, x: p.x, y: p.y, z0: p.z, z: p.z, s: 1, face: p.face, st: { t: time, seed: p.seed, h: p.h, dead: 0, open: p.loot ? p.open : null, dress: p.dress, v: p.v }, flash: false, minFog: 0, dep, cache: p.open > 0 && p.open < 1 ? null : p.cache });
    }
    items.sort((a, b) => b.dep - a.dep);
    Models.draw(items, { W, H, horizon, px, dbuf, ox: P.x, oy: P.y, oz: P.ez, dirX, dirY, plX, plY, FOV, fogF, flick, tint: TINT });
  }


  // Dungeon renderer: each column walks the tiles front to back (DDA). In each tile it draws the visible part
  // of its floor and ceiling planes (exact per-pixel ray/plane hits, so ramps work), then at the boundary it
  // draws a step face if the next floor is higher, a lintel if the next ceiling is lower, or a wall. A per-
  // column [top, bot) window shrinks as nearer things cover the screen; dbuf keeps per-pixel depth for sprites.
  // Solid props: each is a few axis-aligned boxes, ray-traced per pixel against the depth buffer so they sit properly
  // among walls and sprites. Faces are textured and shaded like walls; texels with alpha 250 glow.
  function drawBoxes(dirX, dirY, plX, plY, flick) {
    const fi = Math.floor(time * 3) % 4;
    for (const t of things) if (t.boxes) for (const b of t.boxes) drawBox(t, b, fi, dirX, dirY, plX, plY, flick);
  }
  function drawBox(t, b, fi, dirX, dirY, plX, plY, flick) {
    const x0 = t.x - b.h, x1 = t.x + b.h, y0 = t.y - b.h, y1 = t.y + b.h, z0 = t.z0 + b.z0, z1 = t.z0 + b.z1;
    const ox = P.x, oy = P.y, oz = P.ez, tr = TINT[0], tg = TINT[1], tb = TINT[2];
    let xa = W, xb = -1, ya = H, yb = -1, behind = false;
    for (const cx of [x0, x1]) for (const cy of [y0, y1]) {
      const dx = cx - ox, dy = cy - oy, dep = dirX * dx + dirY * dy;
      if (dep < 0.05) { behind = true; continue; }
      const sx = (W / 2) * (1 + (dirX * dy - dirY * dx) / FOV / dep);
      xa = Math.min(xa, sx); xb = Math.max(xb, sx);
      for (const cz of [z0, z1]) { const sy = horizon + (oz - cz) * H / dep; ya = Math.min(ya, sy); yb = Math.max(yb, sy); }
    }
    if (behind) { xa = 0; xb = W - 1; ya = 0; yb = H - 1; }
    xa = Math.max(0, Math.floor(xa) - 1); xb = Math.min(W - 1, Math.ceil(xb) + 1); ya = Math.max(0, Math.floor(ya) - 1); yb = Math.min(H - 1, Math.ceil(yb) + 1);
    const sideT = Array.isArray(b.side) ? b.side[fi] : b.side, topT = b.top;
    for (let x = xa; x <= xb; x++) {
      const camX = 2 * x / W - 1, rdx = dirX + plX * camX, rdy = dirY + plY * camX;
      let txa, txb, tya, tyb;
      if (Math.abs(rdx) < 1e-9) { if (ox < x0 || ox > x1) continue; txa = -1e9; txb = 1e9; } else { const a1 = (x0 - ox) / rdx, a2 = (x1 - ox) / rdx; txa = Math.min(a1, a2); txb = Math.max(a1, a2); }
      if (Math.abs(rdy) < 1e-9) { if (oy < y0 || oy > y1) continue; tya = -1e9; tyb = 1e9; } else { const a1 = (y0 - oy) / rdy, a2 = (y1 - oy) / rdy; tya = Math.min(a1, a2); tyb = Math.max(a1, a2); }
      const hmin = Math.max(txa, tya), hmax = Math.min(txb, tyb);
      if (hmax < hmin || hmax < 0.05) continue;
      for (let y = ya; y <= yb; y++) {
        const rdz = -(y - horizon) / H;
        let tza, tzb;
        if (Math.abs(rdz) < 1e-9) { if (oz < z0 || oz > z1) continue; tza = -1e9; tzb = 1e9; } else { const a1 = (z0 - oz) / rdz, a2 = (z1 - oz) / rdz; tza = Math.min(a1, a2); tzb = Math.max(a1, a2); }
        const tmin = Math.max(hmin, tza), tmax = Math.min(hmax, tzb);
        if (tmax < tmin || tmin < 0.05) continue;
        const i = y * W + x;
        if (dbuf[i] <= tmin) continue;
        const hx = ox + rdx * tmin, hy = oy + rdy * tmin, hz = oz + rdz * tmin;
        let tex, u, v, sh;
        if (tmin === tza) { tex = topT; u = (hx - x0) / (x1 - x0); v = (hy - y0) / (y1 - y0); sh = rdz < 0 ? 1 : 0.45; }
        else if (tmin === txa) { tex = sideT; u = (hy - y0) / (y1 - y0); v = (z1 - hz) / (z1 - z0); sh = rdx > 0 ? 0.74 : 0.92; }
        else { tex = sideT; u = (hx - x0) / (x1 - x0); v = (z1 - hz) / (z1 - z0); sh = rdy > 0 ? 0.62 : 0.84; }
        const c = tex.data[Math.min(tex.h - 1, Math.max(0, (v * tex.h) | 0)) * tex.w + Math.min(tex.w - 1, Math.max(0, (u * tex.w) | 0))];
        if ((c >>> 24) === 250) px[i] = (c | 0xff000000) >>> 0;
        else {
          const f = Math.min(1, fogF(tmin) * flick) * sh;
          px[i] = 0xff000000 | ((((c >> 16) & 255) * f * tb) << 16) | ((((c >> 8) & 255) * f * tg) << 8) | ((c & 255) * f * tr);
        }
        dbuf[i] = tmin;
      }
    }
  }

  function castDungeon(dirX, dirY, plX, plY, flick) {
    px.fill(0xff000000); dbuf.fill(1e9);
    const eye = P.ez, hz = horizon, posX = P.x, posY = P.y, fl = WT.floor, ce = WT.ceil, tr = TINT[0], tg = TINT[1], tb = TINT[2];
    const shade = (c, f, side) => {
      const k = f * side;
      return 0xff000000 | ((((c >> 16) & 255) * k * tb) << 16) | ((((c >> 8) & 255) * k * tg) << 8) | ((c & 255) * k * tr);
    };
    lookDist = 99; lookType = 0;
    for (let x = 0; x < W; x++) {
      const camX = 2 * x / W - 1, rdx = dirX + plX * camX, rdy = dirY + plY * camX;
      let mx = posX | 0, my = posY | 0, i = my * MW + mx;
      const ddx = rdx === 0 ? 1e30 : Math.abs(1 / rdx), ddy = rdy === 0 ? 1e30 : Math.abs(1 / rdy);
      let stx, sty, sdx, sdy;
      if (rdx < 0) { stx = -1; sdx = (posX - mx) * ddx; } else { stx = 1; sdx = (mx + 1 - posX) * ddx; }
      if (rdy < 0) { sty = -1; sdy = (posY - my) * ddy; } else { sty = 1; sdy = (my + 1 - posY) * ddy; }
      let top = 0, bot = H, tIn = 0.0005;
      zbuf[x] = 1e9;
      for (let g = 0; g < 200; g++) {
        let tOut, side;
        if (sdx < sdy) { tOut = sdx; sdx += ddx; mx += stx; side = 0; } else { tOut = sdy; sdy += ddy; my += sty; side = 1; }
        // floor and ceiling of tile i are linear along the ray: z(t) = a + b t
        const ox = posX - (i % MW) - 0.5, oy = posY - ((i / MW) | 0) - 0.5;
        const fa = FB[i] + FSX[i] * ox + FSY[i] * oy, fb = FSX[i] * rdx + FSY[i] * rdy;
        const ca = CB[i] + CSX[i] * ox + CSY[i] * oy, cb = CSX[i] * rdx + CSY[i] * rdy;
        const zIn = fa + fb * tIn, zOut = fa + fb * tOut, cIn = ca + cb * tIn, cOut = ca + cb * tOut;
        // floor span
        const yfIn = hz + (eye - zIn) * H / tIn, yfOut = hz + (eye - zOut) * H / tOut;
        if (yfOut < yfIn) {
          const ya = Math.max(top, Math.ceil(yfOut - 0.5)), yb = Math.min(bot - 1, Math.floor(yfIn - 0.5));
          for (let y = ya; y <= yb; y++) {
            const t = (eye - fa) / (fb + (y + 0.5 - hz) / H);
            const f = Math.min(1, fogF(t) * flick), wx = posX + rdx * t, wy = posY + rdy * t;
            const o = y * W + x;
            px[o] = shade(fl[((((wy * TEXN) | 0) & 63) << 6) | (((wx * TEXN) | 0) & 63)], f, 1); dbuf[o] = t;
          }
          bot = Math.min(bot, Math.max(top, ya));
        }
        // ceiling span
        const ycIn = hz + (eye - cIn) * H / tIn, ycOut = hz + (eye - cOut) * H / tOut;
        if (ycOut > ycIn) {
          const ya = Math.max(top, Math.ceil(ycIn - 0.5)), yb = Math.min(bot - 1, Math.floor(ycOut - 0.5));
          for (let y = ya; y <= yb; y++) {
            const t = (eye - ca) / (cb + (y + 0.5 - hz) / H);
            const f = Math.min(1, fogF(t) * flick), wx = posX + rdx * t, wy = posY + rdy * t;
            const o = y * W + x;
            px[o] = shade(ce[((((wy * TEXN) | 0) & 63) << 6) | (((wx * TEXN) | 0) & 63)], f, 1); dbuf[o] = t;
          }
          top = Math.max(top, Math.min(bot, yb + 1));
        }
        if (top >= bot || fogF(tOut) <= 0.005) break;
        // next tile
        const out = mx < 0 || my < 0 || mx >= MW || my >= MH;
        const ni = out ? -1 : my * MW + mx, t = out ? 1 : map[ni];
        const bx = posX + rdx * tOut, by = posY + rdy * tOut;
        let wallX = side === 0 ? by : bx; wallX -= Math.floor(wallX);
        let texX = (wallX * TEXN) | 0;
        if (side === 0 && rdx > 0) texX = 63 - texX;
        if (side === 1 && rdy < 0) texX = 63 - texX;
        const fog = Math.min(1, fogF(tOut) * flick), sd = side === 1 ? 0.78 : 1, k = H / tOut;
        // a vertical face at distance tOut between heights z0 (low) and z1 (high), clipped to the window
        const face = (z0, z1, door) => {
          const ya = Math.max(top, Math.ceil(hz + (eye - z1) * k - 0.5)), yb = Math.min(bot - 1, Math.floor(hz + (eye - z0) * k - 0.5));
          for (let y = ya; y <= yb; y++) {
            const z = eye - (y + 0.5 - hz) / k, o = y * W + x;
            let c;
            if (door && z - z0 < 1) c = WT[t][((((1 - (z - z0)) * 64) | 0) & 63) << 6 | texX];
            else c = (t === 4 ? WT[4] : WT[1])[((((64 - z) * 64) | 0) & 63) << 6 | texX];
            px[o] = shade(c, door && z - z0 < 1 ? Math.min(1, fog * 1.25 + 0.08) : fog, sd); dbuf[o] = tOut;
          }
          return [ya, yb];
        };
        if (out || t !== 0) {
          face(zOut, cOut, t === EXIT || t === ENTRANCE);
          zbuf[x] = tOut;
          if (x === (W >> 1)) { lookDist = tOut; lookType = t; }
          break;
        }
        const zB = floorI(ni, bx, by), cB = ceilI(ni, bx, by);
        if (zB > zOut + 0.001) { const [ya] = face(zOut, zB, false); bot = Math.min(bot, Math.max(top, ya)); }
        if (cB < cOut - 0.001) { const [, yb] = face(cB, cOut, false); top = Math.max(top, Math.min(bot, yb + 1)); }
        if (top >= bot) break;
        i = ni; tIn = tOut;
      }
    }
  }

  function render(ctx, cw, ch) {
    const dirX = Math.cos(P.a), dirY = Math.sin(P.a), plX = -dirY * FOV, plY = dirX * FOV;
    const town = mode === 'town';
    horizon = H / 2 + Math.tan(P.pitch || 0) * H + (P.moving ? Math.sin(P.bob) * 1.6 : 0) + (P.shake > 0 ? (Math.random() - 0.5) * P.shake * 14 : 0);
    const flick = town ? 1 : 1 + Math.sin(time * 9.1) * 0.025 + Math.sin(time * 23.3) * 0.015;
    const posX = P.x, posY = P.y, fl = town ? TT.cobble : Art.tex.floor, ce = Art.tex.ceil;
    const rx0 = dirX - plX, ry0 = dirY - plY, rx1 = dirX + plX, ry1 = dirY + plY, half = H * 0.5;
    const tfog = d => clamp(1.1 - d * 0.045, 0.3, 1);
    const sky = TT.sky, SKYW = TT.SKYW, SKYH = TT.SKYH;
    const skyBase = P.a / (Math.PI * 2) * SKYW;

    if (!town) { castDungeon(dirX, dirY, plX, plY, flick); drawBoxes(dirX, dirY, plX, plY, flick); drawModels(dirX, dirY, plX, plY, flick); }
    // town: flat floor + sky, two-storey walls
    if (town) for (let y = 0; y < H; y++) {
      const p = y - horizon, row = y * W;
      if (town && p < 0.5) {
        const sr = clamp(Math.floor(y - horizon + SKYH), 0, SKYH - 1) * SKYW;
        for (let x = 0; x < W; x++) px[row + x] = sky[sr + ((((skyBase + angOff[x] / (Math.PI * 2) * SKYW) | 0) % SKYW) + SKYW) % SKYW];
        continue;
      }
      const dist = Math.abs(p) < 0.5 ? 1e9 : half / Math.abs(p);
      const sx = dist * (rx1 - rx0) / W, sy = dist * (ry1 - ry0) / W;
      let fx = posX + dist * rx0, fy = posY + dist * ry0;
      if (town) {
        const f = tfog(dist), hr = HR * (1 - f), hg = HG * (1 - f), hb = HB * (1 - f);
        for (let x = 0; x < W; x++) {
          const c = fl[((((fy * TEXN) | 0) & 63) << 6) | (((fx * TEXN) | 0) & 63)];
          px[row + x] = 0xff000000 | ((((c >> 16) & 255) * f + hb) << 16) | ((((c >> 8) & 255) * f + hg) << 8) | ((c & 255) * f + hr);
          fx += sx; fy += sy;
        }
        continue;
      }
      const f = Math.min(1, fogF(dist) * flick);
      if (f <= 0.01) { px.fill(0xff000000, row, row + W); continue; }
      const fr = f, fg = f * 0.92, fb = f * 0.8;
      const tex = p > 0 ? fl : ce;
      for (let x = 0; x < W; x++) {
        const c = tex[((((fy * TEXN) | 0) & 63) << 6) | (((fx * TEXN) | 0) & 63)];
        px[row + x] = 0xff000000 | ((((c >> 16) & 255) * fb) << 16) | ((((c >> 8) & 255) * fg) << 8) | ((c & 255) * fr);
        fx += sx; fy += sy;
      }
    }

    // walls
    if (town) for (let x = 0; x < W; x++) {
      const camX = 2 * x / W - 1, rdx = dirX + plX * camX, rdy = dirY + plY * camX;
      let mx = posX | 0, my = posY | 0;
      const ddx = rdx === 0 ? 1e30 : Math.abs(1 / rdx), ddy = rdy === 0 ? 1e30 : Math.abs(1 / rdy);
      let stx, sty, sdx, sdy;
      if (rdx < 0) { stx = -1; sdx = (posX - mx) * ddx; } else { stx = 1; sdx = (mx + 1 - posX) * ddx; }
      if (rdy < 0) { sty = -1; sdy = (posY - my) * ddy; } else { sty = 1; sdy = (my + 1 - posY) * ddy; }
      let side = 0, t = 1;
      for (let g = 0; g < 256; g++) {
        if (sdx < sdy) { sdx += ddx; mx += stx; side = 0; } else { sdy += ddy; my += sty; side = 1; }
        if (mx < 0 || my < 0 || mx >= MW || my >= MH) { t = town ? 3 : 1; break; }
        t = map[my * MW + mx]; if (t) break;
      }
      const perp = Math.max(0.0001, side === 0 ? sdx - ddx : sdy - ddy);
      zbuf[x] = perp;
      if (x === (W >> 1)) { lookDist = perp; lookType = t; }
      const lineH = H / perp;
      let wallX = side === 0 ? posY + perp * rdy : posX + perp * rdx; wallX -= Math.floor(wallX);
      let texX = (wallX * TEXN) | 0;
      if (side === 0 && rdx > 0) texX = 63 - texX;
      if (side === 1 && rdy < 0) texX = 63 - texX;
      const step = TEXN / lineH;
      if (town) {
        const bottom = horizon + lineH / 2, top = bottom - lineH * 2;
        const f = tfog(perp), lit = f * (side === 1 ? 0.8 : 1), hr = HR * (1 - f), hg = HG * (1 - f), hb = HB * (1 - f);
        const up = TOWN_UP[t] || TOWN_UP[3], lo = TOWN_LO[t] || TOWN_LO[3];
        const y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(H - 1, Math.floor(bottom));
        let tp = (y0 - top) * step;
        for (let y = y0; y <= y1; y++) {
          const ti = tp | 0, c = (ti < 64 ? up : lo)[((ti & 63) << 6) | texX]; tp += step;
          px[y * W + x] = 0xff000000 | ((((c >> 16) & 255) * lit + hb) << 16) | ((((c >> 8) & 255) * lit + hg) << 8) | ((c & 255) * lit + hr);
        }
        continue;
      }
      const top = horizon - lineH / 2;
      const tex = WT[t] || WT[1];
      let f = Math.min(1, fogF(perp) * flick) * (side === 1 ? 0.78 : 1);
      if (t === EXIT || t === ENTRANCE) f = Math.min(1, f * 1.25 + 0.08);
      const fr = f, fg = f * 0.92, fb = f * 0.8;
      const y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(H - 1, Math.floor(horizon + lineH / 2));
      let tp = (y0 - top) * step;
      for (let y = y0; y <= y1; y++) {
        const c = tex[(((tp | 0) & 63) << 6) | texX]; tp += step;
        px[y * W + x] = 0xff000000 | ((((c >> 16) & 255) * fb) << 16) | ((((c >> 8) & 255) * fg) << 8) | ((c & 255) * fr);
      }
    }

    // sprites
    const list = [];
    for (const b of bolts) { const h = b.mine ? 0.16 : 0.3; list.push({ x: b.x, y: b.y, f: Art.bolt[b.kind][Math.floor(time * 12) & 1], h, z: 0, az: b.z - h / 2, bright: true }); }
    for (const e of enemies) if (e.state !== 'dead' && (e.burn > 0 || e.chill > 0)) list.push({ x: e.x - dirX * (e.r + 0.08), y: e.y - dirY * (e.r + 0.08), f: Art.bolt[e.burn > 0 ? 'fire' : 'ice'][Math.floor(time * 10) & 1], h: 0.2, z: 0, az: e.z + (e.d.fly || 0) + e.d.h * 0.78, bright: true });
    for (const p of pickups) list.push({ x: p.x, y: p.y, f: p.type === 'gold' ? Art.gold : Art.potion, h: 0.2, z: 0.03 + Math.abs(Math.sin(p.t * 3)) * 0.05 });
    for (const t of things) list.push({ x: t.x, y: t.y, f: t.frame(time), h: t.h, z: 0, ref: t, talk: !!t.prompt, bright: !!t.bright });
    for (const s of list) { const dx = s.x - posX, dy = s.y - posY; s.depth = dirX * dx + dirY * dy; s.tx = (dirX * dy - dirY * dx) / FOV; s.fz = town ? 0 : s.az != null ? s.az : floorAt(s.x, s.y); }
    const eyeZ = town ? 0.5 : P.ez;
    list.sort((a, b) => b.depth - a.depth);
    lookThing = mode === 'dungeon' && lootLook ? lootLook.ref : null;
    for (const s of list) {
      if (s.depth < 0.15) continue;
      const fr = s.f, fw = fr.w, fh = fr.h, data = fr.data;
      const scrX = (W / 2) * (1 + s.tx / s.depth);
      const sh = s.h * H / s.depth, swd = sh * fw / fh;
      const bottom = horizon + (eyeZ - s.fz - s.z) * H / s.depth, top = bottom - sh;
      const x0 = scrX - swd / 2;
      if (s.ref) s.ref.proj = { x: scrX, top, depth: s.depth };
      if (s.talk && s.depth < 2.0 && Math.abs(scrX - W / 2) < Math.max(swd * 0.3, 6) && s.depth < zbuf[W >> 1] + 0.2) lookThing = s.ref;
      const xa = Math.max(0, Math.ceil(x0)), xb = Math.min(W - 1, Math.floor(x0 + swd));
      const ya = Math.max(0, Math.ceil(top)), yb = Math.min(H - 1, Math.floor(bottom));
      if (xa > xb || ya > yb) continue;
      let ffr, ffg, ffb, hr = 0, hg = 0, hb = 0;
      if (town) { const f = tfog(s.depth); ffr = ffg = ffb = f; hr = HR * (1 - f); hg = HG * (1 - f); hb = HB * (1 - f); }
      else { const f = s.bright ? 1 : Math.min(1, Math.max(s.ref && s.ref.boss ? 0.45 : 0, fogF(s.depth)) * flick); ffr = s.bright ? 1 : f * TINT[0]; ffg = s.bright ? 1 : f * TINT[1]; ffb = s.bright ? 1 : f * TINT[2]; }
      for (let x = xa; x <= xb; x++) {
        if (town && s.depth >= zbuf[x]) continue;
        const u = Math.min(fw - 1, ((x - x0) / swd * fw) | 0);
        for (let y = ya; y <= yb; y++) {
          if (!town && dbuf[y * W + x] < s.depth) continue;
          const v = Math.min(fh - 1, ((y - top) / sh * fh) | 0);
          const c = data[v * fw + u];
          const al = c >>> 24;
          if (al < 128) continue;
          px[y * W + x] = s.flash ? 0xffd8d8ff : al === 250 && !town ? (c | 0xff000000) >>> 0
            : 0xff000000 | ((((c >> 16) & 255) * ffb + hb) << 16) | ((((c >> 8) & 255) * ffg + hg) << 8) | ((c & 255) * ffr + hr);
        }
      }
    }

    bctx.putImageData(img, 0, 0);
    if (!town) drawArms(bctx, flick);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(buf, 0, 0, cw, ch);
    ctx.imageSmoothingEnabled = true;
    drawOverlay(ctx, cw, ch, dirX, dirY);
  }

  function project(x, y, z, dirX, dirY) {
    const dx = x - P.x, dy = y - P.y, depth = dirX * dx + dirY * dy;
    if (depth < 0.2) return null;
    const sx = (W / 2) * (1 + ((dirX * dy - dirY * dx) / FOV) / depth);
    if (sx < 0 || sx >= W) return null;
    const town = mode === 'town', sy = horizon + ((town ? 0.5 : P.ez) - (town ? 0 : floorAt(x, y)) - z) * H / depth;
    if (town ? depth > zbuf[sx | 0] : dbuf[clamp(sy | 0, 0, H - 1) * W + (sx | 0)] < depth - 0.3) return null;
    return { x: sx, y: sy, depth };
  }

  // ---------- 3D sword + shield (see viewmodel.js) ----------
  // Attacks are keyframed like first-person melee games do it: the hand follows a smooth curve in front
  // of the chest (Catmull-Rom through the keys), the blade direction is blended between keys, and the edge
  // turns into whatever direction the blade is moving, so cuts always lead with the edge.
  // Timing: slow wind-up, fast strike, short follow-through, unhurried return to guard.
  // p = hand position, d = blade direction (camera space: x right, y up, z forward).
  const vn = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const vdot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const vcross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const SHOULDER = [0.28, -0.62, 0.08], BLADE = 0.56, CUT_N = vn([-0.12, 1, 0]);   // slash plane: nearly flat, dipping a touch to the left
  const GUARD = { p: [0.24, -0.29, 0.64], d: vn([-0.15, 1, 0.42]) };
  const ease = { io: t => t * t * (3 - 2 * t), in: t => t * t, out: t => 1 - (1 - t) * (1 - t), lin: t => t };
  // slash: the whole arm swings from the shoulder SS like a rigid lever, and the blade is locked to it at a fixed
  // wrist angle - it never turns in the hand. Keys give the arm direction; hand = SS + A * ARM_L.
  const SS = [0.3, -0.27, 0.3], ARM_L = 0.55, WRIST = 0.06;
  const lockedBlade = A => { const q = vn(vcross(CUT_N, A));
    return vn(A.map((x, k) => x * Math.cos(WRIST) + q[k] * Math.sin(WRIST))); };
  const ak = (u, a, e) => { const A = vn(a); return { u, p: SS.map((x, k) => x + A[k] * ARM_L), d: lockedBlade(A), e }; };
  const ATTACKS = {
    // forehand slash: arm and sword swing as ONE rigid piece about the shoulder (see slashKeys) -
    // the blade never turns in the hand; the whole arm carries it from upper right, across, to lower left
    1: [{ u: 0, ...GUARD, e: 'io' }, ak(0.3, [0.95, 0.14, 0.1], 'in'), ak(0.4, [0.5, 0.12, 0.85], 'lin'),
        ak(0.47, [-0.3, 0.08, 0.95], 'lin'), ak(0.55, [-0.85, 0.02, 0.52], 'out'), ak(0.66, [-0.95, -0.04, 0.25], 'io'),
        { u: 1, ...GUARD }],
    // thrust: fist drawn back low, point tipped up; drive it out and up at the foe with the wrist on top
    // (forearm lies behind the fist, see drawArms), hold, recover
    [-1]: [{ u: 0, ...GUARD, e: 'io' },
        { u: 0.3, p: [0.3, -0.48, 0.42], d: vn([-0.25, 0.4, 1]), e: 'out' },
        { u: 0.42, p: [0.12, -0.37, 0.82], d: vn([-0.3, 0.25, 1]), e: 'lin' },
        { u: 0.58, p: [0.13, -0.38, 0.79], d: vn([-0.3, 0.25, 1]), e: 'io' },
        { u: 1, ...GUARD }],
  };
  const cr = (a, b, c, d, t) => { const t2 = t * t, t3 = t2 * t; return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3); };
  function sample(K, u) {
    let i = 0; while (i < K.length - 2 && u > K[i + 1].u) i++;
    const t = ease[K[i].e || 'io'](clamp((u - K[i].u) / (K[i + 1].u - K[i].u), 0, 1));
    const A = K[Math.max(0, i - 1)], B = K[i], C = K[i + 1], D = K[Math.min(K.length - 1, i + 2)];
    const p = [0, 1, 2].map(k => cr(A.p[k], B.p[k], C.p[k], D.p[k], t));
    const d = vn([0, 1, 2].map(k => cr(A.d[k], B.d[k], C.d[k], D.d[k], t)));
    return { p, d };
  }
  function swordFrame() {
    const K = sw.t >= 0 ? ATTACKS[sw.dir] : null, u = K ? clamp(sw.t / sw.dur, 0, 1) : 0;
    const P0 = K ? sample(K, u) : GUARD;
    // edge: at rest the flat faces you; while moving, the edge turns into the motion
    let e = [1, 0, 0.25];
    const lock = K && sw.dir === 1 ? smooth(clamp((u - 0.1) / 0.2, 0, 1)) * (1 - smooth(clamp((u - 0.66) / 0.3, 0, 1))) : 0;
    if (lock > 0) {   // re-lock the blade to the arm exactly, every frame
      const L = lockedBlade(vn(P0.p.map((x, k) => x - SS[k])));
      P0.d = vn(P0.d.map((x, k) => x * (1 - lock) + L[k] * lock));
    }
    if (K && sw.dir === 1) {
      // slash: keep the flat facing across the cut (plane through the view axis and the up-right to down-left
      // diagonal), so the blade is seen edge-on and the edge leads all the way through
      const w = smooth(clamp(u / 0.25, 0, 1)) * (1 - smooth(clamp((u - 0.66) / 0.3, 0, 1)));
      const cut = vcross(P0.d, CUT_N);
      if (vdot(cut, e) < 0) cut.forEach((x, k) => cut[k] = -x);
      e = e.map((x, k) => x * (1 - w) + cut[k] * w);
    } else if (K) {
      const a = sample(K, Math.max(0, u - 0.01)), b = sample(K, Math.min(1, u + 0.01));
      let v = [0, 1, 2].map(k => (b.p[k] + b.d[k] * BLADE) - (a.p[k] + a.d[k] * BLADE));
      v = v.map((x, k) => x - P0.d[k] * vdot(v, P0.d));
      const sp = Math.hypot(v[0], v[1], v[2]) / 0.02, w = clamp((sp - 1) / 4, 0, 1);
      if (w > 0) { v = vn(v); if (vdot(v, e) < 0) v = v.map(x => -x); e = e.map((x, k) => x * (1 - w) + v[k] * w); }
    }
    const d = P0.d, X = vn(e.map((x, k) => x - d[k] * vdot(e, d))), Z = vcross(X, d);
    return { p: P0.p, m: [X, d, Z] };
  }
  // equip: 1 = sword, 2 = shield. vis slides each one up into view / down out of it.
  const eq = { sword: 1, shield: 1, nag: 0 };
  const shieldWanted = () => Game.player.shieldOn && !!Gear.shield() && !Gear.bothHands();
  const shieldUp = () => shieldWanted() && eq.shield > 0.9;
  const ammoLine = () => { const k = Gear.ammoSel(); return k ? `${Gear.AMMO[k].name} ×${Game.player.ammo[k] || 0}` : ''; };
  function updateEquip(dt) {
    const pl = Game.player;
    if (input.pressed.Digit1) {
      const n = Gear.melee().name;
      if (pl.hand !== 'melee') { pl.hand = 'melee'; pl.swordOn = true; eq.sword = 0; Game.toast(`${n} drawn`); }
      else { pl.swordOn = !pl.swordOn; Game.toast(pl.swordOn ? `${n} drawn` : `${n} put away`); }
      sw.t = -1; sw.queued = false; Sfx.step();
    }
    if (input.pressed.Digit3 || input.pressed.KeyR) {
      const r = Gear.ranged();
      if (!r) Game.toast('You have no bow. Wren the bowyer in Brackenford sells them.');
      else if (pl.hand !== 'ranged') { pl.hand = 'ranged'; pl.swordOn = true; eq.sword = 0; sw.t = -1; rb.phase = 'idle'; rb.t = 0; Sfx.step(); Game.toast(`${r.name} ready · ${ammoLine() || 'no ' + r.ammo + 's'}`); }
      else { const k = Gear.cycleAmmo(); Sfx.step(); Game.toast(k ? ammoLine() : `No ${r.ammo}s left`); }
    }
    if (input.pressed.Digit2) {
      const s = Gear.shield();
      if (!s) Game.toast('You carry no shield. Brannoc the armourer sells them.');
      else if (Gear.bothHands()) Game.toast(`Your ${(pl.hand === 'ranged' ? Gear.ranged() : Gear.melee()).name} needs both hands`);
      else { pl.shieldOn = !pl.shieldOn; Sfx.step(); Game.toast(pl.shieldOn ? `${s.name} raised (blocks ${Math.round(s.block * 100)}% of damage)` : `${s.name} slung on your back`); }
    }
    eq.sword = clamp(eq.sword + (pl.swordOn ? 1 : -1) * dt * 4, 0, 1);
    eq.shield = clamp(eq.shield + (shieldWanted() ? 1 : -1) * dt * 4, 0, 1);
    eq.nag = Math.max(0, eq.nag - dt);
  }
  function drawArms(g, flick) {
    const walk = P.moving ? Math.sin(P.bob) : 0, bobX = walk * 0.018, bobY = -Math.abs(walk) * 0.025;
    const fr = swordFrame(), u = sw.t >= 0 ? sw.t / sw.dur : 0, pl = Game.player, shd = Gear.shield();
    const brace = sw.t >= 0 ? Math.sin(Math.PI * clamp(u * 1.4, 0, 1)) : 0;    // shield dips and tucks a little while you strike (moves only - turning it made the planks flicker)
    const hs = 1 - eq.sword, hd = 1 - eq.shield, list = [];
    // the back of the shield faces you (planks, straps, grip); its painted face points out at the foe
    if (eq.shield > 0.01 && shd) list.push(['shield', { x: (pl.shield === 'tower' ? -0.06 : 0) - 0.41 - brace * 0.03 - hd * 0.1 + bobX * 0.7, y: -0.39 - brace * 0.035 - hd * 0.45 + bobY, z: 0.72 - brace * 0.03, pitch: 0.15 + hd * 0.4, yaw: Math.PI - 0.45, roll: 0.12, s: 0.72 }, Viewmodel.shield(pl.shield, shd.model)]);
    if (pl.hand === 'ranged' && Gear.ranged()) {
      const r = Gear.ranged(), am = Gear.ammoSel(), a = am && Gear.AMMO[am], have = a && pl.ammo[am] > 0;
      if (r.ammo === 'arrow') {
        const draw = rb.phase === 'draw' ? smooth(clamp(rb.t / r.draw, 0, 1)) : 0, snap = rb.phase === 'after' ? 1 - rb.t / 0.3 : 0;
        const B = Viewmodel.bow(r.model, draw, have && rb.phase !== 'after', a);
        list.push(['bow', { x: -0.2 + bobX + draw * 0.04, y: -0.05 + bobY - hs * 0.6, z: 0.85 + snap * 0.03, pitch: 0, yaw: 0.16 - draw * 0.04, roll: 0.3 - draw * 0.1, s: 0.42,
          hand: [0, 0, 0], shoulder: [-0.62, -0.32, 0.38], hand2: B.nock, shoulder2: [0.36, -0.42, 0.3], short2: 0.13 }, B.parts]);
      } else {
        const load = rb.loaded ? 1 : rb.phase === 'reload' ? smooth(clamp(rb.t / r.draw, 0, 1)) : 0;
        const kick = rb.phase === 'reload' ? Math.max(0, 1 - rb.t / 0.2) : 0, dip = rb.phase === 'reload' ? Math.sin(Math.PI * clamp((rb.t - 0.15) / (r.draw - 0.15), 0, 1)) : 0;
        const X = Viewmodel.xbow(r.model, load, rb.loaded && have, a);
        list.push(['xbow', { x: 0.09 + bobX, y: -0.13 + bobY - hs * 0.6 - dip * 0.14, z: 0.45 - kick * 0.06, pitch: -kick * 0.22 + dip * 0.45, yaw: -0.03, roll: dip * 0.3, s: 0.62,
          hand: [0, -0.05, -0.08], shoulder: [0.32, -0.64, 0.06], hand2: [0, -0.03, 0.18], shoulder2: [-0.3, -0.66, 0.12] }, X.parts]);
      }
      const tint = mode === 'town' ? [1, 1, 1] : [1.08 * flick, 0.9 * flick, 0.72 * flick];
      Viewmodel.draw(g, W, H, list, tint);
      return;
    }
    // in the thrust the forearm lies flat behind the fist (wrist on top), running back to the lower-right corner
    const over = sw.t >= 0 && sw.dir === -1 ? smooth(clamp(u / 0.3, 0, 1)) * (1 - smooth(clamp((u - 0.6) / 0.4, 0, 1))) : 0;
    const hx = fr.p[0] + bobX, hy = fr.p[1] + bobY - hs * 0.5, hz = fr.p[2];
    // in the slash the arm is drawn from the swing shoulder SS, so arm and blade move as one piece
    const arc = sw.t >= 0 && sw.dir === 1 ? smooth(clamp((u - 0.1) / 0.2, 0, 1)) * (1 - smooth(clamp((u - 0.66) / 0.3, 0, 1))) : 0;
    const base = [0, 1, 2].map(k => lerp([SHOULDER[0] + bobX, SHOULDER[1] + bobY - hs * 0.5, SHOULDER[2]][k], [SS[0] + bobX, SS[1] + bobY, SS[2]][k], arc));
    const sh = [lerp(base[0], hx + 0.25, over), lerp(base[1], hy + 0.05, over), lerp(base[2], hz - 0.45, over)];
    const wpn = Gear.melee();
    if (eq.sword > 0.01) list.push(['sword', { m: fr.m, s: 0.62, x: hx, y: hy, z: hz, shoulder: sh, hand2: wpn.two ? [0, -0.28, 0] : null, shoulder2: wpn.two ? [-0.3 + bobX, -0.66 + bobY, 0.1] : null }, Viewmodel.weapon(pl.melee, wpn.model)]);
    const tint = mode === 'town' ? [1, 1, 1] : [1.08 * flick, 0.9 * flick, 0.72 * flick];
    if (list.length) Viewmodel.draw(g, W, H, list, tint);
  }

  function drawOverlay(ctx, cw, ch, dirX, dirY) {
    const sx = cw / W, sy = ch / H;
    // health bars over damaged monsters
    for (const e of enemies) {
      if (e.state === 'dead' || e.showHp <= 0 || !e.proj) continue;
      const p = project(e.x, e.y, e.d.h + 0.12 + (e.d.fly || 0), dirX, dirY); if (!p) continue;
      const w = Math.max(30, 70 / p.depth), x = p.x * sx - w / 2, y = p.y * sy;
      ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(x - 1, y - 1, w + 2, 7);
      ctx.fillStyle = '#c33'; ctx.fillRect(x, y, w * e.hp / e.maxHp, 5);
    }
    // floating numbers
    ctx.textAlign = 'center';
    for (const f of floaters) {
      const p = project(f.x, f.y, f.z + f.t * 0.35, dirX, dirY); if (!p) continue;
      ctx.globalAlpha = clamp(1.3 - f.t, 0, 1);
      ctx.font = `bold ${Math.round(clamp(30 / p.depth, 14, 30))}px Georgia, serif`;
      ctx.fillStyle = '#000'; ctx.fillText(f.text, p.x * sx + 2, p.y * sy + 2);
      ctx.fillStyle = f.color; ctx.fillText(f.text, p.x * sx, p.y * sy);
    }
    ctx.globalAlpha = 1; ctx.textAlign = 'left';

    // boss health bar
    if (mode === 'dungeon' && bossAlive() && (bossRef.state !== 'idle' || bossRef.hp < bossRef.maxHp)) {
      const w = Math.min(cw * 0.5, 460), x = cw / 2 - w / 2, y = 22;
      ctx.textAlign = 'center'; ctx.font = 'bold 18px Georgia, serif';
      ctx.fillStyle = '#000'; ctx.fillText(bossRef.d.name, cw / 2 + 2, y + 2); ctx.fillStyle = bossRef.boss === 'boss' ? '#ff9a6a' : '#e8cf8a'; ctx.fillText(bossRef.d.name, cw / 2, y);
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(x - 2, y + 8, w + 4, 14);
      ctx.fillStyle = '#5a1010'; ctx.fillRect(x, y + 10, w, 10);
      ctx.fillStyle = '#d03a2a'; ctx.fillRect(x, y + 10, w * bossRef.hp / bossRef.maxHp, 10);
      ctx.fillStyle = 'rgba(255,255,255,0.25)'; ctx.fillRect(x, y + 10, w * bossRef.hp / bossRef.maxHp, 3);
    }

    // crosshair
    ctx.fillStyle = 'rgba(255,240,200,0.6)'; ctx.fillRect(cw / 2 - 1, ch / 2 - 1, 3, 3);
    if (mode === 'dungeon' && Game.player.hand === 'ranged' && Gear.ranged()) {
      const r = Gear.ranged(), k = Gear.ammoSel(), n = k ? Game.player.ammo[k] || 0 : 0;
      ctx.fillRect(cw / 2 - 9, ch / 2, 5, 1); ctx.fillRect(cw / 2 + 5, ch / 2, 5, 1);
      const txt = `${r.name} · ${k ? Gear.AMMO[k].short : ''} ${r.ammo}s ×${n}`;
      ctx.font = 'bold 13px Georgia, serif'; ctx.textAlign = 'center';
      const tw = ctx.measureText(txt).width + 24, y = ch - (Game.touch.on ? 26 : 84);
      Game.drawPanel(ctx, cw / 2 - tw / 2, y - 17, tw, 25);
      ctx.fillStyle = n ? '#f0dca0' : '#e06a50'; ctx.fillText(txt, cw / 2, y); ctx.textAlign = 'left';
    }

    // hurt vignette
    if (P.hurt > 0) {
      const g = ctx.createRadialGradient(cw / 2, ch / 2, ch * 0.25, cw / 2, ch / 2, ch * 0.8);
      g.addColorStop(0, 'rgba(160,0,0,0)'); g.addColorStop(1, `rgba(160,0,0,${P.hurt})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, cw, ch);
    }

    // door prompt
    if (canUse() && !Game.dialog) {
      const key = Game.touch.on ? 'USE' : '[E]';
      const t = mode === 'town' || lookThing ? `${key}  ${lookThing ? lookThing.prompt : 'Leave Brackenford'}`
        : lookType === EXIT ? (bossAlive() ? `Sealed while ${bossRef.d.name} lives` : `${key}  Descend to level ${level + 1}`) : `${key}  Climb back to the Labyrinth gate`;
      ctx.font = 'bold 20px Georgia, serif'; ctx.textAlign = 'center';
      const w = ctx.measureText(t).width + 30;
      Game.drawPanel(ctx, cw / 2 - w / 2, ch * 0.62, w, 36);
      ctx.fillStyle = '#e8cf8a'; ctx.fillText(t, cw / 2, ch * 0.62 + 24);
      ctx.textAlign = 'left';
    }

    // level label + foes
    const alive = enemies.filter(e => e.state !== 'dead').length;
    Game.drawPanel(ctx, 16, 16, 250, 54);
    ctx.fillStyle = '#e8cf8a'; ctx.font = 'bold 17px Georgia, serif'; ctx.fillText(mode === 'town' ? 'Brackenford' : `${biome.name} — L${level}`, 30, 39);
    ctx.fillStyle = '#b8b0a0'; ctx.font = '13px Georgia, serif';
    ctx.fillText(mode === 'town' ? 'A walled market town' : alive ? `${alive} foe${alive > 1 ? 's' : ''} stir in the dark` : 'The level is quiet', 30, 58);

    drawMinimap(ctx, cw);
    Game.drawStats(ctx, cw, ch);
    Game.drawQuests(ctx, cw, ch);
    if (!Game.input.locked && !Game.touch.on) {
      ctx.font = '13px Georgia, serif'; ctx.fillStyle = 'rgba(230,220,200,0.7)'; ctx.textAlign = 'center';
      ctx.fillText(mode === 'town' ? 'Click to capture the mouse for looking · WASD move · Arrows turn · E talk / read / leave' : 'Click to capture the mouse for looking · WASD move · Mouse look · Click/Space swing · 1 sword · 2 shield · E use · Q potion', cw / 2, ch - 14);
      ctx.textAlign = 'left';
    }
  }

  function drawMinimap(ctx, cw) {
    const s = window.innerHeight < 500 ? 2.5 : 4, w = MW * s, h = MH * s, x0 = cw - w - 68, y0 = 16;
    ctx.fillStyle = 'rgba(10,8,6,0.75)'; ctx.fillRect(x0 - 6, y0 - 6, w + 12, h + 12);
    ctx.strokeStyle = '#6d5530'; ctx.strokeRect(x0 - 5.5, y0 - 5.5, w + 11, h + 11);
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const i = y * MW + x; if (!explored[i]) continue;
      const t = map[i];
      if (mode === 'town') {
        ctx.fillStyle = t === 0 ? '#8a7e68' : t === GATE ? '#f0d890' : t === 3 ? '#3e3a34' : t >= 5 && t <= 8 ? '#b08a4a' : '#5e4432';
        ctx.fillRect(x0 + x * s, y0 + y * s, s, s); continue;
      }
      ctx.fillStyle = t === 0 ? '#5a4f42' : t === EXIT ? '#4fe07a' : t === ENTRANCE ? '#f0d890' : '#2a241e';
      if (t !== 1 && t !== 4) ctx.fillRect(x0 + x * s, y0 + y * s, s, s);
    }
    for (const t of things) if (t.dot) { ctx.fillStyle = t.dot; ctx.fillRect(x0 + t.x * s - 1.5, y0 + t.y * s - 1.5, 3, 3); }
    const px_ = x0 + P.x * s, py_ = y0 + P.y * s;
    ctx.fillStyle = '#ffdf70'; ctx.beginPath();
    ctx.moveTo(px_ + Math.cos(P.a) * 6, py_ + Math.sin(P.a) * 6);
    ctx.lineTo(px_ + Math.cos(P.a + 2.4) * 4, py_ + Math.sin(P.a + 2.4) * 4);
    ctx.lineTo(px_ + Math.cos(P.a - 2.4) * 4, py_ + Math.sin(P.a - 2.4) * 4);
    ctx.closePath(); ctx.fill();
  }

  const bossAlive = () => !!(bossRef && bossRef.state !== 'dead');
  function canUse() {
    if (mode === 'town') return !!lookThing || (lookDist < 1.5 && lookType === GATE);
    return !!lookThing || (lookDist < 1.5 && (lookType === EXIT || lookType === ENTRANCE));
  }

  return { resize, start, startTown, update, render, canUse, tick(dt) { time += dt; }, get mode() { return mode; }, get look() { return lookThing; }, get level() { return level; }, cardFor, isWayLevel, biomeName: n => biomeOf(n).name, guardianName: n => biomeOf(n)[n % 10 === 0 ? 'boss' : 'mini'].name, _P: P, _sw: sw, _rb: rb, _defs: DEFS, _enemies: () => enemies, _things: () => things, _props: () => props, _make: (t, x, y, s) => makeEnemy(t, x, y, s), _map: () => ({ map, MW, MH, FB, CB, FSX, FSY, CSX, CSY, genTries, genWhy, rooms }), _build: l => { rng = mulberry32((Math.random() * 1e9) | 0); return build(l); } };
})();
