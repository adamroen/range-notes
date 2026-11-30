(function (root) {
'use strict';
// index.html loads import.js first. `let` so boot can fetch it if a stale cached index.html didn't.
let RNI = root.RNImport || (typeof require === 'function' ? require('./import.js') : null);
let RNS = root.RNSwing || (typeof require === 'function' ? require('./swing.js') : null);

/* ---------- constants ---------- */
const KEY = 'rangenotes.v1';
const CATS = ['putting', 'chipping', 'wedges', 'irons', 'driving'];
const LABEL = { putting: 'Putting', chipping: 'Chipping', wedges: 'Wedges', irons: 'Irons', driving: 'Driving' };
// Rough starting split of practice time. A heuristic, not a rule.
const SHARE = { putting: 0.30, chipping: 0.30, wedges: 0.15, irons: 0.10, driving: 0.15 };

const DRILLS = [
  { id: 'p3', cat: 'putting', name: 'Three-foot gate', attempts: 10, unit: 'made',
    how: 'Mark a spot 3 ft from a hole. Hit 10 putts. Count the makes.' },
  { id: 'p6', cat: 'putting', name: 'Six-foot test', attempts: 10, unit: 'made',
    how: 'Hit 10 putts from 6 ft. Count the makes.' },
  { id: 'plag', cat: 'putting', name: 'Lag to the circle', attempts: 10, unit: 'inside circle',
    how: 'Lay a 3-ft circle around a hole with tees or coins. Hit 10 putts from about 30 ft. Count balls that finish inside the circle.' },
  { id: 'p2', cat: 'putting', name: 'Two-putt ladder', attempts: 9, unit: 'two-putts or better',
    how: 'Hit 9 putts: three each from 15, 25 and 35 ft. Play each out. Count holes finished in two putts or fewer.' },
  { id: 'c6', cat: 'chipping', name: 'Chip to six feet', attempts: 10, unit: 'inside 6 ft',
    how: 'Hit 10 chips from just off the green to a pin about 10 yards away. Count balls that finish within 6 ft.' },
  { id: 'cud', cat: 'chipping', name: 'Up-and-down game', attempts: 9, unit: 'up-and-downs',
    how: 'Drop 9 balls in different spots around the green. Play each out until holed. Count up-and-downs (chip plus one putt).' },
  { id: 'wd', cat: 'wedges', name: 'Wedge distance ladder', attempts: 15, unit: 'within 10 yds',
    how: 'Pick targets at 40, 60 and 80 yards. Hit 5 balls at each. Count balls that finish within 10 yards of the target distance.' },
  { id: 'i7', cat: 'irons', name: 'Seven-iron target', attempts: 10, unit: 'on target',
    how: 'Choose a target near your 7-iron distance. Hit 10 balls. Count balls that finish within 15 yards left or right of it.' },
  { id: 'd30', cat: 'driving', name: 'Fairway corridor', attempts: 10, unit: 'in corridor',
    how: 'Pick a target line and imagine a 30-yard-wide fairway. Hit 10 drivers. Count balls that stay in the corridor.' }
];

function defaults() {
  return {
    v: 1,
    settings: {
      bag: ['Driver', '3 Wood', '5 Wood', '4 Hybrid', '5 Iron', '6 Iron', '7 Iron', '8 Iron', '9 Iron', 'PW', 'GW', 'SW', 'LW'],
      // Starter goals for a 20-30 handicap. Edit them in Settings.
      goals: { putts: 38, threePutts: 3, penalties: 3, firPct: 40, girPct: 15, scramblePct: 20 },
      hand: 'R' // R or L: which side is the lead arm, and which way is the target
    },
    // imports: per-club session averages from range screenshots. Never mixed into `shots`.
    rounds: [], sessions: [], shots: [], imports: [], swings: [], lastBackup: null
  };
}

/* ---------- helpers ---------- */
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const r1 = x => Math.round(x * 10) / 10;
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
function median(a) {
  if (!a.length) return null;
  const s = a.slice().sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function todayStr(d) {
  d = d || new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function parseDay(s) { const p = String(s).split('-').map(Number); return new Date(p[0], (p[1] || 1) - 1, p[2] || 1); }
const byDateAsc = (a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
const byDateDesc = (a, b) => byDateAsc(b, a);
const drillById = id => DRILLS.find(d => d.id === id);
// Own-key check. `'constructor' in obj` is true for any object, so `in` let junk categories through.
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s));

/* ---------- stats ---------- */
function summarize(rounds) {
  if (!rounds.length) return null;
  let holes = 0, putts = 0, three = 0, pen = 0, fwHit = 0, fwTot = 0, gir = 0, udM = 0, udA = 0, score18 = 0;
  for (const r of rounds) {
    holes += r.holes; putts += r.putts; three += r.threePutts; pen += r.penalties;
    fwHit += r.fwHit; fwTot += r.fwTotal; gir += r.gir; udM += r.udMade; udA += r.udAtt;
    score18 += r.score * 18 / r.holes;
  }
  const f = 18 / holes;
  return {
    n: rounds.length, holes,
    score18: score18 / rounds.length,
    putts18: putts * f, three18: three * f, pen18: pen * f,
    firPct: fwTot ? 100 * fwHit / fwTot : null,
    girPct: 100 * gir / holes,
    scramblePct: udA ? 100 * udM / udA : null
  };
}

function minutesByCat(sessions, days, now, imports) {
  const out = {}; CATS.forEach(c => out[c] = 0);
  const cutoff = new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);
  for (const s of sessions) if (has(out, s.cat) && parseDay(s.date) >= cutoff) out[s.cat] += num(s.minutes);
  // Imported range sessions count only if minutes were entered, split across areas by shots.
  for (const imp of imports || []) {
    if (parseDay(imp.date) < cutoff) continue;
    const m = RNI.importMinutesByCat(imp);
    for (const k of Object.keys(m)) if (has(out, k)) out[k] += m[k];
  }
  for (const k of CATS) out[k] = Math.round(out[k]);
  return out;
}

// Heuristic gap scores per practice category. 0 = at goal. Higher = bigger shortfall.
// Divisors turn counts into a comparable 0..1 scale (6 extra putts, 3 extra 3-putts, 3 extra penalties = 1.0).
function categoryGaps(sum, goals) {
  const gap = {}, why = {};
  CATS.forEach(c => { gap[c] = 0; why[c] = []; });
  if (!sum) return { gap, why };
  const up = (a, t, scale) => Math.max(0, (a - t) / scale);
  const down = (a, t) => t > 0 ? Math.max(0, (t - a) / t) : 0;
  // Only stats that miss their goal become reasons. Listing one you beat (e.g. GIR 33%, goal 15%) reads as a fault.
  const miss = (cat, g, line) => { if (g > 0) why[cat].push(line); return g; };
  gap.putting += miss('putting', up(sum.putts18, goals.putts, 6), 'Putts per 18: ' + r1(sum.putts18) + ', goal ' + goals.putts);
  gap.putting += miss('putting', up(sum.three18, goals.threePutts, 3), '3-putts per 18: ' + r1(sum.three18) + ', goal ' + goals.threePutts);
  gap.driving += miss('driving', up(sum.pen18, goals.penalties, 3), 'Penalties per 18: ' + r1(sum.pen18) + ', goal ' + goals.penalties);
  if (sum.firPct != null) gap.driving += miss('driving', down(sum.firPct, goals.firPct), 'Fairways ' + Math.round(sum.firPct) + '%, goal ' + goals.firPct + '%');
  const gg = down(sum.girPct, goals.girPct), girLine = 'Greens in regulation ' + Math.round(sum.girPct) + '%, goal ' + goals.girPct + '%';
  gap.irons += miss('irons', gg * 0.5, girLine); gap.wedges += miss('wedges', gg * 0.5, girLine);
  if (sum.scramblePct != null) gap.chipping += miss('chipping', down(sum.scramblePct, goals.scramblePct), 'Up-and-downs ' + Math.round(sum.scramblePct) + '%, goal ' + goals.scramblePct + '%');
  return { gap, why };
}

function pickDrills(cat, sessions, count) {
  const last = {};
  sessions.forEach(s => { if (s.drillId && (!last[s.drillId] || s.date > last[s.drillId])) last[s.drillId] = s.date; });
  return DRILLS.filter(d => d.cat === cat).sort((a, b) => {
    const x = last[a.id] || '', y = last[b.id] || '';
    return x < y ? -1 : x > y ? 1 : 0;
  }).slice(0, count);
}

function buildPlan(data, now, minutes) {
  now = now || new Date(); minutes = minutes || 45;
  const recent = data.rounds.slice().sort(byDateDesc).slice(0, 5);
  const sum = summarize(recent);
  const { gap, why } = categoryGaps(sum, data.settings.goals);
  const mins = minutesByCat(data.sessions, 14, now, data.imports);
  const total = CATS.reduce((a, c) => a + mins[c], 0);
  const rows = CATS.map(c => {
    const actual = total ? mins[c] / total : 0;
    const lack = Math.max(0, SHARE[c] - actual);
    // Too little time on an area is a reason of its own: say so instead of leaving only stat lines.
    const time = lack > 0 ? [mins[c] ? 'Only ' + mins[c] + ' min in the last 2 weeks' : 'No ' + LABEL[c].toLowerCase() + ' practice in the last 2 weeks'] : [];
    return { cat: c, gap: gap[c], lack, score: gap[c] + 2 * lack, why: why[c].concat(time), minutes14: mins[c] };
  }).sort((a, b) => b.score - a.score);
  const first = Math.round(minutes * 0.6 / 5) * 5, second = minutes - first;
  const picks = rows.slice(0, 2).map((r, i) => ({
    cat: r.cat, minutes: i === 0 ? first : second,
    drills: pickDrills(r.cat, data.sessions, (i === 0 ? first : second) >= 25 ? 2 : 1),
    why: r.why, gap: r.gap, minutes14: r.minutes14
  }));
  return { picks, rows, rounds: recent.length, usedRounds: !!sum };
}

function drillHistory(sessions, drillId) {
  return sessions.filter(s => s.drillId === drillId && s.attempts > 0).sort(byDateAsc)
    .map(s => ({ date: s.date, made: s.made, attempts: s.attempts, pct: 100 * s.made / s.attempts }));
}
function drillSummary(h) {
  if (!h.length) return null;
  const pcts = h.map(x => x.pct);
  const first = mean(pcts.slice(0, 3)), last = mean(pcts.slice(-3));
  return { n: h.length, best: Math.max.apply(null, pcts), last: pcts[pcts.length - 1], first, recent: last, change: h.length >= 4 ? last - first : null };
}

function clubStats(shots, club) {
  const all = shots.filter(s => s.club === club).map(s => s.dist);
  const last = all.slice(-10);
  if (!all.length) return { club, n: 0 };
  return { club, n: all.length, avg: mean(last), med: median(last), min: Math.min.apply(null, last), max: Math.max.apply(null, last) };
}

function csvCell(v) {
  if (v == null) return '';
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
function toCSV(rows, cols) {
  return [cols.join(',')].concat(rows.map(r => cols.map(c => csvCell(r[c])).join(','))).join('\n');
}

function sanitize(raw) {
  const d = defaults();
  if (!raw || typeof raw !== 'object') return d;
  const arr = x => Array.isArray(x) ? x : [];
  if (raw.settings && typeof raw.settings === 'object') {
    if (Array.isArray(raw.settings.bag) && raw.settings.bag.length) d.settings.bag = raw.settings.bag.map(String).slice(0, 30);
    if (raw.settings.hand === 'L') d.settings.hand = 'L';
    if (raw.settings.goals && typeof raw.settings.goals === 'object') {
      for (const k of Object.keys(d.settings.goals)) { const v = num(raw.settings.goals[k], NaN); if (Number.isFinite(v)) d.settings.goals[k] = v; }
    }
  }
  d.rounds = arr(raw.rounds).filter(r => r && r.date && num(r.holes) > 0).map(r => ({
    id: String(r.id || uid()), date: String(r.date), course: String(r.course || ''), holes: num(r.holes) === 9 ? 9 : 18,
    score: num(r.score), par: num(r.par), putts: num(r.putts), threePutts: num(r.threePutts), fwHit: num(r.fwHit), fwTotal: num(r.fwTotal),
    gir: num(r.gir), penalties: num(r.penalties), udMade: num(r.udMade), udAtt: num(r.udAtt), notes: String(r.notes || '')
  }));
  d.sessions = arr(raw.sessions).filter(s => s && s.date && has(SHARE, s.cat)).map(s => {
    const attempts = Math.max(0, num(s.attempts));
    return { id: String(s.id || uid()), date: String(s.date), cat: s.cat, minutes: num(s.minutes), drillId: s.drillId ? String(s.drillId) : '',
      made: Math.min(Math.max(0, num(s.made)), attempts), attempts, notes: String(s.notes || '') };
  });
  d.shots = arr(raw.shots).filter(s => s && s.club && num(s.dist) > 0).map(s => ({ id: String(s.id || uid()), date: String(s.date || ''), club: String(s.club), dist: num(s.dist) }));
  d.imports = RNI.sanitizeImports(raw.imports);
  d.swings = RNS.sanitizeSwings(raw.swings);
  d.lastBackup = raw.lastBackup ? String(raw.lastBackup) : null;
  // Keep top-level sections this version doesn't know about (e.g. data saved by a newer version),
  // so an older cached copy of the app never silently drops them on its next save.
  for (const k of Object.keys(raw)) if (!has(d, k)) d[k] = raw[k];
  return d;
}

function lineSvg(points, opts) {
  opts = opts || {};
  const w = 320, h = 130, padL = 30, padR = 10, padT = 12, padB = 22;
  if (points.length < 2) return '<p class="muted">Add at least two entries to see a chart.</p>';
  const ys = points.map(p => p.y);
  let min = Math.min.apply(null, ys), max = Math.max.apply(null, ys);
  if (min === max) { min -= 1; max += 1; }
  const x = i => padL + (w - padL - padR) * i / (points.length - 1);
  const y = v => padT + (h - padT - padB) * (1 - (v - min) / (max - min));
  const pts = points.map((p, i) => x(i).toFixed(1) + ',' + y(p.y).toFixed(1)).join(' ');
  const dots = points.map((p, i) => '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(p.y).toFixed(1) + '" r="3"></circle>').join('');
  const suffix = opts.suffix || '';
  return '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(opts.label || 'chart') + '">' +
    '<text x="2" y="' + (padT + 4) + '">' + r1(max) + suffix + '</text>' +
    '<text x="2" y="' + (h - padB) + '">' + r1(min) + suffix + '</text>' +
    '<polyline points="' + pts + '"></polyline>' + dots +
    '<text x="' + padL + '" y="' + (h - 6) + '" class="axis">' + esc(points[0].x) + '</text>' +
    '<text x="' + (w - padR) + '" y="' + (h - 6) + '" class="axis" text-anchor="end">' + esc(points[points.length - 1].x) + '</text></svg>';
}

const logic = { KEY, CATS, LABEL, SHARE, DRILLS, defaults, summarize, minutesByCat, categoryGaps, buildPlan, pickDrills, drillHistory, drillSummary, clubStats, toCSV, csvCell, sanitize, lineSvg, median, mean, todayStr, esc, num, isDay };
root.RN = logic;
if (typeof module !== 'undefined' && module.exports) module.exports = logic;
if (typeof document === 'undefined' || !document.getElementById('app')) return;

/* ---------- state ---------- */
let data = defaults();
let view = 'home';
let notice = '';
let prefill = {};
let roundMetric = 'score18';

function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); if (raw) data = sanitize(JSON.parse(raw)); }
  catch (e) {
    // Don't let the next save overwrite unreadable data: park a copy first.
    data = defaults();
    try { if (raw) localStorage.setItem(KEY + '.unreadable.' + Date.now(), raw); } catch (e2) {}
    notice = 'Saved data could not be read. A copy was kept on this device. Restore from your latest backup in Settings.';
  }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); return true; }
  catch (e) { notice = 'Could not save. Your browser storage may be full or blocked. Export a backup now.'; return false; }
}

