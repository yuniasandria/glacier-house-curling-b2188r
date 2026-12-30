// Test contract for Sheet Masters Curling logic — deterministic, no DOM.
import assert from 'node:assert';
import { SHEET, clamp, makeStone, stepStone, resolveCollisions, scoreEnd, throwVelocity, aiPlan, nextThrower, hammerAfterEnd } from '../game/src/logic.js';

let pass = 0;
const check = (name, fn) => { fn(); pass++; console.log(`PASS ${pass} ${name}`); };
const slide = (power, sweep, spin = 0) => {
  const s = makeStone(0, SHEET.hackX, SHEET.houseY);
  const v = throwVelocity(0, power); s.vx = v.vx; s.vy = v.vy; s.spin = spin; s.moving = true;
  for (let i = 0; i < 60 * 30 && s.moving; i++) stepStone(s, 1 / 60, { sweep });
  return s;
};

check('clamp bounds', () => { assert.equal(clamp(5, 0, 3), 3); assert.equal(clamp(-1, 0, 3), 0); });
check('draw weight reaches the house', () => { const s = slide(62, false); assert.ok(Math.abs(s.x - SHEET.houseX) < 90, `x=${s.x}`); });
check('soft throw stops short of house', () => { const s = slide(40, false); assert.ok(s.x < SHEET.houseX - 120); });
check('hard throw runs through house', () => { const s = slide(92, false); assert.ok(s.x > SHEET.houseX + 60 || s.out); });
check('sweeping stretches the stone farther', () => { assert.ok(slide(55, true).x > slide(55, false).x + 60); });
check('in-turn curl bends one way', () => { assert.ok(slide(62, false, 1).y > SHEET.houseY + 8); });
check('out-turn curl bends the other way', () => { assert.ok(slide(62, false, -1).y < SHEET.houseY - 8); });
check('sweeping straightens curl', () => {
  const a = Math.abs(slide(62, false, 1).y - SHEET.houseY);
  const b = Math.abs(slide(62, true, 1).y - SHEET.houseY);
  assert.ok(b < a, `${b} !< ${a}`);
});
check('stone stops (no soft-lock)', () => { const s = slide(62, false); assert.equal(s.moving, false); assert.equal(s.vx, 0); });
check('side exit marks out', () => {
  const s = makeStone(0, 600, SHEET.sheetY + 20); s.vx = 100; s.vy = -300; s.moving = true;
  for (let i = 0; i < 120 && !s.out; i++) stepStone(s, 1 / 60, {});
  assert.equal(s.out, true);
});
check('collision transfers momentum', () => {
  const a = makeStone(0, 900, SHEET.houseY); a.vx = 320; a.moving = true;
  const b = makeStone(1, 932, SHEET.houseY);
  const hits = resolveCollisions([a, b]);
  assert.equal(hits, 1); assert.ok(b.vx > 150, `b.vx=${b.vx}`); assert.ok(a.vx < 120);
});
check('collision separates overlap', () => {
  const a = makeStone(0, 900, 353), b = makeStone(1, 920, 353);
  resolveCollisions([a, b]);
  assert.ok(Math.hypot(b.x - a.x, b.y - a.y) >= SHEET.stoneR * 2 - 0.01);
});
check('scoring: closest team counts inside stones', () => {
  const stones = [makeStone(0, SHEET.houseX + 10, SHEET.houseY), makeStone(0, SHEET.houseX - 40, SHEET.houseY), makeStone(1, SHEET.houseX + 70, SHEET.houseY)];
  const r = scoreEnd(stones); assert.equal(r.team, 0); assert.equal(r.points, 2);
});
check('scoring: opponent second stone caps count', () => {
  const stones = [makeStone(0, SHEET.houseX + 10, SHEET.houseY), makeStone(1, SHEET.houseX - 30, SHEET.houseY), makeStone(0, SHEET.houseX + 50, SHEET.houseY)];
  const r = scoreEnd(stones); assert.equal(r.team, 0); assert.equal(r.points, 1);
});
check('scoring: empty house blanks', () => {
  const r = scoreEnd([makeStone(0, 500, 200)]); assert.equal(r.team, -1); assert.equal(r.points, 0);
});
check('scoring: out stones never count', () => {
  const s = makeStone(0, SHEET.houseX, SHEET.houseY); s.out = true;
  assert.equal(scoreEnd([s]).points, 0);
});
check('throw order alternates, hammer last', () => {
  assert.equal(nextThrower(0, 0), 1); assert.equal(nextThrower(1, 0), 0);
  assert.equal(nextThrower(7, 0), 0); assert.equal(nextThrower(7, 1), 1);
});
check('hammer passes to team scored against, stays on blank', () => {
  assert.equal(hammerAfterEnd(0, 0), 1); assert.equal(hammerAfterEnd(1, 0), 0); assert.equal(hammerAfterEnd(-1, 1), 1);
});
check('AI draws when house empty', () => {
  let seed = 42; const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const p = aiPlan([], rand); assert.equal(p.kind, 'draw'); assert.ok(p.power > 50 && p.power < 72);
});
check('AI takes out your shot stone', () => {
  let seed = 9; const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const p = aiPlan([makeStone(0, SHEET.houseX + 12, SHEET.houseY)], rand);
  assert.equal(p.kind, 'takeout'); assert.ok(p.power > 76);
});
check('power calibration monotonic', () => {
  assert.ok(slide(50, false).x < slide(62, false).x);
  assert.ok(slide(62, false).x < slide(75, false).x);
});
check('full simulated end scores legally', () => {
  // 8 alternating draws with slight aim spread must end with a legal 0..4 score
  const stones = [];
  for (let i = 0; i < 8; i++) {
    const s = makeStone(i % 2, SHEET.hackX, SHEET.houseY);
    const v = throwVelocity((i - 3.5) * 0.006, 60 + (i % 3) * 2);
    s.vx = v.vx; s.vy = v.vy; s.spin = i % 2 ? -1 : 1; s.moving = true; stones.push(s);
    for (let t = 0; t < 60 * 20 && stones.some(x => x.moving); t++) {
      for (const x of stones) stepStone(x, 1 / 60, {});
      resolveCollisions(stones);
    }
  }
  const r = scoreEnd(stones);
  assert.ok(r.points >= 0 && r.points <= 4);
  assert.ok(stones.every(s => !s.moving));
});

console.log(`\n${pass} PASS, 0 FAIL`);
if (pass < 16) process.exit(1);
