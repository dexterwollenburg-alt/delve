'use strict';
// Brackenford: the walled market town. Layout, townsfolk, shops, and the job board.

// ---------- Quests (jobs from the board) ----------
const Quests = (() => {
  const MAX_ACTIVE = 3;
  let offers = [], active = [], done = 0;
  const KINDS = [
    { kind: 'kill', target: 'slug', name: 'Mire Slugs', base: 4, per: 7 },
    { kind: 'kill', target: 'skeleton', name: 'Bone Rattlers', base: 3, per: 11 },
    { kind: 'depth', name: 'depth' },
  ];
  const POSTERS = ['Old Wenna, farmer', 'The Reeve of Brackenford', 'Brother Aldous', 'Hask the miller', 'Mother Pell', 'The Town Watch'];
  function make() {
    const k = KINDS[(Math.random() * KINDS.length) | 0], step = Math.min(6, done);
    const by = POSTERS[(Math.random() * POSTERS.length) | 0];
    if (k.kind === 'kill') {
      const n = k.base + ((Math.random() * 3) | 0) + step;
      return { kind: 'kill', target: k.target, n, have: 0, reward: Math.round(n * k.per * (1 + step * 0.1)), by,
        title: `Cull ${n} ${k.name}`, text: k.target === 'slug' ? 'They foul the wells and eat the seed grain. Clear them out of Mossgate Crypt.' : 'The dead walk below Mossgate. Put them back to rest.' };
    }
    const lvl = 2 + ((Math.random() * 2) | 0) + Math.floor(step / 2);
    return { kind: 'depth', n: lvl, have: 0, reward: lvl * 28, by, title: `Reach level ${lvl} of the crypt`, text: 'Someone must chart how deep the crypt goes. Bring back word.' };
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
  function onDepth(n) {
    for (const q of active) if (q.kind === 'depth' && q.have < q.n) { const was = q.have; q.have = Math.min(q.n, Math.max(q.have, n)); if (was < q.n && q.have === q.n) toast(q); }
  }
  function accept(i) { if (active.length >= MAX_ACTIVE) return false; active.push(offers.splice(i, 1)[0]); fill(); return true; }
  function turnIn(i) { const q = active[i]; if (!q || q.have < q.n) return 0; active.splice(i, 1); done++; return q.reward; }
  function abandon(i) { active.splice(i, 1); }
  function save() { return { offers, active, done }; }
  function load(d) { if (!d) return; offers = d.offers || []; active = d.active || []; done = d.done || 0; }
  fill();
  return { MAX_ACTIVE, onKill, onDepth, accept, turnIn, abandon, save, load, fill: () => fill(),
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
  const SMITH_COST = [30, 70, 140, 250, 400], ARMOUR_COST = [25, 60, 120, 210, 340], POTION_COST = 12, REST_COST = 5;

  function personThing(id, kind, x, y, name, prompt, extra) {
    const f = Art.folk[kind];
    const t = Object.assign({ id, kind, x, y, h: 0.95, r: 0.32, name, prompt, dot: '#ffd84a', anim: 0 }, extra || {});
    t.frame = () => (Dungeon.look === t || Town.talking === t) ? f.talk : t.moving ? f.walk[Math.floor(t.anim * 2) & 1] : f.idle;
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
  const talk = {
    smith(t, msg) {
      const lv = P().weapon, cost = SMITH_COST[lv];
      const opts = [];
      if (cost != null) opts.push([`Hone my blade to +${(lv + 1) * 2} damage (${cost} gold)`, () => { if (pay(cost)) { P().weapon++; talk.smith(t, `<i>Clang. Clang. Hiss.</i> There. That edge will bite deeper now.`); } else talk.smith(t, `That's ${cost} gold, friend. Come back with a heavier purse.`); }, P().gold < cost]);
      opts.push(['What can you tell me about the crypt?', () => talk.smith(t, `Mossgate was a tomb for the old lords. The deeper levels are colder, and the dead down there hit harder. Bring a sharp blade.`)]);
      opts.push(bye);
      show(t, msg || (cost == null ? `Your blade is as keen as steel gets. I've nothing more to teach that sword.` : `Torvald wipes soot from his brow. "Your sword is ${lv ? 'at +' + lv * 2 : 'plain iron'}. I can put a proper edge on it."`), opts);
    },
    armourer(t, msg) {
      const lv = P().armour, cost = ARMOUR_COST[lv];
      const opts = [];
      if (cost != null) opts.push([`Fit stronger armour, +8 max health (${cost} gold)`, () => { if (pay(cost)) { P().armour++; P().maxHp += 8; P().hp += 8; talk.armourer(t, `Buckled and riveted. You'll take a blow better now. (Max health ${P().maxHp})`); } else talk.armourer(t, `${cost} gold for good mail. I don't give it away.`); }, P().gold < cost]);
      opts.push(bye);
      show(t, msg || (cost == null ? `You're wearing my finest work already.` : `"Bone Rattlers swing rusty blades, but rust still cuts. Let me armour you up." Max health now ${P().maxHp}.`), opts);
    },
    alchemist(t, msg) {
      const full = P().potions >= Game.POTION_MAX;
      show(t, msg || `"Red draughts, freshly brewed. Drink one in the dark when things go badly." You carry ${P().potions} of ${Game.POTION_MAX}. <br><span class="dim">Drink with Q, or the POTION button on a phone. Each heals ${Game.POTION_HEAL}.</span>`, [
        [`Buy a healing potion (${POTION_COST} gold)`, () => { if (pay(POTION_COST)) { P().potions++; talk.alchemist(t, `A fine choice. That's ${P().potions} in your bag.`); } else talk.alchemist(t, `${POTION_COST} gold a bottle, I'm afraid.`); }, full || P().gold < POTION_COST],
        ['Why do the slugs come up from the crypt?', () => talk.alchemist(t, `Something below is rotting, and the slugs feed on it. Bring me a cure for that, and I'd make you rich. Until then, keep them off the farms.`)],
        bye,
      ]);
    },
    innkeep(t, msg) {
      const hurt = P().hp < P().maxHp;
      show(t, msg || `"Welcome to the Tipsy Wren! A hot meal and a bed will set you right."`, [
        [`Eat and rest, heal fully (${REST_COST} gold)`, () => { if (pay(REST_COST)) { P().hp = P().maxHp; Sfx.potion(); talk.innkeep(t, `You sleep like the dead, and wake feeling yourself again.`); } else talk.innkeep(t, `${REST_COST} gold for the room, dear.`); }, !hurt || P().gold < REST_COST],
        ['Heard any rumours?', () => talk.innkeep(t, [`They say the crypt has no bottom, just stairs going down forever.`, `Hollis at the gate swears he saw a skeleton wearing a crown.`, `Ysolde pays well for anything strange from below. Or she would, if she had the coin.`][(Math.random() * 3) | 0])],
        bye,
      ]);
    },
    guard(t, msg) {
      show(t, msg || `"Brackenford's gate is open in daylight. Mind the road east, it runs to Mossgate Crypt."`, [
        ['How do I get stronger?', () => talk.guard(t, `Gold. Torvald sharpens blades, Brannoc sells armour, Ysolde sells potions. The job board pays for the dirty work.`)],
        ['Where do I leave?', () => talk.guard(t, `The gate's right behind me. Walk up to it and use it.`)],
        bye,
      ]);
    },
    farmer(t) { show(t, [`"Slugs ate my whole turnip patch. All of it! If you're going down there, squash a few for me."`, `"Lovely day, isn't it? Shame about the crypt."`][(Math.random() * 2) | 0], [bye]); },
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
  function interact(t) { Sfx.unlock(); (talk[t.id] || talk[t.kind] || (() => {}))(t); }
  return { build, interact, close, get talking() { return talking; } };
})();
