// Swing analysis from body landmarks: pure logic, no DOM. Shared by the app and the Node tests.
// Input is a list of frames from a pose model (MediaPipe Pose, 33 landmarks). It only knows where
// body joints are. It knows nothing about the club face, swing path or contact, and never claims to.
(function (root) {
'use strict';

const L = { nose: 0, lEar: 7, rEar: 8, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16, lHip: 23, rHip: 24 };
const TORSO_IN = 19;      // assumed shoulder-to-hip length, only for the rough inch display
const VIS_MIN = 0.5;      // average landmark visibility below this = "can't tell"

// Smallest change worth acting on. If your own baseline swings vary more than this, the metric is too noisy.
const ACT = { tempoRatio: 0.3, backswing: 0.1, downswing: 0.05, headSide: 10, headVert: 8, hipSway: 10, spineChange: 4, leadArm: 10 };

const METRICS = {
  tempo:  { label: 'Tempo', angles: ['face', 'dtl'], need: 'Either angle. Use normal video at 60 fps, not slo-mo.' },
  head:   { label: 'Head movement', angles: ['face', 'dtl'], need: 'Face-on shows side to side; down-the-line shows toward/away from the ball.' },
  hips:   { label: 'Hip sway', angles: ['face'], need: 'Face-on only.' },
  spine:  { label: 'Spine angle change', angles: ['dtl'], need: 'Down-the-line only, camera at hip height and level.' },
  leadArm:{ label: 'Lead arm bend at top', angles: ['face'], need: 'Face-on. Depth is estimated, so treat it as rough.' }
};

/* ---------- small helpers ---------- */
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
function median(a) { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
function sd(a) { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) * (x - m), 0) / (a.length - 1)); }
const r = (x, d) => x == null || !Number.isFinite(x) ? null : Math.round(x * Math.pow(10, d || 0)) / Math.pow(10, d || 0);
const pt = (f, i) => f.lm ? f.lm[i] : null;
const vis = (f, i) => f.lm && f.lm[i] ? (f.lm[i][2] == null ? 1 : f.lm[i][2]) : 0;

// Value of fn(frame) per frame, gaps filled by linear interpolation, then a centred moving average.
function series(frames, fn, win) {
  const raw = frames.map(f => { try { const v = f.lm ? fn(f) : null; return Number.isFinite(v) ? v : null; } catch (e) { return null; } });
  const idx = raw.map((v, i) => v == null ? -1 : i).filter(i => i >= 0);
  if (!idx.length) return raw.map(() => null);
  const filled = raw.slice();
  for (let i = 0; i < filled.length; i++) {
    if (filled[i] != null) continue;
    const a = idx.filter(j => j < i).pop(), b = idx.find(j => j > i);
    filled[i] = a == null ? raw[b] : b == null ? raw[a] : raw[a] + (raw[b] - raw[a]) * (i - a) / (b - a);
  }
  const w = win == null ? 1 : win, out = []; // win 0 = no smoothing
  for (let i = 0; i < filled.length; i++) {
    let s = 0, n = 0;
    for (let j = Math.max(0, i - w); j <= Math.min(filled.length - 1, i + w); j++) { s += filled[j]; n++; }
    out.push(s / n);
  }
  return out;
}
const hands = f => mid(pt(f, L.lWr), pt(f, L.rWr));
const shoulders = f => mid(pt(f, L.lSh), pt(f, L.rSh));
const hips = f => mid(pt(f, L.lHip), pt(f, L.rHip));
// Nose only: switching between nose and ears frame to frame would create fake movement.
const head = f => pt(f, L.nose);

// Value at time index i, averaged over i±k to damp single-frame jitter.
function around(s, i, k) { const v = []; for (let j = Math.max(0, i - k); j <= Math.min(s.length - 1, i + k); j++) if (s[j] != null) v.push(s[j]); return mean(v); }
// Average over i-k..i only. Used at impact: the body changes fast right after it (hips open), and
// averaging across that made a real swing read 12 degrees of "standing up" that was mostly rotation.
function before(s, i, k) { const v = []; for (let j = Math.max(0, i - k); j <= i; j++) if (s[j] != null) v.push(s[j]); return mean(v); }
function visAround(frames, i, ids, k) { const v = []; for (let j = Math.max(0, i - k); j <= Math.min(frames.length - 1, i + k); j++) ids.forEach(id => v.push(vis(frames[j], id))); return mean(v) || 0; }

