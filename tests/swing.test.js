// Swing metrics on synthetic stick-figure swings (made-up motion, no real video).
const assert = require('assert');
const S = require('../swing.js');

const FPS = 60;
const lerp = (a, b, p) => a + (b - a) * p;
const ease = s => 0.5 - 0.5 * Math.cos(Math.PI * s);

// One right-handed swing. Takeaway 1.0 s, top 1.9 s, impact 2.2 s (ratio 3.0).
// view: 'face' or 'dtl'. Movements are in pixels; torso length is 300 px.
function makeSwing(o) {
  o = Object.assign({ view: 'face', vis: 0.9, start: 0, headTop: -20, headDip: 15, hipTop: -30, hipImp: 45, spineA: 30, spineI: 25, armBend: 20, jitter: 0, seed: 1 }, o);
  let seed = o.seed; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed / 2147483647 - 0.5) * 2 * o.jitter; };
  const frames = [];
  for (let i = Math.round(o.start * FPS); i <= 3.2 * FPS; i++) {
    const t = i / FPS;
    let hp; // hands progress: 0 address, 1 top, 2 impact, 3 finish
    if (t < 1.0) hp = 0; else if (t < 1.9) hp = ease((t - 1.0) / 0.9); else if (t < 2.2) hp = 1 + Math.pow((t - 1.9) / 0.3, 2); else if (t < 2.7) hp = 2 + (1 - Math.pow(1 - (t - 2.2) / 0.5, 2)); else hp = 3;
    const addr = [540, 1250], top = [400, 650], fin = [700, 650];
    const hand = hp <= 1 ? [lerp(addr[0], top[0], hp), lerp(addr[1], top[1], hp)] : hp <= 2 ? [lerp(top[0], addr[0], hp - 1), lerp(top[1], addr[1], hp - 1)] : [lerp(addr[0], fin[0], hp - 2), lerp(addr[1], fin[1], hp - 2)];
    const k1 = Math.min(1, hp), k2 = Math.max(0, Math.min(1, hp - 1));
    const hipM = [540 + o.hipTop * k1 + (o.hipImp - o.hipTop) * k2, 1100];
    const tilt = (o.view === 'dtl' ? lerp(o.spineA, o.spineI, k2) : 0) * Math.PI / 180;
    const shM = [hipM[0] + 300 * Math.sin(tilt), hipM[1] - 300 * Math.cos(tilt)];
    const half = o.view === 'face' ? 150 : 15;
    const nose = [540 + o.headTop * k1 - o.headTop * k2 + (shM[0] - hipM[0]), shM[1] - 120 + o.headDip * k2];
    const lm = [];
    for (let j = 0; j < 33; j++) lm.push([540, 1000, o.vis]);
    const set = (j, p) => { lm[j] = [p[0] + rnd(), p[1] + rnd(), o.vis]; };
    set(0, nose); set(7, [nose[0] + 30, nose[1]]); set(8, [nose[0] - 30, nose[1]]);
    set(11, [shM[0] + half, shM[1]]); set(12, [shM[0] - half, shM[1]]);
    set(23, [hipM[0] + half * 0.7, hipM[1]]); set(24, [hipM[0] - half * 0.7, hipM[1]]);
    set(15, [hand[0] + 5, hand[1]]); set(16, [hand[0] - 5, hand[1]]);
    set(13, [lerp(lm[11][0], hand[0], 0.5), lerp(lm[11][1], hand[1], 0.5)]); set(14, [lerp(lm[12][0], hand[0], 0.5), lerp(lm[12][1], hand[1], 0.5)]);
    // 3D world points for the lead (left) arm, bent by o.armBend degrees
    const world = lm.map(() => [0, 0, 0]);
    const b = o.armBend * Math.PI / 180;
    world[11] = [0, 0, 0]; world[13] = [0.28, 0, 0]; world[15] = [0.28 + 0.26 * Math.cos(b), 0.26 * Math.sin(b), 0];
    frames.push({ t, lm, world });
  }
  return frames;
}
const near = (x, y, tol, msg) => assert.ok(x != null && Math.abs(x - y) <= tol, msg + ': ' + x + ' vs ' + y);