/* ---------- views ---------- */
const $app = document.getElementById('app');

// Backup state lives in the menu, not on every screen. `due` puts a yellow dot on the menu button.
function backupInfo() {
  const hasData = data.rounds.length || data.sessions.length || data.shots.length || data.imports.length || data.swings.length;
  const last = data.lastBackup ? parseDay(data.lastBackup) : null;
  const days = last ? Math.max(0, Math.floor((new Date() - last) / 86400000)) : null;
  return { hasData, days, due: !!hasData && (days == null || days >= 14) };
}
function backupBox() {
  const b = backupInfo();
  if (b.due) return '<div class="backup due"><b>' + (b.days == null ? 'No backup yet' : 'Last backup ' + b.days + ' days ago') + '</b>' +
    '<p>Your data only lives on this phone.</p><button class="primary" data-act="exportjson">Back up now</button></div>';
  return '<div class="backup"><p>' + (!b.hasData ? 'Nothing to back up yet.' : 'Last backup ' + (b.days === 0 ? 'today' : b.days === 1 ? 'yesterday' : b.days + ' days ago') + '.') + '</p></div>';
}

function homeView() {
  const plan = buildPlan(data, new Date(), 45);
  let h = '<section class="hero"><p class="k">Your next practice</p><p class="big">45<small>min</small></p><p class="why">' +
    (plan.usedRounds ? 'From your last ' + plan.rounds + ' round' + (plan.rounds > 1 ? 's' : '') + ' and 2 weeks of practice.' : 'A starter plan. Log a few rounds and it will follow your numbers.') + '</p></section>' +
    '<details class="card"><summary>How this plan is chosen</summary><p class="muted">It compares your last 5 rounds with your goals: putts, 3-putts, penalties, fairways, greens and up-and-downs. Areas where you miss a goal by the most come first. ' +
    'It also checks your last 2 weeks of practice and moves up any area you have been skipping (aim: putting 30%, chipping 30%, wedges 15%, driving 15%, irons 10% of practice time). ' +
    'The goals start as typical numbers for a 20-30 handicap. Set your own so the plan fits you.</p><button data-act="goto" data-view="settings">Set my goals</button></details>';
  plan.picks.forEach(p => {
    h += '<section class="card pick"><div class="pickhead"><h2>' + esc(LABEL[p.cat]) + '</h2><p class="mins">' + p.minutes + '<small>min</small></p></div>';
    if (p.why.length) h += '<div class="reasons">' + p.why.map(w => '<span class="pill">' + esc(w) + '</span>').join('') + '</div>';
    if (!p.drills.length) h += '<p>Hit balls at a target and add your carry distances in Clubs.</p>';
    p.drills.forEach(d => {
      h += '<div class="drill"><h3>' + esc(d.name) + '</h3><p>' + esc(d.how) + '</p><button data-act="logdrill" data-drill="' + d.id + '">Log result</button></div>';
    });
    h += '</section>';
  });

  const wk = minutesByCat(data.sessions, 7, new Date(), data.imports);
  const totalWk = CATS.reduce((a, c) => a + wk[c], 0);
  h += '<section class="card"><h2>Last 7 days</h2><p>' + (totalWk ? totalWk + ' minutes: ' + CATS.filter(c => wk[c]).map(c => LABEL[c] + ' ' + wk[c]).join(', ') + '.' : 'No practice logged this week.') + '</p></section>';

  const rs = data.rounds.slice().sort(byDateAsc);
  if (rs.length) {
    const s = summarize(rs.slice(-5));
    h += '<section class="card"><h2>Last ' + Math.min(5, rs.length) + ' round' + (rs.length > 1 ? 's' : '') + '</h2><div class="grid3">' +
      stat('Score per 18', r1(s.score18)) + stat('Putts per 18', r1(s.putts18)) + stat('3-putts', r1(s.three18)) +
      stat('Fairways', s.firPct == null ? '-' : Math.round(s.firPct) + '%') + stat('Greens', Math.round(s.girPct) + '%') +
      stat('Up-and-down', s.scramblePct == null ? '-' : Math.round(s.scramblePct) + '%') + '</div></section>';
  }
  return h + '<p class="muted small">A simple rule-based guide from your own numbers, not a coach.</p>';
}
const stat = (k, v) => '<div class="stat"><div class="v">' + esc(v) + '</div><div class="k">' + esc(k) + '</div></div>';

function roundMetricPoint(r, m) {
  const f = 18 / r.holes;
  switch (m) {
    case 'score18': return r.score * f;
    case 'putts18': return r.putts * f;
    case 'three18': return r.threePutts * f;
    case 'pen18': return r.penalties * f;
    case 'fir': return r.fwTotal ? 100 * r.fwHit / r.fwTotal : null;
    case 'gir': return 100 * r.gir / r.holes;
    default: return null;
  }
}
const METRICS = { score18: 'Score (per 18)', putts18: 'Putts (per 18)', three18: '3-putts (per 18)', pen18: 'Penalties (per 18)', fir: 'Fairways hit %', gir: 'GIR %' };

function roundChart() {
  const pts = data.rounds.slice().sort(byDateAsc).map(r => ({ x: r.date.slice(5), y: roundMetricPoint(r, roundMetric) })).filter(q => q.y != null);
  return lineSvg(pts.slice(-12), { label: METRICS[roundMetric], suffix: roundMetric === 'fir' || roundMetric === 'gir' ? '%' : '' });
}

function roundsView() {
  const p = prefill.round || {};
  const form = '<section class="card"><div class="formhead"><h2>Log a round</h2><button class="quiet" data-act="closeform">Cancel</button></div><form data-form="round">' +
    '<label>Date<input type="date" name="date" value="' + esc(p.date || todayStr()) + '" required></label>' +
    '<label>Course<input type="text" name="course" maxlength="60" placeholder="Course name"></label>' +
    '<div class="row"><label>Holes<select name="holes"><option>18</option><option>9</option></select></label>' +
    '<label>Score<input type="number" name="score" inputmode="numeric" min="1" required></label>' +
    '<label>Par<input type="number" name="par" inputmode="numeric" value="72"></label></div>' +
    '<div class="row"><label>Putts<input type="number" name="putts" inputmode="numeric" min="0" required></label>' +
    '<label>3-putts<input type="number" name="threePutts" inputmode="numeric" min="0" value="0"></label>' +
    '<label>Penalties<input type="number" name="penalties" inputmode="numeric" min="0" value="0"></label></div>' +
    '<div class="row"><label>Fairways hit<input type="number" name="fwHit" inputmode="numeric" min="0" value="0"></label>' +
    '<label>Fairways possible<input type="number" name="fwTotal" inputmode="numeric" min="0" value="14"></label>' +
    '<label>Greens in reg.<input type="number" name="gir" inputmode="numeric" min="0" value="0"></label></div>' +
    '<div class="row"><label>Up-and-downs made<input type="number" name="udMade" inputmode="numeric" min="0" value="0"></label>' +
    '<label>Up-and-down tries<input type="number" name="udAtt" inputmode="numeric" min="0" value="0"></label></div>' +
    '<label>Notes<textarea name="notes" rows="2" maxlength="400"></textarea></label>' +
    '<p class="err" id="err-round"></p><button type="submit" class="primary">Save round</button></form></section>';
  let h = formOpen === 'round' ? form : '<div class="actions"><button class="primary" data-act="openform" data-which="round">Log a round</button></div>';

  const rs = data.rounds.slice().sort(byDateAsc);
  h += '<section class="card"><h2>Trend</h2><select data-act="metric">' +
    Object.keys(METRICS).map(k => '<option value="' + k + '"' + (k === roundMetric ? ' selected' : '') + '>' + METRICS[k] + '</option>').join('') + '</select>';
  h += '<div id="round-chart">' + roundChart() + '</div></section>';

  h += '<section class="card"><h2>History</h2>';
  if (!rs.length) h += '<p class="muted">No rounds yet. Log one after you play and the plan will start following your numbers.</p>';
  rs.slice().reverse().forEach(r => {
    h += '<div class="item"><div><strong>' + esc(r.date) + '</strong> ' + esc(r.course) + '<br><span class="muted">' + r.score + ' (' + r.holes + ' holes), ' +
      r.putts + ' putts, ' + r.threePutts + ' 3-putts, FIR ' + r.fwHit + '/' + r.fwTotal + ', GIR ' + r.gir + ', pen ' + r.penalties +
      (r.udAtt ? ', U&D ' + r.udMade + '/' + r.udAtt : '') + (r.notes ? '<br>' + esc(r.notes) : '') + '</span></div>' +
      '<button class="danger" data-act="delround" data-id="' + esc(r.id) + '">Delete</button></div>';
  });
  return h + '</section>';
}

function drillOptions(cat, drill) {
  return '<option value="">None, just practice time</option>' +
    DRILLS.filter(d => d.cat === cat).map(d => '<option value="' + d.id + '"' + (drill && drill.id === d.id ? ' selected' : '') + '>' + esc(d.name) + ' (out of ' + d.attempts + ')</option>').join('');
}

