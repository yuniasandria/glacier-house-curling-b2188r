// Sheet Masters Curling — a complete top-down curling match: aim, charge, release, sweep.
// You (red) vs Glacier AI (yellow), 3 ends, 4 stones each per end, hammer to the last throw.
import { SHEET, TEAMS, clamp, dist, makeStone, stepStone, resolveCollisions, scoreEnd, throwVelocity, aiPlan, nextThrower, hammerAfterEnd } from './logic.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const W = SHEET.width, H = SHEET.height;
canvas.width = W; canvas.height = H;

const params = new URLSearchParams(location.search);
const shot = params.get('shot') || '';
let seed = Number(params.get('seed') || 7) >>> 0;
const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

// ---------- match state ----------
const STONES_PER_END = 4, ENDS = 3;
let state, stones, thrown, end, hammer, scores, endScores, aim, power, charging, chargeDir, spin, active, message, subMessage, sweepOn, brush, particles, paused, muted, aiTimer, endTimer, throwAnim;
function resetMatch() {
  scores = [0, 0]; endScores = []; end = 1; hammer = 0;
  startEnd();
  state = 'menu';
  message = 'SHEET MASTERS CURLING';
  subMessage = 'Click or press Enter to play — 3 ends vs Glacier AI';
}
function startEnd() {
  stones = []; thrown = 0; active = null; brush = []; particles = [];
  aim = 0; power = 62; spin = 1; charging = false; chargeDir = 1; sweepOn = false;
  state = 'aim';
  announce();
}
function thrower() { return nextThrower(thrown, hammer); }
function announce() {
  const t = thrower();
  message = t === 0 ? 'Your throw — aim with mouse or ← →' : 'Glacier AI is thinking…';
  subMessage = `End ${end} of ${ENDS} · Hammer: ${TEAMS[hammer].name} · Hold Space / mouse to charge, release to throw`;
  statusEl.textContent = message;
}

// ---------- audio (tiny WebAudio, no assets) ----------
let audio = null;
function beep(freq, dur, type = 'sine', gain = 0.05) {
  if (muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
  } catch { /* audio is optional */ }
}

// ---------- throwing ----------
function launch(team, angle, pwr, spn) {
  const s = makeStone(team, SHEET.hackX, SHEET.houseY);
  const v = throwVelocity(angle, pwr);
  s.vx = v.vx; s.vy = v.vy; s.spin = spn; s.moving = true; s.trail = [];
  stones.push(s); active = s; thrown++;
  state = 'sliding'; throwAnim = 0;
  message = team === 0 ? 'Sweep! Hold Space / mouse / S to brush it farther' : 'Glacier AI throws…';
  subMessage = spn > 0 ? 'In-turn curl — watch it bend' : 'Out-turn curl — watch it bend';
  beep(220, 0.18, 'triangle', 0.04);
}
function finishThrow() {
  // Hog-line rule: a stone that never crossed the far hog line is removed.
  if (active && !active.out && active.x < SHEET.hogX) active.out = true;
  active = null; sweepOn = false;
  if (thrown >= STONES_PER_END * 2) return finishEnd();
  state = 'aim'; aim = 0; power = 62;
  announce();
  if (thrower() === 1) aiTimer = 0.85;
}
function finishEnd() {
  const r = scoreEnd(stones);
  endScores.push(r.team === -1 ? [0, 0] : (r.team === 0 ? [r.points, 0] : [0, r.points]));
  if (r.team >= 0) scores[r.team] += r.points;
  hammer = hammerAfterEnd(r.team, hammer);
  state = 'endScore'; endTimer = 3.4;
  message = r.team === -1 ? `End ${end} blanked — no score` : `${TEAMS[r.team].name} score ${r.points} in end ${end}!`;
  subMessage = end >= ENDS ? 'Final result coming up…' : `Hammer passes to ${TEAMS[hammer].name} — next end soon (Enter to hurry)`;
  beep(r.team === 0 ? 660 : 330, 0.35, 'triangle', 0.06);
  statusEl.textContent = message;
}
function nextEndOrFinal() {
  if (end >= ENDS) {
    state = 'gameOver';
    message = scores[0] > scores[1] ? 'YOU WIN THE SHEET! 🏆' : scores[0] < scores[1] ? 'GLACIER AI TAKES IT' : 'A PERFECT DRAW';
    subMessage = `Final score ${scores[0]} — ${scores[1]} · Press R or click to play again`;
    beep(880, 0.5, 'triangle', 0.06);
  } else {
    end++; startEnd();
    if (thrower() === 1) aiTimer = 0.85;
  }
}