// face-on: phases, tempo, head, hips, lead arm; spine can't tell
let f = makeSwing({});
assert.strictEqual(S.detectAngle(f[0]), 'face');
let a = S.analyze(f, { angle: 'face', hand: 'R' });
assert.ok(a.phases.ok, JSON.stringify(a.phases.reasons));
near(a.metrics.tempo.backswing, 0.77, 0.04, 'backswing from hands clearly moving (10% torso): 0.77 s for this eased takeaway');
near(a.metrics.tempo.downswing, 0.3, 0.03, 'downswing');
near(a.metrics.tempo.ratio, 2.57, 0.3, 'ratio');
near(a.metrics.head.sideTop, -6.7, 1.5, 'head away at top');
near(a.metrics.head.sideImpact, 0, 1.5, 'head back at impact');
near(a.metrics.head.downImpact, 5, 1.5, 'head dip');
near(a.metrics.hips.top, -10, 1.5, 'hip sway away');
near(a.metrics.hips.impact, 13.5, 2, 'hip slide toward target (measured over the frames leading into impact)');
near(a.metrics.leadArm.bend, 20, 1, 'lead arm');
assert.strictEqual(a.metrics.spine.ok, false); assert.ok(/down-the-line/.test(a.metrics.spine.reason));

// left-handed flips the side signs
near(S.analyze(f, { angle: 'face', hand: 'L' }).metrics.hips.top, 10, 1.5, 'left-handed sign');

// down-the-line: spine change; hips and lead arm can't tell
f = makeSwing({ view: 'dtl' });
assert.strictEqual(S.detectAngle(f[0]), 'dtl');
a = S.analyze(f, { angle: 'dtl', hand: 'R' });
near(a.metrics.spine.address, 30, 1, 'spine at address');
near(a.metrics.spine.changeImpact, -5, 1, 'stood up 5 deg');
assert.strictEqual(a.metrics.hips.ok, false); assert.strictEqual(a.metrics.leadArm.ok, false);

// unknown angle: everything can't tell, with a reason
a = S.analyze(makeSwing({}), {});
assert.ok(Object.values(a.metrics).every(m => !m.ok && /angle/.test(m.reason)));

// low confidence -> can't tell
a = S.analyze(makeSwing({ vis: 0.3 }), { angle: 'face' });
assert.ok(Object.values(a.metrics).every(m => !m.ok && /confidence|down-the-line/.test(m.reason)), JSON.stringify(a.metrics));

// video starts mid-backswing -> no takeaway found
a = S.analyze(makeSwing({ start: 1.3 }), { angle: 'face' });
assert.strictEqual(a.phases.ok, false); assert.ok(/mid-swing/.test(a.phases.reasons.join(' ')), a.phases.reasons.join(' '));

// no body
assert.strictEqual(S.detectPhases(makeSwing({}).map(fr => ({ t: fr.t, lm: null }))).ok, false);

// repeatability: identical input -> identical numbers
const f1 = makeSwing({ jitter: 4 });
const d = S.diffRuns(S.analyze(f1, { angle: 'face' }).metrics, S.analyze(makeSwing({ jitter: 4 }), { angle: 'face' }).metrics);
assert.ok(Object.values(d).every(v => v === 0), JSON.stringify(d));
// +-4 px landmark jitter keeps numbers close
const d2 = S.diffRuns(S.analyze(f1, { angle: 'face' }).metrics, S.analyze(makeSwing({ jitter: 4, seed: 7 }), { angle: 'face' }).metrics);
assert.ok(d2.tempoRatio <= 0.3 && d2.hipSway <= 3 && d2.headSide <= 3, JSON.stringify(d2));

// baselines and comparison
const sw = (hipTop, base) => ({ club: '7 Iron', angle: 'face', baseline: base, metrics: S.analyze(makeSwing({ hipTop }), { angle: 'face' }).metrics });
const swings = [sw(-30, true), sw(-33, true), sw(-27, true), sw(-90, false)];
const st = S.baselineStats(swings, '7 Iron', 'face');
assert.strictEqual(st.n, 3); near(st.metrics.hipSway.mean, -10, 1.5, 'baseline mean');
assert.strictEqual(st.metrics.hipSway.noisy, false);
assert.strictEqual(S.compare(swings[3].metrics, st).hipSway.verdict, 'different');
assert.strictEqual(S.compare(sw(-31, false).metrics, st).hipSway.verdict, 'usual');
const noisy = S.baselineStats([sw(0, true), sw(-90, true), sw(-45, true)], '7 Iron', 'face');
assert.strictEqual(noisy.metrics.hipSway.noisy, true);
assert.strictEqual(S.baselineStats(swings, 'PW', 'face').n, 0);

// storage
assert.deepStrictEqual(S.packPose([[540, 960, 0.912]], 1080, 1920), [[0.5, 0.5, 0.91]]);
assert.strictEqual(S.sanitizeSwings([{ date: '2026-11-29', metrics: {} }, { nope: 1 }, { date: 'x' }]).length, 1);