function practiceView() {
  const p = prefill.session || {};
  const drill = p.drillId ? drillById(p.drillId) : null;
  const cat = drill ? drill.cat : (p.cat || 'putting');
  let h = '';
  if (formOpen === 'session') {
    h += '<section class="card"><div class="formhead"><h2>' + (drill ? esc(drill.name) : 'Log practice') + '</h2><button class="quiet" data-act="closeform">Cancel</button></div><form data-form="session">' +
      '<label>Date<input type="date" name="date" value="' + todayStr() + '" required></label>' +
      '<label>Area<select name="cat" data-act="catchange">' + CATS.map(c => '<option value="' + c + '"' + (c === cat ? ' selected' : '') + '>' + LABEL[c] + '</option>').join('') + '</select></label>' +
      '<label>Minutes<input type="number" name="minutes" inputmode="numeric" min="1" value="' + esc(p.minutes || 30) + '" required></label>' +
      '<label>Drill (optional)<select name="drillId">' + drillOptions(cat, drill) + '</select></label>' +
      '<label>Result (count)<input type="number" name="made" inputmode="numeric" min="0" placeholder="Leave empty if no drill"></label>' +
      '<label>Notes<textarea name="notes" rows="2" maxlength="400"></textarea></label>' +
      '<p class="err" id="err-session"></p><button type="submit" class="primary wide">Save session</button></form></section>';
  } else {
    h += '<div class="actions"><label class="filebtn">Import range screenshots<input type="file" accept="image/*" multiple data-act="shots"></label>' +
      '<button data-act="openform" data-which="session">Log practice or a drill</button>' +
      '<button class="quiet" data-act="manualimport">Type in a range session by hand</button></div>' +
      '<details class="card"><summary>Which screenshots work?</summary><p class="muted">The per-club summary screen: club, shots and average yards. Add both the Flat Carry and Total Distance views to get both numbers. Screenshots are read on this phone and not kept.</p></details>';
  }
  h += '<section class="card"><h2>Recent sessions</h2>';
  const ss = data.sessions.map(s => ({ s, date: s.date })).concat(data.imports.map(i => ({ imp: i, date: i.date }))).sort(byDateDesc).slice(0, 20);
  if (!ss.length) h += '<p class="muted">Nothing logged yet.</p>';
  ss.forEach(({ s, imp }) => {
    if (imp) {
      const shots = imp.clubs.reduce((a, c) => a + c.shots, 0);
      h += '<div class="item"><div><strong>' + esc(imp.date) + '</strong> Range session' + (imp.minutes ? ', ' + imp.minutes + ' min' : '') + '<br><span class="muted">' +
        shots + ' shots, ' + imp.clubs.length + ' clubs: ' + esc(imp.clubs.map(c => c.club).join(', ')) + (imp.notes ? '<br>' + esc(imp.notes) : '') + '</span></div>' +
        '<button class="danger small" data-act="delimport" data-id="' + esc(imp.id) + '">Delete</button></div>';
      return;
    }
    const d = s.drillId ? drillById(s.drillId) : null;
    h += '<div class="item"><div><strong>' + esc(s.date) + '</strong> ' + esc(LABEL[s.cat]) + ', ' + s.minutes + ' min<br><span class="muted">' +
      (d ? esc(d.name) + ': ' + s.made + '/' + s.attempts : 'Practice time') + (s.notes ? '<br>' + esc(s.notes) : '') + '</span></div>' +
      '<button class="danger small" data-act="delsession" data-id="' + esc(s.id) + '">Delete</button></div>';
  });
  h += '</section>';

  h += '<section class="card"><h2>Drills</h2>';
  DRILLS.forEach(d => {
    const hist = drillHistory(data.sessions, d.id), sm = drillSummary(hist);
    h += '<div class="drill"><strong>' + esc(d.name) + '</strong> <span class="pill">' + esc(LABEL[d.cat]) + '</span><p>' + esc(d.how) + '</p>';
    if (sm) {
      h += '<p class="muted">Tries: ' + sm.n + '. Best: ' + Math.round(sm.best) + '%. Last: ' + Math.round(sm.last) + '%.' +
        (sm.change != null ? ' Trend vs first three: ' + (sm.change >= 0 ? '+' : '') + Math.round(sm.change) + ' pts.' : '') + '</p>';
      h += lineSvg(hist.slice(-12).map(x => ({ x: x.date.slice(5), y: x.pct })), { label: d.name, suffix: '%' });
    } else h += '<p class="muted">No results yet. Your first result becomes your baseline.</p>';
    h += '</div>';
  });
  return h + '</section>';
}

function clubsView() {
  let h = '<div class="actions"><label class="filebtn">Import range screenshots<input type="file" accept="image/*" multiple data-act="shots"></label>' +
    (formOpen === 'shot' ? '' : '<button data-act="openform" data-which="shot">Add a single distance</button>') + '</div>';
  if (formOpen === 'shot') h += '<section class="card"><div class="formhead"><h2>Add a distance</h2><button class="quiet" data-act="closeform">Done</button></div><form data-form="shot"><div class="row">' +
    '<label>Club<select name="club">' + data.settings.bag.map(c => '<option>' + esc(c) + '</option>').join('') + '</select></label>' +
    '<label>Carry (yds)<input type="number" name="dist" inputmode="numeric" min="1" max="450" required></label></div>' +
    '<p class="muted small">Use a number you trust: a rangefinder, range markers or a launch monitor. Averages use your last 10 for each club.</p>' +
    '<p class="err" id="err-shot"></p><button type="submit" class="primary wide">Add</button></form></section>';
  if (!data.imports.length && !data.shots.length) h += '<section class="card"><h2>No distances yet</h2><p class="muted">Import screenshots from a range session, or add carry distances one at a time.</p></section>';
  h += rangeCard();
  if (data.shots.length) {
    h += '<section class="card"><h2>Your single distances</h2><table><thead><tr><th>Club</th><th>Avg</th><th>Median</th><th>Range</th><th>n</th></tr></thead><tbody>';
    data.settings.bag.forEach(c => {
      const s = clubStats(data.shots, c);
      if (s.n) h += '<tr><td>' + esc(c) + '</td><td>' + Math.round(s.avg) + '</td><td>' + Math.round(s.med) + '</td><td>' + s.min + '-' + s.max + '</td><td>' + s.n + '</td></tr>';
    });
    h += '</tbody></table><details><summary>Recent entries</summary>';
    data.shots.slice(-15).reverse().forEach(s => { h += '<div class="item"><div>' + esc(s.club) + ': <strong>' + s.dist + '</strong> yds <span class="muted">' + esc(s.date) + '</span></div><button class="danger small" data-act="delshot" data-id="' + esc(s.id) + '">Delete</button></div>'; });
    h += '</details></section>';
  }
  return h;
}

/* ---------- range sessions (imported per-club averages) ---------- */
let rangeClub = '';
function rangeClubs() {
  const seen = new Map();
  data.imports.forEach(i => i.clubs.forEach(c => { const k = RNI.normalizeClub(c.club) || c.club; if (!seen.has(k)) seen.set(k, c.club); }));
  return Array.from(seen.values()).sort((a, b) => (RNI.clubRank(b) || 0) - (RNI.clubRank(a) || 0));
}
function rangeCard() {
  if (!data.imports.length) return '';
  const clubs = rangeClubs();
  const rows = clubs.map(c => ({ club: c, carry: RNI.clubTrend(data.imports, c, 'carry'), total: RNI.clubTrend(data.imports, c, 'total') }));
  let h = '<div class="sectionhead"><h2>Range distances</h2><span class="muted small">carry on the plate</span></div>';
  const recent = [];
  rows.forEach(r => {
    const t = r.carry || r.total, few = t && t.recentShots < 10;
    const carry = r.carry ? Math.round(r.carry.recentAvg) : null, total = r.total ? Math.round(r.total.recentAvg) : null;
    recent.push({ club: r.club, carry: r.carry ? r.carry.recentAvg : null, total: r.total ? r.total.recentAvg : null });
    h += '<div class="clubrow"><div class="name">' + esc(r.club) + '<small>' + (t ? t.recentShots : 0) + ' shots' + (few ? ', few' : '') + '</small></div>' +
      '<div class="tot">' + (total == null ? '-' : total) + '<small>total</small></div>' +
      '<div class="plate' + (carry == null ? ' none' : '') + '" role="img" aria-label="' + esc(r.club) + ' carry ' + (carry == null ? 'unknown' : carry + ' yards') + '">' + (carry == null ? '-' : carry) + '</div></div>';
  });
  h += '<section class="card"><p class="muted small">Shot-weighted averages of your last 3 sessions with each club.' + (rows.some(r => (r.carry || r.total).recentShots < 10) ? ' "few" means under 10 shots, so that average can move a lot.' : '') + '</p>';
  const gaps = RNI.gapping(recent, 'carry').concat(RNI.gapping(recent, 'total'));
  if (gaps.length) h += '<ul class="flags">' + gaps.map(g => '<li>' + esc(g) + '</li>').join('') + '</ul>';
  if (!rangeClub || !clubs.includes(rangeClub)) rangeClub = clubs[0];
  h += '<label>Trend for<select data-act="rangeclub">' + clubs.map(c => '<option' + (c === rangeClub ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></label>' +
    '<div id="range-chart">' + rangeChart() + '</div></section>';
  return h;
}
function rangeChart() {
  let h = '';
  ['carry', 'total'].forEach(f => {
    const t = RNI.clubTrend(data.imports, rangeClub, f);
    if (!t) return;
    h += '<p class="muted">' + (f === 'carry' ? 'Carry' : 'Total') + ' by session (' + t.sessions + ' session' + (t.sessions > 1 ? 's' : '') + ', ' + t.shots + ' shots)</p>' +
      lineSvg(t.points.slice(-12).map(p => ({ x: p.date.slice(5), y: p.avg })), { label: rangeClub + ' ' + f, suffix: '' });
  });
  return h || '<p class="muted">No data.</p>';
}

/* ---------- import: screenshots -> review -> save ---------- */
let imp = null; // { status, screens: [{ name, mode, modeAuto, parsed, error }], date, shotsTotal, minutes, notes, rows: [{club, shots, carry, total}] }

function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('load ' + src)); document.head.appendChild(s); });
}
let ocrWorker = null;
async function getOcr(onStatus) {
  if (ocrWorker) return ocrWorker;
  const base = new URL('vendor/tesseract/', location.href).href;
  if (!root.Tesseract) { onStatus('Loading the reader (first time only, about 7 MB)...'); await loadScript(base + 'tesseract.min.js'); }
  onStatus('Starting the reader...');
  // All files come from this site; nothing is sent anywhere. OEM 1 = LSTM only (smaller download).
  ocrWorker = await root.Tesseract.createWorker('eng', 1, { workerPath: base + 'worker.min.js', corePath: base, langPath: base + 'lang', gzip: true });
  return ocrWorker;
}
function fileToImage(file) {
  if (root.createImageBitmap) return createImageBitmap(file).catch(() => viaImg());
  return viaImg();
  function viaImg() {
    return new Promise((res, rej) => { const u = URL.createObjectURL(file), im = new Image(); im.onload = () => { res(im); setTimeout(() => URL.revokeObjectURL(u), 1000); }; im.onerror = () => rej(new Error('image')); im.src = u; });
  }
}
// Crop off the club icons (left) and chevrons (right), grey, enlarge. That took OCR from ~80% to 100% on test screenshots.
const CROP_L = 0.15, CROP_R = 0.92, TARGET_W = 1400;
async function readScreenshot(file, worker) {
  const img = await fileToImage(file);
  const W = img.width, H = img.height;
  const orig = document.createElement('canvas'); orig.width = W; orig.height = H;
  const octx = orig.getContext('2d'); octx.drawImage(img, 0, 0);
  const cx = Math.round(W * CROP_L), cw = Math.round(W * (CROP_R - CROP_L));
  const k = Math.min(3, TARGET_W / cw);
  const c = document.createElement('canvas'); c.width = Math.round(cw * k); c.height = Math.round(H * k);
  const ctx = c.getContext('2d'); ctx.filter = 'grayscale(1)'; ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(orig, cx, 0, cw, H, 0, 0, c.width, c.height);
  const { data: res } = await worker.recognize(c, {}, { blocks: true, text: true });
  const lines = [];
  (res.blocks || []).forEach(b => b.paragraphs.forEach(p => p.lines.forEach(l => lines.push(l))));
  const parsed = RNI.parseScreen(lines.map(l => l.text));
  // Which toggle is highlighted? The selected label is drawn in blue; count bluish pixels under each.
  let mode = null;
  const tl = lines.find(l => /flat\s*carry/i.test(l.text) && /total\s*dist/i.test(l.text));
  if (tl) {
    const blue = word => {
      const w = tl.words.find(x => new RegExp('^' + word, 'i').test(x.text)); if (!w) return 0;
      const x0 = Math.round(w.bbox.x0 / k + cx), y0 = Math.round(w.bbox.y0 / k), ww = Math.max(1, Math.round((w.bbox.x1 - w.bbox.x0) / k)), hh = Math.max(1, Math.round((w.bbox.y1 - w.bbox.y0) / k));
      const px = octx.getImageData(x0, y0, ww, hh).data; let n = 0;
      for (let i = 0; i < px.length; i += 4) if (px[i + 2] > 140 && px[i + 2] - px[i] > 60) n++;
      return n / (ww * hh);
    };
    const fc = blue('flat') + blue('carry'), td = blue('total') + blue('dist');
    if (Math.abs(fc - td) > 0.02) mode = fc > td ? 'carry' : 'total';
  }
  return { parsed, mode, lines: lines.map(l => l.text) };
}

