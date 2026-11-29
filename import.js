// Launch-monitor screenshot import: pure logic, no DOM. Shared by the app and the Node tests.
// Imported rows are per-club SESSION AVERAGES, never single shots. Keep them out of per-shot stats.
(function (root) {
'use strict';

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const WEDGES = { pitching: 'PW', gap: 'GW', approach: 'AW', sand: 'SW', lob: 'LW' };
// Longest to shortest. Used for gapping checks, so it doesn't depend on how the bag list is ordered.
const WEDGE_RANK = { PW: 0, GW: 1, AW: 1, SW: 2, LW: 3 };

// OCR digit look-alikes, only applied where a digit is expected.
const fixDigits = s => String(s).replace(/[Oo]/g, '0').replace(/[Il|!]/g, '1').replace(/[Ss]/g, '5').replace(/B/g, '8').replace(/Z/g, '2').replace(/T/g, '7').replace(/[gq]/g, '9');
const D = '[0-9OoIlSBZTgq|!]'; // a digit, or a character OCR often reads in place of one

// "5-wood", "5 Wood", "S-wood", "6-lron", "Pitching wedge", "PW" -> canonical "5 Wood", "6 Iron", "PW". Null if not a club.
function normalizeClub(name) {
  const s = String(name || '').toLowerCase().replace(/[^a-z0-9|]+/g, ' ').trim();
  if (!s) return null;
  if (/\bdriver\b|\bdrlver\b|\bdr1ver\b/.test(s)) return 'Driver';
  if (/\bputter\b/.test(s)) return 'Putter';
  const w = s.match(/\b(pitching|gap|approach|sand|lob)\s*wedge\b/) || s.match(/^(pw|gw|aw|sw|lw)$/);
  if (w) return WEDGES[w[1]] || w[1].toUpperCase();
  // "<number> <kind>", tolerating OCR slips in both: "S wood", "3 nybrid", "3 hybnd", "6 lron", "7 1ron".
  for (const m of s.matchAll(/(?:^|\s)([0-9oslzbtgq|]{1,2})\s*([a-z|!1][a-z0-9|!]*)/g)) {
    const n = parseInt(fixDigits(m[1].replace(/[szbt]/g, c => c.toUpperCase())), 10), k = m[2];
    if (!(n >= 1 && n <= 11)) continue;
    const kind = /^w[o0]/.test(k) || k === 'w' || k === 'wd' ? 'Wood'
      : /^h/.test(k) || /yb|ybr|brid|vbr/.test(k) ? 'Hybrid'
      : /^[il1|!]r[o0]|^ir|^i$|r[o0]n$/.test(k) ? 'Iron' : null;
    if (kind) return n + ' ' + kind;
  }
  return null;
}

// Bigger = longer club. Null if unknown.
function clubRank(club) {
  const c = normalizeClub(club);
  if (!c) return null;
  if (c === 'Driver') return 100;
  if (c === 'Putter') return null;
  if (has(WEDGE_RANK, c)) return 20 - WEDGE_RANK[c];
  const m = c.match(/^(\d+) (Wood|Hybrid|Iron)$/);
  const n = +m[1];
  // A 3-hybrid sits between the 5-wood and the 4-iron; close enough for "is this gap backwards?".
  return m[2] === 'Wood' ? 90 - n : m[2] === 'Hybrid' ? 70 - n * 2 : 60 - n * 3;
}
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

// Match a canonical club to the user's bag spelling, e.g. "PW" -> "PW", "5 Wood" -> "5 Wood".
function matchBag(club, bag) {
  const hit = (bag || []).find(b => normalizeClub(b) === club);
  return hit || club;
}

function parseDate(text) {
  const m = String(text).match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/i);
  if (!m) return null;
  const mo = MONTHS[m[1].toLowerCase()], d = +m[2], y = +m[3];
  if (d < 1 || d > 31) return null;
  return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}

const ROW = new RegExp('^(.*?[a-z].*?)\\s+(' + D + '{1,3})\\s+(' + D + '{2,3})(?:\\s*[a-z]{1,3}){0,2}[^a-z0-9]*$', 'i');

// One OCR'd screenshot -> what it says. `lines` are text lines top to bottom.
// mode is decided by the caller from pixel colours (which toggle is highlighted); text alone can't tell.
function parseScreen(lines) {
  const out = { date: null, shotsTotal: null, clubsTotal: null, rows: [], skipped: [] };
  for (const raw of lines) {
    const line = String(raw).replace(/\s+/g, ' ').trim();
    if (!line) continue;
    if (!out.date) { const d = parseDate(line); if (d) { out.date = d; continue; } }
    const st = line.match(/SHOTS\s*\(\s*([0-9OoIlSB]{1,4})\s*\)/i);
    if (st) { out.shotsTotal = parseInt(fixDigits(st[1]), 10); const ct = line.match(/\(\s*([0-9OoIlSB]{1,2})\s*\)\s*SHOTS/i); if (ct) out.clubsTotal = parseInt(fixDigits(ct[1]), 10); continue; }
    // "<club name> <shots> <avg> [yd]". The club name must be recognised, so chart labels never match.
    // The unit is optional: OCR sometimes misreads or drops it ("219 ya", "219").
    const r = line.match(ROW);
    if (r) {
      const club = normalizeClub(r[1]);
      const shots = parseInt(fixDigits(r[2]), 10), avg = parseInt(fixDigits(r[3]), 10);
      if (club && shots > 0) { out.rows.push({ name: r[1].replace(/^[^A-Za-z0-9]+/, '').trim(), club, shots, avg }); continue; }
    }
    // Anything that looks like a club row but didn't parse: shown on the review screen.
    if (/\byd\b/i.test(line) || normalizeClub(line)) out.skipped.push(line);
  }
  return out;
}

// Combine screenshots (any mix of carry and total, overlapping rows) into one session.
// screens: [{ mode: 'carry'|'total', date, shotsTotal, rows }]
function mergeScreens(screens) {
  const issues = [], byClub = new Map(), dates = new Set(), totals = new Set();
  for (const s of screens) {
    if (s.date) dates.add(s.date);
    if (s.shotsTotal) totals.add(s.shotsTotal);
    for (const r of s.rows) {
      const e = byClub.get(r.club) || { club: r.club, name: r.name, shots: null, carry: null, total: null, conflict: false };
      if (e.shots != null && e.shots !== r.shots) { e.conflict = true; issues.push(r.club + ': screenshots disagree on shots (' + e.shots + ' vs ' + r.shots + ').'); }
      if (e.shots == null) e.shots = r.shots;
      const f = s.mode === 'total' ? 'total' : 'carry';
      if (e[f] != null && e[f] !== r.avg) { e.conflict = true; issues.push(r.club + ': screenshots disagree on ' + f + ' (' + e[f] + ' vs ' + r.avg + ').'); }
      if (e[f] == null) e[f] = r.avg;
      byClub.set(r.club, e);
    }
  }
  const clubs = Array.from(byClub.values()).sort((a, b) => (clubRank(b.club) || 0) - (clubRank(a.club) || 0));
  if (dates.size > 1) issues.push('Screenshots show different dates: ' + Array.from(dates).join(', ') + '. Are they the same session?');
  if (totals.size > 1) issues.push('Screenshots show different shot totals: ' + Array.from(totals).join(', ') + '.');
  return { date: Array.from(dates)[0] || null, shotsTotal: totals.size ? Math.max.apply(null, Array.from(totals)) : null, clubs, issues };
}

const SMALL_SAMPLE = 5; // fewer shots than this in a session: the average is shaky

// Problems to show next to the review table. Run again after every edit.
function checkSession(s) {
  const out = [];
  const sum = s.clubs.reduce((a, c) => a + (Number(c.shots) || 0), 0);
  if (s.shotsTotal && sum !== s.shotsTotal) out.push({ level: 'warn', msg: 'Shot counts add up to ' + sum + ', but the screenshot says ' + s.shotsTotal + '. A row may be missing or misread.' });
  if (!s.shotsTotal && s.clubs.length) out.push({ level: 'info', msg: 'No total shot count to check against. If importing, include the screenshot with the SHOTS header.' });
  const seen = {};
  // If any row has a carry (or total), every row should: a gap means OCR missed that cell.
  const anyCarry = s.clubs.some(c => c.carry != null), anyTotal = s.clubs.some(c => c.total != null);
  s.clubs.forEach(c => {
    if (c.club && anyCarry && c.carry == null) out.push({ level: 'warn', msg: c.club + ': no carry was read. Type it in from the screenshot.' });
    if (c.club && anyTotal && c.total == null) out.push({ level: 'warn', msg: c.club + ': no total distance was read. Type it in from the screenshot.' });
    if (!c.club) out.push({ level: 'warn', msg: 'A row has no club.' });
    else if (seen[c.club]) out.push({ level: 'warn', msg: c.club + ' appears twice.' });
    seen[c.club] = 1;
    if (c.carry == null && c.total == null) out.push({ level: 'warn', msg: (c.club || 'A row') + ' has no distance.' });
    if (c.carry != null && c.total != null && c.carry > c.total) out.push({ level: 'warn', msg: c.club + ': carry (' + c.carry + ') is longer than total (' + c.total + '). Likely a misread.' });
    [['carry', c.carry], ['total', c.total]].forEach(([k, v]) => { if (v != null && (v < 10 || v > 400)) out.push({ level: 'warn', msg: c.club + ': ' + k + ' of ' + v + ' yds looks wrong.' }); });
    if (c.shots > 0 && c.shots < SMALL_SAMPLE) out.push({ level: 'info', msg: c.club + ': only ' + c.shots + ' shot' + (c.shots > 1 ? 's' : '') + '. Treat this average with care.' });
  });
  gapping(s.clubs, 'carry').concat(gapping(s.clubs, 'total')).forEach(g => out.push({ level: 'info', msg: g }));
  return out;
}

// "A shorter club averaged farther than a longer one." rows: [{ club, <field> }]
function gapping(rows, field) {
  const list = rows.filter(r => r[field] != null && clubRank(r.club) != null).sort((a, b) => clubRank(b.club) - clubRank(a.club));
  const out = [];
  // One message per shorter club, naming every longer club it beat.
  for (let j = 1; j < list.length; j++) {
    const beat = list.slice(0, j).filter(l => list[j][field] > l[field] && clubRank(l.club) > clubRank(list[j].club));
    if (beat.length) out.push('Odd gapping (' + field + '): ' + list[j].club + ' at ' + Math.round(list[j][field]) + ' yds is longer than ' + beat.map(l => l.club + ' (' + Math.round(l[field]) + ')').join(', ') + '.');
  }
  return out;
}

// Same date and same club/shot pattern = almost certainly imported already. Same date only = maybe.
function findDuplicate(imports, s) {
  const key = x => x.clubs.map(c => c.club + ':' + c.shots).sort().join('|');
  const k = key(s);
  const exact = imports.find(i => i.date === s.date && key(i) === k) || imports.find(i => key(i) === k && i.shotsTotal === s.shotsTotal && s.clubs.length >= 3);
  if (exact) return { level: 'exact', imp: exact };
  const day = imports.find(i => i.date === s.date);
  return day ? { level: 'sameday', imp: day } : null;
}

// Per-club history across imported sessions. Combined average is shot-weighted, which equals
// the average of all those shots. These are NOT individual shots: no median, no min/max.
function clubTrend(imports, club, field) {
  const pts = imports.slice().sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0)
    .map(i => { const want = normalizeClub(club) || club; const c = i.clubs.find(x => (normalizeClub(x.club) || x.club) === want); return c && c[field] != null ? { date: i.date, avg: c[field], shots: c.shots } : null; })
    .filter(Boolean);
  if (!pts.length) return null;
  const shots = pts.reduce((a, p) => a + p.shots, 0);
  const recent = pts.slice(-3), rShots = recent.reduce((a, p) => a + p.shots, 0);
  return { club, field, sessions: pts.length, shots, points: pts, last: pts[pts.length - 1],
    recentAvg: rShots ? recent.reduce((a, p) => a + p.avg * p.shots, 0) / rShots : null, recentShots: rShots };
}

