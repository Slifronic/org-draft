/* Runs Code.gs + Sync.gs under Node against an in-memory spreadsheet and a
   fake Drive, and checks the two features added in Dec 2026:
   - EBOD training (trainList / trainMark): a Drive folder read as modules and
     lessons in number order, cached by the folder's last-edited time, officers only.
   - QR check-in (ciStart / ciTokens / ciList / ciCheckIn / ciEnd / ciReview):
     signed rotating tokens, Present or Late by time, outside-the-area and
     no-location check-ins kept and flagged, never refused.
   node apps-script/test/training-checkin.test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert'), crypto = require('crypto');

/* ---- a small in-memory Sheets (as in batch.test.js) ---- */
class Range {
  constructor(sh, r, c, nr, nc) { Object.assign(this, {sh, r, c, nr: nr || 1, nc: nc || 1}); }
  cells(fn) { for (let i = 0; i < this.nr; i++) for (let j = 0; j < this.nc; j++) fn(this.r - 1 + i, this.c - 1 + j, i, j); }
  getValues() { const o = []; for (let i = 0; i < this.nr; i++) { o.push([]); for (let j = 0; j < this.nc; j++) o[i].push(this.sh.get(this.r - 1 + i, this.c - 1 + j)); } return o; }
  getDisplayValues() { return this.getValues().map((r) => r.map((v) => String(v))); }
  setValues(v) { this.cells((r, c, i, j) => this.sh.set(r, c, v[i][j])); return this; }
  setValue(v) { this.cells((r, c) => this.sh.set(r, c, v)); return this; }
  clearContent() { this.cells((r, c) => this.sh.set(r, c, '')); return this; }
  setFontWeight() { return this; }
}
class Sheet {
  constructor(ss, name, rows) { this.ss = ss; this.name = name; this.v = (rows || []).map((r) => r.slice()); }
  get(r, c) { return (this.v[r] && this.v[r][c] !== undefined) ? this.v[r][c] : ''; }
  set(r, c, x) { while (this.v.length <= r) this.v.push([]); this.v[r][c] = x; }
  getName() { return this.name; }
  getLastRow() { for (let r = this.v.length - 1; r >= 0; r--) if ((this.v[r] || []).some((x) => x !== '' && x != null)) return r + 1; return 0; }
  getLastColumn() { let m = 0; this.v.forEach((r) => { for (let c = r.length - 1; c >= 0; c--) if (r[c] !== '' && r[c] != null) { m = Math.max(m, c + 1); break; } }); return m; }
  getRange(r, c, nr, nc) { return new Range(this, r, c, nr, nc); }
  getDataRange() { return new Range(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
  appendRow(row) { const r = this.getLastRow(); row.forEach((x, c) => this.set(r, c, x)); }
  deleteRow(at) { this.v.splice(at - 1, 1); }
  deleteRows(at, n) { this.v.splice(at - 1, n); }
  setFrozenRows() {}
}
class Book {
  constructor(id, tabs) { this.id = id; this.sheets = Object.keys(tabs).map((n) => new Sheet(this, n, tabs[n])); }
  getId() { return this.id; }
  getName() { return this.id; }
  getSheets() { return this.sheets.slice(); }
  getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }
  insertSheet(n) { const s = new Sheet(this, n, []); this.sheets.push(s); return s; }
  getSpreadsheetTimeZone() { return 'America/Los_Angeles'; }
}

/* ---- a small fake Drive ---- */
const iter = (list) => { let i = 0; return {hasNext: () => i < list.length, next: () => list[i++]}; };
let driveReads = 0;
const file = (id, name, mime, extra) => Object.assign({getId: () => id, getName: () => name, getMimeType: () => mime,
  getLastUpdated: () => new Date('2026-11-20T10:00:00Z'), isTrashed: () => false}, extra || {});
const folder = (id, name, files, folders) => ({getId: () => id, getName: () => name, getUrl: () => 'https://drive.google.com/drive/folders/' + id,
  getLastUpdated: () => new Date('2026-11-21T10:00:00Z'), getFiles: () => { driveReads++; return iter(files || []); }, getFolders: () => iter(folders || [])});
const ROOT = 'RootFolder_abcdefghijklmnop';
const DRIVE = {
  [ROOT]: folder(ROOT, 'EBOD Training', [file('looseDoc_0123456789', 'Read me first', 'application/vnd.google-apps.document')], [
    folder('modB_0123456789abcdef', '02 Running meetings', [
      file('vidB2_0123456789ab', '02 Taking attendance.mp4', 'video/mp4'),
      file('vidB1_0123456789ab', '01 - Agenda and roles.mov', 'video/quicktime'),
      file('oldB_0123456789abc', 'Old notes.pdf', 'application/pdf', {isTrashed: () => true})
    ]),
    folder('modA_0123456789abcdef', '01 Welcome', [
      file('slidesA_0123456789', '3 Board handbook', 'application/vnd.google-apps.presentation'),
      file('vidA_0123456789abcd', '1. Welcome to EBOD.mp4', 'video/mp4'),
      file('shortA_0123456789a', '2 Bylaws', 'application/vnd.google-apps.shortcut', {getTargetId: () => 'bylawsPdf_01234567', getTargetMimeType: () => 'application/pdf'})
    ], [folder('subA_0123456789abcde', 'Extras', [file('extra_0123456789abc', 'Org chart', 'application/vnd.google-apps.document')])]),
    folder('empty_0123456789abcde', '03 Empty for now', [])
  ])
};

const AFF = 'deanza-pbl';
const HEAD_ATT = ['Timestamp', 'MemberName', 'EventLabel', 'Track', 'Org', 'Affiliation', 'Status', 'Note'];
const org = new Book('ORG', {
  Config: [['Key', 'Value'], ['club:' + AFF, JSON.stringify({clubName: 'De Anza PBL', trainFolder: 'https://drive.google.com/drive/folders/' + ROOT + '?usp=sharing'})]],
  Teams: [['MemberName', 'Org', 'Track', 'Year', 'MBTI', 'LeadInterest', 'IsLead', 'Notes', 'Affiliation', 'Availability', 'Focus'],
    ['Ann Lee', 'Org 1', 'k', '', '', '', '', '', AFF], ['Ben Park', 'Org 2', 'c', '', '', '', '', '', AFF], ['Cy Ruiz', 'Org 2', 'c', '', '', '', '', '', AFF]],
  Attendance: [HEAD_ATT, [new Date(), 'Cy Ruiz', 'Meeting 12/4', 'c', 'Org 2', AFF, 'Unexcused Abscence', '']]
});
const store = {};
let NOW = new Date('2026-12-04T19:00:00-08:00').getTime();
const RealDate = Date;
class FakeDate extends RealDate {
  constructor(...a) { if (a.length) super(...a); else super(NOW); }
  static now() { return NOW; }
}
const bytes = (x) => Buffer.isBuffer(x) ? x : Buffer.from(Array.isArray(x) ? x.map((b) => b & 255) : String(x), 'utf8');
let triggers = 0;
const ctx = {
  console, Logger: {log() {}}, Date: FakeDate, Math, JSON,
  SpreadsheetApp: {openById: () => org, getActive: () => org, flush() {}},
  LockService: {getScriptLock: () => ({hasLock: () => true, tryLock: () => true, waitLock() {}, releaseLock() {}})},
  PropertiesService: {getScriptProperties: () => ({getProperty: (k) => k === 'SESSION_SECRET' ? 'test-secret' : null, setProperty() {}, deleteProperty() {}})},
  ScriptApp: {getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => ({timeBased: () => ({after: () => ({create() { triggers++; }})})})},
  DriveApp: {
    getFolderById: (id) => { if (!DRIVE[id]) throw new Error('No item with the given ID could be found'); return DRIVE[id]; },
    getFileById: () => ({getLastUpdated: () => new Date()})
  },
  Session: {getScriptTimeZone: () => 'America/Los_Angeles'},
  Utilities: {
    formatDate: (d) => new RealDate(d).toISOString(), getUuid: () => crypto.randomUUID(),
    computeHmacSha256Signature: (v, k) => Array.from(crypto.createHmac('sha256', bytes(k)).update(bytes(v)).digest()),
    base64Encode: (v) => bytes(v).toString('base64'),
    base64EncodeWebSafe: (v) => bytes(v).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
    DigestAlgorithm: {MD5: 'md5', SHA_256: 'sha256'},
    computeDigest: (alg, s) => [...crypto.createHash(alg).update(String(s)).digest()]
  },
  CacheService: {getScriptCache: () => ({get: (k) => store[k] || null, put: (k, v) => { store[k] = v; }, remove: (k) => { delete store[k]; }, getAll: () => ({}), putAll() {}})},
  ContentService: {MimeType: {JSON: 'json'}, createTextOutput: (s) => ({setMimeType: () => ({body: JSON.parse(s)})})}
};
vm.createContext(ctx);
const dir = path.join(__dirname, '..');
vm.runInContext(fs.readFileSync(path.join(dir, 'Code.gs'), 'utf8') + '\n' + fs.readFileSync(path.join(dir, 'Sync.gs'), 'utf8'), ctx);
const OFFICER = {ok: true, who: 'kim@x.com', role: 'admin', aff: AFF, name: 'Officer Kim'};
const ANN = {ok: true, who: 'ann.lee@x.com', role: 'member', aff: AFF, name: 'Ann Lee'};
const BEN = {ok: true, who: 'ben@x.com', role: 'member', aff: AFF, name: 'Ben Park'};
const CY = {ok: true, who: 'cy@x.com', role: 'member', aff: AFF, name: 'Cy Ruiz'};
let who = OFFICER;
vm.runInContext('identify = function () { return __who(); };', Object.assign(ctx, {__who: () => who}));
const post = (action, payload, as) => {
  if (as) who = as;
  ctx.TABS_ = {}; ctx.ROWS_ = {}; ctx.BOOK_ = null;
  return ctx.doPost({postData: {contents: JSON.stringify({action, payload})}}).body;
};
const attRows = () => org.getSheetByName('Attendance').v.slice(1).filter((r) => r.some((x) => x !== ''));
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok  ' + name); }

/* ================= training ================= */
test('training actions are officer-only; the list is a read that may ride in a batch', () => {
  assert.equal(ctx.NEEDS.trainList, 'admin'); assert.equal(ctx.NEEDS.trainMark, 'admin');
  assert.ok(ctx.READ_ONLY.trainList); assert.ok(!ctx.READ_ONLY.trainMark);
  const r = post('trainList', null, ANN);
  assert.equal(r.ok, false); assert.match(r.error, /needs admin/);
  const b = post('batch', [{action: 'trainList'}], ANN);
  assert.match(b.results[0].error, /needs admin/);
});

test('members never receive the training folder in the club record', () => {
  assert.ok(ctx.MEMBER_HIDDEN_CFG_.indexOf('trainFolder') > -1);
  const c = ctx.memberCfg_({trainFolder: 'x', ciPlaces: [], clubName: 'y'}, 'Ann Lee');
  assert.equal(c.trainFolder, undefined); assert.equal(c.ciPlaces, undefined); assert.equal(c.clubName, 'y');
});

test('names: number prefixes set the order and come off the title', () => {
  const n = (s, g) => JSON.parse(JSON.stringify(ctx.trainName_(s, g)));
  assert.deepEqual(n('01 Welcome.mp4'), {n: 1, title: 'Welcome'});
  assert.deepEqual(n('1.2 - Budgets', true), {n: 1.2, title: 'Budgets'});
  assert.deepEqual(n('3) Wrap-up.pdf'), {n: 3, title: 'Wrap-up'});
  assert.deepEqual(n('10_Final.mov'), {n: 10, title: 'Final'});
  assert.deepEqual(n('Read me', true), {n: null, title: 'Read me'});
  assert.deepEqual(n('2026 Budget.xlsx'), {n: null, title: '2026 Budget'}, 'a year is not an order number');
  assert.equal(ctx.trainFolderId_('https://drive.google.com/drive/u/2/folders/' + ROOT + '?usp=sharing'), ROOT);
  assert.equal(ctx.trainFolderId_('not a link'), '');
});

test('the folder becomes modules and lessons in number order', () => {
  const r = post('trainList', null, OFFICER);
  assert.ok(r.ok, r.error);
  assert.equal(r.configured, true); assert.equal(r.title, 'EBOD Training');
  assert.deepEqual(r.modules.map((m) => m.title), ['Welcome', 'Running meetings'], 'empty folders are left out');
  const a = r.modules[0].lessons;
  assert.deepEqual(a.map((l) => l.title), ['Welcome to EBOD', 'Bylaws', 'Board handbook', 'Org chart']);
  assert.deepEqual(a.map((l) => l.kind), ['video', 'pdf', 'slides', 'doc']);
  assert.equal(a[3].group, 'Extras', 'a sub-subfolder becomes a group inside its module');
  assert.equal(a[0].embed, 'https://drive.google.com/file/d/vidA_0123456789abcd/preview');
  assert.equal(a[1].id, 'bylawsPdf_01234567', 'a shortcut opens what it points at');
  assert.match(a[2].url, /docs\.google\.com\/presentation\/d\/slidesA_0123456789\/edit/);
  assert.equal(a[2].embed, '', 'Docs and Slides open in Google, not inline');
  assert.deepEqual(r.modules[1].lessons.map((l) => l.title), ['Agenda and roles', 'Taking attendance'], 'trashed files are skipped');
  assert.deepEqual(r.loose.map((l) => l.title), ['Read me first']);
});

test('the tree is cached under the folder’s last-edited time, and Refresh reads it again', () => {
  const before = driveReads;
  const r = post('trainList', null, OFFICER);
  assert.ok(r.cached); assert.equal(driveReads, before, 'served from the cache');
  const f = post('trainList', {fresh: true}, OFFICER);
  assert.ok(!f.cached); assert.ok(driveReads > before);
});

test('watched marks are kept per officer', () => {
  assert.ok(post('trainMark', {id: 'vidA_0123456789abcd', done: true}, OFFICER).ok);
  assert.ok(post('trainMark', {id: 'vidB1_0123456789ab', done: true}, OFFICER).ok);
  assert.ok(post('trainMark', {id: 'vidA_0123456789abcd', done: true}, Object.assign({}, OFFICER, {who: 'li@x.com', name: 'Officer Li'})).ok);
  assert.ok(post('trainMark', {id: 'vidB1_0123456789ab', done: false}, OFFICER).ok);
  const seen = post('trainList', null, OFFICER).seen;
  assert.deepEqual(Object.keys(seen['kim@x.com'].ids), ['vidA_0123456789abcd']);
  assert.equal(seen['li@x.com'].name, 'Officer Li');
  assert.equal(post('trainMark', {id: '../x', done: true}, OFFICER).ok, false);
  assert.match(post('trainMark', {id: 'vidA_0123456789abcd', done: true}, ANN).error, /needs admin/);
});

test('no folder set, or one the club account cannot open, says so', () => {
  const cfgRow = org.getSheetByName('Config').v[1], was = cfgRow[1];
  cfgRow[1] = JSON.stringify({clubName: 'De Anza PBL'});
  let r = post('trainList', null, OFFICER);
  assert.ok(r.ok); assert.equal(r.configured, false);
  cfgRow[1] = JSON.stringify({clubName: 'De Anza PBL', trainFolder: 'Missing_abcdefghijklmnopq'});
  r = post('trainList', null, OFFICER);
  assert.equal(r.ok, false); assert.match(r.error, /cannot open that folder/);
  cfgRow[1] = was;
});

/* ================= check-in ================= */
const MLC = {name: 'MLC', lat: 37.320812, lng: -122.048091, r: 150};
let S = null, TOK = null;
const tokenNow = () => TOK.filter((x) => x.w === Math.floor(NOW / 30000))[0].t;

test('check-in actions: officers run it, members only check in', () => {
  ['ciStart', 'ciTokens', 'ciList', 'ciEnd', 'ciReview'].forEach((a) => assert.equal(ctx.NEEDS[a], 'admin', a));
  assert.equal(ctx.NEEDS.ciCheckIn, 'member');
  assert.ok(ctx.READ_ONLY.ciTokens && ctx.READ_ONLY.ciList && !ctx.READ_ONLY.ciCheckIn);
  assert.match(post('ciStart', {event: 'Meeting 12/4', place: MLC}, ANN).error, /needs admin/);
  assert.match(post('ciList', null, ANN).error, /needs admin/);
});

test('an officer opens check-in and gets ten minutes of signed tokens', () => {
  assert.match(post('ciStart', {event: 'Meeting 12/4', place: {name: 'Nowhere'}}, OFFICER).error, /where the meeting is/);
  const r = post('ciStart', {event: 'Meeting 12/4', start: NOW, late: 10, place: MLC}, OFFICER);
  assert.ok(r.ok, r.error);
  S = r.session; TOK = r.tokens;
  assert.equal(TOK.length, 20); assert.equal(r.win, 30000);
  assert.equal(TOK[0].w, Math.floor(NOW / 30000));
  assert.ok(TOK.every((x) => /^[a-z0-9]+\.[a-z0-9]+\.[A-Za-z0-9_-]{16}$/.test(x.t)));
  assert.equal(new Set(TOK.map((x) => x.t)).size, 20, 'every window has its own token');
  assert.equal(S.place.r, 150); assert.ok(S.open);
  assert.equal(ctx.ciPlace_({lat: 37.32, lng: -122.04}).r, 75, 'a place with no radius gets 75 m');
  assert.equal(ctx.ciPlace_({lat: 37.32, lng: -122.04, r: 5}).r, 25, 'radius is at least 25 m');
  assert.equal(JSON.stringify(r).indexOf('test-secret'), -1);
});

test('a member inside the room on time is Present, on the attendance tab', () => {
  NOW += 2 * 60000;
  const r = post('ciCheckIn', {t: tokenNow(), geo: 'ok', lat: 37.32085, lng: -122.04805, acc: 20}, ANN);
  assert.ok(r.ok, r.error);
  assert.equal(r.entry.s, 'P'); assert.deepEqual(r.entry.flags, []); assert.ok(r.entry.dist < 20);
  const row = attRows().filter((x) => x[1] === 'Ann Lee')[0];
  assert.equal(row[2], 'Meeting 12/4'); assert.equal(row[6], 'Present'); assert.equal(row[4], 'Org 1');
});

test('checking in twice does not add a second row', () => {
  const r = post('ciCheckIn', {t: tokenNow(), geo: 'ok', lat: 37.32085, lng: -122.04805, acc: 20}, ANN);
  assert.ok(r.ok && r.already);
  assert.equal(attRows().filter((x) => x[1] === 'Ann Lee').length, 1);
});

test('a forged or altered token is refused; an old one has expired', () => {
  const t = tokenNow(), bad = t.slice(0, -1) + (t.slice(-1) === 'A' ? 'B' : 'A');
  assert.match(post('ciCheckIn', {t: bad, geo: 'denied'}, BEN).error, /not from this club/);
  assert.match(post('ciCheckIn', {t: 'hello', geo: 'denied'}, BEN).error, /not a check-in code/);
  const old = TOK[0].t;   // from the start, four minutes and more ago by the next line
  NOW += 3 * 60000;
  const r = post('ciCheckIn', {t: old, geo: 'ok', lat: MLC.lat, lng: MLC.lng, acc: 10}, BEN);
  assert.equal(r.ok, false); assert.ok(r.expired);
  /* A token from the window before this one still works (the walk from scan to tap). */
  NOW += 20000;
  const prev = TOK.filter((x) => x.w === Math.floor(NOW / 30000) - 1)[0].t;
  assert.ok(post('ciCheckIn', {t: prev, geo: 'ok', lat: MLC.lat, lng: MLC.lng, acc: 10}, BEN).ok);
  post('ciReview', {id: S.id, who: 'benpark', keep: false}, OFFICER);   // undo, for the next test
});

test('after the late cut-off it is Unexcused Late; far away or no location is flagged, not refused', () => {
  NOW = S.start + 15 * 60000;
  TOK = post('ciTokens', {id: S.id}, OFFICER).tokens;   // the screen fetches more as it runs out
  const far = post('ciCheckIn', {t: tokenNow(), geo: 'ok', lat: 37.3349, lng: -122.0090, acc: 15}, Object.assign({}, BEN, {who: 'ben2@x.com', name: 'Ben Parker'}));
  assert.ok(far.ok, far.error);
  assert.equal(far.entry.s, 'UL'); assert.deepEqual(far.entry.flags, ['outside']); assert.ok(far.entry.dist > 3000);
  const none = post('ciCheckIn', {t: tokenNow(), geo: 'denied'}, Object.assign({}, BEN, {who: 'dee@x.com', name: 'Dee Vo'}));
  assert.ok(none.ok, none.error);
  assert.deepEqual(none.entry.flags, ['noloc']); assert.equal(none.entry.dist, null);
  assert.equal(attRows().filter((x) => x[1] === 'Dee Vo')[0][6], 'Unexcused Late');
  /* Near the edge with a poor fix: some of the phone's error is forgiven. */
  const edge = post('ciCheckIn', {t: tokenNow(), geo: 'ok', lat: MLC.lat + 0.0016, lng: MLC.lng, acc: 400}, Object.assign({}, BEN, {who: 'eli@x.com', name: 'Eli Ng'}));
  assert.deepEqual(edge.entry.flags, ['imprecise'], '178 m with a 400 m fix: up to 50 m of error is forgiven');
  const out = post('ciCheckIn', {t: tokenNow(), geo: 'ok', lat: MLC.lat + 0.0025, lng: MLC.lng, acc: 400}, Object.assign({}, BEN, {who: 'gus@x.com', name: 'Gus Am'}));
  assert.deepEqual(out.entry.flags, ['outside', 'imprecise'], '278 m is past 150 + 50');
});

test('a marked absence becomes the check-in; a row that says they came is kept as it is', () => {
  const r = post('ciCheckIn', {t: tokenNow(), geo: 'ok', lat: MLC.lat, lng: MLC.lng, acc: 10}, CY);
  assert.ok(r.ok, r.error);
  assert.equal(attRows().filter((x) => x[1] === 'Cy Ruiz')[0][6], 'Unexcused Late');
  org.getSheetByName('Attendance').v.push([new Date(), 'Hal Ito', 'Meeting 12/4', 'c', 'Org 2', AFF, 'Excused Late', '']);
  const HAL = Object.assign({}, BEN, {who: 'hal@x.com', name: 'Hal Ito'});
  const b = post('ciCheckIn', {t: tokenNow(), geo: 'ok', lat: MLC.lat, lng: MLC.lng, acc: 10}, HAL);
  assert.ok(b.ok && b.entry.kept);
  assert.equal(attRows().filter((x) => x[1] === 'Hal Ito').length, 1);
  assert.equal(attRows().filter((x) => x[1] === 'Hal Ito')[0][6], 'Excused Late');
  /* A check-in an officer removed is not put back by scanning again. */
  const again = post('ciCheckIn', {t: tokenNow(), geo: 'ok', lat: MLC.lat, lng: MLC.lng, acc: 10}, BEN);
  assert.ok(again.already); assert.equal(again.entry.review, 'removed');
  assert.ok(!attRows().some((x) => x[1] === 'Ben Park'));
});

test('officers see the log and review flagged check-ins', () => {
  const l = post('ciList', null, OFFICER);
  assert.ok(l.ok); assert.equal(l.id, S.id);
  assert.ok(l.log.length >= 5);
  const k = post('ciReview', {id: S.id, who: 'benparker', keep: true}, OFFICER);
  assert.ok(k.ok); assert.equal(k.entry.review, 'kept');
  assert.ok(attRows().some((x) => x[1] === 'Ben Parker'));
  const rm = post('ciReview', {id: S.id, who: 'deevo', keep: false}, OFFICER);
  assert.ok(rm.ok); assert.equal(rm.entry.review, 'removed');
  assert.ok(!attRows().some((x) => x[1] === 'Dee Vo'), 'the check-in comes off the attendance tab');
  /* A row that was already there before the check-in is never removed by a review. */
  post('ciReview', {id: S.id, who: 'halito', keep: false}, OFFICER);
  assert.ok(attRows().some((x) => x[1] === 'Hal Ito'));
});

test('tokens refresh while open; after ciEnd nobody can check in', () => {
  const t = post('ciTokens', {id: S.id}, OFFICER);
  assert.ok(t.ok); assert.equal(t.tokens[0].w, Math.floor(NOW / 30000));
  const tok = t.tokens[0].t;
  assert.ok(post('ciEnd', {id: S.id}, OFFICER).ok);
  assert.equal(post('ciEnd', {id: S.id}, OFFICER).ok, false);
  const r = post('ciCheckIn', {t: tok, geo: 'ok', lat: MLC.lat, lng: MLC.lng, acc: 10}, Object.assign({}, BEN, {who: 'fay@x.com', name: 'Fay Ho'}));
  assert.equal(r.ok, false); assert.ok(r.closed);
  assert.ok(post('ciTokens', {id: S.id}, OFFICER).closed);
});

test('a token from another club does not open this club’s check-in', () => {
  const s2 = post('ciStart', {event: 'Meeting 12/5', place: MLC}, OFFICER);
  const forged = s2.tokens[0].t.split('.');
  const otherMac = ctx.ciMac_('other-club', forged[0], parseInt(forged[1], 36));
  const r = post('ciCheckIn', {t: forged[0] + '.' + forged[1] + '.' + otherMac, geo: 'denied'}, ANN);
  assert.equal(r.ok, false); assert.match(r.error, /not from this club/);
});

test('opening the same meeting again closes the earlier session', () => {
  const a = post('ciStart', {event: 'Meeting 12/6', place: MLC}, OFFICER).session;
  const b = post('ciStart', {event: 'Meeting 12/6', place: MLC}, OFFICER).session;
  const list = post('ciList', null, OFFICER).sessions;
  assert.equal(list.filter((s) => s.id === a.id)[0].open, false);
  assert.equal(list.filter((s) => s.id === b.id)[0].open, true);
});

console.log('\n' + passed + ' passed');