async function startImport(files) {
  imp = { status: 'reading', screens: [], progress: '', date: '', shotsTotal: null, minutes: '', notes: '', rows: [] };
  view = 'import'; render();
  const setStatus = s => { imp.progress = s; const e = document.getElementById('imp-progress'); if (e) e.textContent = s; };
  let worker;
  try { worker = await getOcr(setStatus); }
  catch (e) { imp.status = 'review'; imp.error = 'The screenshot reader could not load. Connect to the internet once so it can download, or enter the numbers by hand below.'; addBlankRows(); render(); return; }
  for (let i = 0; i < files.length; i++) {
    setStatus('Reading screenshot ' + (i + 1) + ' of ' + files.length + '...');
    try { const r = await readScreenshot(files[i], worker); imp.screens.push({ name: files[i].name, mode: r.mode || 'carry', modeAuto: !!r.mode, parsed: r.parsed }); }
    catch (e) { imp.screens.push({ name: files[i].name, mode: 'carry', modeAuto: false, parsed: { rows: [], skipped: [] }, error: true }); }
  }
  remerge(); imp.status = 'review'; render();
}
function remerge() {
  const m = RNI.mergeScreens(imp.screens.map(s => Object.assign({ mode: s.mode }, s.parsed)));
  imp.date = m.date || imp.date || todayStr();
  imp.shotsTotal = m.shotsTotal;
  imp.mergeIssues = m.issues;
  imp.rows = m.clubs.map(c => ({ club: RNI.matchBag(c.club, data.settings.bag), shots: c.shots, carry: c.carry, total: c.total, conflict: c.conflict }));
  if (!imp.rows.length) addBlankRows();
}
function addBlankRows() { for (let i = 0; i < 3; i++) imp.rows.push({ club: '', shots: null, carry: null, total: null }); }

function clubChoices(current) {
  const list = data.settings.bag.slice();
  if (current && !list.some(b => (RNI.normalizeClub(b) || b) === (RNI.normalizeClub(current) || current))) list.unshift(current);
  return '<option value="">Club...</option>' + list.map(b => '<option' + (b === current ? ' selected' : '') + '>' + esc(b) + '</option>').join('');
}
function importView() {
  if (!imp) { view = 'practice'; return practiceView(); }
  if (imp.status === 'reading') return '<section class="card"><h2>Reading screenshots</h2><p id="imp-progress">' + esc(imp.progress || 'Starting...') + '</p><p class="muted">This stays on your phone.</p></section>';
  const v = x => x == null ? '' : esc(x);
  let h = '<section class="card"><h2>Check before saving</h2><div id="imp-top">' + importChecks('top') + '</div>';
  if (imp.error) h += '<div class="banner warn">' + esc(imp.error) + '</div>';
  if (imp.screens.length) {
    h += '<p class="muted">Each screenshot shows either Flat Carry or Total Distance. Fix any that are wrong.</p>';
    imp.screens.forEach((s, i) => {
      h += '<div class="row shotrow"><span>' + (i + 1) + '. ' + (s.error ? 'Could not read' : s.parsed.rows.length + ' rows') + (s.modeAuto ? '' : ' <span class="pill warnpill">check</span>') + '</span>' +
        '<select data-act="impmode" data-i="' + i + '"><option value="carry"' + (s.mode === 'carry' ? ' selected' : '') + '>Flat Carry</option><option value="total"' + (s.mode === 'total' ? ' selected' : '') + '>Total Distance</option></select></div>';
    });
  }
  h += '<form data-form="import"><label>Session date<input type="date" name="date" value="' + v(imp.date) + '" required></label>' +
    '<p class="muted">Check the date. The detail screen can show a different day than the session list, e.g. for evening sessions.</p>' +
    '<div class="row"><label>Minutes (optional)<input type="number" name="minutes" inputmode="numeric" min="0" value="' + v(imp.minutes) + '"></label>' +
    '<label>Total shots on screen<input type="number" name="shotsTotal" inputmode="numeric" min="0" value="' + v(imp.shotsTotal) + '"></label></div>' +
    '<div class="tablewrap"><table class="edit"><thead><tr><th>Club</th><th>Shots</th><th>Carry</th><th>Total</th><th></th></tr></thead><tbody>';
  imp.rows.forEach((r, i) => {
    h += '<tr' + (r.conflict ? ' class="conflict"' : '') + '><td><select name="club' + i + '">' + clubChoices(r.club) + '</select></td>' +
      '<td><input type="number" inputmode="numeric" min="1" name="shots' + i + '" value="' + v(r.shots) + '"></td>' +
      '<td><input type="number" inputmode="numeric" min="1" name="carry' + i + '" value="' + v(r.carry) + '"></td>' +
      '<td><input type="number" inputmode="numeric" min="1" name="total' + i + '" value="' + v(r.total) + '"></td>' +
      '<td><button type="button" class="danger small" data-act="improw-del" data-i="' + i + '" aria-label="Remove row">&times;</button></td></tr>';
  });
  h += '</tbody></table></div><button type="button" data-act="improw-add">Add row</button>' +
    '<label>Notes<textarea name="notes" rows="2" maxlength="400">' + v(imp.notes) + '</textarea></label>' +
    '<div id="imp-checks">' + importChecks('bottom') + '</div>' + unreadLines() +
    '<button type="submit" class="primary">Save session</button> <button type="button" data-act="impcancel">Cancel</button></form></section>';
  return h;
}
function readImportForm(f) {
  const n = name => { const x = f.elements[name]; if (!x || x.value === '') return null; const y = parseFloat(x.value); return Number.isFinite(y) ? Math.round(y) : null; };
  imp.date = f.elements.date.value; imp.minutes = f.elements.minutes.value; imp.notes = f.elements.notes.value;
  imp.shotsTotal = n('shotsTotal');
  imp.rows = imp.rows.map((r, i) => ({ club: f.elements['club' + i].value, shots: n('shots' + i), carry: n('carry' + i), total: n('total' + i), conflict: r.conflict }));
}
function candidate() {
  return { date: imp.date, shotsTotal: imp.shotsTotal, clubs: imp.rows.filter(r => r.club || r.shots || r.carry || r.total).map(r => ({ club: r.club, shots: r.shots || 0, carry: r.carry, total: r.total })) };
}
// part 'top': duplicate and date warnings, shown above everything. part 'bottom': the rest, next to Save.
function importChecks(part) {
  const s = candidate();
  if (part === 'top') {
    const top = [];
    const dup = RNI.findDuplicate(data.imports, s);
    if (dup) top.push(dup.level === 'exact' ? 'This looks like a session you already imported (' + dup.imp.date + '). Saving would count it twice.' : 'You already have a range session on ' + dup.imp.date + '. Save only if this is a different session.');
    if (!isDay(s.date)) top.push('Pick a date.');
    else if (s.date > todayStr()) top.push('The date is in the future.');
    return top.map(m => '<div class="banner warn">' + esc(m) + '</div>').join('');
  }
  const list = (imp.mergeIssues || []).map(m => ({ level: 'warn', msg: m })).concat(RNI.checkSession(s));
  if (!list.length) return '<p class="ok">Everything adds up.</p>';
  return '<ul class="flags">' + list.map(x => '<li class="' + x.level + '">' + esc(x.msg) + '</li>').join('') + '</ul>';
}
function unreadLines() {
  const lines = [].concat.apply([], imp.screens.map((sc, i) => (sc.parsed.skipped || []).map(l => (i + 1) + ': ' + l)));
  if (!lines.length) return '';
  return '<details class="unread"><summary>Text the reader could not place (' + lines.length + ')</summary><p class="muted">If a number is missing above, it may be here, misread.</p><ul>' +
    lines.map(l => '<li>' + esc(l) + '</li>').join('') + '</ul></details>';
}
// Highlight empty carry/total cells when other rows have that column.
function markMissing(f) {
  ['carry', 'total'].forEach(col => {
    const cells = imp.rows.map((r, i) => f.elements[col + i]).filter(Boolean);
    const any = cells.some(c => c.value !== '');
    cells.forEach((c, i) => c.classList.toggle('missing', any && c.value === '' && !!(f.elements['club' + i] && f.elements['club' + i].value)));
  });
}
function refreshChecks(f) {
  const t = document.getElementById('imp-top'), b = document.getElementById('imp-checks');
  if (t) t.innerHTML = importChecks('top'); if (b) b.innerHTML = importChecks('bottom');
  markMissing(f);
}
function submitImport(f) {
  readImportForm(f);
  const s = candidate();
  if (!isDay(s.date)) return alert('Pick a date.');
  if (!s.clubs.length || s.clubs.some(c => !c.club || !(c.shots > 0) || (c.carry == null && c.total == null))) return alert('Each row needs a club, shots, and a carry or total distance. Remove empty rows.');
  const added = [];
  s.clubs.forEach(c => {
    if (!data.settings.bag.some(b => (RNI.normalizeClub(b) || b) === (RNI.normalizeClub(c.club) || c.club))) {
      data.settings.bag.push(c.club); added.push(c.club);
    }
  });
  if (added.length) data.settings.bag.sort((a, b) => (RNI.clubRank(b) == null ? -1 : RNI.clubRank(b)) - (RNI.clubRank(a) == null ? -1 : RNI.clubRank(a)));
  data.imports.push({ id: uid(), date: s.date, source: 'screenshot', created: new Date().toISOString(), minutes: Math.max(0, num(imp.minutes)), shotsTotal: s.shotsTotal, notes: imp.notes.trim(), clubs: s.clubs });
  if (save()) notice = 'Range session saved.' + (added.length ? ' Added to your bag: ' + added.join(', ') + '. Edit the bag in Settings if needed.' : '');
  imp = null; view = 'clubs'; render();
}

/* ---------- swing video: pose landmarks -> body-movement numbers ---------- */
// The video is opened from the phone, read frame by frame here, and dropped. Only numbers and a few
// stick-figure poses are saved. Nothing about club face, path or contact: landmarks can't see those.
let sw = null; // { status, progress, club, angleChoice, twice, frames, W, H, result, result2, keyImgs, angle, error, notes }
let swShow = null; // id of a saved swing whose stick figures are open
// Local testing only: lets a developer read the last analysis from the console. Not active on the live site.
if (typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) { root.__rnSwing = () => sw; root.__rnAnalyzeUrl = (url, o) => { view = 'swing'; sw = Object.assign({ status: 'idle', club: '7 Iron', angleChoice: 'auto', twice: false, slow: 'auto' }, o || {}); return startSwing(url); }; }

