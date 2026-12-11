'use strict';
const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
const input = { keys: {}, pressed: {}, clicks: [], mx: 0, my: 0, mouseDX: 0, mouseDY: 0, locked: false, attack: false, stickX: 0, stickY: 0 };
let cw = 0, ch = 0;

const Game = {
  canvas, input,
  player: { hp: 30, maxHp: 30, gold: 0, weapon: 0, armour: 0, potions: 1, swordOn: true, shieldOn: true, hand: 'melee', melee: 'arming', ranged: null, shield: 'heater', owned: ['arming', 'heater'], ammo: {}, ammoSel: null },
  POTION_MAX: 5, POTION_HEAL: 15,
  scene: 'overworld',
  trans: null,
  dungeonName: 'The Endless Labyrinth',

  enterTown() {
    this.startTransition(() => { this.scene = 'town'; Dungeon.startTown(); },
      { title: 'BRACKENFORD', sub: 'A walled market town', hint: 'Walk up to people and use E (or USE) to talk · the job board pays for monster hunting' });
  },
  leaveTown() {
    releaseMouse();
    this.startTransition(() => { this.scene = 'overworld'; Overworld.placeAtTown(); }, { title: 'GREENWATCH VALE', sub: 'The open road', short: true });
  },
  weaponBonus() { return this.player.weapon * 2; },
  drinkPotion() {
    const p = this.player;
    if (p.potions <= 0) { this.toast('No potions left. Ysolde in Brackenford sells them.'); return; }
    if (p.hp >= p.maxHp) { this.toast('You are already at full health.'); return; }
    p.potions--; p.hp = Math.min(p.maxHp, p.hp + this.POTION_HEAL); Sfx.potion();
    this.toast(`+${this.POTION_HEAL} health (${p.potions} potion${p.potions === 1 ? '' : 's'} left)`);
  },
  toastMsg: null,
  toast(text) { this.toastMsg = { text, t: 0 }; },
  drawToast(g, w, h) {
    const m = this.toastMsg; if (!m) return;
    const a = clamp(Math.min(m.t / 0.2, (3.2 - m.t) / 0.5), 0, 1);
    g.save(); g.globalAlpha = a; g.font = 'bold 15px Georgia, serif'; g.textAlign = 'center';
    const tw = g.measureText(m.text).width + 30, y = h * 0.24;
    this.drawPanel(g, w / 2 - tw / 2, y - 22, tw, 34);
    g.fillStyle = '#f0dca0'; g.fillText(m.text, w / 2, y); g.restore();
  },
  drawQuests(g, w, h) {
    const qs = Quests.active; if (!qs.length) return;
    const x = 16, y = this.touch && this.touch.on ? 132 : 78, lh = 17;
    this.drawPanel(g, x, y, 250, 24 + qs.length * lh);
    g.font = 'bold 11px Georgia, serif'; g.fillStyle = '#9a9080'; g.fillText('JOBS', x + 12, y + 16);
    g.font = '12px Georgia, serif';
    qs.forEach((q, i) => {
      const ok = q.have >= q.n;
      g.fillStyle = ok ? '#7ae08a' : '#d8cfbe';
      g.fillText(`${ok ? '✓' : '•'} ${q.title}`.slice(0, 34), x + 12, y + 33 + i * lh);
      g.textAlign = 'right'; g.fillText(`${q.have}/${q.n}`, x + 238, y + 33 + i * lh); g.textAlign = 'left';
    });
  },
  dialog: false,
  openDialog() {
    if (!this.dialog) { this.dialog = true; input.keys = {}; touch.stick = touch.look = null; touch.attackHeld = null; releaseMouse(); }
    $('dlg').classList.add('open');
  },
  closeDialog() {
    this.dialog = false; $('dlg').classList.remove('open'); last = performance.now(); this.save();
    if (!touch.on) lockMouse();
  },
  save() {
    try { localStorage.setItem('delve.save', JSON.stringify({ v: 1, player: this.player, quests: Quests.save() })); } catch (e) { /* storage full or blocked */ }
  },
  load() {
    try {
      const d = JSON.parse(localStorage.getItem('delve.save') || 'null');
      if (!d) return;
      Object.assign(this.player, d.player || {});
      Quests.load(d.quests); Quests.fill(); Gear.ensure();
    } catch (e) { /* ignore a broken save */ }
  },

  // the Labyrinth gate: level 1, or any waystone you have attuned further down
  enterDungeon() {
    if ((this.player.checkpoints || []).length) { Town.waystone('gate'); return; }
    this.enterDungeonAt(1);
  },
  enterDungeonAt(n) {
    releaseMouse();
    const card = n === 1 ? { title: 'THE ENDLESS LABYRINTH', sub: 'Level 1 · ' + Dungeon.biomeName(1), hint: 'WASD move · mouse or arrows turn · click / space to swing · E to use stairs' }
      : Object.assign(Dungeon.cardFor(n), { sub: 'The waystone carries you down · ' + Dungeon.biomeName(n) });
    this.startTransition(() => { this.scene = 'dungeon'; Dungeon.start(n); }, card);
  },
  attune(n) {
    const c = this.player.checkpoints || (this.player.checkpoints = []);
    if (c.includes(n)) return;
    c.push(n); c.sort((a, b) => a - b);
    this.toast(`Waystone attuned · the gate can now send you to level ${n}`);
  },
  waystoneHome() {
    releaseMouse();
    this.startTransition(() => { this.scene = 'town'; Dungeon.startTown(); },
      { title: 'BRACKENFORD', sub: 'The waystone carries you home', short: true });
  },
  descend(n) {
    this.startTransition(() => Dungeon.start(n), Dungeon.cardFor(n));
  },
  surface() {
    releaseMouse();
    this.startTransition(() => { this.scene = 'overworld'; Overworld.placeAtCrypt(); },
      { title: 'THE LABYRINTH GATE', sub: 'Daylight, at last.', short: true });
  },
  playerDied() {
    releaseMouse();
    this.startTransition(() => {
      this.scene = 'overworld';
      this.player.hp = this.player.maxHp;
      this.player.gold = Math.floor(this.player.gold / 2);
      Overworld.placeAtCamp();
    }, { title: 'YOU HAVE FALLEN', sub: 'You wake beside the campfire, lighter of purse.', red: true });
  },
  startTransition(mid, card) { if (!this.trans) this.trans = { stage: 'out', t: 0, mid: () => { mid(); this.save(); }, card }; },

  drawPanel(g, x, y, w, h) {
    g.fillStyle = 'rgba(14,11,9,0.78)'; g.fillRect(x, y, w, h);
    g.strokeStyle = '#6d5530'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  },
  drawStats(g, w, h) {
    const p = this.player, x = 16, y = this.touch && this.touch.on ? 78 : h - 62;
    this.drawPanel(g, x, y, 250, 46);
    g.fillStyle = '#2a0f0f'; g.fillRect(x + 12, y + 12, 160, 14);
    g.fillStyle = p.hp / p.maxHp > 0.3 ? '#b8302a' : '#e04030'; g.fillRect(x + 12, y + 12, 160 * p.hp / p.maxHp, 14);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(x + 12, y + 12, 160 * p.hp / p.maxHp, 4);
    g.strokeStyle = '#000'; g.strokeRect(x + 12.5, y + 12.5, 159, 13);
    g.fillStyle = '#f0e6d0'; g.font = 'bold 11px Georgia, serif'; g.fillText(`${p.hp} / ${p.maxHp}`, x + 70, y + 23);
    g.fillStyle = '#ffd84a'; g.beginPath(); g.arc(x + 190, y + 19, 6, 0, 7); g.fill();
    g.fillStyle = '#a87818'; g.fillRect(x + 188, y + 16, 4, 6);
    g.fillStyle = '#f0e6d0'; g.font = 'bold 14px Georgia, serif'; g.fillText(String(p.gold), x + 202, y + 24);
    g.fillStyle = '#9a9080'; g.font = '11px Georgia, serif'; g.fillText('HEALTH', x + 12, y + 40); g.fillText('GOLD', x + 186, y + 40);
  },
};