// ---------- update ----------
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.033); last = now;
  if (!paused && !shot) update(dt);
  draw(now / 1000);
  requestAnimationFrame(frame);
}
function update(dt) {
  if (state === 'aim' && thrower() === 1) {
    aiTimer -= dt;
    if (aiTimer <= 0) { const p = aiPlan(stones, rand); launch(1, p.angle, p.power, p.spin); }
  }
  if (charging && state === 'aim' && thrower() === 0) {
    power += chargeDir * dt * 78;
    if (power >= 100) { power = 100; chargeDir = -1; }
    if (power <= 8) { power = 8; chargeDir = 1; }
  }
  if (state === 'sliding') {
    throwAnim += dt;
    let anyMoving = false;
    for (let sub = 0; sub < 3; sub++) {
      for (const s of stones) {
        const was = s.moving;
        stepStone(s, dt / 3, { sweep: sweepOn && s === active });
        if (was && s.moving) anyMoving = true;
      }
      const hits = resolveCollisions(stones);
      if (hits) { beep(1400, 0.07, 'square', 0.025); burst(active ? active.x : 0, active ? active.y : 0, '#ffffff', 8); }
    }
    if (active && active.moving) {
      active.trail.push({ x: active.x, y: active.y });
      if (active.trail.length > 90) active.trail.shift();
      if (sweepOn) {
        brush.push({ x: active.x + 26, y: active.y, t: 1 });
        if (brush.length > 140) brush.shift();
        if (Math.random() < 0.5) burst(active.x + 30, active.y + (Math.random() - 0.5) * 26, '#dff3ff', 2);
      }
    }
    for (const b of brush) b.t -= dt * 0.55;
    brush = brush.filter(b => b.t > 0);
    if (!anyMoving && throwAnim > 0.4) finishThrow();
  }
  if (state === 'endScore') { endTimer -= dt; if (endTimer <= 0) nextEndOrFinal(); }
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 130 * dt; p.t -= dt; }
  particles = particles.filter(p => p.t > 0);
}
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) particles.push({ x, y, vx: (Math.random() - 0.5) * 190, vy: -Math.random() * 130, t: 0.55, color });
}

// ---------- drawing ----------
const pebbles = [];
{ let s = 12345; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 900; i++) pebbles.push({ x: SHEET.sheetX + r() * SHEET.sheetW, y: SHEET.sheetY + r() * SHEET.sheetH, r: 0.8 + r() * 1.7, a: 0.05 + r() * 0.13 }); }