let poseLm = null;
async function getPose(onStatus) {
  if (poseLm) return poseLm;
  const base = new URL('vendor/mediapipe/', location.href).href;
  onStatus('Loading the pose model (first time only, about 24 MB)...');
  const vision = await import(base + 'vision_bundle.js');
  const files = await vision.FilesetResolver.forVisionTasks(base + 'wasm');
  onStatus('Starting the pose model...');
  // CPU + IMAGE mode: every frame is judged on its own, so the same video gives the same numbers.
  poseLm = await vision.PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: base + 'pose_landmarker_full.task', delegate: 'CPU' }, runningMode: 'IMAGE', numPoses: 1
  });
  return poseLm;
}
function seekTo(v, t) {
  return new Promise(res => {
    let done = false; const fin = () => { if (done) return; done = true; v.removeEventListener('seeked', fin); res(); };
    v.addEventListener('seeked', fin); setTimeout(fin, 3000);
    v.currentTime = Math.min(Math.max(0, t), Math.max(0, v.duration - 0.001));
  });
}
// iPhone Safari is fussy here: it may never fire 'loadeddata' for a video it isn't showing, and play()
// can hang. So: wait only for metadata, kick decoding with a time-limited play(), give up after 45 s.
function openVideo(file, onWait) {
  return new Promise((res, rej) => {
    const v = document.createElement('video');
    v.muted = true; v.defaultMuted = true; v.playsInline = true;
    v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
    v.preload = 'auto';
    // On screen but invisible: Safari may skip decoding for a video placed far off screen.
    v.style.cssText = 'position:fixed;left:0;top:0;width:4px;height:4px;opacity:0.01;pointer-events:none;z-index:-1;';
    document.body.appendChild(v);
    const own = typeof file !== 'string', url = own ? URL.createObjectURL(file) : file;
    const drop = () => { if (own) URL.revokeObjectURL(url); };
    const close = () => { v.removeAttribute('src'); v.load(); v.remove(); drop(); };
    const t0 = Date.now(); let done = false;
    const tick = setInterval(() => { if (onWait) onWait(Math.round((Date.now() - t0) / 1000)); }, 1000);
    const finish = err => { if (done) return; done = true; clearInterval(tick); clearTimeout(limit); if (err) { close(); rej(err); } else res({ v, close }); };
    const limit = setTimeout(() => finish(new Error('The phone did not open this video within 45 seconds. Try a shorter clip, or one recorded at 1080p instead of 4K.')), 45000);
    v.onloadedmetadata = async () => {
      if (!(v.videoWidth > 0)) return; // some browsers fire this before the size is known; wait for the next event
      const p = v.play(); // a brief play makes iPhone start decoding; never wait on it for long
      if (p && p.then) await Promise.race([p.catch(() => {}), new Promise(r => setTimeout(r, 1500))]);
      v.pause();
      await seekTo(v, 0);
      finish();
    };
    v.onloadeddata = v.onloadedmetadata;
    v.onerror = () => finish(new Error('This video could not be opened. If it is H.265 (HEVC), try it on the iPhone, or export as H.264.'));
    v.src = url; v.load();
  });
}
// One frame: draw (at most 960 px on the long side), run pose, return pixel landmarks + 3D world points.
function poseAt(lm, v, cv) {
  const res = lm.detect(cv);
  const p = res.landmarks && res.landmarks[0], w = res.worldLandmarks && res.worldLandmarks[0];
  if (!p) return { lm: null };
  return { lm: p.map(q => [q.x * cv.width, q.y * cv.height, q.visibility == null ? 1 : q.visibility]), world: w ? w.map(q => [q.x, q.y, q.z]) : null };
}
function frameCanvas(v) {
  const k = Math.min(1, 960 / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement('canvas'); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
  return c;
}
async function sampleFrames(v, lm, t0, t1, step, onStep) {
  const cv = frameCanvas(v), ctx = cv.getContext('2d'), out = [];
  for (let t = t0, i = 0; t <= t1 + 1e-9; t = t0 + (++i) * step) {
    await seekTo(v, t); ctx.drawImage(v, 0, 0, cv.width, cv.height);
    out.push(Object.assign({ t: Math.round(t * 1000) / 1000 }, poseAt(lm, v, cv)));
    if (onStep) onStep(t);
  }
  return { frames: out, W: cv.width, H: cv.height };
}
// Quick pass over the whole video to find every swing, then a detailed pass (60 per real second) around each.
// opts.factor: slow-motion factor if known (1 = normal speed); otherwise worked out from the swings.
async function runPose(file, onStatus, opts) {
  opts = opts || {};
  const lm = await getPose(onStatus);
  onStatus('Opening the video...');
  const { v, close } = await openVideo(file, s => onStatus('Opening the video... ' + s + ' s'));
  try {
    const dur = v.duration;
    if (!(dur > 0)) throw new Error('This video has no length.');
    if (dur > 600) throw new Error('The video is ' + Math.round(dur / 60) + ' minutes long. Trim it to under 10 minutes first.');
    const step = dur > 150 ? 0.2 : 0.1;
    const coarse = await sampleFrames(v, lm, 0, dur, step, t => onStatus('Finding swings... ' + Math.round(100 * t / dur) + '%'));
    let wins = RNS.findSwings(coarse.frames, { factor: opts.factor });
    if (!wins.length) {
      // No clear hands-over-shoulders swing (short clip, half swing): fall back to the biggest hand movement.
      const f = opts.factor || 1, hy = coarse.frames.map(fr => fr.lm ? (fr.lm[15][1] + fr.lm[16][1]) / 2 : null);
      let best = -1, bestV = 0;
      for (let i = 1; i < hy.length; i++) if (hy[i] != null && hy[i - 1] != null && Math.abs(hy[i] - hy[i - 1]) > bestV) { bestV = Math.abs(hy[i] - hy[i - 1]); best = i; }
      const tc = best >= 0 ? coarse.frames[best].t : dur / 2;
      wins = [{ start: Math.max(0, tc - 2.6 * f), end: Math.min(dur, tc + 1.0 * f), factor: f, fallback: true }];
    }
    wins = wins.slice(0, 20);
    const swings = [];
    for (let k = 0; k < wins.length; k++) {
      const w = wins[k];
      const fine = await sampleFrames(v, lm, w.start, w.end, w.factor / 60, t => onStatus('Measuring swing ' + (k + 1) + ' of ' + wins.length + '... ' + Math.round(100 * (t - w.start) / (w.end - w.start)) + '%'));
      swings.push({ raw: fine.frames, factor: w.factor, win: w });
    }
    return { swings, W: coarse.W, H: coarse.H, duration: dur, coarseN: coarse.frames.length, video: v, close };
  } catch (e) { close(); throw e; }
}

const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [0, 11], [0, 12]];
function drawSkeleton(ctx, pts, W, H) {
  ctx.lineWidth = Math.max(2, W / 200); ctx.lineCap = 'round';
  BONES.forEach(([a, b]) => {
    const p = pts[a], q = pts[b]; if (!p || !q) return;
    ctx.strokeStyle = Math.min(p[2], q[2]) >= 0.5 ? '#3aa56b' : '#e0a100';
    ctx.beginPath(); ctx.moveTo(p[0] * W, p[1] * H); ctx.lineTo(q[0] * W, q[1] * H); ctx.stroke();
  });
  [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28].forEach(i => {
    const p = pts[i]; if (!p) return;
    ctx.fillStyle = p[2] >= 0.5 ? '#ffffff' : '#e0a100';
    ctx.beginPath(); ctx.arc(p[0] * W, p[1] * H, Math.max(3, W / 120), 0, 7); ctx.fill();
  });
}
// Video frame + skeleton -> image kept in memory for this screen only (never saved).
async function keyImage(v, t, frame, W, H) {
  await seekTo(v, t);
  const k = Math.min(1, 360 / Math.max(W, H)), c = document.createElement('canvas');
  c.width = Math.round(W * k); c.height = Math.round(H * k);
  const ctx = c.getContext('2d'); ctx.drawImage(v, 0, 0, c.width, c.height);
  if (frame && frame.lm) drawSkeleton(ctx, frame.lm.map(p => [p[0] / W, p[1] / H, p[2]]), c.width, c.height);
  return c.toDataURL('image/jpeg', 0.8);
}
function stickImage(pose, aspect) { // saved pose only, on a blank background
  const H = 240, W = Math.round(H * (aspect || 0.5625)), c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d'); ctx.fillStyle = '#18211b'; ctx.fillRect(0, 0, W, H);
  if (pose) drawSkeleton(ctx, pose, W, H);
  return c.toDataURL('image/png');
}

async function startSwing(file) {
  const keep = { club: sw.club, angleChoice: sw.angleChoice, twice: sw.twice, slow: sw.slow || 'auto' };
  sw = Object.assign({ status: 'working', progress: 'Starting...' }, keep);
  render();
  const setStatus = s => { sw.progress = s; const e = document.getElementById('sw-progress'); if (e) e.textContent = s; };
  let run;
  try {
    const t0 = performance.now();
    run = await runPose(file, setStatus, { factor: sw.slow === 'auto' ? null : +sw.slow });
    sw.W = run.W; sw.H = run.H; sw.duration = run.duration;
    const toItems = f => run.swings.map(x => {
      const real = RNS.toRealTime(x.raw, f);
      return { factor: f, fps: RNS.estimateFps(real), frames: RNS.dedupe(real), fallback: !!x.win.fallback };
    });
    sw.swings = toItems(run.swings.length ? run.swings[0].factor : 1);
    if (sw.slow === 'auto') {
      const f = RNS.refineFactor(sw.swings, fr => RNS.analyze(fr, {}));
      if (f !== sw.swings[0].factor) sw.swings = toItems(f);
    }
    if (sw.twice && sw.swings.length) {
      const w = run.swings[0].win;
      setStatus('Second run of swing 1 for the repeatability check...');
      const again = await sampleFrames(run.video, poseLm, w.start, w.end, w.factor / 60, t => setStatus('Second run... ' + Math.round(100 * (t - w.start) / (w.end - w.start)) + '%'));
      sw.swings[0].frames2 = RNS.dedupe(RNS.toRealTime(again.frames, w.factor));
    }
    // camera angle: from the first swing whose address is found
    sw.detected = null;
    for (const x of sw.swings) { const ph = RNS.detectPhases(x.frames); if (ph.ok) { sw.detected = RNS.detectAngle(x.frames[ph.address]); break; } }
    sw.angle = sw.angleChoice === 'auto' ? sw.detected : sw.angleChoice;
    swAnalyze();
    sw.swings = RNS.uniqueSwings(sw.swings);
    if (!sw.swings.length) throw new Error('No full swing found. Check the whole body is in frame and the video includes a full swing.');
    for (let k = 0; k < sw.swings.length; k++) {
      const x = sw.swings[k], ph = x.result.phases;
      setStatus('Drawing key frames ' + (k + 1) + ' of ' + sw.swings.length + '...');
      x.keyImgs = null;
      if (!ph.ok) continue;
      x.keyImgs = [];
      for (const [name, i, t] of [['Address', ph.address, ph.t.address], ['Top', ph.top, ph.t.top], ['Impact', ph.impact, ph.t.impact]]) {
        const fr = x.frames[i];
        x.keyImgs.push({ name, t: Math.round((t - x.frames[0].t) * 100) / 100, src: await keyImage(run.video, fr.tv != null ? fr.tv : fr.t, fr, run.W, run.H) });
      }
      x.videoT = Math.round((x.frames[ph.address].tv != null ? x.frames[ph.address].tv : x.frames[ph.address].t) * 10) / 10;
    }
    sw.sel = Math.max(0, sw.swings.findIndex(x => x.result.phases.ok));
    sw.secs = Math.round((performance.now() - t0) / 100) / 10;
    sw.status = 'result';
  } catch (e) {
    sw.status = 'error'; sw.error = (e && e.message) || 'Something went wrong.';
    if (/fetch|import|failed to load|network/i.test(sw.error)) sw.error = 'The pose model could not load. Connect to the internet once so it can download, then try again.';
  } finally { if (run) run.close(); }
  if (view === 'swing') render();
}
function swAnalyze() {
  const hand = data.settings.hand === 'L' ? 'L' : 'R';
  sw.swings.forEach(x => {
    x.result = RNS.analyze(x.frames, { angle: sw.angle, hand, fps: x.fps });
    x.result2 = x.frames2 ? RNS.analyze(x.frames2, { angle: sw.angle, hand, fps: x.fps }) : null;
  });
}
const curSwing = () => sw && sw.swings ? sw.swings[sw.sel] : null;

