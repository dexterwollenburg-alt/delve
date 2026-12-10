'use strict';
const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
const input = { keys: {}, pressed: {}, clicks: [], mx: 0, my: 0, mouseDX: 0, locked: false, attack: false };
let cw = 0, ch = 0;

const Game = {
  canvas, input,
  player: { hp: 30, maxHp: 30, gold: 0 },
  scene: 'overworld',
  trans: null,
  dungeonName: 'Mossgate Crypt',

  enterDungeon() {
    this.startTransition(() => { this.scene = 'dungeon'; Dungeon.start(1); },
      { title: 'DUNGEON LEVEL 1', sub: this.dungeonName, hint: 'WASD move · mouse or arrows turn · click / space to swing · E to use stairs' });
  },
  descend(n) {
    this.startTransition(() => Dungeon.start(n), { title: 'DUNGEON LEVEL ' + n, sub: this.dungeonName });
  },
  surface() {
    releaseMouse();
    this.startTransition(() => { this.scene = 'overworld'; Overworld.placeAtCrypt(); },
      { title: 'THE SURFACE', sub: 'Daylight, at last.', short: true });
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
  startTransition(mid, card) { if (!this.trans) this.trans = { stage: 'out', t: 0, mid, card }; },

  drawPanel(g, x, y, w, h) {
    g.fillStyle = 'rgba(14,11,9,0.78)'; g.fillRect(x, y, w, h);
    g.strokeStyle = '#6d5530'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  },
  drawStats(g, w, h) {
    const p = this.player, x = 16, y = h - 62;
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

function resize() {
  cw = canvas.width = window.innerWidth;
  ch = canvas.height = window.innerHeight;
  Dungeon.resize(cw / ch);
}
window.addEventListener('resize', resize);
resize();

// ---------- Input ----------
window.addEventListener('keydown', e => {
  if (!input.keys[e.code]) input.pressed[e.code] = true;
  input.keys[e.code] = true;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
});
window.addEventListener('keyup', e => { input.keys[e.code] = false; });
window.addEventListener('blur', () => { input.keys = {}; });
canvas.addEventListener('mousemove', e => {
  input.mx = e.offsetX; input.my = e.offsetY;
  if (input.locked) input.mouseDX += e.movementX;
});
canvas.addEventListener('mousedown', e => {
  Sfx.unlock();
  if (e.button !== 0) return;
  if (Game.scene === 'dungeon' && !input.locked && !Game.trans) {
    try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (err) { /* not available */ }
  }
  input.clicks.push({ x: e.offsetX, y: e.offsetY });
});
canvas.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('pointerlockchange', () => { input.locked = document.pointerLockElement === canvas; });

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
  const inp = busy ? null : input;
  if (Game.scene === 'overworld') { Overworld.update(dt, inp, cw, ch); Overworld.render(ctx, cw, ch); }
  else { Dungeon.update(dt, inp); Dungeon.render(ctx, cw, ch); }
  updateTrans(dt);
  drawTrans();
  input.pressed = {}; input.clicks = []; input.mouseDX = 0;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
