const assert = require('assert');
const RN = require('../app.js');

const round = (o) => Object.assign({ id: 'x', date: '2026-11-01', course: 'T', holes: 18, score: 100, par: 72, putts: 38, threePutts: 3, penalties: 3,
  fwHit: 6, fwTotal: 14, gir: 3, udMade: 3, udAtt: 12, notes: '' }, o);

// summarize: normalises 9-hole rounds to 18
let s = RN.summarize([round({}), round({ holes: 9, score: 50, putts: 19, threePutts: 1, penalties: 1, fwHit: 3, fwTotal: 7, gir: 2, udMade: 1, udAtt: 5 })]);
assert.strictEqual(s.n, 2);
assert.ok(Math.abs(s.score18 - 100) < 1e-9, 'score18');
assert.ok(Math.abs(s.putts18 - (38 + 19) * 18 / 27) < 1e-9, 'putts18');
assert.ok(Math.abs(s.firPct - 100 * 9 / 21) < 1e-9, 'fir');
assert.ok(Math.abs(s.girPct - 100 * 5 / 27) < 1e-9, 'gir');
assert.ok(Math.abs(s.scramblePct - 100 * 4 / 17) < 1e-9, 'scramble');
assert.strictEqual(RN.summarize([]), null);

// fairways with zero possible -> null, scramble with zero attempts -> null
s = RN.summarize([round({ fwTotal: 0, fwHit: 0, udAtt: 0, udMade: 0 })]);
assert.strictEqual(s.firPct, null); assert.strictEqual(s.scramblePct, null);

// median / mean
assert.strictEqual(RN.median([3, 1, 2]), 2); assert.strictEqual(RN.median([1, 2, 3, 4]), 2.5); assert.strictEqual(RN.median([]), null);

// planner with no data: starter split, putting and chipping first
let data = RN.defaults();
let plan = RN.buildPlan(data, new Date(2026, 10, 27), 45);
assert.strictEqual(plan.usedRounds, false);
assert.deepStrictEqual(plan.picks.map(p => p.cat).sort(), ['chipping', 'putting']);
assert.strictEqual(plan.picks[0].minutes + plan.picks[1].minutes, 45);
assert.ok(plan.picks.every(p => p.drills.length >= 1));

// planner with a putting-heavy problem and a driving-heavy problem
data.rounds = [round({ putts: 44, threePutts: 7, penalties: 1, fwHit: 9, fwTotal: 14, gir: 6, udMade: 6, udAtt: 12 })];
plan = RN.buildPlan(data, new Date(2026, 10, 27), 45);
assert.strictEqual(plan.picks[0].cat, 'putting', 'putting should lead when putting is bad');
data.rounds = [round({ putts: 32, threePutts: 0, penalties: 9, fwHit: 2, fwTotal: 14, gir: 8, udMade: 8, udAtt: 10 })];
plan = RN.buildPlan(data, new Date(2026, 10, 27), 45);
assert.strictEqual(plan.picks[0].cat, 'driving', 'driving should lead when penalties and fairways are bad');
assert.ok(plan.picks[0].why.some(w => /Penalties/.test(w)));
// Only goals that are missed are listed as reasons: GIR 8/18 = 44% beats the 15% goal, so it must not appear.
assert.ok(!plan.rows.some(r => r.why.some(w => /Greens in regulation/.test(w))), 'a goal that is met is not a reason');
// An area picked for lack of practice says so.
assert.ok(plan.rows.find(r => r.cat === 'wedges').why.some(w => /No wedges practice in the last 2 weeks/.test(w)));

// neglect: lots of recent putting practice pushes putting down
data.rounds = [round({ putts: 40, threePutts: 3 })];
data.sessions = [{ id: 'a', date: '2026-11-26', cat: 'putting', minutes: 300, drillId: '', made: 0, attempts: 0, notes: '' }];
plan = RN.buildPlan(data, new Date(2026, 10, 27), 45);
assert.notStrictEqual(plan.picks[0].cat, 'putting');

// drill rotation: least recently done first
data.sessions = [{ id: 'b', date: '2026-11-20', cat: 'putting', minutes: 10, drillId: 'p3', made: 8, attempts: 10, notes: '' }];
assert.strictEqual(RN.pickDrills('putting', data.sessions, 4)[3].id, 'p3');