/* ---------- phases ---------- */
// Address -> top -> impact from the hands' path. Hands move fastest near impact; the top is the highest
// hand point in the 1.5 s before that; takeaway is when the hands last sat still before the top.
function detectPhases(frames) {
  const n = frames.length, out = { ok: false, reasons: [] };
  if (n < 10) { out.reasons.push('Too few frames.'); return out; }
  const t = frames.map(f => f.t);
  const torso = median(frames.filter(f => f.lm).map(f => dist(shoulders(f), hips(f))).filter(Number.isFinite));
  if (!torso) { out.reasons.push('No body found in the video.'); return out; }
  const hx = series(frames, f => hands(f)[0], 1), hy = series(frames, f => hands(f)[1], 1);
  if (hy[0] == null) { out.reasons.push('Hands not found.'); return out; }
  const speed = hx.map((x, i) => i === 0 ? 0 : Math.hypot(x - hx[i - 1], hy[i] - hy[i - 1]) / torso / Math.max(1e-6, t[i] - t[i - 1]));
  const sp = speed.map((v, i) => around(speed, i, 1));
  let imp = 0; for (let i = 1; i < n; i++) if (sp[i] > sp[imp]) imp = i;
  let top = -1;
  for (let i = imp; i >= 0 && t[imp] - t[i] <= 1.5; i--) if (top < 0 || hy[i] < hy[top]) top = i;
  if (top <= 0 || top >= imp) { out.reasons.push('Could not find the top of the swing.'); return out; }
  // takeaway: walk back from the top until the hands are down near address height (they are also
  // still at the top itself, so skip that), then to the first frame where they are nearly still.
  const still = 0.35; // torso lengths per second
  let low = top;
  for (let i = top; i >= 0 && t[top] - t[i] <= 3; i--) if (hy[i] > hy[low]) low = i;
  let start = top;
  while (start > 0 && hy[start] < hy[low] - 0.1 * torso) start--;
  let take = -1;
  for (let i = start; i >= 0; i--) if (sp[i] < still) { take = i; break; }
  if (take < 0) { out.reasons.push('The video starts mid-swing. Start recording before the takeaway.'); return out; }
  // Where exactly the takeaway starts is ambiguous from the hands alone (the club head moves first,
  // and from down-the-line it moves toward the camera): on a real swing, reasonable rules gave tempo
  // ratios from 1.9 to 3.0. So tempo starts when the hands have clearly left their resting spot
  // (10% of torso length). That skips the first inch of takeaway but is repeatable swing to swing.
  const sx = series(frames, f => hands(f)[0], 2), syy = series(frames, f => hands(f)[1], 2);
  const rest = []; for (let i = 0; i < take; i++) if (t[take] - t[i] <= 0.5 && t[take] - t[i] >= 0.1) rest.push(i);
  let moveT = t[take], addrI = take;
  if (rest.length >= 3) {
    const P = [median(rest.map(i => sx[i])), median(rest.map(i => syy[i]))], lim = 0.1 * torso;
    const d = i => Math.hypot(sx[i] - P[0], syy[i] - P[1]);
    let s = top; while (s > 0 && d(s) > lim) s--;
    if (s < top) moveT = t[s] + Math.max(0, Math.min(1, (lim - d(s)) / ((d(s + 1) - d(s)) || 1e-6))) * (t[s + 1] - t[s]);
    addrI = rest[rest.length - 1]; // a frame while still at rest, for the address pose
  }
  take = addrI;
  // impact: the lowest hand point within 0.7 s after the top, refined between frames with a parabola.
  // (Not "back to address height": at impact most golfers' hands are a little higher than at address.)
  const addrY = around(hy, take, 2);
  let impact = top + 1;
  for (let i = top + 1; i < n && t[i] - t[top] <= 0.7; i++) if (hy[i] > hy[impact]) impact = i;
  out.impactT = t[impact];
  if (impact > 0 && impact < n - 1) {
    const a = hy[impact - 1], b = hy[impact], c = hy[impact + 1], den = a - 2 * b + c;
    if (den < 0) out.impactT = t[impact] + Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / den)) * (t[impact + 1] - t[impact]);
  }
  const rise = (addrY - hy[top]) / torso;
  const back = t[top] - moveT, down = out.impactT - t[top];
  if (rise < 0.5) out.reasons.push('Hands barely rose. Is this a full swing, with the whole body in frame?');
  if (back < 0.2 || back > 2.5) out.reasons.push('Backswing time (' + r(back, 2) + ' s) is outside the normal range.');
  if (down < 0.1) out.reasons.push('Downswing time (' + r(down, 2) + ' s) is too short to be real.');
  // Full-speed downswings take about 0.2-0.4 s. Slower = a rehearsal or practice swing.
  else if (down > 0.45) out.reasons.push('Downswing took ' + r(down, 2) + ' s: looks like a slow practice swing, not a full one.');
  Object.assign(out, { address: take, top, impact, torso, t: { address: t[take], move: moveT, top: t[top], impact: out.impactT }, rise });
  out.ok = !out.reasons.length;
  return out;
}