function releaseMouse() { if (document.pointerLockElement) document.exitPointerLock(); }
function lockMouse() { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (err) { /* not available */ } }
const firstPerson = () => Game.scene === 'dungeon' || Game.scene === 'town';

let dpr = 1;
function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  cw = window.innerWidth; ch = window.innerHeight;
  canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
  Dungeon.resize(cw / ch);
}
window.addEventListener('resize', resize);
resize();

// ---------- Input ----------
window.addEventListener('keydown', e => {
  if (!input.keys[e.code]) input.pressed[e.code] = true;
  input.keys[e.code] = true;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', e => { input.keys[e.code] = false; });
window.addEventListener('blur', () => { input.keys = {}; });
canvas.addEventListener('mousemove', e => {
  input.mx = e.offsetX; input.my = e.offsetY;
  if (input.locked) { input.mouseDX += e.movementX; input.mouseDY += e.movementY; }
});
canvas.addEventListener('mousedown', e => {
  Sfx.unlock();
  if (e.button !== 0) return;
  if (firstPerson() && !input.locked && !Game.trans && !Game.dialog) lockMouse();
  input.clicks.push({ x: e.offsetX, y: e.offsetY });
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('pointerlockchange', () => { input.locked = document.pointerLockElement === canvas; });

// ---------- Touch (phones) ----------
// Overworld: tap to walk. Dungeon: left thumb = move stick, right thumb drag = turn,
// big button = swing, small button = use stairs (shown when facing them).
const touch = { on: false, stick: null, look: null, taps: {} };
Game.touch = touch;
function touchButtons() {
  const r = Math.min(64, ch * 0.15), town = Game.scene === 'town';
  return {
    attack: town ? null : { x: cw - r - 28, y: ch - r - 40, r },
    use: town ? { x: cw - r - 28, y: ch - r - 40, r: r * 0.85 } : { x: cw - r * 2 - 70, y: ch - r * 0.7 - 30, r: r * 0.7 },
    potion: town ? null : { x: cw - r * 0.55 - 22, y: ch - r * 2 - 82, r: r * 0.55 },
    sword: town ? null : { x: cw - r * 1.75 - 32, y: ch - r * 2 - 82, r: r * 0.55 },
    shield: town ? null : { x: cw - r * 2.95 - 42, y: ch - r * 2 - 82, r: r * 0.55 },
    bow: town || !Game.player.ranged ? null : { x: cw - r * 4.15 - 52, y: ch - r * 2 - 82, r: r * 0.55 },
  };
}
const inCircle = (t, b) => Math.hypot(t.clientX - b.x, t.clientY - b.y) < b.r * 1.15;
canvas.addEventListener('touchstart', e => {
  e.preventDefault(); Sfx.unlock(); touch.on = true;
  for (const t of e.changedTouches) {
    if (!firstPerson()) { touch.taps[t.identifier] = { x: t.clientX, y: t.clientY }; input.mx = t.clientX; input.my = t.clientY; continue; }
    const b = touchButtons();
    if (b.attack && inCircle(t, b.attack)) { input.pressed.Space = true; touch.attackHeld = t.identifier; continue; }
    if (b.potion && inCircle(t, b.potion)) { input.pressed.KeyQ = true; continue; }
    if (b.sword && inCircle(t, b.sword)) { input.pressed.Digit1 = true; continue; }
    if (b.shield && inCircle(t, b.shield)) { input.pressed.Digit2 = true; continue; }
    if (b.bow && inCircle(t, b.bow)) { input.pressed.Digit3 = true; continue; }
    if (Dungeon.canUse() && inCircle(t, b.use)) { input.pressed.KeyE = true; continue; }
    if (t.clientX < cw * 0.45 && !touch.stick) touch.stick = { id: t.identifier, ox: t.clientX, oy: t.clientY, x: t.clientX, y: t.clientY };
    else if (!touch.look) touch.look = { id: t.identifier, x: t.clientX, y: t.clientY };
  }
}, { passive: false });
canvas.addEventListener('touchmove', e => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (touch.stick && t.identifier === touch.stick.id) { touch.stick.x = t.clientX; touch.stick.y = t.clientY; }
    else if (touch.look && t.identifier === touch.look.id) { input.mouseDX += (t.clientX - touch.look.x) * 2.6; input.mouseDY += (t.clientY - touch.look.y) * 2.2; touch.look.x = t.clientX; touch.look.y = t.clientY; }
    else if (touch.taps[t.identifier]) { input.mx = t.clientX; input.my = t.clientY; }
  }
}, { passive: false });
function touchEnd(e) {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (touch.stick && t.identifier === touch.stick.id) touch.stick = null;
    if (touch.look && t.identifier === touch.look.id) touch.look = null;
    if (touch.attackHeld === t.identifier) touch.attackHeld = null;
    const tap = touch.taps[t.identifier];
    if (tap) {
      if (e.type === 'touchend' && Math.hypot(t.clientX - tap.x, t.clientY - tap.y) < 20) input.clicks.push({ x: tap.x, y: tap.y });
      delete touch.taps[t.identifier];
    }
  }
}
canvas.addEventListener('touchend', touchEnd, { passive: false });
canvas.addEventListener('touchcancel', touchEnd, { passive: false });

function readStick() {
  input.stickX = 0; input.stickY = 0;
  const s = touch.stick; if (!s) return;
  const R = Math.min(70, ch * 0.16);
  let dx = (s.x - s.ox) / R, dy = (s.y - s.oy) / R;
  const l = Math.hypot(dx, dy);
  if (l > 1) { s.ox = s.x - dx / l * R; s.oy = s.y - dy / l * R; dx /= l; dy /= l; }   // base follows the thumb
  if (l < 0.15) { dx = 0; dy = 0; }
  input.stickX = dx; input.stickY = dy;
}
function drawTouchControls() {
  if (!touch.on || !firstPerson() || Game.trans || Game.dialog) return;
  const R = Math.min(70, ch * 0.16);
  ctx.save();
  if (touch.stick) {
    const s = touch.stick;
    ctx.fillStyle = 'rgba(20,16,12,0.35)'; ctx.strokeStyle = 'rgba(232,207,138,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(s.ox, s.oy, R, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(232,207,138,0.55)'; ctx.beginPath(); ctx.arc(s.ox + input.stickX * R, s.oy + input.stickY * R, R * 0.42, 0, 7); ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(232,207,138,0.35)'; ctx.font = '13px Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText('thumb here to move', cw * 0.2, ch - 96);
    ctx.fillText('drag here to turn', cw * 0.6, ch - 96);
  }
  const b = touchButtons();
  const btn = (c, label, lit) => {
    ctx.fillStyle = lit ? 'rgba(120,70,30,0.75)' : 'rgba(20,16,12,0.55)'; ctx.strokeStyle = '#c9a860'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f0dca0'; ctx.font = `bold ${Math.round(c.r * 0.34)}px Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, c.x, c.y);
  };
  const rng = Game.player.hand === 'ranged' && Game.player.ranged;
  if (b.attack) btn(b.attack, rng ? 'SHOOT' : 'SWING', touch.attackHeld != null);
  if (b.potion) btn(b.potion, 'POTION ' + Game.player.potions, false);
  if (b.sword) btn(b.sword, Gear.melee().name.split(' ').pop().toUpperCase().slice(0, 7), Game.player.swordOn && !rng);
  if (b.bow) btn(b.bow, rng ? 'AMMO' : 'BOW', rng);
  if (b.shield) btn(b.shield, 'SHIELD', Game.player.shieldOn);
  if (Dungeon.canUse()) btn(b.use, Game.scene === 'town' ? (Dungeon.look ? 'TALK' : 'LEAVE') : 'USE', false);
  ctx.restore();
}
function drawRotateHint() {
  if (!touch.on || ch <= cw) return false;
  ctx.fillStyle = '#0c0a08'; ctx.fillRect(0, 0, cw, ch);
  ctx.fillStyle = '#d8b25a'; ctx.textAlign = 'center'; ctx.font = 'bold 22px Georgia, serif';
  ctx.fillText('Turn your phone sideways', cw / 2, ch / 2);
  ctx.fillStyle = '#9a9080'; ctx.font = '15px Georgia, serif'; ctx.fillText('Delve plays in landscape', cw / 2, ch / 2 + 30);
  ctx.textAlign = 'left';
  return true;
}

// ---------- Pause menu & updates ----------
// Esc, the II button, leaving the mouse lock, or switching away from the app all pause the game.
const $ = id => document.getElementById(id);
Game.paused = false;
function pauseGame() {
  if (Game.paused) return;
  Game.paused = true; Game.pausedAt = performance.now(); input.keys = {}; touch.stick = touch.look = null; touch.attackHeld = null;
  $('pWhere').textContent = Game.scene === 'dungeon' ? `${Dungeon.biomeName(Dungeon.level)} — level ${Dungeon.level}` : Game.scene === 'town' ? 'Brackenford' : 'Greenwatch Vale';
  $('pMsg').textContent = '';
  $('pause').classList.add('open');
  releaseMouse();
}
function resumeGame() {
  if (!Game.paused) return;
  Game.paused = false; $('pause').classList.remove('open');
  last = performance.now();
  if (firstPerson() && !touch.on && !Game.dialog) lockMouse();
}
$('pauseBtn').addEventListener('click', e => { e.stopPropagation(); Sfx.unlock(); Game.paused ? resumeGame() : pauseGame(); });
$('pResume').addEventListener('click', resumeGame);
$('pGear').addEventListener('click', () => { resumeGame(); Town.pack(); });
window.addEventListener('keydown', e => { if (e.code === 'KeyI' && firstPerson() && !Game.dialog && !Game.paused && !Game.trans) Town.pack(); });
function soundLabel() { $('pSound').textContent = 'Sound: ' + (Sfx.muted ? 'off' : 'on'); }
$('pSound').addEventListener('click', () => { Sfx.muted = !Sfx.muted; localStorage.setItem('delve.muted', Sfx.muted ? '1' : '0'); soundLabel(); });
soundLabel();
window.addEventListener('keydown', e => {
  if (!Game.dialog || Game.paused) return;
  if (e.code === 'Escape') { Town.close(); e.stopImmediatePropagation(); return; }
  const n = parseInt(e.key, 10), b = document.querySelectorAll('#dOpts button')[n - 1];
  if (b && !b.disabled) b.click();
}, true);
window.addEventListener('keydown', e => { if (e.code === 'Escape' || e.code === 'KeyP') { if (!Game.paused) pauseGame(); else if (performance.now() - Game.pausedAt > 350) resumeGame(); } });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && firstPerson() && !Game.trans && !Game.paused && !Game.dialog) pauseGame(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { Game.save(); pauseGame(); } });
window.addEventListener('pagehide', () => Game.save());
Game.load();