// Practice minutes for an import, split by shots into practice areas. Woods/driver -> driving.
function clubCat(club) {
  const c = normalizeClub(club);
  if (!c) return null;
  if (c === 'Driver' || /Wood$/.test(c)) return 'driving';
  if (c === 'Putter') return 'putting';
  if (has(WEDGE_RANK, c)) return 'wedges';
  return 'irons';
}
function importMinutesByCat(imp) {
  const out = {}, total = imp.clubs.reduce((a, c) => a + (c.shots || 0), 0);
  if (!(imp.minutes > 0) || !total) return out;
  imp.clubs.forEach(c => { const k = clubCat(c.club); if (k) out[k] = (out[k] || 0) + imp.minutes * c.shots / total; });
  return out;
}

function sanitizeImports(list) {
  const n = v => { const x = parseFloat(v); return Number.isFinite(x) ? x : null; };
  return (Array.isArray(list) ? list : []).filter(i => i && typeof i === 'object' && i.date && Array.isArray(i.clubs)).map(i => ({
    id: String(i.id || (Date.now().toString(36) + Math.random().toString(36).slice(2, 7))),
    date: String(i.date), source: String(i.source || 'screenshot'), created: String(i.created || ''),
    minutes: Math.max(0, n(i.minutes) || 0), shotsTotal: n(i.shotsTotal), notes: String(i.notes || ''),
    clubs: i.clubs.filter(c => c && c.club && n(c.shots) > 0).map(c => ({ club: String(c.club), shots: n(c.shots), carry: n(c.carry), total: n(c.total) }))
  })).filter(i => i.clubs.length);
}

const api = { normalizeClub, clubRank, matchBag, parseDate, parseScreen, mergeScreens, checkSession, gapping, findDuplicate, clubTrend, clubCat, importMinutesByCat, sanitizeImports, SMALL_SAMPLE };
root.RNImport = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