// Face-on: full shoulder width, hands hanging in line with the body.
// Down-the-line: shoulders nearly overlapping, hands well out in front of the hips.
// A camera somewhere in between gets decided by the hands; if both cues are unclear, null (ask).
function detectAngle(frame) {
  if (!frame || !frame.lm) return null;
  const torso = dist(shoulders(frame), hips(frame));
  const w = dist(pt(frame, L.lSh), pt(frame, L.rSh)) / torso;
  const off = Math.abs(hands(frame)[0] - hips(frame)[0]) / torso;
  if (w > 0.6 && off < 0.3) return 'face';
  if (w < 0.4) return 'dtl';
  if (w < 0.6 && off > 0.35) return 'dtl';
  if (w > 0.5 && off < 0.2) return 'face';
  return null;
}

// Phones often record 30 fps; sampling at 60 per second then gives every frame twice. Drop repeats
// (the pose model gives identical output for an identical picture) and report the real frame rate.
const same = (a, b) => a.lm && b.lm && a.lm.every((p, i) => p[0] === b.lm[i][0] && p[1] === b.lm[i][1]);
function dedupe(frames) { return frames.filter((f, i) => i === 0 || !same(f, frames[i - 1])); }
// Typical run of identical results x sampling step = real frame time. The median ignores stretches
// where the body is perfectly still (which also repeat).
function estimateFps(frames) {
  if (frames.length < 3) return null;
  const runs = []; let run = 1;
  for (let i = 1; i < frames.length; i++) { if (same(frames[i], frames[i - 1])) run++; else { runs.push(run); run = 1; } }
  runs.push(run);
  const step = (frames[frames.length - 1].t - frames[0].t) / (frames.length - 1); // sample times are rounded to ms
  return step > 0 ? Math.round(1 / (step * median(runs))) : null;
}

