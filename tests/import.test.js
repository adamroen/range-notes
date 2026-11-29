// Screenshot import logic. All numbers here are made up.
const assert = require('assert');
const I = require('../import.js');
const RN = require('../app.js');

// club names, including OCR slips
assert.strictEqual(I.normalizeClub('Driver'), 'Driver');
assert.strictEqual(I.normalizeClub('5-wood'), '5 Wood');
assert.strictEqual(I.normalizeClub('S-wood'), '5 Wood');
assert.strictEqual(I.normalizeClub('4-hybrid'), '4 Hybrid');
assert.strictEqual(I.normalizeClub('7-lron'), '7 Iron');
assert.strictEqual(I.normalizeClub('7 Iron'), '7 Iron');
assert.strictEqual(I.normalizeClub('Pitching wedge'), 'PW');
assert.strictEqual(I.normalizeClub('Lob wedge'), 'LW');
assert.strictEqual(I.normalizeClub('PW'), 'PW');
assert.strictEqual(I.normalizeClub('L150 L100 L50'), null);
assert.strictEqual(I.matchBag('5 Wood', ['Driver', '5 Wood']), '5 Wood');
assert.strictEqual(I.matchBag('PW', ['Pitching Wedge']), 'Pitching Wedge');
assert.ok(I.clubRank('Driver') > I.clubRank('3 Wood') && I.clubRank('5 Wood') > I.clubRank('4 Hybrid') && I.clubRank('4 Hybrid') > I.clubRank('5 Iron') && I.clubRank('9 Iron') > I.clubRank('PW') && I.clubRank('PW') > I.clubRank('LW'));

assert.strictEqual(I.parseDate('Oct 3, 2026'), '2026-10-03');
assert.strictEqual(I.parseDate('Game details'), null);

// One made-up screenshot as OCR lines: header, chart noise, rows
const top = I.parseScreen(['11:02', 'Game details', 'Oct 3, 2026', 'Total distance', 'L150 L100 L50 0 R50 R100 R150', 'Flat Carry Total Distance',
  '(6) SHOTS (40) AVG', 'Driver 8 201 yd', '3-wood 5 185 yd', '4-hybrid 7 170 yd', '5-iron 6 16O yd', 'Profile My stats Play']);
assert.strictEqual(top.date, '2026-10-03');
assert.strictEqual(top.shotsTotal, 40);
assert.deepStrictEqual(top.rows.map(r => [r.club, r.shots, r.avg]), [['Driver', 8, 201], ['3 Wood', 5, 185], ['4 Hybrid', 7, 170], ['5 Iron', 6, 160]]);

// Second screenshot, scrolled: overlaps on 4-hybrid and 5-iron, no header
const bottom = I.parseScreen(['Oct 3, 2026', 'Flat Carry Total Distance', '4-hybrid 7 170 yd', '5-iron 6 160 yd', '8-iron 9 132 yd', 'Pitching wedge 5 101 yd']);
// Same two screens in Total Distance mode
const topT = I.parseScreen(['Oct 3, 2026', '(6) SHOTS (40) AVG', 'Driver 8 223 yd', '3-wood 5 204 yd', '4-hybrid 7 181 yd', '5-iron 6 168 yd']);
const botT = I.parseScreen(['5-iron 6 168 yd', '8-iron 9 139 yd', 'Pitching wedge 5 106 yd']);
const m = I.mergeScreens([Object.assign({ mode: 'carry' }, top), Object.assign({ mode: 'carry' }, bottom), Object.assign({ mode: 'total' }, topT), Object.assign({ mode: 'total' }, botT)]);
assert.strictEqual(m.date, '2026-10-03');
assert.strictEqual(m.shotsTotal, 40);
assert.deepStrictEqual(m.clubs.map(c => [c.club, c.shots, c.carry, c.total]),
  [['Driver', 8, 201, 223], ['3 Wood', 5, 185, 204], ['4 Hybrid', 7, 170, 181], ['5 Iron', 6, 160, 168], ['8 Iron', 9, 132, 139], ['PW', 5, 101, 106]]);
assert.deepStrictEqual(m.issues, []);
let checks = I.checkSession(m);
assert.ok(!checks.some(c => c.level === 'warn'), JSON.stringify(checks));