// 30 fps video sampled at 60/s: every frame twice. Detect it, drop repeats, widen the tempo error.
const f30 = makeSwing({}).map((fr, i, all) => i % 2 ? Object.assign({}, all[i - 1], { t: fr.t }) : fr);
assert.strictEqual(S.estimateFps(f30), 30);
assert.strictEqual(S.estimateFps(makeSwing({})), 60);
const d30 = S.dedupe(f30);
assert.ok(d30.length <= Math.ceil(f30.length / 2)); // repeats gone (perfectly still stretches collapse too)
const t30 = S.analyze(d30, { angle: 'face', fps: 30 }).metrics.tempo, t60 = S.analyze(makeSwing({}), { angle: 'face', fps: 60 }).metrics.tempo;
near(t30.ratio, 2.57, 0.5, '30 fps ratio');
assert.ok(t30.ratioPm > t60.ratioPm, 'coarser video, bigger error');

// camera angle in between (shoulders partly open): hands well in front of the hips -> down-the-line
const mid = makeSwing({ view: 'dtl' })[0];
const midFrame = { t: 0, lm: mid.lm.map(p => p.slice()) };
midFrame.lm[11][0] += 50; midFrame.lm[12][0] -= 50; // shoulder width 130 px of 300 torso: 0.43
midFrame.lm[15][0] += 160; midFrame.lm[16][0] += 160; // hands out in front
assert.strictEqual(S.detectAngle(midFrame), 'dtl');
midFrame.lm[15][0] -= 160; midFrame.lm[16][0] -= 160;
assert.strictEqual(S.detectAngle(midFrame), null, 'unclear -> ask');

// several swings in one video, found from a quick 10-per-second pass
function session(n, factor) {
  const all = []; let off = 0;
  for (let k = 0; k < n; k++) {
    // a swing, then 8 s of standing with the club down (no hands over shoulders)
    makeSwing({}).forEach(fr => { if (fr.t <= 3.2) all.push(Object.assign({}, fr, { t: (fr.t + off) * factor })); });
    const rest = makeSwing({})[0];
    for (let t = 3.2 + 1 / 60; t < 11.2; t += 1 / 60) all.push(Object.assign({}, rest, { t: (t + off) * factor }));
    off += 11.2;
  }
  return all;
}
const coarse = (fr, step) => fr.filter((f, i) => i === 0 || Math.floor(f.t / step) !== Math.floor(fr[i - 1].t / step));
let found = S.findSwings(coarse(session(3, 1), 0.1));
assert.strictEqual(found.length, 3, JSON.stringify(found));
assert.ok(found.every(w => w.factor === 1));
near(found[1].top, 11.2 + 1.9, 0.6, 'second swing top');
// 8x slow motion, coarse 0.2 s: still 3 swings, factor 8
found = S.findSwings(coarse(session(3, 8), 0.2));
assert.strictEqual(found.length, 3, JSON.stringify(found));
assert.ok(found.every(w => w.factor === 8), JSON.stringify(found.map(w => w.factor)));
// slow-mo frames converted back to real time give normal tempo
const slow = session(1, 8).filter(f => f.t <= 3.2 * 8);
const real = S.toRealTime(slow, 8);
near(S.analyze(real, { angle: 'face' }).metrics.tempo.ratio, 2.57, 0.3, 'slow-mo tempo in real time');
assert.strictEqual(real[10].tv, slow[10].t, 'video time kept for drawing key frames');
// forcing a factor overrides detection
assert.ok(S.findSwings(coarse(session(2, 1), 0.1), { factor: 4 }).every(w => w.factor === 4));
// no swings: standing still only
assert.strictEqual(S.findSwings(coarse(session(1, 1).filter(f => f.t > 4), 0.1)).length, 0);

// slow-mo factor off by 2 (read as 4x, really 8x): downswings come out ~2x too long, so it's doubled
const slow8 = session(1, 8).filter(f => f.t <= 3.2 * 8);
const asFour = [{ factor: 4, frames: S.toRealTime(slow8, 4) }];
assert.strictEqual(S.refineFactor(asFour, fr => S.analyze(fr, {})), 8);
assert.strictEqual(S.refineFactor([{ factor: 8, frames: S.toRealTime(slow8, 8) }], fr => S.analyze(fr, {})), 8, 'correct factor kept');
assert.strictEqual(S.refineFactor([{ factor: 1, frames: makeSwing({}) }], fr => S.analyze(fr, {})), 1, 'normal-speed videos never changed');
// duplicates and non-swings are dropped after analysis
const sA = { result: S.analyze(makeSwing({}), { angle: 'face' }) };
const sB = { result: S.analyze(makeSwing({}), { angle: 'face' }) };
const sNone = { result: S.analyze(makeSwing({}).filter(f => f.t < 0.9), { angle: 'face' }) };
assert.strictEqual(S.uniqueSwings([sA, sB, sNone]).length, 1);

console.log('swing tests passed');