function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function draw(t) {
  // arena backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#0b1d33'); bg.addColorStop(0.55, '#123a5e'); bg.addColorStop(1, '#081426');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
  // crowd dots
  for (let i = 0; i < 130; i++) {
    const x = (i * 97) % W, y = 8 + ((i * 53) % 44);
    ctx.fillStyle = ['#ffd166', '#ef476f', '#8ecae6', '#f1fa8c', '#ffffff'][i % 5];
    ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.arc(x, y + Math.sin(t * 3 + i) * 1.6, 3.2, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  drawSheet(t);
  drawBrushTrail();
  for (const s of stones) if (!s.out) drawStone(s, t);
  if (state === 'sliding' && active && active.moving) drawSweepers(active, t);
  if (state === 'aim' && thrower() === 0) drawAim(t);
  for (const p of particles) { ctx.globalAlpha = clamp(p.t * 1.8, 0, 1); ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, 2.6, 0, 7); ctx.fill(); }
  ctx.globalAlpha = 1;
  drawHud(t);
  if (state === 'menu') drawMenu(t);
  if (state === 'gameOver') drawBanner(t);
  if (paused) { ctx.fillStyle = 'rgba(4,12,24,0.55)'; ctx.fillRect(0, 0, W, H); bigText('PAUSED — P to resume', H / 2); }
}
function drawSheet(t) {
  const { sheetX: x, sheetY: y, sheetW: w, sheetH: h } = SHEET;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 34; ctx.shadowOffsetY = 12;
  const ice = ctx.createLinearGradient(x, y, x + w, y + h);
  ice.addColorStop(0, '#eaf6ff'); ice.addColorStop(0.5, '#cfe9fb'); ice.addColorStop(1, '#e8f7ff');
  roundRect(x, y, w, h, 26); ctx.fillStyle = ice; ctx.fill();
  ctx.restore();
  ctx.save(); roundRect(x, y, w, h, 26); ctx.clip();
  // skate sheen bands
  for (let i = 0; i < 7; i++) { ctx.fillStyle = `rgba(255,255,255,${0.10 + (i % 3) * 0.05})`; ctx.fillRect(x + i * 175, y, 86, h); }
  for (const p of pebbles) { ctx.globalAlpha = p.a; ctx.fillStyle = '#7fb6d9'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); }
  ctx.globalAlpha = 1;
  // centre line + hog lines + tee line
  ctx.strokeStyle = 'rgba(30,90,150,0.55)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x + 14, SHEET.houseY); ctx.lineTo(x + w - 14, SHEET.houseY); ctx.stroke();
  ctx.strokeStyle = '#d64550'; ctx.lineWidth = 7;
  for (const lx of [SHEET.hogX, SHEET.houseX + SHEET.houseR + 58]) { ctx.beginPath(); ctx.moveTo(lx, y + 8); ctx.lineTo(lx, y + h - 8); ctx.stroke(); }
  ctx.fillStyle = '#d64550'; ctx.font = '700 15px system-ui'; ctx.fillText('HOG LINE', SHEET.hogX - 38, y + 28);
  // hack
  ctx.fillStyle = '#33475e'; roundRect(SHEET.hackX - 34, SHEET.houseY - 8, 52, 16, 7); ctx.fill();
  ctx.fillStyle = '#33475e'; ctx.font = '800 13px system-ui'; ctx.fillText('HACK', SHEET.hackX - 62, SHEET.houseY - 22);
  // house rings
  const rings = [[SHEET.houseR, '#2b6cb0'], [SHEET.houseR * 0.72, '#ffffff'], [SHEET.houseR * 0.46, '#d64550'], [SHEET.houseR * 0.2, '#ffffff']];
  for (const [r, c] of rings) { ctx.beginPath(); ctx.arc(SHEET.houseX, SHEET.houseY, r, 0, 7); ctx.fillStyle = c; ctx.fill(); ctx.strokeStyle = 'rgba(20,50,90,0.35)'; ctx.lineWidth = 2; ctx.stroke(); }
  ctx.beginPath(); ctx.arc(SHEET.houseX, SHEET.houseY, 9, 0, 7); ctx.fillStyle = '#123a5e'; ctx.fill();
  ctx.fillStyle = '#123a5e'; ctx.font = '800 16px system-ui'; ctx.fillText('THE HOUSE', SHEET.houseX - 52, SHEET.houseY - SHEET.houseR - 16);
  ctx.restore();
  roundRect(x, y, w, h, 26); ctx.strokeStyle = '#9fd0f2'; ctx.lineWidth = 4; ctx.stroke();
}
function drawBrushTrail() {
  for (const b of brush) {
    ctx.globalAlpha = b.t * 0.5;
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 15; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(b.x - 22, b.y - 15); ctx.lineTo(b.x + 22, b.y + 15); ctx.stroke();
    ctx.strokeStyle = '#bfe6ff'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(b.x - 22, b.y + 15); ctx.lineTo(b.x + 22, b.y - 15); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (active && active.trail.length > 1) {
    ctx.strokeStyle = 'rgba(90,160,220,0.45)'; ctx.lineWidth = 5; ctx.setLineDash([2, 9]); ctx.lineCap = 'round';
    ctx.beginPath(); active.trail.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)); ctx.stroke(); ctx.setLineDash([]);
  }
}
function drawStone(s, t) {
  const team = TEAMS[s.team], r = SHEET.stoneR;
  ctx.save(); ctx.translate(s.x, s.y);
  ctx.fillStyle = 'rgba(15,45,80,0.30)'; ctx.beginPath(); ctx.ellipse(4, 7, r, r * 0.62, 0, 0, 7); ctx.fill();
  const g = ctx.createRadialGradient(-6, -7, 3, 0, 0, r + 3);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.45, '#c9d6e2'); g.addColorStop(1, '#71879c');
  ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = '#46586c'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, 7); ctx.strokeStyle = 'rgba(70,88,108,0.55)'; ctx.lineWidth = 3; ctx.stroke();
  // coloured handle, rotating while it slides
  ctx.rotate(s.moving ? t * 2.2 * (s.spin || 1) : s.team * 0.7);
  ctx.fillStyle = team.color; roundRect(-11, -4.5, 22, 9, 4.5); ctx.fill();
  ctx.strokeStyle = team.dark; ctx.lineWidth = 2; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 4.6, 0, 7); ctx.fillStyle = team.light; ctx.fill();
  ctx.restore();
  if (s === active && s.moving) { ctx.strokeStyle = 'rgba(255,209,102,0.9)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(s.x, s.y, r + 6 + Math.sin(t * 8) * 2, 0, 7); ctx.stroke(); }
}
function drawSweepers(s, t) {
  for (const side of [-1, 1]) {
    const x = s.x + 44, y = s.y + side * 42 + Math.sin(t * 14 + side) * (sweepOn ? 7 : 2);
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(15,45,80,0.28)'; ctx.beginPath(); ctx.ellipse(2, 16, 15, 6, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#173a5e'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(-9, 17); ctx.moveTo(0, 2); ctx.lineTo(10, 16); ctx.stroke(); // legs
    ctx.strokeStyle = TEAMS[s.team].color; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(0, 3); ctx.lineTo(side * 3, -15); ctx.stroke(); // torso
    ctx.fillStyle = '#f2c49b'; ctx.beginPath(); ctx.arc(side * 4, -22, 7.5, 0, 7); ctx.fill(); // head
    ctx.fillStyle = TEAMS[s.team].dark; ctx.beginPath(); ctx.arc(side * 4, -25, 7.5, Math.PI, 0); ctx.fill(); // cap
    // broom down to the ice ahead of the stone
    ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(side * 3, -10); ctx.lineTo(-30, 8 - side * 22); ctx.stroke();
    ctx.fillStyle = sweepOn ? '#ffd166' : '#c9a227';
    roundRect(-44, 2 - side * 22, 26, 10, 4); ctx.fill();
    ctx.restore();
  }
  if (sweepOn) { ctx.fillStyle = '#b3540a'; ctx.font = '900 22px system-ui'; ctx.fillText('SWEEP!', s.x - 8, s.y - 58); }
}
function drawAim(t) {
  const sx = SHEET.hackX, sy = SHEET.houseY;
  // dotted predicted path with curl bend
  let px = sx, py = sy, vx = Math.cos(aim), vy = Math.sin(aim);
  ctx.fillStyle = '#e33f4e';
  for (let i = 0; i < 46; i++) {
    const bend = spin * 0.00042;
    const nvx = vx - vy * bend * 14, nvy = vy + vx * bend * 14;
    const m = Math.hypot(nvx, nvy); vx = nvx / m; vy = nvy / m;
    px += vx * 17; py += vy * 17;
    if (i % 2 === 0) { ctx.globalAlpha = 0.9 - i / 60; ctx.beginPath(); ctx.arc(px, py, 4.4, 0, 7); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  drawStone({ team: 0, x: sx, y: sy, moving: false, spin }, t);
  // thrower figure at the hack
  ctx.save(); ctx.translate(sx - 52, sy + 30);
  ctx.strokeStyle = '#173a5e'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-14, 18); ctx.moveTo(0, 0); ctx.lineTo(16, 10); ctx.stroke();
  ctx.strokeStyle = TEAMS[0].color; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(12, -16); ctx.stroke();
  ctx.fillStyle = '#f2c49b'; ctx.beginPath(); ctx.arc(15, -24, 7.5, 0, 7); ctx.fill();
  ctx.restore();
}
function panel(x, y, w, h) {
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.4)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 5;
  roundRect(x, y, w, h, 16); ctx.fillStyle = 'rgba(8,28,50,0.88)'; ctx.fill();
  ctx.strokeStyle = 'rgba(159,208,242,0.75)'; ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
}
function drawHud(t) {
  // title + scoreboard
  panel(28, 58, 560, 52);
  ctx.fillStyle = '#ffffff'; ctx.font = '900 25px system-ui'; ctx.fillText('🥌 SHEET MASTERS CURLING', 46, 92);
  panel(612, 58, 640, 52);
  ctx.font = '800 21px system-ui';
  ctx.fillStyle = TEAMS[0].light; ctx.fillText(`YOU ${scores[0]}`, 634, 92);
  ctx.fillStyle = '#ffffff'; ctx.fillText('—', 716, 92);
  ctx.fillStyle = TEAMS[1].light; ctx.fillText(`${scores[1]} GLACIER AI`, 742, 92);
  ctx.fillStyle = '#bfe6ff'; ctx.font = '800 19px system-ui';
  ctx.fillText(`END ${Math.min(end, ENDS)}/${ENDS}`, 930, 92);
  ctx.fillStyle = '#ffd166';
  ctx.fillText(`🔨 HAMMER: ${TEAMS[hammer].name}`, 1012, 92);
  // stones remaining pips
  panel(618, 114, 316, 50);
  for (let team = 0; team < 2; team++) {
    const thrownBy = stones.filter(s => s.team === team).length + (state === 'aim' && thrower() === team ? 0 : 0);
    for (let i = 0; i < STONES_PER_END; i++) {
      const x = 646 + team * 150 + i * 26, y = 136;
      ctx.beginPath(); ctx.arc(x, y, 9, 0, 7);
      ctx.fillStyle = i < STONES_PER_END - thrownBy ? TEAMS[team].color : 'rgba(255,255,255,0.18)';
      ctx.fill(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.6; ctx.stroke();
    }
  }
  ctx.fillStyle = '#dff3ff'; ctx.font = '700 14px system-ui';
  ctx.fillText('stones left: red = you, yellow = AI', 646, 159);
  // per-end score strip
  panel(28, 606, 470, 88);
  ctx.fillStyle = '#ffffff'; ctx.font = '800 17px system-ui'; ctx.fillText('SCORE BY END', 46, 632);
  ctx.font = '700 16px system-ui';
  for (let i = 0; i < ENDS; i++) {
    const x = 46 + i * 104;
    ctx.fillStyle = i + 1 === end && state !== 'gameOver' ? '#ffd166' : '#bfe6ff';
    ctx.fillText(`End ${i + 1}`, x, 656);
    ctx.fillStyle = '#ffffff';
    const es = endScores[i];
    ctx.fillText(es ? `${es[0]} — ${es[1]}` : '· — ·', x, 680);
  }
  ctx.fillStyle = '#ffd166'; ctx.font = '900 19px system-ui';
  ctx.fillText(`TOTAL ${scores[0]}—${scores[1]}`, 356, 664);
  // message + controls
  panel(522, 606, 730, 88);
  ctx.fillStyle = '#ffffff'; ctx.font = '800 21px system-ui';
  ctx.fillText(message, 542, 638);
  ctx.fillStyle = '#bfe6ff'; ctx.font = '600 16px system-ui';
  ctx.fillText(subMessage, 542, 664);
  ctx.fillStyle = 'rgba(223,243,255,0.85)'; ctx.font = '600 14px system-ui';
  ctx.fillText('Mouse/←→ aim · hold Space charge, release throw · Q/E curl · S sweep · P pause · R restart', 542, 686);
  // power meter while aiming
  if (state === 'aim' && thrower() === 0) {
    const x = 70, y = 540, w = 420;
    panel(x - 14, y - 34, w + 28, 76);
    ctx.fillStyle = '#ffffff'; ctx.font = '800 16px system-ui';
    ctx.fillText(`POWER ${Math.round(power)}  ·  CURL ${spin > 0 ? 'IN-TURN ↷' : 'OUT-TURN ↶'} (Q/E)`, x, y - 12);
    roundRect(x, y, w, 18, 9); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill();
    const grad = ctx.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, '#37d67a'); grad.addColorStop(0.62, '#ffd166'); grad.addColorStop(1, '#e33f4e');
    roundRect(x, y, w * power / 100, 18, 9); ctx.fillStyle = grad; ctx.fill();
    // draw-weight marker at 62
    ctx.fillStyle = '#ffffff'; ctx.fillRect(x + w * 0.62 - 2, y - 5, 4, 28);
    ctx.font = '700 12px system-ui'; ctx.fillText('draw weight', x + w * 0.62 - 34, y + 34);
  }
  if (state === 'sliding') {
    ctx.fillStyle = sweepOn ? '#ffd166' : 'rgba(255,255,255,0.9)';
    ctx.font = '900 19px system-ui';
    ctx.fillText(sweepOn ? '🧹 SWEEPING — friction down, stone runs farther!' : 'Hold Space / mouse / S to SWEEP', 70, 560);
  }
}
function bigText(text, y) {
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffffff'; ctx.font = '900 44px system-ui';
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 18; ctx.fillText(text, W / 2, y);
  ctx.shadowBlur = 0; ctx.textAlign = 'left';
}
function drawMenu(t) {
  ctx.fillStyle = 'rgba(5,18,36,0.42)'; ctx.fillRect(0, 0, W, H);
  panel(290, 196, 700, 300);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff'; ctx.font = '900 52px system-ui';
  ctx.fillText('🥌 SHEET MASTERS', W / 2, 272);
  ctx.font = '900 40px system-ui'; ctx.fillStyle = '#ffd166';
  ctx.fillText('CURLING', W / 2, 320);
  ctx.font = '600 20px system-ui'; ctx.fillStyle = '#dff3ff';
  ctx.fillText('You (red) vs Glacier AI (yellow) — 3 ends, 4 stones each.', W / 2, 362);
  ctx.fillText('Aim with mouse or ← →, hold Space to charge, release to throw.', W / 2, 392);
  ctx.fillText('Sweep with Space / S to stretch the stone. Closest to the button scores!', W / 2, 422);
  ctx.font = '900 25px system-ui'; ctx.fillStyle = Math.sin(t * 4) > 0 ? '#37d67a' : '#ffffff';
  ctx.fillText('CLICK OR PRESS ENTER TO PLAY', W / 2, 468);
  ctx.textAlign = 'left';
}
function drawBanner(t) {
  ctx.fillStyle = 'rgba(5,18,36,0.45)'; ctx.fillRect(0, 0, W, H);
  panel(300, 240, 680, 210);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166'; ctx.font = '900 46px system-ui';
  ctx.fillText(message, W / 2, 330);
  ctx.fillStyle = '#ffffff'; ctx.font = '700 24px system-ui';
  ctx.fillText(subMessage, W / 2, 382);
  ctx.textAlign = 'left';
}