/* ---------- several swings in one video ---------- */
// From a quick pass over the whole video (a few frames per second), find each full swing:
// hands above the shoulders (top of backswing), then below (downswing), then above again (finish)
// within a short gap. Waggles, teeing up and walking around never put the hands over the shoulders.
// The top-to-finish gap is ~0.4-0.8 s in real time, so a much longer gap means slow motion; the
// factor (2x, 4x, 8x) is estimated from it. Returns windows in video time to analyse in detail.
const NORMAL_GAP = 0.55;     // s, top -> finish at normal speed (hands below shoulders in between)
function findSwings(frames, opts) {
  const n = frames.length, out = [];
  if (n < 5) return out;
  const hy = series(frames, f => hands(f)[1], 0), sy = series(frames, f => shoulders(f)[1], 0);
  if (hy[0] == null || sy[0] == null) return out;
  const up = hy.map((y, i) => frames[i].lm ? y < sy[i] : null);
  // runs of up / down; unknown frames (no body) break runs
  const runs = [];
  for (let i = 0; i < n; i++) {
    const v = up[i], last = runs[runs.length - 1];
    if (last && last.v === v) last.e = i; else runs.push({ v, s: i, e: i });
  }
  const cand = [];
  for (let k = 1; k + 1 < runs.length; k++) {
    const a = runs[k - 1], g = runs[k], b = runs[k + 1];
    if (a.v !== true || g.v !== false || b.v !== true) continue;
    cand.push({ top: frames[a.e].t, finish: frames[b.s].t, gap: frames[b.s].t - frames[a.e].t });
  }
  if (!cand.length) return out;
  // Slow motion applies to the whole file, so pick one factor from the quickest top-to-finish gap
  // (a real swing). Otherwise "finish, lower the club for 10 s, next top" reads as an 8x swing.
  const quick = Math.min.apply(null, cand.map(c => c.gap));
  const factor = opts && opts.factor ? opts.factor : [1, 2, 4, 8].reduce((best, f) => Math.abs(Math.log(quick / (NORMAL_GAP * f))) < Math.abs(Math.log(quick / (NORMAL_GAP * best))) ? f : best, 1);
  cand.forEach(c => {
    if (c.gap / factor > 1.2) return; // not a swing at this speed
    out.push({ top: c.top, finish: c.finish, gap: Math.round(c.gap * 100) / 100, factor,
      start: Math.max(0, c.top - 2.2 * factor), end: Math.min(frames[n - 1].t, c.finish + 0.5 * factor) });
  });
  return out;
}
// After analysis: the same swing can be found twice (hands dip briefly at the top), and the quick pass
// sometimes flags a bit of fidgeting. Keep one result per swing; drop "hands barely rose" non-swings.
// items: [{ result: analyze(...) }] in video order, times in real seconds.
function uniqueSwings(items) {
  const kept = [];
  items.forEach(x => {
    const ph = x.result.phases;
    if (!ph.ok && ph.rise != null && ph.rise < 0.5) return;
    if (!ph.ok && !ph.t) return; // nothing usable found in this window
    const dup = kept.find(k => k.result.phases.t && ph.t && Math.abs(k.result.phases.t.top - ph.t.top) < 0.3);
    if (!dup) kept.push(x);
    else if (!dup.result.phases.ok && ph.ok) kept[kept.indexOf(dup)] = x;
  });
  return kept;
}
// The quick pass can be off by 2x on the slow-motion factor (4x vs 8x). Full-speed downswings take
// about 0.2-0.3 s, so for slow-motion videos, if downswings come out about twice that, double it.
// Only for videos already known to be slow motion, so a genuinely slow practice swing at normal speed is
// never turned into a fake fast one. items: [{ frames (real time, with tv), factor }], analyzeFn(frames).
function refineFactor(items, analyzeFn) {
  if (!items.length || items[0].factor <= 1) return items[0] ? items[0].factor : 1;
  const downs = items.map(x => analyzeFn(x.frames).phases).filter(p => p.t).map(p => p.t.impact - p.t.top).filter(d => d > 0.1);
  if (!downs.length) return items[0].factor;
  const d = median(downs), f = items[0].factor;
  return d > 0.35 && d / 2 >= 0.15 && f < 8 ? f * 2 : f;
}
// Express frames sampled in video time as real time (slow motion), for the phase and tempo maths.
function toRealTime(frames, factor) { return factor > 1 ? frames.map(f => Object.assign({}, f, { t: f.t / factor, tv: f.t })) : frames; }

function angleAt(a, b, c) { // angle ABC in degrees, works for 2D or 3D points
  const u = a.map((v, i) => v - b[i]), w = c.map((v, i) => v - b[i]);
  const dot = u.reduce((s, v, i) => s + v * w[i], 0), nu = Math.hypot.apply(null, u), nw = Math.hypot.apply(null, w);
  return Math.acos(Math.max(-1, Math.min(1, dot / (nu * nw)))) * 180 / Math.PI;
}

