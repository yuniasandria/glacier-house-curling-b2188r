// Sheet Masters Curling — pure rules and physics (no DOM), shared by the game and its tests.
export const SHEET = {
  width: 1280, height: 720,
  sheetX: 70, sheetY: 118, sheetW: 1140, sheetH: 470,
  hackX: 190, hogX: 430, houseX: 1015, houseY: 353,
  houseR: 118, stoneR: 17, backX: 1175,
};
export const TEAMS = [
  { id: 'you', name: 'YOU', color: '#e33f4e', dark: '#8f1622', light: '#ff8b96' },
  { id: 'ai', name: 'GLACIER AI', color: '#f2b705', dark: '#9a7200', light: '#ffe08a' },
];
export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function makeStone(team, x, y) {
  return { team, x, y, vx: 0, vy: 0, spin: 0, moving: false, out: false, trail: [] };
}

// One physics step. Sweeping cuts friction and straightens curl, exactly like real sweeping.
export function stepStone(s, dt, opts = {}) {
  if (!s.moving || s.out) return s;
  const sweep = opts.sweep ? 1 : 0;
  const speed = Math.hypot(s.vx, s.vy);
  if (speed <= 0) { s.moving = false; return s; }
  const friction = sweep ? 34 : 58;              // px/s^2 of ice drag
  const curl = (s.spin || 0) * (sweep ? 3.2 : 7.5) * clamp(speed / 260, 0.25, 1);
  const nx = s.vx / speed, ny = s.vy / speed;
  s.vx += (-nx * friction - ny * curl) * dt;     // drag + sideways curl across travel
  s.vy += (-ny * friction + nx * curl) * dt;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  const ns = Math.hypot(s.vx, s.vy);
  if (ns < 7 || speed - friction * dt <= 0) { s.vx = 0; s.vy = 0; s.moving = false; }
  // Side boards: a stone that leaves the sheet is out of play.
  if (s.y < SHEET.sheetY + SHEET.stoneR || s.y > SHEET.sheetY + SHEET.sheetH - SHEET.stoneR) s.out = true;
  if (s.x > SHEET.backX + 30) s.out = true;
  return s;
}

// Equal-mass elastic collisions with a little energy loss; returns how many hits happened.
export function resolveCollisions(stones) {
  let hits = 0;
  for (let i = 0; i < stones.length; i++) {
    for (let j = i + 1; j < stones.length; j++) {
      const a = stones[i], b = stones[j];
      if (a.out || b.out) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy), min = SHEET.stoneR * 2;
      if (d === 0 || d >= min) continue;
      const nx = dx / d, ny = dy / d, overlap = (min - d) / 2;
      a.x -= nx * overlap; a.y -= ny * overlap;
      b.x += nx * overlap; b.y += ny * overlap;
      const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
      const along = rvx * nx + rvy * ny;
      if (along < 0) {
        const impulse = -along * 0.92;
        a.vx -= impulse * nx; a.vy -= impulse * ny;
        b.vx += impulse * nx; b.vy += impulse * ny;
        a.moving = Math.hypot(a.vx, a.vy) > 7;
        b.moving = Math.hypot(b.vx, b.vy) > 7;
        hits++;
      }
    }
  }
  return hits;
}

// Curling scoring: only stones in the house count; the closest team scores one per stone
// that lies closer to the button than the opponent's best stone.
export function scoreEnd(stones) {
  const button = { x: SHEET.houseX, y: SHEET.houseY };
  const inHouse = stones.filter(s => !s.out && dist(s, button) <= SHEET.houseR + SHEET.stoneR)
    .map(s => ({ team: s.team, d: dist(s, button) })).sort((a, b) => a.d - b.d);
  if (!inHouse.length) return { team: -1, points: 0, counting: [] };
  const winner = inHouse[0].team;
  const oppBest = inHouse.find(s => s.team !== winner);
  const limit = oppBest ? oppBest.d : Infinity;
  const counting = inHouse.filter(s => s.team === winner && s.d < limit);
  return { team: winner, points: counting.length, counting };
}

// Throw velocity from aim angle (radians, 0 = straight at the house) and power 0..100.
// Calibrated so power ~62 draws to the button against normal friction.
export function throwVelocity(angle, power) {
  const speed = 90 + clamp(power, 0, 100) * 3.55;
  return { vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed };
}

// Deterministic AI: draw to the button, or take out your counting stone when you sit shot.
export function aiPlan(stones, rand) {
  const button = { x: SHEET.houseX, y: SHEET.houseY };
  const yours = stones.filter(s => !s.out && s.team === 0 && dist(s, button) <= SHEET.houseR)
    .sort((a, b) => dist(a, button) - dist(b, button))[0];
  const err = () => (rand() - 0.5) * 2;
  if (yours && dist(yours, button) < 70) {
    const angle = Math.atan2(yours.y - SHEET.houseY, yours.x - SHEET.hackX) + err() * 0.012;
    return { angle, power: 84 + err() * 4, spin: err() > 0 ? 1 : -1, kind: 'takeout' };
  }
  const guard = stones.some(s => !s.out && s.team === 1 && s.x > 760 && s.x < 900 && Math.abs(s.y - SHEET.houseY) < 60);
  const targetY = SHEET.houseY + (guard ? err() * 30 : err() * 46);
  const angle = Math.atan2(targetY - SHEET.houseY, SHEET.houseX - SHEET.hackX) + err() * 0.014;
  return { angle, power: 61 + err() * 5, spin: err() > 0 ? 1 : -1, kind: 'draw' };
}

// Who throws next: teams alternate, hammer team throws last in the end.
export function nextThrower(thrown, hammer) {
  const first = 1 - hammer;
  return thrown % 2 === 0 ? first : hammer;
}
export function hammerAfterEnd(scorer, hammer) {
  if (scorer === -1) return hammer;      // blank end: hammer stays
  return 1 - scorer;                     // team scored against gets the hammer
}
