'use strict';
// Brackenford: the walled market town. Layout, townsfolk, shops, and the job board.

// ---------- Quests (jobs from the board) ----------
const Quests = (() => {
  const MAX_ACTIVE = 3;
  let offers = [], active = [], done = 0;
  // monster hunts open up as you go deeper: 'from' is the first level they live on
  const HUNTS = [
    { target: 'slug', name: 'Mire Slugs', from: 1, per: 7, text: 'They foul the wells and eat the seed grain. Clear them out of the Labyrinth.' },
    { target: 'skeleton', name: 'Bone Rattlers', from: 1, per: 11, text: 'The dead walk below Mossgate. Put them back to rest.' },
    { target: 'rat', name: 'Gnawers', from: 1, per: 6, text: 'Rats the size of dogs are coming up through the cellars. Thin them out.' },
    { target: 'bat', name: 'Gloom Bats', from: 6, per: 9, text: 'Bats from the deep cistern foul the bell tower every night.' },
    { target: 'husk', name: 'Drowned Husks', from: 6, per: 14, text: 'Something drowned keeps walking. My brother went down there. Lay them to rest.' },
    { target: 'shambler', name: 'Spore Shamblers', from: 11, per: 13, text: 'Their spores are blowing up the stairs and rotting the crops. Burn them if you can.' },
    { target: 'imp', name: 'Cinder Imps', from: 16, per: 16, text: 'Imps from the deep fires set the mill alight. Hunt them down.' },
    { target: 'wraith', name: 'Frost Wraiths', from: 21, per: 18, text: 'The cold ones from the vaults freeze the river at midsummer. End them.' },
  ];
  const AREAS = [
    { key: 'cistern', name: 'Drowned Cistern', from: 6 }, { key: 'fungal', name: 'Fungal Hollows', from: 11 },
    { key: 'cinder', name: 'Cinder Deeps', from: 16 }, { key: 'frost', name: 'Frost Vaults', from: 21 },
  ];
  const POSTERS = ['Old Wenna, farmer', 'The Reeve of Brackenford', 'Brother Aldous', 'Hask the miller', 'Mother Pell', 'The Town Watch', 'Ysolde the Alchemist', 'The Bell-Ringer'];
  let deepest = 1;
  const pick = a => a[(Math.random() * a.length) | 0];
  function make() {
    const step = Math.min(8, done), by = pick(POSTERS), reach = deepest + 3, r = Math.random();
    // a guardian or boss bounty, once you are near the fifth level
    if (r < 0.2 && reach >= 5) {
      const top = Math.max(5, Math.floor(reach / 5) * 5), lvl = 5 * (1 + ((Math.random() * (top / 5)) | 0)), boss = lvl % 10 === 0;
      const name = Dungeon.guardianName(lvl);
      return { kind: 'guardian', n: 1, have: 0, level: lvl, reward: boss ? 80 + lvl * 12 : 40 + lvl * 8, by,
        title: `Slay ${name.replace(/^The /, 'the ')}`, text: `${name} rules level ${lvl} of the Labyrinth. ${boss ? 'A king\'s ransom for its head.' : 'It guards the stair down. Break its hold.'}` };
    }
    // clear a whole region
    const areas = AREAS.filter(a => a.from <= reach);
    if (r < 0.35 && areas.length) {
      const a = pick(areas), n = 10 + ((Math.random() * 6) | 0);
      return { kind: 'area', area: a.key, n, have: 0, reward: Math.round(n * (6 + a.from * 0.8) * (1 + step * 0.08)), by,
        title: `Purge ${n} in the ${a.name.replace(/^The /, "")}`, text: `Anything that crawls in the ${a.name} counts. Make it safe to pass.` };
    }
    if (r < 0.5) {
      const lvl = Math.min(deepest + 1 + ((Math.random() * 3) | 0), 2 + Math.floor(step / 2) + deepest);
      return { kind: 'depth', n: Math.max(2, lvl), have: 0, reward: Math.max(2, lvl) * 28, by, title: `Reach level ${Math.max(2, lvl)} of the Labyrinth`, text: 'The Labyrinth has no bottom, but someone must chart how far it goes. Bring back word.' };
    }
    const k = pick(HUNTS.filter(h => h.from <= reach)), n = 3 + ((Math.random() * 3) | 0) + Math.min(6, step);
    return { kind: 'kill', target: k.target, n, have: 0, reward: Math.round(n * k.per * (1 + step * 0.1)), by, title: `Cull ${n} ${k.name}`, text: k.text };
  }
  function fill() {
    for (let tries = 0; offers.length < 3 && tries < 50; tries++) {
      const q = make();
      if (!offers.concat(active).some(o => o.title === q.title)) offers.push(q);
    }
  }
  function toast(q) { Game.toast(`Job done: ${q.title}. Return to the board.`); }
  function onKill(type) {
    for (const q of active) if (q.kind === 'kill' && q.target === type && q.have < q.n) { q.have++; if (q.have === q.n) toast(q); }
  }
  function onKillAt(type, area, boss, lvl) {
    onKill(type);
    for (const q of active) {
      if (q.have >= q.n) continue;
      if ((q.kind === 'area' && q.area === area) || (q.kind === 'guardian' && boss && q.level === lvl)) { q.have++; if (q.have === q.n) toast(q); }
    }
  }
  function onDepth(n) {
    deepest = Math.max(deepest, n);
    for (const q of active) if (q.kind === 'depth' && q.have < q.n) { const was = q.have; q.have = Math.min(q.n, Math.max(q.have, n)); if (was < q.n && q.have === q.n) toast(q); }
  }
  function accept(i) { if (active.length >= MAX_ACTIVE) return false; active.push(offers.splice(i, 1)[0]); fill(); return true; }
  function turnIn(i) { const q = active[i]; if (!q || q.have < q.n) return 0; active.splice(i, 1); done++; return q.reward; }
  function abandon(i) { active.splice(i, 1); }
  function save() { return { offers, active, done, deepest }; }
  function load(d) { if (!d) return; offers = d.offers || []; active = d.active || []; done = d.done || 0; deepest = d.deepest || 1;
    for (const q of [...offers, ...active]) for (const k of ['title', 'text']) if (q[k]) q[k] = q[k].replace(/Mossgate Crypt|Mossgate|the crypt/g, 'the Labyrinth').replace(/crypt/g, 'Labyrinth'); }
  fill();
  return { MAX_ACTIVE, onKill, onKillAt, onDepth, accept, turnIn, abandon, save, load, fill: () => fill(),
    get offers() { return offers; }, get active() { return active; }, get done() { return done; } };
})();