/* ---------- metrics ---------- */
// opts: { angle: 'face'|'dtl', hand: 'R'|'L' }. Returns { phases, metrics: { key: { ok, reason, ...values } } }.
// Distances are in % of torso length (shoulders to hips), so they don't depend on how far away the camera is.
function analyze(frames, opts) {
  opts = opts || {};
  const ph = detectPhases(frames), angle = opts.angle || null, sign = opts.hand === 'L' ? -1 : 1;
  const res = { phases: ph, angle, metrics: {} };
  const cant = (k, why) => { res.metrics[k] = { ok: false, reason: why }; };
  Object.keys(METRICS).forEach(k => {
    if (!ph.ok) return cant(k, ph.reasons[0] || 'Swing not found.');
    if (!angle) return cant(k, 'Camera angle unknown. Pick face-on or down-the-line.');
    if (!METRICS[k].angles.includes(angle)) return cant(k, 'Needs ' + (METRICS[k].angles[0] === 'face' ? 'a face-on' : 'a down-the-line') + ' video.');
  });
  if (!ph.ok || !angle) return res;
  const A = ph.address, T = ph.top, I = ph.impact, P = ph.torso;
  const pct = v => r(100 * v / P, 1);
  const need = (k, ids, frs) => { const v = mean(frs.map(i => visAround(frames, i, ids, 2))); if (v < VIS_MIN) { cant(k, 'Body not seen clearly enough (' + Math.round(v * 100) + '% confidence).'); return false; } return true; };

  if (!res.metrics.tempo && need('tempo', [L.lWr, L.rWr], [A, T, I])) {
    const back = ph.t.top - ph.t.move, down = ph.t.impact - ph.t.top;
    // each phase boundary is only known to about one frame; carry that into the ratio
    const e = 1 / (opts.fps || 60), ratio = back / down;
    res.metrics.tempo = { ok: true, backswing: r(back, 3), downswing: r(down, 3), ratio: r(ratio, 2), ratioPm: r(ratio * Math.hypot(e / back, e / down), 1), fps: opts.fps || null };
  }
  if (!res.metrics.head && need('head', [L.nose], [A, T, I])) {
    const x = series(frames, f => head(f)[0], 2), y = series(frames, f => head(f)[1], 2);
    const x0 = series(frames, f => head(f)[0], 0), y0 = series(frames, f => head(f)[1], 0);
    // + = toward the target (face-on) or toward the ball (down-the-line); vertical + = moved down
    res.metrics.head = { ok: true, sideTop: pct(sign * (around(x, T, 2) - around(x, A, 2))), sideImpact: pct(sign * (before(x0, I, 2) - around(x, A, 2))), downImpact: pct(before(y0, I, 2) - around(y, A, 2)) };
  }
  if (!res.metrics.hips && need('hips', [L.lHip, L.rHip], [A, T, I])) {
    const x = series(frames, f => hips(f)[0], 2), x0 = series(frames, f => hips(f)[0], 0);
    res.metrics.hips = { ok: true, top: pct(sign * (around(x, T, 2) - around(x, A, 2))), impact: pct(sign * (before(x0, I, 2) - around(x, A, 2))) };
  }
  if (!res.metrics.spine && need('spine', [L.lSh, L.rSh, L.lHip, L.rHip], [A, T, I])) {
    // forward tilt of the hip->shoulder line from vertical, in the image. Bigger = more bent over.
    const fn = f => { const s = shoulders(f), h = hips(f); return Math.atan2(Math.abs(s[0] - h[0]), h[1] - s[1]) * 180 / Math.PI; };
    const tilt = series(frames, fn, 2), t0 = series(frames, fn, 0);
    const a = around(tilt, A, 2), tp = around(tilt, T, 2), im = before(t0, I, 2);
    // If the angle swings a lot within a couple of frames of impact, the exact impact frame matters too much.
    const jump = Math.abs((t0[Math.min(t0.length - 1, I + 2)] || 0) - (t0[Math.max(0, I - 2)] || 0));
    res.metrics.spine = { ok: true, address: r(a, 1), top: r(tp, 1), impact: r(im, 1), changeImpact: r(im - a, 1), unstable: jump > 8 };
  }
  if (!res.metrics.leadArm) {
    const s = opts.hand === 'L' ? [L.rSh, L.rEl, L.rWr] : [L.lSh, L.lEl, L.lWr];
    if (need('leadArm', s, [T])) {
      const fr = frames[T];
      const p = fr.world ? s.map(i => fr.world[i]) : s.map(i => fr.lm[i].slice(0, 2));
      res.metrics.leadArm = { ok: true, bend: r(180 - angleAt(p[0], p[1], p[2]), 0), source: fr.world ? '3d' : '2d' };
    }
  }
  return res;
}