// compare version.json on the server with the one this copy started with
let BUILD = {};
fetch('version.json', { cache: 'no-store' }).then(r => r.json()).then(v => { BUILD = v; $('pVer').textContent = `Build ${v.build} · ${v.date}`; }).catch(() => {});
$('pUpdate').addEventListener('click', async () => {
  const btn = $('pUpdate'), msg = $('pMsg');
  btn.disabled = true; btn.textContent = 'Checking…'; msg.textContent = '';
  try {
    const v = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' }).then(r => r.json());
    if (v.build && v.build !== BUILD.build) {
      msg.textContent = `Build ${v.build} found${v.note ? ': ' + v.note : ''}. Updating…`;
      if (window.caches) for (const k of await caches.keys()) await caches.delete(k);
      setTimeout(() => location.reload(), 900);
      return;
    }
    msg.textContent = `You have the newest version (build ${BUILD.build || '?'}).`;
  } catch (e) { msg.textContent = 'Could not reach GitHub. Check your connection and try again.'; }
  btn.disabled = false; btn.textContent = 'Check for update';
});

// ---------- Transitions & level cards ----------
const OUT = 0.35, IN = 0.45;
function updateTrans(dt) {
  const tr = Game.trans; if (!tr) return;
  tr.t += dt;
  const cardLen = tr.card ? (tr.card.short ? 1.4 : 2.6) : 0;
  if (tr.stage === 'out' && tr.t >= OUT) { tr.mid(); tr.stage = tr.card ? 'card' : 'in'; tr.t = 0; }
  else if (tr.stage === 'card' && tr.t >= cardLen) { tr.stage = 'in'; tr.t = 0; }
  else if (tr.stage === 'in' && tr.t >= IN) Game.trans = null;
}
function drawTrans() {
  const tr = Game.trans; if (!tr) return;
  let a = 1;
  if (tr.stage === 'out') a = tr.t / OUT; else if (tr.stage === 'in') a = 1 - tr.t / IN;
  ctx.fillStyle = `rgba(0,0,0,${clamp(a, 0, 1)})`; ctx.fillRect(0, 0, cw, ch);
  if (tr.stage !== 'card') return;
  const c = tr.card, len = c.short ? 1.4 : 2.6;
  const ta = clamp(Math.min(tr.t / 0.4, (len - tr.t) / 0.4), 0, 1);
  ctx.save(); ctx.globalAlpha = ta; ctx.textAlign = 'center';
  const cy = ch * 0.45, s = Math.min(cw / 900, ch / 600);
  const gold = c.red ? '#c8402e' : '#d8b25a';
  ctx.fillStyle = gold; ctx.font = `bold ${Math.round(64 * s)}px Georgia, serif`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${Math.round(8 * s)}px`;
  ctx.fillText(c.title, cw / 2, cy);
  if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
  const lw = 220 * s * Math.min(1, tr.t / 0.6);
  ctx.strokeStyle = gold; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(cw / 2 - lw, cy + 24 * s); ctx.lineTo(cw / 2 + lw, cy + 24 * s); ctx.stroke();
  ctx.fillStyle = gold; ctx.beginPath(); ctx.moveTo(cw / 2, cy + 17 * s); ctx.lineTo(cw / 2 + 7 * s, cy + 24 * s); ctx.lineTo(cw / 2, cy + 31 * s); ctx.lineTo(cw / 2 - 7 * s, cy + 24 * s); ctx.fill();
  ctx.fillStyle = '#c8bfae'; ctx.font = `italic ${Math.round(26 * s)}px Georgia, serif`;
  ctx.fillText(c.sub, cw / 2, cy + 68 * s);
  if (c.hint) { ctx.fillStyle = '#857c6e'; ctx.font = `${Math.round(16 * s)}px Georgia, serif`; ctx.fillText(c.hint, cw / 2, cy + 120 * s); }
  ctx.restore();
}

// ---------- Main loop ----------
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
  const busy = !!Game.trans;
  input.attack = input.clicks.length > 0 || !!input.pressed.Space;
  if (touch.attackHeld != null) input.attack = true;   // hold SWING to keep swinging
  readStick();
  const frozen = Game.paused || Game.dialog;
  const inp = busy || frozen ? null : input;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (drawRotateHint()) { input.pressed = {}; input.clicks = []; input.mouseDX = 0; input.mouseDY = 0; requestAnimationFrame(frame); return; }
  if (Game.scene === 'overworld') { if (!Game.paused) Overworld.update(dt, inp, cw, ch); Overworld.render(ctx, cw, ch); }
  else { if (!frozen) Dungeon.update(dt, inp); else if (Game.dialog) Dungeon.tick(dt); Dungeon.render(ctx, cw, ch); }
  if (Game.toastMsg && !frozen) { Game.toastMsg.t += dt; if (Game.toastMsg.t > 3.2) Game.toastMsg = null; }
  if (firstPerson() && !Game.trans) Game.drawToast(ctx, cw, ch);
  if (!Game.paused) { drawTouchControls(); updateTrans(dt); }
  drawTrans();
  input.pressed = {}; input.clicks = []; input.mouseDX = 0; input.mouseDY = 0;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