// shot total mismatch, carry > total, small sample, odd gapping
const bad = { date: '2026-10-03', shotsTotal: 40, clubs: [{ club: 'Driver', shots: 3, carry: 230, total: 220 }, { club: '7 Iron', shots: 9, carry: 150, total: 160 }, { club: '6 Iron', shots: 9, carry: 145, total: 155 }] };
checks = I.checkSession(bad).map(c => c.msg).join('\n');
assert.ok(/add up to 21/.test(checks));
assert.ok(/carry \(230\) is longer than total/.test(checks));
assert.ok(/only 3 shots/.test(checks));
assert.ok(/7 Iron at 150 yds is longer than 6 Iron \(145\)/.test(checks));

// conflicting overlap is flagged
const c2 = I.mergeScreens([{ mode: 'carry', rows: [{ club: '7 Iron', shots: 6, avg: 150 }] }, { mode: 'carry', rows: [{ club: '7 Iron', shots: 6, avg: 156 }] }]);
assert.ok(c2.clubs[0].conflict && /disagree on carry/.test(c2.issues[0]));

// duplicates
const saved = [{ id: 'a', date: '2026-10-03', shotsTotal: 40, clubs: m.clubs.map(c => ({ club: c.club, shots: c.shots, carry: c.carry, total: c.total })) }];
assert.strictEqual(I.findDuplicate(saved, m).level, 'exact');
assert.strictEqual(I.findDuplicate(saved, Object.assign({}, m, { date: '2026-10-02' })).level, 'exact', 'same shots pattern on next day still flagged');
assert.strictEqual(I.findDuplicate(saved, { date: '2026-10-03', clubs: [{ club: 'PW', shots: 30 }] }).level, 'sameday');
assert.strictEqual(I.findDuplicate(saved, { date: '2026-10-09', clubs: [{ club: 'PW', shots: 30 }] }), null);

// trends: shot-weighted, matched across spellings
const imps = [
  { date: '2026-10-01', clubs: [{ club: '7 Iron', shots: 4, carry: 140, total: null }] },
  { date: '2026-10-08', clubs: [{ club: '7-iron', shots: 12, carry: 148, total: 155 }] }];
const t = I.clubTrend(imps, '7 Iron', 'carry');
assert.strictEqual(t.sessions, 2); assert.strictEqual(t.shots, 16); assert.strictEqual(t.recentAvg, (140 * 4 + 148 * 12) / 16);
assert.strictEqual(I.clubTrend(imps, '7 Iron', 'total').sessions, 1);
assert.strictEqual(I.clubTrend(imps, 'PW', 'carry'), null);

// minutes split into practice areas by shots; zero minutes adds nothing
const mins = RN.minutesByCat([], 14, new Date(2026, 9, 10), [{ date: '2026-10-08', minutes: 60, clubs: [{ club: 'Driver', shots: 10 }, { club: '7 Iron', shots: 20 }, { club: 'SW', shots: 30 }] }, { date: '2026-10-08', minutes: 0, clubs: [{ club: 'Driver', shots: 50 }] }]);
assert.deepStrictEqual([mins.driving, mins.irons, mins.wedges], [10, 20, 30]);

// imports are kept out of single-shot stats
const data = RN.sanitize({ shots: [{ club: '7 Iron', dist: 150 }], imports: imps.concat([{ date: 'x' }, { nope: 1 }]) });
assert.strictEqual(data.imports.length, 2);
assert.strictEqual(RN.clubStats(data.shots, '7 Iron').n, 1);

// OCR slips seen or likely on real screenshots
const slips = I.parseScreen(['3-nybrid 7 2l9 ya', '3-hybrid T 2I9', '6-lron 9 146yd >', 'S-wood 7 189 yd »', '3-hybrid 7']);
assert.deepStrictEqual(slips.rows.map(r => [r.club, r.shots, r.avg]), [['3 Hybrid', 7, 219], ['3 Hybrid', 7, 219], ['6 Iron', 9, 146], ['5 Wood', 7, 189]]);
assert.deepStrictEqual(slips.skipped, ['3-hybrid 7']);
assert.ok(I.parseScreen(['L150 L100 L50 0 R50 R100 R150', '11:35 wil 59', 'Total distance']).rows.length === 0);

// a cell OCR missed is called out
const miss = I.checkSession({ date: '2026-10-03', shotsTotal: 13, clubs: [{ club: 'Driver', shots: 6, carry: 200, total: 220 }, { club: '3 Hybrid', shots: 7, carry: 180, total: null }] }).map(c => c.msg).join('\n');
assert.ok(/3 Hybrid: no total distance was read/.test(miss));

console.log('import tests passed');
