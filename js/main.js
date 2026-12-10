'use strict';
const canvas = document.getElementById('screen');
const ctx = canvas.getContext('2d');
const input = { keys: {}, pressed: {}, clicks: [], mx: 0, my: 0, mouseDX: 0, locked: false, attack: false, stickX: 0, stickY: 0 };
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

// ---------- Touch (phones) ----------
// Overworld: tap to walk. Dungeon: left thumb = move stick, right thumb drag = turn,
// big button = swing, small button = use stairs (shown when facing them).
const touch = { on: false, stick: null, look: null, taps: {} };
Game.touch = touch;
function touchButtons() {
  const r = Math.min(64, ch * 0.15);
  return {
    attack: { x: cw - r - 28, y: ch - r - 40, r },
    use: { x: cw - r * 2 - 70, y: ch - r * 0.7 - 30, r: r * 0.7 },
  };
}
const inCircle = (t, b) => Math.hypot(t.clientX - b.x, t.clientY - b.y) < b.r * 1.15;
canvas.addEventListener('touchstart', e => {
  e.preventDefault(); Sfx.unlock(); touch.on = true;
  for (const t of e.changedTouches) {
    if (Game.scene !== 'dungeon') { touch.taps[t.identifier] = { x: t.clientX, y: t.clientY }; input.mx = t.clientX; input.my = t.clientY; continue; }
    const b = touchButtons();
    if (inCircle(t, b.attack)) { input.pressed.Space = true; touch.attackHeld = t.identifier; continue; }
    if (Dungeon.canUse() && inCircle(t, b.use)) { input.pressed.KeyE = true; continue; }
    if (t.clientX < cw * 0.45 && !touch.stick) touch.stick = { id: t.identifier, ox: t.clientX, oy: t.clientY, x: t.clientX, y: t.clientY };
    else if (!touch.look) touch.look = { id: t.identifier, x: t.clientX };
  }
}, { passive: false });
canvas.addEventListener('touchmove', e => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (touch.stick && t.identifier === touch.stick.id) { touch.stick.x = t.clientX; touch.stick.y = t.clientY; }
    else if (touch.look && t.identifier === touch.look.id) { input.mouseDX += (t.clientX - touch.look.x) * 2.6; touch.look.x = t.clientX; }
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
  if (!touch.on || Game.scene !== 'dungeon' || Game.trans) return;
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
  btn(b.attack, 'SWING', touch.attackHeld != null);
  if (Dungeon.canUse()) btn(b.use, 'USE', false);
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
  $('pWhere').textContent = Game.scene === 'dungeon' ? `${Game.dungeonName} — level ${Dungeon.level}` : 'Greenwatch Vale';
  $('pMsg').textContent = '';
  $('pause').classList.add('open');
  releaseMouse();
}
function resumeGame() {
  if (!Game.paused) return;
  Game.paused = false; $('pause').classList.remove('open');
  last = performance.now();
  if (Game.scene === 'dungeon' && !touch.on) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (err) { /* not available */ } }
}
$('pauseBtn').addEventListener('click', e => { e.stopPropagation(); Sfx.unlock(); Game.paused ? resumeGame() : pauseGame(); });
$('pResume').addEventListener('click', resumeGame);
function soundLabel() { $('pSound').textContent = 'Sound: ' + (Sfx.muted ? 'off' : 'on'); }
$('pSound').addEventListener('click', () => { Sfx.muted = !Sfx.muted; localStorage.setItem('delve.muted', Sfx.muted ? '1' : '0'); soundLabel(); });
soundLabel();
window.addEventListener('keydown', e => { if (e.code === 'Escape' || e.code === 'KeyP') { if (!Game.paused) pauseGame(); else if (performance.now() - Game.pausedAt > 350) resumeGame(); } });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && Game.scene === 'dungeon' && !Game.trans && !Game.paused) pauseGame(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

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
  const inp = busy || Game.paused ? null : input;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (drawRotateHint()) { input.pressed = {}; input.clicks = []; input.mouseDX = 0; requestAnimationFrame(frame); return; }
  if (Game.scene === 'overworld') { if (!Game.paused) Overworld.update(dt, inp, cw, ch); Overworld.render(ctx, cw, ch); }
  else { if (!Game.paused) Dungeon.update(dt, inp); Dungeon.render(ctx, cw, ch); }
  if (!Game.paused) { drawTouchControls(); updateTrans(dt); }
  drawTrans();
  input.pressed = {}; input.clicks = []; input.mouseDX = 0;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