// ---------- screenshot scenes (real game state, seeded) ----------
function setupShot(kind) {
  resetMatch();
  if (kind === 'start') {
    // menu over a live sheet with stones already in the house
    stones = [makeStone(0, 985, 330), makeStone(1, 1046, 386), makeStone(0, 1018, 300), makeStone(1, 930, 410)];
    scores = [2, 1]; end = 2; endScores = [[2, 0]]; hammer = 1; thrown = 4;
    state = 'menu';
  } else if (kind === 'play') {
    end = 2; scores = [2, 1]; endScores = [[2, 0]]; hammer = 0; thrown = 5;
    stones = [makeStone(1, 990, 322), makeStone(0, 1052, 392), makeStone(1, 1078, 318), makeStone(0, 940, 428), makeStone(1, 820, 300)];
    const s = makeStone(0, 700, 368); s.moving = true; s.vx = 300; s.vy = -14; s.spin = 1;
    s.trail = Array.from({ length: 34 }, (_, i) => ({ x: 430 + i * 8, y: 352 + Math.sin(i / 6) * 9 + i * 0.45 }));
    stones.push(s); active = s; state = 'sliding'; sweepOn = true;
    brush = Array.from({ length: 26 }, (_, i) => ({ x: 500 + i * 9, y: 360 + Math.sin(i / 4) * 12, t: 0.35 + i / 40 }));
    message = 'Sweep! Hold Space / mouse / S to brush it farther';
    subMessage = 'In-turn curl — watch it bend toward the button';
  } else if (kind === 'aim') {
    end = 1; scores = [0, 0]; endScores = []; hammer = 0; thrown = 3;
    stones = [makeStone(1, 1010, 340), makeStone(0, 960, 402)];
    state = 'aim'; aim = -0.045; power = 68; spin = 1;
    message = 'Your throw — aim with mouse or ← →';
    subMessage = 'End 1 of 3 · Hammer: YOU · Hold Space / mouse to charge, release to throw';
  } else { // end
    end = 3; scores = [5, 3]; endScores = [[2, 0], [0, 3], [3, 0]]; hammer = 1; thrown = 8;
    stones = [makeStone(0, 1006, 346), makeStone(0, 1038, 376), makeStone(0, 982, 388), makeStone(1, 1066, 330), makeStone(1, 940, 300), makeStone(0, 880, 430), makeStone(1, 1096, 402), makeStone(1, 905, 452)];
    brush = Array.from({ length: 18 }, (_, i) => ({ x: 760 + i * 10, y: 372 + Math.sin(i / 3) * 10, t: 0.4 + i / 30 }));
    state = 'endScore';
    message = 'YOU score 3 in end 3!';
    subMessage = 'Final result coming up…';
  }
  statusEl.textContent = message;
}