const Town = (() => {
  // 3 stone wall · 1/2 houses · 4 gate · 5 smith · 6 alchemist · 7 armourer · 8 inn · 9 house door
  const ROWS = [
    '3333333333333333333333',
    '3212112100000012112123',
    '3111511100000011161113',
    '3000000000000000000003',
    '3000000000000000000003',
    '3210000000000000000123',
    '3170000000000000000813',
    '3210000000000000000123',
    '3000000000000000000003',
    '3000000000000000000003',
    '3112911000000001192113',
    '3333333333443333333333',
  ];
  const MW = ROWS[0].length, MH = ROWS.length;
  const ARMOUR_COST = [25, 60, 120, 210, 340], POTION_COST = 12, REST_COST = 5;

  function personThing(id, kind, x, y, name, prompt, extra) {
    const f = Art.folk[kind];
    const t = Object.assign({ id, kind, x, y, h: 0.95, r: 0.32, name, prompt, dot: '#ffd84a', anim: 0 }, extra || {});
    t.frame = () => (Dungeon.look === t || Town.talking === t) ? f.talk : t.moving ? f.walk[Math.floor(t.anim * 4) % f.walk.length] : f.idle;
    return t;
  }
  function propThing(f, x, y, h, r, extra) { return Object.assign({ x, y, h, r, frame: () => f }, extra || {}); }

  function build() {
    const map = new Uint8Array(MW * MH);
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) map[y * MW + x] = +ROWS[y][x];
    const things = [
      personThing('smith', 'smith', 4.5, 3.45, 'Torvald the Smith', 'Talk to Torvald (smith)'),
      personThing('alchemist', 'alchemist', 17.5, 3.45, 'Ysolde the Alchemist', 'Talk to Ysolde (potions)'),
      personThing('armourer', 'armourer', 3.45, 6.5, 'Brannoc the Armourer', 'Talk to Brannoc (armour)'),
      personThing('innkeep', 'innkeep', 18.55, 6.5, 'Marta of the Tipsy Wren', 'Talk to Marta (inn)'),
      personThing('bowyer', 'bowyer', 17.5, 9.4, 'Wren the Bowyer', 'Talk to Wren (bows)'),
      personThing('guard', 'guard', 8.5, 10.35, 'Gate Warden Hollis', 'Talk to Hollis (guard)'),
      personThing('farmer', 'farmer', 8.5, 7.5, 'Pip the farmer', 'Talk to Pip', { dot: '#c8c0b0', wander: { x0: 4, x1: 18, y0: 3.3, y1: 9.6, wait: 1 } }),
      personThing('maid', 'maid', 14.5, 5.5, 'Elsie', 'Talk to Elsie', { dot: '#c8c0b0', wander: { x0: 4, x1: 18, y0: 3.3, y1: 9.6, wait: 3 } }),
      propThing(Art.jobBoard, 11, 2.2, 1.05, 0.4, { id: 'board', name: 'Job board', prompt: 'Read the job board', dot: '#ff7a4a' }),
      propThing(Art.well, 11, 6.5, 0.9, 0.55, { id: 'well', name: 'The town well', prompt: 'Look into the well' }),
      propThing(Art.barrel, 6.4, 3.35, 0.45, 0.22), propThing(Art.barrel, 6.75, 3.3, 0.45, 0.22),
      propThing(Art.crate, 15.6, 3.35, 0.34, 0.22), propThing(Art.crate, 3.4, 8.2, 0.34, 0.22), propThing(Art.barrel, 18.6, 8.1, 0.45, 0.22),
      propThing(Art.lamp, 7, 5, 1.25, 0.12), propThing(Art.lamp, 15, 5, 1.25, 0.12), propThing(Art.lamp, 7, 8.5, 1.25, 0.12), propThing(Art.lamp, 15, 8.5, 1.25, 0.12),
    ];
    return { map, MW, MH, things, start: { x: 10.98, y: 9.9, a: -Math.PI / 2 } };
  }

  // ---------- Dialogue ----------
  const $ = id => document.getElementById(id);
  let talking = null;
  function portrait(t) {
    const c = $('dPic'), g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height); g.imageSmoothingEnabled = false;
    const f = t.kind && Art.folk[t.kind] ? Art.folk[t.kind].talk : t.frame();
    g.drawImage(f.canvas, 0, 0, f.w, f.h * 0.62, 0, 0, c.width, c.height);
    c.style.display = '';
  }
  function show(t, text, options) {
    talking = t;
    $('dName').textContent = t.name;
    $('dText').innerHTML = text;
    if (t.kind) portrait(t); else $('dPic').style.display = 'none';
    const box = $('dOpts'); box.innerHTML = '';
    options.forEach(([label, fn, disabled], i) => {
      const b = document.createElement('button'); b.className = 'm';
      b.innerHTML = `<span class="k">${i + 1}</span>${label}`; b.disabled = !!disabled;
      b.onclick = e => { e.stopPropagation(); Sfx.unlock(); fn(); };
      box.appendChild(b);
    });
    $('dGold').textContent = `${Game.player.gold} gold · ${Game.player.hp}/${Game.player.maxHp} hp · ${Game.player.potions} potion${Game.player.potions === 1 ? '' : 's'}`;
    Game.openDialog();
  }
  const bye = ['Goodbye', () => close()];
  function close() { talking = null; Game.closeDialog(); }
  function pay(cost) { if (Game.player.gold < cost) { Sfx.hurt(); return false; } Game.player.gold -= cost; Sfx.coin(); Game.save(); return true; }

  const P = () => Game.player;
  // a shop page: every item with its stats, buy it or (if you own it) take it in hand
  const LISTS = { melee: Gear.MELEE, ranged: Gear.RANGED, shield: Gear.SHIELDS, ammo: Gear.AMMO };
  function equip(cat, id) {
    const p = P();
    if (cat === 'melee') { p.melee = id; p.hand = 'melee'; p.swordOn = true; }
    if (cat === 'ranged') { p.ranged = id; p.hand = 'ranged'; p.swordOn = true; }
    if (cat === 'shield') { p.shield = id; p.shieldOn = true; }
    Game.save();
  }
  const inHand = (cat, id) => (cat === 'melee' && P().melee === id && P().hand === 'melee') || (cat === 'ranged' && P().ranged === id && P().hand === 'ranged') || (cat === 'shield' && P().shield === id);
  function shop(t, cat, msg) {
    Gear.ensure();
    const L = LISTS[cat], opts = [], p = P();
    for (const id in L) {
      const it = L[id], info = `<br><span class="dim">${Gear.describe(id)}${it.note && cat !== 'ammo' ? ' · ' + it.note : ''}</span>`;
      if (cat === 'ammo') {
        opts.push([`${it.name} · ${it.cost}g${info}<br><span class="dim">you have ${p.ammo[id] || 0} · for ${it.for === 'bolt' ? 'crossbows' : 'bows'}</span>`, () => {
          if (pay(it.cost)) { p.ammo[id] = (p.ammo[id] || 0) + it.pack; if (Gear.ranged() && Gear.ranged().ammo === it.for) p.ammoSel = id; shop(t, cat, `${it.pack} ${it.name.toLowerCase()} into your quiver.`); }
          else shop(t, cat, `${it.cost} gold for those.`);
        }, p.gold < it.cost]);
      } else if (Gear.owns(id)) {
        opts.push([inHand(cat, id) ? `${it.name} <span class="dim">(in hand)</span>${info}` : `Take up your ${it.name}${info}`, () => { equip(cat, id); shop(t, cat, `You take up the ${it.name.toLowerCase()}.`); }, inHand(cat, id)]);
      } else {
        opts.push([`Buy ${it.name} · ${it.cost}g${info}`, () => {
          if (!pay(it.cost)) { shop(t, cat, `The ${it.name.toLowerCase()} is ${it.cost} gold.`); return; }
          p.owned.push(id); equip(cat, id);
          let extra = '';
          if (cat === 'ranged') { const k = it.ammo === 'bolt' ? 'ironbolt' : 'iron'; p.ammo[k] = (p.ammo[k] || 0) + 12; p.ammoSel = k; extra = ` I've thrown in a dozen ${it.ammo === 'bolt' ? 'iron bolts' : 'iron arrows'}.`; }
          if (it.two) extra = ' Mind, it takes both hands, so your shield rides on your back while you wield it.';
          shop(t, cat, `A fine choice. The ${it.name.toLowerCase()} is yours.${extra}`);
        }, p.gold < it.cost]);
      }
    }
    opts.push(['Back', () => (talk[t.id] || talk[t.kind])(t)]);
    const head = { melee: 'Blades, axes, maces and polearms, all forged here.', ranged: 'Bows and crossbows. Each comes with a dozen shafts to start you off.', shield: 'A shield stops part of every blow while it is raised.', ammo: 'Arrows for bows, bolts for crossbows.' }[cat];
    show(t, (msg ? msg + '<br>' : '') + `<span class="dim">${head}</span>`, opts);
  }
  function pack() {
    Gear.ensure();
    const p = P(), r = Gear.ranged(), s = Gear.shield(), opts = [];
    const ammo = Object.keys(Gear.AMMO).filter(k => p.ammo[k] > 0).map(k => `${Gear.AMMO[k].name} ×${p.ammo[k]}`).join(', ') || 'none';
    let html = `<div class="sect">In use</div><div class="job"><b>${Gear.melee().name}</b> <span class="dim">${Gear.describe(p.melee)}</span></div>`;
    if (r) html += `<div class="job"><b>${r.name}</b> <span class="dim">${Gear.describe(p.ranged)}</span></div>`;
    if (s) html += `<div class="job"><b>${s.name}</b> <span class="dim">${Gear.describe(p.shield)}</span></div>`;
    html += `<div class="sect">Ammunition</div><div class="dim">${ammo}</div><div class="dim" style="margin-top:6px">Honed +${Gear.hone() * 2} damage. Keys: 1 weapon · 2 shield · 3 bow (again or R to swap ammo) · I this pack</div>`;
    for (const id of p.owned) {
      const cat = Gear.MELEE[id] ? 'melee' : Gear.RANGED[id] ? 'ranged' : 'shield', it = LISTS[cat][id];
      if (cat === 'melee' && p.melee === id) continue;
      if (cat === 'ranged' && p.ranged === id) continue;
      if (cat === 'shield' && p.shield === id) continue;
      opts.push([`Take up ${it.name}<br><span class="dim">${Gear.describe(id)}</span>`, () => { equip(cat, id); pack(); }]);
    }
    opts.push(['Close', () => close()]);
    show({ name: 'Your pack' }, html, opts);
  }
  const talk = {
    smith(t, msg) {
      const lv = P().weapon, cost = Gear.HONE_COST[lv];
      const opts = [['Show me your weapons', () => shop(t, 'melee')]];
      if (cost != null) opts.push([`Hone all my weapons to +${(lv + 1) * 2} damage (${cost} gold)`, () => { if (pay(cost)) { P().weapon++; talk.smith(t, `<i>Clang. Clang. Hiss.</i> There. Every edge you carry will bite deeper now.`); } else talk.smith(t, `That's ${cost} gold, friend. Come back with a heavier purse.`); }, P().gold < cost]);
      opts.push(['What can you tell me about the Labyrinth?', () => talk.smith(t, `Nobody remembers who dug it. The halls are never the same twice, and it just keeps going down. Every few floors you'll find a waystone. Touch one and it'll carry you home, and the gate will send you back to it later.`)]);
      opts.push(bye);
      show(t, msg || `Torvald wipes soot from his brow. "Swords, axes, maces, polearms. If it cuts or crushes, I've forged it." <span class="dim">Your weapons are honed ${lv ? 'to +' + lv * 2 : 'not at all'}.</span>`, opts);
    },
    bowyer(t, msg) {
      show(t, msg || `Wren is waxing a bowstring. "Why walk up to a monster when you can shoot it from across the room?"`, [
        ['Show me your bows', () => shop(t, 'ranged')],
        ['Arrows and bolts', () => shop(t, 'ammo')],
        ['How do I shoot?', () => talk.bowyer(t, `Press 3 to take up your bow, then click to draw and loose. Press 3 again or R to swap arrow types. A crossbow fires the moment you click, but winding it again takes a while. <span class="dim">On a phone: the BOW button, then SHOOT.</span>`)],
        bye,
      ]);
    },
    armourer(t, msg) {
      const lv = P().armour, cost = ARMOUR_COST[lv];
      const opts = [];
      opts.push(['Show me your shields', () => shop(t, 'shield')]);
      if (cost != null) opts.push([`Fit stronger armour, +8 max health (${cost} gold)`, () => { if (pay(cost)) { P().armour++; P().maxHp += 8; P().hp += 8; talk.armourer(t, `Buckled and riveted. You'll take a blow better now. (Max health ${P().maxHp})`); } else talk.armourer(t, `${cost} gold for good mail. I don't give it away.`); }, P().gold < cost]);
      opts.push(bye);
      show(t, msg || (cost == null ? `You're wearing my finest work already.` : `"Bone Rattlers swing rusty blades, but rust still cuts. Let me armour you up." Max health now ${P().maxHp}.`), opts);
    },
    alchemist(t, msg) {
      const full = P().potions >= Game.POTION_MAX;
      show(t, msg || `"Red draughts, freshly brewed. Drink one in the dark when things go badly." You carry ${P().potions} of ${Game.POTION_MAX}. <br><span class="dim">Drink with Q, or the POTION button on a phone. Each heals ${Game.POTION_HEAL}.</span>`, [
        [`Buy a healing potion (${POTION_COST} gold)`, () => { if (pay(POTION_COST)) { P().potions++; talk.alchemist(t, `A fine choice. That's ${P().potions} in your bag.`); } else talk.alchemist(t, `${POTION_COST} gold a bottle, I'm afraid.`); }, full || P().gold < POTION_COST],
        ['Why do the slugs come up from the Labyrinth?', () => talk.alchemist(t, `Something below is rotting, and the slugs feed on it. Bring me a cure for that, and I'd make you rich. Until then, keep them off the farms.`)],
        bye,
      ]);
    },
    innkeep(t, msg) {
      const hurt = P().hp < P().maxHp;
      show(t, msg || `"Welcome to the Tipsy Wren! A hot meal and a bed will set you right."`, [
        [`Eat and rest, heal fully (${REST_COST} gold)`, () => { if (pay(REST_COST)) { P().hp = P().maxHp; Sfx.potion(); talk.innkeep(t, `You sleep like the dead, and wake feeling yourself again.`); } else talk.innkeep(t, `${REST_COST} gold for the room, dear.`); }, !hurt || P().gold < REST_COST],
        ['Heard any rumours?', () => talk.innkeep(t, [`They say a man once walked down a hundred stairs in the Labyrinth and never found the floor.`, `Hollis at the gate swears he saw a skeleton wearing a crown.`, `Ysolde pays well for anything strange from below. Or she would, if she had the coin.`][(Math.random() * 3) | 0])],
        bye,
      ]);
    },
    guard(t, msg) {
      show(t, msg || `"Brackenford's gate is open in daylight. Mind the road east, it runs to the Labyrinth."`, [
        ['How do I get stronger?', () => talk.guard(t, `Gold. Torvald sharpens blades, Brannoc sells armour, Ysolde sells potions. The job board pays for the dirty work.`)],
        ['Where do I leave?', () => talk.guard(t, `The gate's right behind me. Walk up to it and use it.`)],
        bye,
      ]);
    },
    farmer(t) { show(t, [`"Slugs ate my whole turnip patch. All of it! If you're going down there, squash a few for me."`, `"Lovely day, isn't it? Shame about that hole in the hill."`][(Math.random() * 2) | 0], [bye]); },
    maid(t) { show(t, [`"Marta's stew is the best in the vale. Don't tell her I said so."`, `"Have you seen the job board? Somebody's always wanting something killed."`][(Math.random() * 2) | 0], [bye]); },
    well(t) { show(t, `Cool, dark water. You drink a little. <span class="dim">(Nothing happens. It's just a well.)</span>`, [['Leave it', () => close()]]); },
    board(t, msg) {
      const Q = Quests;
      let html = msg ? `<p>${msg}</p>` : '';
      const opts = [];
      Q.active.forEach((q, i) => {
        const done = q.have >= q.n;
        if (done) opts.push([`Claim ${q.reward} gold: ${q.title}`, () => { const g = Q.turnIn(i); P().gold += g; Sfx.coin(); Game.save(); talk.board(t, `You pull down the notice and collect <b>${g} gold</b>.`); }]);
      });
      if (Q.active.length) {
        html += '<div class="sect">Your jobs</div>' + Q.active.map(q => `<div class="job ${q.have >= q.n ? 'ok' : ''}"><b>${q.title}</b> <span class="dim">${q.have}/${q.n} · ${q.reward} gold</span></div>`).join('');
      }
      html += `<div class="sect">Notices${Q.active.length >= Q.MAX_ACTIVE ? ' <span class="dim">(you can carry 3 jobs)</span>' : ''}</div>`;
      html += Q.offers.map(q => `<div class="job"><b>${q.title}</b> <span class="dim">· ${q.reward} gold</span><br><span class="dim">${q.text} ${q.by}</span></div>`).join('');
      Q.offers.forEach((q, i) => opts.push([`Take: ${q.title}`, () => { Q.accept(i); Game.save(); talk.board(t, `You tear off the notice: <b>${q.title}</b>.`); }, Q.active.length >= Q.MAX_ACTIVE]));
      opts.push(['Step away', () => close()]);
      show(t, html, opts);
    },
  };
  // waystones: in the Labyrinth they send you home; at the gate they send you down to a level you've reached
  function waystone(at) {
    const ws = { name: at === 'gate' ? 'The Labyrinth Gate' : 'Waystone' };
    const cps = (Game.player.checkpoints || []).slice(-7);
    if (at === 'gate') {
      show(ws, `Under the archway a ring of waystones hums, one for every floor you have attuned. Step onto one and it will carry you down.`, [
        ['Level 1 <span class="dim">· the Moss Halls, from the top</span>', () => { close(); Game.enterDungeonAt(1); }],
        ...cps.map(n => [`Level ${n} <span class="dim">· ${Dungeon.biomeName(n)}</span>`, () => { close(); Game.enterDungeonAt(n); }]),
        ['Not yet', () => close()]]);
      return;
    }
    show(ws, `The stone is warm and its runes pulse with light. It knows you now: the gate can send you straight back to level ${Dungeon.level}.<br><span class="dim">Monsters keep clear of a waystone.</span>`, [
      ['Return to Brackenford', () => { close(); Game.waystoneHome(); }],
      ['Climb to the Labyrinth gate', () => { close(); Game.surface(); }],
      ['Stay and keep going', () => close()]]);
  }
  function interact(t) { Sfx.unlock(); (talk[t.id] || talk[t.kind] || (() => {}))(t); }
  return { build, interact, close, pack, waystone, get talking() { return talking; } };
})();