const fmtIn = pct => pct == null ? '-' : (Math.abs(pct * RNS.TORSO_IN / 100) < 0.05 ? '0' : (pct * RNS.TORSO_IN / 100).toFixed(1)) + ' in';
function metricLines(m, angle, hand) {
  const side = angle === 'dtl' ? ['toward the ball', 'away from the ball'] : ['toward the target', 'away from the target'];
  const dir = (v, pair) => v == null ? '' : Math.abs(v) < 0.5 ? 'no shift' : fmtIn(Math.abs(v)) + ' ' + (v > 0 ? pair[0] : pair[1]);
  const out = [];
  Object.keys(RNS.METRICS).forEach(k => {
    const d = RNS.METRICS[k], x = m[k];
    let body;
    if (!x || !x.ok) body = '<span class="cant">Can\'t tell</span> <span class="muted">' + esc(x ? x.reason : '') + '</span>';
    else if (k === 'tempo') body = 'Backswing ' + x.backswing.toFixed(2) + ' s, downswing ' + x.downswing.toFixed(2) + ' s. Ratio <strong>' + x.ratio.toFixed(1) + ' : 1</strong>' + (x.ratioPm != null ? ' <span class="muted">(± ' + x.ratioPm.toFixed(1) + ')</span>' : '') +
      (x.fps && x.fps < 50 ? '<br><span class="cant">' + x.fps + ' fps video</span> <span class="muted">Timing is only known to 1/' + x.fps + ' s. Record at 60 fps for tempo.</span>' : '') +
      '<br><span class="muted small">Backswing timing starts once your hands have clearly moved, not at the first inch of takeaway (that moment cannot be pinned down reliably from body points). So the ratio reads lower than the 3:1 often quoted. Compare it with your own swings, not with that number.</span>';
    else if (k === 'head') body = 'By the top: ' + dir(x.sideTop, side) + '. At impact: ' + dir(x.sideImpact, side) + ', ' + (Math.abs(x.downImpact) < 0.5 ? 'same height' : fmtIn(Math.abs(x.downImpact)) + (x.downImpact > 0 ? ' lower' : ' higher')) + '.';
    else if (k === 'hips') body = 'By the top: ' + dir(x.top, side) + '. At impact: ' + dir(x.impact, side) + '.';
    else if (k === 'spine') body = 'Forward bend ' + x.address + '° at address, ' + x.top + '° at top, ' + x.impact + '° into impact: <strong>' + (x.changeImpact > 0 ? '+' : '') + x.changeImpact + '°</strong>' + (x.changeImpact < -3 ? ' (stood up)' : x.changeImpact > 3 ? ' (bent over more)' : '') +
      (x.unstable ? '<br><span class="muted">Changing fast right at impact, so this depends on the exact frame. Treat with care.</span>' : '');
    else if (k === 'leadArm') body = '<strong>' + x.bend + '°</strong> of bend' + (x.source === '2d' ? ' (2D only)' : ' (depth estimated, rough)');
    out.push('<div class="metric"><div class="mk">' + esc(d.label) + '</div><div>' + body + '</div><div class="muted small">' + esc(d.need) + '</div></div>');
  });
  return out.join('') + '<p class="muted small">Inches assume a ' + RNS.TORSO_IN + '-inch shoulder-to-hip length. They are for comparing your own swings, not exact measurements.</p>';
}
function fmtFlat(k, v) { return v == null ? '-' : k === 'tempoRatio' ? v.toFixed(1) : k === 'backswing' || k === 'downswing' ? v.toFixed(2) + ' s' : /head|hip/.test(k) ? fmtIn(v) : Math.round(v) + '°'; }
function compareTable(metrics, club, angle) {
  const st = RNS.baselineStats(data.swings, club, angle);
  if (!st.n) return '<p class="muted">No baseline yet for ' + esc(club) + ' (' + (angle === 'dtl' ? 'down-the-line' : 'face-on') + '). Save good swings as baseline to compare.</p>';
  const c = RNS.compare(metrics, st);
  const rows = Object.keys(c).map(k => '<tr><td>' + esc(RNS.FLAT_LABEL[k].replace(/ \(.*\)/, '')) + '</td><td>' + fmtFlat(k, c[k].value) + '</td><td>' + fmtFlat(k, c[k].base) + '</td><td class="v-' + c[k].verdict + '">' +
    ({ usual: 'Usual', different: 'Different', noisy: 'Too noisy' })[c[k].verdict] + '</td></tr>').join('');
  return '<p class="muted">Compared with your ' + st.n + ' baseline swing' + (st.n > 1 ? 's' : '') + ' (' + esc(club) + ', ' + (angle === 'dtl' ? 'down-the-line' : 'face-on') + '). "Different" = outside your usual spread and big enough to matter.</p>' +
    '<table><thead><tr><th>Measure</th><th>This</th><th>Baseline</th><th></th></tr></thead><tbody>' + rows + '</tbody></table>';
}
function repeatTable(x) {
  const d = RNS.diffRuns(x.result.metrics, x.result2.metrics), keys = Object.keys(d);
  if (!keys.length) return '';
  const worst = keys.filter(k => d[k] != null && d[k] > RNS.ACT[k] / 2);
  return '<h3>Repeatability: same swing, two runs</h3><table><thead><tr><th>Measure</th><th>Difference</th></tr></thead><tbody>' +
    keys.map(k => '<tr><td>' + esc(RNS.FLAT_LABEL[k]) + '</td><td>' + (d[k] == null ? 'only one run measured it' : d[k]) + '</td></tr>').join('') + '</tbody></table>' +
    '<p class="muted">' + (worst.length ? 'Not repeatable enough: ' + worst.map(k => RNS.FLAT_LABEL[k]).join(', ') + '.' : 'Both runs agree.') + '</p>';
}
// How much the swings in this one video differ from each other: the "similar swings" test.
function spreadTable() {
  const ok = sw.swings.filter(x => x.result.phases.ok);
  if (ok.length < 2) return '';
  const st = RNS.baselineStats(ok.map(x => ({ baseline: true, club: 'x', angle: sw.angle, metrics: x.result.metrics })), 'x', sw.angle);
  const keys = Object.keys(st.metrics); if (!keys.length) return '';
  return '<h3>Across these ' + ok.length + ' swings</h3><table><thead><tr><th>Measure</th><th>Average</th><th>Spread (±1 SD)</th></tr></thead><tbody>' +
    keys.map(k => { const m = st.metrics[k]; return '<tr><td>' + esc(RNS.FLAT_LABEL[k].replace(/ \(.*\)/, '')) + '</td><td>' + fmtFlat(k, m.mean) + '</td><td>' + (m.sd == null ? '-' : fmtFlat(k, m.sd).replace(/^-/, '')) +
      (m.noisy ? ' <span class="pill warnpill">too noisy</span>' : '') + '</td></tr>'; }).join('') + '</tbody></table>' +
    '<p class="muted small">"Too noisy" = these swings vary more than a change worth acting on' + (ok.length < 3 ? ' (needs 3+ swings to judge)' : '') + '. Real swing-to-swing differences count here too.</p>';
}