// ---------- input ----------
function canvasPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
canvas.addEventListener('mousemove', e => {
  if (state === 'aim' && thrower() === 0 && !charging) {
    const p = canvasPos(e);
    aim = clamp(Math.atan2(p.y - SHEET.houseY, Math.max(p.x, SHEET.hackX + 60) - SHEET.hackX), -0.16, 0.16);
  }
});
canvas.addEventListener('mousedown', () => {
  if (state === 'menu') { startEnd(); if (thrower() === 1) aiTimer = 0.85; return; }
  if (state === 'gameOver') { resetMatch(); return; }
  if (state === 'aim' && thrower() === 0) { charging = true; chargeDir = power >= 99 ? -1 : 1; }
  if (state === 'sliding' && active && active.team === 0) sweepOn = true;
});
window.addEventListener('mouseup', () => {
  if (charging && state === 'aim' && thrower() === 0) { charging = false; launch(0, aim, power, spin); }
  sweepOn = false;
});
window.addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if ([' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(k)) e.preventDefault();
  if (k === 'enter' && state === 'menu') { startEnd(); if (thrower() === 1) aiTimer = 0.85; }
  else if (k === 'enter' && state === 'endScore') nextEndOrFinal();
  else if (k === 'r') resetMatch();
  else if (k === 'p') paused = !paused;
  else if (k === 'm') muted = !muted;
  else if (k === 'q') spin = 1;
  else if (k === 'e') spin = -1;
  else if (k === 'arrowleft' || k === 'a') aim = clamp(aim - 0.008, -0.16, 0.16);
  else if (k === 'arrowright' || k === 'd') aim = clamp(aim + 0.008, -0.16, 0.16);
  else if (k === 'arrowup' || k === 'w') power = clamp(power + 2, 8, 100);
  else if (k === 'arrowdown') power = clamp(power - 2, 8, 100);
  else if (k === ' ' && !e.repeat) {
    if (state === 'aim' && thrower() === 0) { charging = true; chargeDir = power >= 99 ? -1 : 1; }
    if (state === 'sliding' && active && active.team === 0) sweepOn = true;
  }
  else if (k === 's' && state === 'sliding' && active && active.team === 0) sweepOn = true;
});
window.addEventListener('keyup', e => {
  const k = e.key.toLowerCase();
  if (k === ' ') {
    if (charging && state === 'aim' && thrower() === 0) { charging = false; launch(0, aim, power, spin); }
    sweepOn = false;
  }
  if (k === 's') sweepOn = false;
});

// test hooks (also handy for debugging in the console)
window.__curling = { get state() { return state; }, get stones() { return stones; }, get scores() { return scores; }, launch, resetMatch, scoreEnd };

if (shot) setupShot(shot); else resetMatch();
requestAnimationFrame(frame);