// drill history and summary
const sess = [1, 2, 3, 4, 5].map((i) => ({ id: 'd' + i, date: '2026-11-0' + i, cat: 'putting', minutes: 10, drillId: 'p3', made: i + 2, attempts: 10, notes: '' }));
const hist = RN.drillHistory(sess, 'p3');
const sm = RN.drillSummary(hist);
assert.strictEqual(sm.n, 5); assert.strictEqual(sm.best, 70); assert.strictEqual(sm.last, 70);
assert.ok(sm.change > 0);
assert.strictEqual(RN.drillSummary([]), null);

// club stats use the last 10 entries
const shots = [];
for (let i = 1; i <= 12; i++) shots.push({ id: 's' + i, date: '2026-11-01', club: '7 Iron', dist: 100 + i });
const cs = RN.clubStats(shots, '7 Iron');
assert.strictEqual(cs.n, 12); assert.strictEqual(cs.min, 103); assert.strictEqual(cs.max, 112); assert.strictEqual(cs.avg, 107.5);
assert.strictEqual(RN.clubStats(shots, 'PW').n, 0);

// CSV: quoting and formula-injection guard
const csv = RN.toCSV([{ a: 'x,y', b: '=SUM(A1)', c: 5, d: 'he said "hi"' }], ['a', 'b', 'c', 'd']);
assert.strictEqual(csv.split('\n')[1], '"x,y",\'=SUM(A1),5,"he said ""hi"""');

// sanitize: bad input falls back to defaults, junk rows are dropped
assert.deepStrictEqual(RN.sanitize(null).rounds, []);
const bad = RN.sanitize({ rounds: [{ date: '2026-01-01', holes: 18, score: 90, putts: 36 }, { nonsense: 1 }], sessions: [{ date: '2026-01-01', cat: 'hax', minutes: 5 }], shots: [{ club: 'PW', dist: -4 }] });
assert.strictEqual(bad.rounds.length, 1); assert.strictEqual(bad.sessions.length, 0); assert.strictEqual(bad.shots.length, 0);

// escaping and chart
assert.strictEqual(RN.esc('<b>"&\''), '&lt;b&gt;&quot;&amp;&#39;');
assert.ok(RN.lineSvg([{ x: 'a', y: 1 }]).includes('at least two'));
assert.ok(RN.lineSvg([{ x: 'a', y: 1 }, { x: 'b', y: 1 }]).includes('<polyline'));

// sanitize: prototype names are not categories; made is clamped to attempts
const proto = RN.sanitize({ sessions: [{ date: '2026-01-01', cat: 'constructor', minutes: 5 }, { date: '2026-01-02', cat: 'putting', minutes: 5, drillId: 'p3', made: 14, attempts: 10 }] });
assert.strictEqual(proto.sessions.length, 1);
assert.strictEqual(proto.sessions[0].made, 10);
assert.strictEqual(RN.minutesByCat([{ date: '2026-11-26', cat: 'toString', minutes: 5 }], 14, new Date(2026, 10, 27)).toString, Object.prototype.toString);

// sanitize keeps sections it doesn't know (data from a newer version) and round-trips an old backup unchanged
const future = RN.sanitize({ rounds: [], futureSection: [{ id: 'w1', club: '7 Iron' }] });
assert.deepStrictEqual(future.futureSection, [{ id: 'w1', club: '7 Iron' }]);
const oldBackup = { v: 1, settings: { bag: ['Driver', 'PW'], goals: { putts: 36, threePutts: 2, penalties: 2, firPct: 50, girPct: 20, scramblePct: 25 } },
  rounds: [round({ id: 'r1' })], sessions: [{ id: 's1', date: '2026-11-02', cat: 'chipping', minutes: 20, drillId: 'c6', made: 4, attempts: 10, notes: 'made-up' }],
  shots: [{ id: 'h1', date: '2026-11-03', club: 'PW', dist: 95 }], lastBackup: '2026-11-03' };
assert.deepStrictEqual(RN.sanitize(JSON.parse(JSON.stringify(oldBackup))), Object.assign({}, oldBackup, { imports: [], swings: [], settings: Object.assign({}, oldBackup.settings, { hand: 'R' }) }));

// dates
assert.ok(RN.isDay('2026-11-29')); assert.ok(!RN.isDay('')); assert.ok(!RN.isDay('11/29/2026'));

// service worker caches files that exist and its cache name is versioned
const fs = require('fs'), path = require('path');
const sw = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
const files = JSON.parse(sw.match(/const FILES = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
files.filter(f => f !== './').forEach(f => assert.ok(fs.existsSync(path.join(__dirname, '..', f)), 'sw.js lists missing file ' + f));
assert.ok(/const CACHE = 'range-notes-v\d+'/.test(sw));

console.log('logic tests passed');