function swingView() {
  const hand = data.settings.hand === 'L' ? 'L' : 'R';
  if (!sw) sw = { status: 'idle', club: data.settings.bag.find(c => /7 ?iron/i.test(c)) || data.settings.bag[0], angleChoice: 'auto', twice: false };
  let h = '';
  if (sw.status === 'working') return '<section class="card"><h2>Analyzing your video</h2><p id="sw-progress">' + esc(sw.progress) + '</p><p class="muted">The video stays on this phone and is not saved. Keep the app open.</p></section>';
  if (sw.status === 'result') {
    const x = curSwing(), m = x.result.metrics, n = sw.swings.length;
    h += '<section class="card"><h2>' + (n > 1 ? n + ' swings found' : 'Swing results') + '</h2>' +
      '<label>Camera angle<select data-act="swangle"><option value="">Unknown</option><option value="face"' + (sw.angle === 'face' ? ' selected' : '') + '>Face-on</option><option value="dtl"' + (sw.angle === 'dtl' ? ' selected' : '') + '>Down-the-line</option></select></label>' +
      (sw.angleChoice === 'auto' ? '<p class="muted small">' + (sw.detected ? 'Detected ' + (sw.detected === 'face' ? 'face-on' : 'down-the-line') + '. Change it if wrong.' : 'Could not tell the camera angle. Pick it above.') + '</p>' : '') +
      (x.factor > 1 ? '<p class="muted small">Slow motion: treated as ' + x.factor + '× slowed down. Times are converted to real time.</p>' : '') +
      (n > 1 ? '<div class="swtabs">' + sw.swings.map((y, i) => '<button data-act="swsel" data-i="' + i + '" class="' + (i === sw.sel ? 'on' : '') + (y.result.phases.ok ? '' : ' bad') + '">' + (i + 1) + (y.saved ? ' ✓' : '') + '</button>').join('') + '</div>' +
        '<p class="muted small">Swing ' + (sw.sel + 1) + (x.videoT != null ? ', starts at ' + x.videoT + ' s in the video' : '') + '. Practice swings count too; skip any you don\'t want.</p>' : '') +
      (x.keyImgs ? '<div class="keys">' + x.keyImgs.map(k => '<figure><img src="' + k.src + '" alt="' + k.name + ' with detected skeleton"><figcaption>' + k.name + ' ' + k.t.toFixed(2) + ' s</figcaption></figure>').join('') + '</div><p class="muted small">Check the skeleton matches your body, especially the arms at the top. Yellow = low confidence.</p>' : '') +
      metricLines(m, sw.angle, hand) +
      (x.result.phases.ok && sw.angle ? compareTable(m, sw.club, sw.angle) : '') +
      (x.result2 ? repeatTable(x) : '') +
      (n > 1 ? spreadTable() : '') +
      '<p class="muted small">' + n + ' swing' + (n > 1 ? 's' : '') + ' analyzed in ' + sw.secs + ' s. Nothing here measures club face, swing path or contact.</p>' +
      '<label>Notes for this swing<textarea id="sw-notes" rows="2" maxlength="400"></textarea></label>' +
      (x.result.phases.ok && !x.saved ? '<button class="primary" data-act="swsave" data-base="1">Save as baseline (good swing)</button><button data-act="swsave" data-base="0">Save</button>' : '') +
      (x.saved ? '<p class="ok">Swing ' + (sw.sel + 1) + ' saved.</p>' : '') +
      (n > 1 ? '<button data-act="swsaveall">Save all ' + sw.swings.filter(y => y.result.phases.ok && !y.saved).length + ' unsaved</button>' : '') +
      '<button data-act="swdiscard">' + (sw.swings.some(y => y.saved) ? 'Done' : 'Discard') + '</button></section>';
    return h;
  }
  const opt = (v, t, cur) => '<option value="' + v + '"' + (cur === v ? ' selected' : '') + '>' + t + '</option>';
  if (sw.status === 'ready') {
    // Step 2: the video is picked; set what it shows, then analyze. Settings are remembered for the next video.
    return '<section class="card"><h2>Ready to analyze</h2><p class="muted">' + esc(sw.file.name) + ', ' + (sw.file.size / 1e6).toFixed(0) + ' MB</p>' +
      '<label>Club<select data-act="swclub">' + data.settings.bag.map(c => '<option' + (c === sw.club ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></label>' +
      '<label>Camera<select data-act="swanglechoice">' + opt('auto', 'Work it out', sw.angleChoice) + opt('dtl', 'Down-the-line (behind)', sw.angleChoice) + opt('face', 'Face-on (in front)', sw.angleChoice) + '</select></label>' +
      '<label>Video speed<select data-act="swslow">' + opt('auto', 'Work it out', sw.slow || 'auto') + opt('1', 'Normal speed', sw.slow) + opt('2', 'Slow-mo 2×', sw.slow) + opt('4', 'Slow-mo 4×', sw.slow) + opt('8', 'Slow-mo 8×', sw.slow) + '</select></label>' +
      '<label class="check"><input type="checkbox" data-act="swtwice"' + (sw.twice ? ' checked' : '') + '> Run swing 1 twice to check repeatability (slower)</label>' +
      '<button class="primary wide" data-act="swgo">Analyze</button>' +
      '<label class="filebtn soft">Choose a different video<input type="file" accept="video/*" data-act="swfile"></label></section>';
  }
  h += (sw.status === 'error' ? '<div class="banner warn">' + esc(sw.error) + '</div>' : '') +
    '<div class="pickvideo"><div class="icon"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/></svg></div>' +
    '<h2>Choose a swing video</h2><p class="muted">Then pick the club and analyze. The video stays on this phone.</p>' +
    '<input type="file" accept="video/*" data-act="swfile" aria-label="Choose a swing video"></div>' +
    '<details class="card"><summary>How to film</summary><ul class="tips"><li>One video can hold many swings (up to 10 minutes). Each needs a second of standing still before it. Shorter videos are quicker to analyze.</li>' +
    '<li>Lock the camera: no tracking or panning, or your movement and the camera\'s get mixed up.</li>' +
    '<li>Phone on a stand at hip height, level, 3-4 m away. Whole body in frame, club head too.</li>' +
    '<li>Face-on: in front of you, square to your chest. Down-the-line: behind your hands, looking down the target line.</li>' +
    '<li>60 fps or more. Slow motion works if the speed is set or detected correctly.</li>' +
    '<li>Good light and clothes that contrast with the background help the skeleton.</li>' +
    '<li>' + (hand === 'L' ? 'Set to left-handed.' : 'Set to right-handed.') + ' Change in Settings.</li></ul></details>';
  h += swingHistory();
  return h;
}
function swingHistory() {
  const list = data.swings.slice().sort((a, b) => a.date < b.date ? 1 : -1);
  if (!list.length) return '<section class="card"><h2>Saved swings</h2><p class="muted">None yet.</p></section>';
  let h = '<section class="card"><h2>Baselines</h2>';
  const groups = {};
  data.swings.filter(s => s.baseline && s.angle).forEach(s => { groups[s.club + '|' + s.angle] = 1; });
  const keys = Object.keys(groups);
  if (!keys.length) h += '<p class="muted">Mark good swings as baseline to build one per club and camera angle.</p>';
  keys.forEach(g => {
    const [club, angle] = g.split('|'), st = RNS.baselineStats(data.swings, club, angle);
    h += '<h3>' + esc(club) + ', ' + (angle === 'dtl' ? 'down-the-line' : 'face-on') + ' <span class="pill">' + st.n + ' swing' + (st.n > 1 ? 's' : '') + '</span></h3><table><tbody>' +
      Object.keys(st.metrics).map(k => { const x = st.metrics[k]; return '<tr><td>' + esc(RNS.FLAT_LABEL[k]) + '</td><td>' + fmtFlat(k, x.mean) + (x.sd != null ? ' ± ' + fmtFlat(k, x.sd).replace(/^-/, '') : '') + (x.noisy ? ' <span class="pill warnpill">too noisy</span>' : '') + '</td></tr>'; }).join('') +
      '</tbody></table>' + (st.n < 3 ? '<p class="muted small">Save at least 3 baseline swings to see how much they vary.</p>' : '');
  });
  h += '</section><section class="card"><h2>Saved swings</h2>';
  list.slice(0, 30).forEach(s => {
    const f = RNS.flat(s.metrics);
    const bits = Object.keys(f).slice(0, 4).map(k => RNS.FLAT_LABEL[k].replace(/ \(.*\)/, '') + ' ' + fmtFlat(k, f[k]));
    h += '<div class="item"><div><strong>' + esc(s.date) + '</strong> ' + esc(s.club) + ', ' + (s.angle === 'dtl' ? 'down-the-line' : s.angle === 'face' ? 'face-on' : 'angle unknown') + (s.baseline ? ' <span class="pill">baseline</span>' : '') +
      '<br><span class="muted">' + esc(bits.join(', ') || 'No measurements') + (s.notes ? '<br>' + esc(s.notes) : '') + '</span>' +
      (swShow === s.id && s.poses ? '<div class="keys">' + ['address', 'top', 'impact'].map(n => '<figure><img src="' + stickImage(s.poses[n], s.aspect) + '" alt="' + n + ' pose"><figcaption>' + n + '</figcaption></figure>').join('') + '</div>' : '') +
      '</div><div class="btncol"><button data-act="swtoggle" data-id="' + esc(s.id) + '">' + (s.baseline ? 'Unmark' : 'Baseline') + '</button>' +
      (s.poses ? '<button data-act="swshow" data-id="' + esc(s.id) + '">' + (swShow === s.id ? 'Hide' : 'Poses') + '</button>' : '') +
      '<button class="danger" data-act="swdel" data-id="' + esc(s.id) + '">Delete</button></div></div>';
  });
  return h + '</section>';
}
function swingRecord(x, baseline, notes) {
  const ph = x.result.phases, fr = x.frames;
  const pose = i => RNS.packPose(fr[i] && fr[i].lm, sw.W, sw.H);
  return { id: uid(), date: todayStr(), club: sw.club, angle: sw.angle || null, hand: data.settings.hand === 'L' ? 'L' : 'R', baseline: !!baseline,
    notes: notes || '', metrics: JSON.parse(JSON.stringify(x.result.metrics)),
    poses: { address: pose(ph.address), top: pose(ph.top), impact: pose(ph.impact) }, aspect: Math.round(sw.W / sw.H * 1000) / 1000, samples: fr.length, fps: x.fps, slow: x.factor };
}
function saveSwing(baseline) {
  const x = curSwing();
  data.swings.push(swingRecord(x, baseline, (document.getElementById('sw-notes') || {}).value));
  x.saved = true;
  if (save()) notice = 'Swing ' + (sw.sel + 1) + ' saved' + (baseline ? ' as baseline' : '') + '. The video was not kept.';
  if (sw.swings.length === 1) { sw = { status: 'idle', club: sw.club, angleChoice: sw.angleChoice, twice: sw.twice, slow: sw.slow }; }
  else { const next = sw.swings.findIndex(y => y.result.phases.ok && !y.saved); if (next >= 0) sw.sel = next; }
  render();
}
function saveAllSwings() {
  const todo = sw.swings.filter(y => y.result.phases.ok && !y.saved);
  if (!todo.length) return;
  const base = confirm('Save all ' + todo.length + ' as baseline (good swings)?\nOK = baseline, Cancel = save without marking as baseline.');
  todo.forEach(y => { data.swings.push(swingRecord(y, base, '')); y.saved = true; });
  if (save()) notice = todo.length + ' swings saved' + (base ? ' as baseline' : '') + '. The video was not kept.';
  render();
}

function settingsView() {
  const g = data.settings.goals;
  const f = (n, l, v) => '<label>' + l + '<input type="number" name="' + n + '" step="any" value="' + esc(v) + '"></label>';
  return '<section class="card"><h2>Goals</h2><p class="muted">Starter goals for a 20-30 handicap. They drive the practice plan. Change them as you improve.</p><form data-form="goals">' +
    f('putts', 'Putts per 18', g.putts) + f('threePutts', '3-putts per 18', g.threePutts) + f('penalties', 'Penalty strokes per 18', g.penalties) +
    f('firPct', 'Fairways hit %', g.firPct) + f('girPct', 'Greens in regulation %', g.girPct) + f('scramblePct', 'Up-and-down %', g.scramblePct) +
    '<label>Clubs in your bag (comma separated)<textarea name="bag" rows="3">' + esc(data.settings.bag.join(', ')) + '</textarea></label>' +
    '<label>I swing<select name="hand"><option value="R"' + (data.settings.hand !== 'L' ? ' selected' : '') + '>Right-handed</option><option value="L"' + (data.settings.hand === 'L' ? ' selected' : '') + '>Left-handed</option></select></label>' +
    '<button type="submit" class="primary">Save settings</button></form></section>' +
    '<section class="card"><h2>Backup</h2><p class="muted">Your data stays on this device. Export a backup often, especially before clearing Safari data or changing phones.</p>' +
    '<button data-act="exportjson" class="primary">Export backup (JSON)</button> <button data-act="exportcsv">Export CSV files</button>' +
    '<label class="file">Restore from backup (replaces current data)<input type="file" accept="application/json,.json" data-act="import"></label>' +
    '<p class="muted">Last backup: ' + esc(data.lastBackup || 'never') + '</p></section>' +
    '<section class="card"><h2>Danger zone</h2><button class="danger" data-act="wipe">Erase everything</button></section>';
}

const TITLES = { home: 'Plan', practice: 'Practice', clubs: 'Clubs', swing: 'Swing', rounds: 'Rounds', settings: 'Settings', import: 'Range session' };
const MENU = ['home', 'practice', 'clubs', 'swing', 'rounds'];
const ICONS = {
  home: '<path d="M6 21V4l12 4-12 4"/>',
  practice: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>',
  clubs: '<path d="M4 20h16M7 20V10M12 20V5M17 20v-7"/>',
  swing: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/>',
  rounds: '<path d="M6 3h9l3 3v15H6z"/><path d="M9 11h6M9 15h6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/>'
};
let formOpen = null; // which add/log form is open: 'round', 'session', 'shot' or null
// Builds the header and menu. Removes the old tab bar too, in case a stale cached index.html still has it.
function buildShell() {
  document.querySelectorAll('body > header, body > nav, #scrim').forEach(n => n.remove());
  const item = k => '<button data-view="' + k + '"><svg viewBox="0 0 24 24" aria-hidden="true">' + ICONS[k] + '</svg><span>' + TITLES[k] + '</span><span class="meta" data-meta="' + k + '"></span></button>';
  document.body.insertAdjacentHTML('afterbegin', '<header class="top"><button id="menu-btn" class="burger" aria-label="Open menu" aria-expanded="false" aria-controls="menu"><i></i><span class="dot" hidden></span></button><h1 id="title">Plan</h1></header>');
  document.body.insertAdjacentHTML('beforeend', '<div id="scrim"></div><nav id="menu" aria-label="Sections"><p class="brand">Range Notes</p>' +
    MENU.map(item).join('') + '<hr>' + item('settings') + '<div id="menu-backup"></div></nav>');
  document.getElementById('menu').inert = true;
}
function setMenu(open) {
  const m = document.getElementById('menu'), b = document.getElementById('menu-btn');
  if (!m) return;
  document.body.classList.toggle('menu-open', open);
  m.inert = !open; b.setAttribute('aria-expanded', String(open)); b.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  if (open) { const on = m.querySelector('button.on') || m.querySelector('button'); if (on) on.focus(); }
}
function updateShell() {
  const t = document.getElementById('title'); if (!t) return;
  t.textContent = TITLES[view] || 'Plan'; document.title = (TITLES[view] || 'Plan') + ' · Range Notes';
  const cur = view === 'import' ? 'practice' : view;
  document.querySelectorAll('#menu button[data-view]').forEach(b => { const on = b.dataset.view === cur; b.classList.toggle('on', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  const wk = new Date(); wk.setDate(wk.getDate() - 7); const wks = todayStr(wk);
  const nWeek = data.sessions.filter(x => x.date > wks).length + data.imports.filter(x => x.date > wks).length;
  const lastRound = data.rounds.slice().sort(byDateDesc)[0];
  const meta = { practice: nWeek ? nWeek + ' this week' : '', rounds: lastRound ? lastRound.score + ' last' : '', swing: data.swings.length ? data.swings.length + ' saved' : '' };
  document.querySelectorAll('#menu [data-meta]').forEach(el => { el.textContent = meta[el.dataset.meta] || ''; });
  document.getElementById('menu-backup').innerHTML = backupBox();
  document.querySelector('#menu-btn .dot').hidden = !backupInfo().due;
}
function render() {
  const views = { home: homeView, rounds: roundsView, practice: practiceView, clubs: clubsView, settings: settingsView, import: importView, swing: swingView };
  $app.innerHTML = (notice ? '<div class="banner warn">' + esc(notice) + '</div>' : '') + (views[view] || homeView)();
  updateShell();
  notice = '';
  window.scrollTo(0, 0);
  const fi = document.querySelector('form[data-form=import]'); if (fi && imp) markMissing(fi);
  if (!isField(document.activeElement)) document.body.classList.remove('typing');
}

/* ---------- actions ---------- */
function download(name, text, type) {
  const blob = new Blob([text], { type: type || 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  // iOS may still be showing its preview sheet, so keep the URL alive for a while.
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
// On iPhone, a home-screen app can't reliably download files (and only the first of several
// downloads goes through). The share sheet works and offers "Save to Files", AirDrop, Mail.
// Must be called straight from a tap, with no await before it. Resolves true if saved/shared.
function saveFiles(items) {
  let files = null;
  try { files = items.map(it => new File([it.text], it.name, { type: it.type })); } catch (e) {}
  if (files && navigator.canShare && navigator.share && navigator.canShare({ files })) {
    return navigator.share({ files, title: 'Range Notes export' }).then(() => true, err => {
      if (err && err.name === 'AbortError') return false;
      items.forEach(it => download(it.name, it.text, it.type)); return true;
    });
  }
  items.forEach((it, i) => setTimeout(() => download(it.name, it.text, it.type), i * 400));
  return Promise.resolve(true);
}
function fieldVal(form, n) { return form.elements[n] ? form.elements[n].value : ''; }
function showErr(id, msg) { const e = document.getElementById(id); if (e) e.textContent = msg; }

function submitRound(form) {
  const v = n => num(fieldVal(form, n));
  const r = { id: uid(), date: fieldVal(form, 'date'), course: fieldVal(form, 'course').trim(), holes: v('holes') === 9 ? 9 : 18,
    score: v('score'), par: v('par'), putts: v('putts'), threePutts: v('threePutts'), penalties: v('penalties'),
    fwHit: v('fwHit'), fwTotal: v('fwTotal'), gir: v('gir'), udMade: v('udMade'), udAtt: v('udAtt'), notes: fieldVal(form, 'notes').trim() };
  let err = '';
  if (!isDay(r.date)) err = 'Pick a date.';
  else if (r.score < r.holes || r.score > r.holes * 12) err = 'Score looks off for ' + r.holes + ' holes.';
  else if (r.putts < 0 || r.putts > r.holes * 5) err = 'Putts look off.';
  else if (r.threePutts > r.holes || r.threePutts * 3 > r.putts + 0) err = '3-putts do not fit the putt total.';
  else if (r.fwTotal > r.holes || r.fwHit > r.fwTotal) err = 'Fairways hit cannot exceed fairways possible, and possible cannot exceed holes.';
  else if (r.gir > r.holes) err = 'Greens in regulation cannot exceed holes.';
  else if (r.udMade > r.udAtt) err = 'Up-and-downs made cannot exceed tries.';
  if (err) return showErr('err-round', err);
  data.rounds.push(r); if (save()) { notice = 'Round saved.'; }
  formOpen = null; view = 'home'; render();
}
function submitSession(form) {
  const cat = fieldVal(form, 'cat'), drillId = fieldVal(form, 'drillId'), d = drillId ? drillById(drillId) : null;
  const minutes = num(fieldVal(form, 'minutes')), madeRaw = fieldVal(form, 'made');
  let made = 0, attempts = 0, err = '';
  // iOS lets you clear a date field; a session with no date would vanish on next load.
  if (!isDay(fieldVal(form, 'date'))) err = 'Pick a date.';
  else if (d) {
    if (madeRaw === '') err = 'Enter the result for this drill, or choose "None".';
    made = num(madeRaw); attempts = d.attempts;
    if (made < 0 || made > attempts) err = 'Result must be between 0 and ' + attempts + '.';
  }
  if (!err && (minutes < 1 || minutes > 600)) err = 'Minutes look off.';
  if (err) return showErr('err-session', err);
  data.sessions.push({ id: uid(), date: fieldVal(form, 'date'), cat, minutes, drillId: d ? d.id : '', made, attempts, notes: fieldVal(form, 'notes').trim() });
  if (save()) notice = 'Session saved.';
  prefill = {}; formOpen = null; view = 'practice'; render();
}
function submitShot(form) {
  const club = fieldVal(form, 'club'), dist = num(fieldVal(form, 'dist'));
  if (!(dist >= 1 && dist <= 450)) return showErr('err-shot', 'Enter a distance between 1 and 450.');
  data.shots.push({ id: uid(), date: todayStr(), club, dist });
  if (save()) notice = club + ': ' + dist + ' yds added.';
  render();
}
function submitGoals(form) {
  const g = data.settings.goals;
  ['putts', 'threePutts', 'penalties', 'firPct', 'girPct', 'scramblePct'].forEach(k => { const v = num(fieldVal(form, k), NaN); if (Number.isFinite(v) && v >= 0) g[k] = v; });
  const bag = fieldVal(form, 'bag').split(',').map(s => s.trim()).filter(Boolean).slice(0, 30);
  if (bag.length) data.settings.bag = bag;
  data.settings.hand = fieldVal(form, 'hand') === 'L' ? 'L' : 'R';
  if (save()) notice = 'Settings saved.';
  render();
}

document.addEventListener('submit', e => {
  const f = e.target.closest('form[data-form]'); if (!f) return;
  e.preventDefault();
  ({ round: submitRound, session: submitSession, shot: submitShot, goals: submitGoals, import: submitImport }[f.dataset.form] || (() => {}))(f);
});

// Tap a skeleton image to see it full screen; tap anywhere (or Escape) to close.
function closeZoom() { const z = document.getElementById('zoom'); if (z) z.remove(); }
function openZoom(img) {
  closeZoom();
  const z = document.createElement('div'); z.id = 'zoom'; z.setAttribute('role', 'dialog'); z.setAttribute('aria-label', img.alt || 'Image');
  const big = document.createElement('img'); big.src = img.src; big.alt = img.alt;
  const cap = img.closest('figure') && img.closest('figure').querySelector('figcaption');
  z.appendChild(big);
  if (cap) { const p = document.createElement('p'); p.textContent = cap.textContent + ' · tap to close'; z.appendChild(p); }
  document.body.appendChild(z);
}
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; closeZoom(); if (document.body.classList.contains('menu-open')) { setMenu(false); const b = document.getElementById('menu-btn'); if (b) b.focus(); } });
document.addEventListener('click', e => {
  if (e.target.closest('#zoom')) { closeZoom(); return; }
  const zimg = e.target.closest('.keys img');
  if (zimg) { openZoom(zimg); return; }
  if (e.target.closest('#menu-btn')) { setMenu(!document.body.classList.contains('menu-open')); return; }
  if (e.target.id === 'scrim') { setMenu(false); return; }
  const nav = e.target.closest('#menu button[data-view]');
  if (nav) {
    if (view === 'import' && imp && imp.status === 'review' && !confirm('Leave without saving this range session?')) return;
    if (view === 'swing' && sw && sw.status === 'result' && nav.dataset.view !== 'swing' && !sw.swings.every(y => y.saved || !y.result.phases.ok) && !confirm('Leave without saving these results?')) return;
    if (sw && sw.status === 'result' && nav.dataset.view !== 'swing') sw = null;
    setMenu(false); view = nav.dataset.view; prefill = {}; imp = null; formOpen = null; render(); return;
  }
  const b = e.target.closest('[data-act]'); if (!b || b.tagName === 'SELECT' || b.tagName === 'INPUT') return;
  const act = b.dataset.act;
  if (b.closest('#menu')) setMenu(false);
  if (act === 'goto') { view = b.dataset.view; render(); }
  else if (act === 'logdrill') { prefill = { session: { drillId: b.dataset.drill } }; formOpen = 'session'; view = 'practice'; render(); }
  else if (act === 'openform') { formOpen = b.dataset.which; render(); const f = document.querySelector('main form input:not([type=date]), main form select'); if (f && formOpen !== 'session') f.focus(); }
  else if (act === 'closeform') { formOpen = null; prefill = {}; render(); }
  else if (act === 'delround') { if (confirm('Delete this round?')) { data.rounds = data.rounds.filter(r => r.id !== b.dataset.id); save(); render(); } }
  else if (act === 'delsession') { if (confirm('Delete this session?')) { data.sessions = data.sessions.filter(r => r.id !== b.dataset.id); save(); render(); } }
  else if (act === 'manualimport') { imp = { status: 'review', screens: [], date: todayStr(), shotsTotal: null, minutes: '', notes: '', rows: [] }; addBlankRows(); view = 'import'; render(); }
  else if (act === 'improw-add' || act === 'improw-del') {
    const f = b.closest('form'); readImportForm(f);
    if (act === 'improw-add') imp.rows.push({ club: '', shots: null, carry: null, total: null }); else imp.rows.splice(+b.dataset.i, 1);
    const y = window.scrollY; render(); window.scrollTo(0, y);
  }
  else if (act === 'impcancel') { if (confirm('Discard this range session?')) { imp = null; view = 'practice'; render(); } }
  else if (act === 'delimport') { if (confirm('Delete this range session?')) { data.imports = data.imports.filter(r => r.id !== b.dataset.id); save(); render(); } }
  else if (act === 'swgo') { if (sw && sw.file) startSwing(sw.file); }
  else if (act === 'swsave') saveSwing(b.dataset.base === '1');
  else if (act === 'swsaveall') saveAllSwings();
  else if (act === 'swsel') { sw.sel = +b.dataset.i; const y = window.scrollY; render(); window.scrollTo(0, y); }
  else if (act === 'swdiscard') { if (sw.swings.some(y => y.saved) || confirm('Discard ' + (sw.swings.length > 1 ? 'these swings' : 'this swing') + '?')) { sw = { status: 'idle', club: sw.club, angleChoice: sw.angleChoice, twice: sw.twice, slow: sw.slow }; render(); } }
  else if (act === 'swtoggle') { const s = data.swings.find(x => x.id === b.dataset.id); if (s) { s.baseline = !s.baseline; save(); render(); } }
  else if (act === 'swshow') { swShow = swShow === b.dataset.id ? null : b.dataset.id; const y = window.scrollY; render(); window.scrollTo(0, y); }
  else if (act === 'swdel') { if (confirm('Delete this swing?')) { data.swings = data.swings.filter(x => x.id !== b.dataset.id); save(); render(); } }
  else if (act === 'delshot') { data.shots = data.shots.filter(r => r.id !== b.dataset.id); save(); render(); }
  else if (act === 'exportjson') {
    const day = todayStr();
    const text = JSON.stringify(Object.assign({}, data, { lastBackup: day }), null, 2);
    saveFiles([{ name: 'range-notes-backup-' + day + '.json', text, type: 'application/json' }]).then(ok => {
      if (!ok) return;
      data.lastBackup = day; if (save()) notice = 'Backup exported. Keep it somewhere other than this phone, e.g. iCloud Drive.';
      render();
    });
  }
  else if (act === 'exportcsv') {
    saveFiles([
      { name: 'rounds.csv', text: toCSV(data.rounds, ['date', 'course', 'holes', 'score', 'par', 'putts', 'threePutts', 'penalties', 'fwHit', 'fwTotal', 'gir', 'udMade', 'udAtt', 'notes']), type: 'text/csv' },
      { name: 'practice.csv', text: toCSV(data.sessions, ['date', 'cat', 'minutes', 'drillId', 'made', 'attempts', 'notes']), type: 'text/csv' },
      { name: 'distances.csv', text: toCSV(data.shots, ['date', 'club', 'dist']), type: 'text/csv' },
      { name: 'swings.csv', text: toCSV(data.swings.map(s => Object.assign({ date: s.date, club: s.club, angle: s.angle, baseline: s.baseline ? 'yes' : '', notes: s.notes }, RNS.flat(s.metrics))), ['date', 'club', 'angle', 'baseline', 'tempoRatio', 'backswing', 'downswing', 'headSide', 'headVert', 'hipSway', 'spineChange', 'leadArm', 'notes']), type: 'text/csv' },
      { name: 'range-sessions.csv', text: toCSV([].concat.apply([], data.imports.map(i => i.clubs.map(c => ({ date: i.date, club: c.club, shots: c.shots, carry: c.carry, total: c.total, minutes: i.minutes, notes: i.notes })))), ['date', 'club', 'shots', 'carry', 'total', 'minutes', 'notes']), type: 'text/csv' }
    ]);
  }
  else if (act === 'wipe') { if (confirm('Erase all rounds, practice and distances on this device? Export a backup first.') && confirm('This cannot be undone. Erase everything?')) { data = defaults(); save(); view = 'home'; render(); } }
});

document.addEventListener('change', e => {
  const t = e.target;
  // Update in place: a full re-render would wipe half-typed form fields and jump to the top.
  if (t.dataset && t.dataset.act === 'metric') { roundMetric = t.value; const c = document.getElementById('round-chart'); if (c) c.innerHTML = roundChart(); }
  else if (t.dataset && t.dataset.act === 'catchange') {
    const sel = t.form.elements.drillId; if (sel) sel.innerHTML = drillOptions(t.value, null);
  }
  else if (t.dataset && /^sw(club|anglechoice|twice|slow)$/.test(t.dataset.act || '')) {
    const a = t.dataset.act;
    if (a === 'swclub') sw.club = t.value; else if (a === 'swanglechoice') sw.angleChoice = t.value; else if (a === 'swtwice') sw.twice = t.checked; else sw.slow = t.value;
  }
  else if (t.dataset && t.dataset.act === 'swfile' && t.files && t.files[0]) { sw.file = t.files[0]; t.value = ''; sw.status = 'ready'; sw.error = null; render(); }
  else if (t.dataset && t.dataset.act === 'swangle') { sw.angle = t.value || null; swAnalyze(); const y = window.scrollY; render(); window.scrollTo(0, y); }
  else if (t.dataset && t.dataset.act === 'rangeclub') { rangeClub = t.value; const c = document.getElementById('range-chart'); if (c) c.innerHTML = rangeChart(); }
  else if (t.dataset && t.dataset.act === 'shots' && t.files && t.files.length) { const files = Array.from(t.files); t.value = ''; startImport(files); }
  else if (t.dataset && t.dataset.act === 'impmode') {
    const f = document.querySelector('form[data-form=import]'); if (f) readImportForm(f);
    imp.screens[+t.dataset.i].mode = t.value; imp.screens[+t.dataset.i].modeAuto = true;
    const keep = { date: imp.date, minutes: imp.minutes, notes: imp.notes }; remerge(); Object.assign(imp, keep); render();
  }
  else if (t.form && t.form.dataset.form === 'import') { readImportForm(t.form); refreshChecks(t.form); }
  else if (t.dataset && t.dataset.act === 'import' && t.files && t.files[0]) {
    const file = t.files[0], rd = new FileReader();
    t.value = ''; // so picking the same file again still fires "change"
    rd.onload = () => {
      try {
        const parsed = JSON.parse(rd.result);
        if (!parsed || typeof parsed !== 'object' || !('rounds' in parsed || 'sessions' in parsed || 'shots' in parsed)) throw new Error('shape');
        if (confirm('Replace everything on this device with this backup?')) { data = sanitize(parsed); save(); notice = 'Backup restored.'; view = 'home'; render(); }
      } catch (err) { notice = 'That file is not a valid backup.'; render(); }
    };
    rd.readAsText(file);
  }
});

// Live re-check while typing in the review table, without re-rendering (keeps focus).
document.addEventListener('input', e => {
  const f = e.target.form;
  if (f && f.dataset.form === 'import' && imp) { readImportForm(f); refreshChecks(f); }
});
// Marks the page while a field has focus (kept for styling hooks).
const isField = el => el && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && el.type !== 'file';
document.addEventListener('focusin', e => { if (isField(e.target)) document.body.classList.add('typing'); });
document.addEventListener('focusout', () => setTimeout(() => { if (!isField(document.activeElement)) document.body.classList.remove('typing'); }, 50));

/* ---------- boot ---------- */
function boot() { load(); buildShell(); render(); }
// A thin line under the header once the page scrolls, so content doesn't look like it slides under a smudge.
window.addEventListener('scroll', () => { const h = document.querySelector('header.top'); if (h) h.classList.toggle('scrolled', window.scrollY > 4); }, { passive: true });
// index.html loads these first; fetch any that a stale cached index.html left out.
const missing = [['import.js', 'RNImport'], ['swing.js', 'RNSwing']].filter(m => !root[m[1]]);
Promise.all(missing.map(m => new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = m[0]; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); })))
  .then(() => { RNI = root.RNImport; RNS = root.RNSwing; boot(); })
  .catch(() => { $app.innerHTML = '<div class="banner warn">Part of the app did not load. Check your connection and reopen the app.</div>'; });
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});

})(typeof window !== 'undefined' ? window : globalThis);