// The numbers compared across runs and against a baseline, with their "worth acting on" size.
function flat(m) {
  const out = {};
  if (m.tempo && m.tempo.ok) { out.tempoRatio = m.tempo.ratio; out.backswing = m.tempo.backswing; out.downswing = m.tempo.downswing; }
  if (m.head && m.head.ok) { out.headSide = m.head.sideImpact; out.headVert = m.head.downImpact; }
  if (m.hips && m.hips.ok) { out.hipSway = m.hips.top; }
  if (m.spine && m.spine.ok) { out.spineChange = m.spine.changeImpact; }
  if (m.leadArm && m.leadArm.ok) { out.leadArm = m.leadArm.bend; }
  return out;
}
const FLAT_LABEL = { tempoRatio: 'Tempo ratio', backswing: 'Backswing (s)', downswing: 'Downswing (s)', headSide: 'Head side shift at impact (% torso)', headVert: 'Head dip at impact (% torso)', hipSway: 'Hip sway at top (% torso)', spineChange: 'Spine angle change at impact (deg)', leadArm: 'Lead arm bend at top (deg)' };

// Same video analysed twice: how far apart are the numbers?
function diffRuns(a, b) {
  const fa = flat(a), fb = flat(b), out = {};
  Object.keys(Object.assign({}, fa, fb)).forEach(k => { out[k] = fa[k] == null || fb[k] == null ? null : r(Math.abs(fa[k] - fb[k]), 3); });
  return out;
}

// Baseline = your swings marked as good, for one club and camera angle.
function baselineStats(swings, club, angle) {
  const list = swings.filter(s => s.baseline && s.club === club && s.angle === angle);
  const out = { n: list.length, metrics: {} };
  Object.keys(ACT).forEach(k => {
    const v = list.map(s => flat(s.metrics)[k]).filter(x => x != null);
    if (!v.length) return;
    const s = sd(v);
    out.metrics[k] = { n: v.length, mean: r(mean(v), 3), sd: r(s, 3), noisy: s != null && v.length >= 3 && s > ACT[k] };
  });
  return out;
}
function compare(metrics, stats) {
  const f = flat(metrics), out = {};
  Object.keys(f).forEach(k => {
    const b = stats.metrics[k]; if (!b) return;
    const d = f[k] - b.mean, lim = Math.max(ACT[k], b.sd != null ? 2 * b.sd : 0);
    out[k] = { value: f[k], base: b.mean, delta: r(d, 3), verdict: b.noisy ? 'noisy' : Math.abs(d) > lim ? 'different' : 'usual' };
  });
  return out;
}

// Keep only what's needed to redraw a stick figure: x, y (0..1) and visibility, 2 decimals, for key frames.
function packPose(lm, W, H) { return lm ? lm.map(p => [r(p[0] / W, 3), r(p[1] / H, 3), r(p[2], 2)]) : null; }

function sanitizeSwings(list) {
  const n = v => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };
  return (Array.isArray(list) ? list : []).filter(s => s && typeof s === 'object' && s.date && s.metrics && typeof s.metrics === 'object').map(s => ({
    id: String(s.id || (Date.now().toString(36) + Math.random().toString(36).slice(2, 7))), date: String(s.date), club: String(s.club || ''),
    angle: s.angle === 'face' || s.angle === 'dtl' ? s.angle : null, hand: s.hand === 'L' ? 'L' : 'R', baseline: !!s.baseline, notes: String(s.notes || ''),
    metrics: s.metrics, poses: s.poses && typeof s.poses === 'object' ? s.poses : null, aspect: n(s.aspect), samples: n(s.samples), fps: n(s.fps)
  }));
}

const api = { L, ACT, METRICS, FLAT_LABEL, TORSO_IN, series, detectPhases, detectAngle, dedupe, estimateFps, findSwings, toRealTime, uniqueSwings, refineFactor, angleAt, analyze, flat, diffRuns, baselineStats, compare, packPose, sanitizeSwings, mean, sd };
root.RNSwing = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
