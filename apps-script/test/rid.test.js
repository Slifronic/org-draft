/* Runs Code.gs + Sync.gs under Node and checks the rid guard: a write the
   page retries with the same rid is done once, and its first answer returned.
   node apps-script/test/rid.test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');

/* ---- a small in-memory Sheets (as in sync.test.js) ---- */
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
  set(r, c, x) { while (this.v.length <= r) this.v.push([]); this.v[r][c] = x; this.ss.writes++; }
  getName() { return this.name; }
  getLastRow() { for (let r = this.v.length - 1; r >= 0; r--) if ((this.v[r] || []).some((x) => x !== '' && x != null)) return r + 1; return 0; }
  getLastColumn() { let m = 0; this.v.forEach((r) => { for (let c = r.length - 1; c >= 0; c--) if (r[c] !== '' && r[c] != null) { m = Math.max(m, c + 1); break; } }); return m; }
  getRange(r, c, nr, nc) { return new Range(this, r, c, nr, nc); }
  getDataRange() { return new Range(this, 1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
  appendRow(row) { const r = this.getLastRow(); row.forEach((x, c) => this.set(r, c, x)); }
  deleteRows(at, n) { this.v.splice(at - 1, n); }
  setFrozenRows() {}
}
class Book {
  constructor(id, tabs) { this.id = id; this.writes = 0; this.sheets = Object.keys(tabs).map((n) => new Sheet(this, n, tabs[n])); }
  getId() { return this.id; }
  getName() { return this.id; }
  getSheets() { return this.sheets.slice(); }
  getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }
  insertSheet(n) { const s = new Sheet(this, n, []); this.sheets.push(s); return s; }
  getSpreadsheetTimeZone() { return 'America/Los_Angeles'; }
}


const AFF = 'deanza-pbl';
const org = new Book('ORG', {
  Config: [['Key', 'Value'], ['club:' + AFF, JSON.stringify({clubName: 'De Anza PBL'})]],
  Teams: [['MemberName', 'Org', 'Track', 'Year', 'MBTI', 'LeadInterest', 'IsLead', 'Notes', 'Affiliation', 'Availability', 'Focus'],
    ['Ann Lee', 'Org 1', 'k', '', '', '', '', '', AFF]]
});
const CACHE = new Map();
const ctx = {
  console, Logger: {log() {}},
  SpreadsheetApp: {openById: () => org, getActive: () => org},
  LockService: {getScriptLock: () => ({hasLock: () => true, tryLock: () => true, waitLock() {}, releaseLock() {}})},
  PropertiesService: {getScriptProperties: () => ({getProperty: () => null, setProperty() {}, deleteProperty() {}})},
  ScriptApp: {getProjectTriggers: () => [], deleteTrigger() {}},
  DriveApp: {getFileById: () => ({getLastUpdated: () => new Date()})},
  Session: {getScriptTimeZone: () => 'America/Los_Angeles'},
  Utilities: {formatDate: (d) => new Date(d).toISOString(), getUuid: () => require('crypto').randomUUID(),
              DigestAlgorithm: {SHA_256: 'sha256'},
              computeDigest: (alg, s) => [...require('crypto').createHash('sha256').update(s).digest()],
              base64EncodeWebSafe: (b) => Buffer.from(b.map((x) => x & 255)).toString('base64url')},
  CacheService: {getScriptCache: () => ({get: (k) => (CACHE.has(k) ? CACHE.get(k) : null), put: (k, v) => CACHE.set(k, v), remove: (k) => CACHE.delete(k), getAll: () => ({}), putAll() {}})},
  ContentService: {MimeType: {JSON: 'json'}, createTextOutput: (s) => ({setMimeType: () => ({body: JSON.parse(s)})})}
};
vm.createContext(ctx);
const dir = path.join(__dirname, '..');
vm.runInContext(fs.readFileSync(path.join(dir, 'Code.gs'), 'utf8') + '\n' + fs.readFileSync(path.join(dir, 'Sync.gs'), 'utf8'), ctx);
let who = {ok: true, who: 'ann.lee@x.com', role: 'member', aff: AFF, name: 'Ann Lee'};
vm.runInContext('identify = function () { return __who(); };', Object.assign(ctx, {__who: () => who}));
const post = (action, payload, rid) => { ctx.TABS_ = {}; ctx.ROWS_ = {}; ctx.BOOK_ = null; return ctx.doPost({postData: {contents: JSON.stringify({action, payload, rid})}}).body; };
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok  ' + name); }

/* Count what reaches dispatch, and keep club-wide cache work out of the way. */
let runs = 0;
vm.runInContext('dispatch = function (a) { return __run(a); }; clubWide_ = function () { return false; };',
  Object.assign(ctx, {__run: (a) => { runs++; return {ok: true, action: a, n: runs}; }}));
const WRITE = Object.keys(ctx.NEEDS).find((a) => ctx.NEEDS[a] === 'member' && !ctx.READ_ONLY[a] && a !== 'batch' && a !== 'joinAffiliation');

test('a retried write with the same rid runs once and gets the first answer', () => {
  runs = 0;
  const a = post(WRITE, {}, 'abc123xyz'), b = post(WRITE, {}, 'abc123xyz');
  assert.equal(runs, 1);
  assert.deepEqual(a, b);
});

test('a new rid is a new write', () => {
  runs = 0;
  post(WRITE, {}, 'first0001'); post(WRITE, {}, 'second0001');
  assert.equal(runs, 2);
});

test('without a rid (older pages, scripts) every request runs', () => {
  runs = 0;
  post(WRITE, {}); post(WRITE, {});
  assert.equal(runs, 2);
});

test('another account reusing a rid is not answered from someone else', () => {
  runs = 0;
  post(WRITE, {}, 'shared0001');
  who = Object.assign({}, who, {who: 'bo.kim@x.com', name: 'Bo Kim'});
  const r = post(WRITE, {}, 'shared0001');
  assert.equal(runs, 2);
  assert.equal(r.n, 2);
});

test('reads ignore the rid', () => {
  runs = 0;
  post('myInbox', null, 'read00001'); post('myInbox', null, 'read00001');
  assert.equal(runs, 2);
});

test('a failed write is not remembered, so the retry runs', () => {
  vm.runInContext('dispatch = function (a) { return __run2(a); };', Object.assign(ctx, {__run2: () => { runs++; return runs === 1 ? {ok: false, error: 'Sheet busy'} : {ok: true}; }}));
  runs = 0;
  post(WRITE, {}, 'fail00001'); const r = post(WRITE, {}, 'fail00001');
  assert.equal(runs, 2);
  assert.ok(r.ok);
});

test('a write naming another club refreshes that club too', () => {
  const bumped = [];
  vm.runInContext('dispatch = function () { return {ok: true}; }; clubWide_ = function () { return true; }; bumpShared_ = function (a) { __b(a); }; clubSnapshot_ = function () {};',
    Object.assign(ctx, {__b: (a) => bumped.push(a)}));
  who = Object.assign({}, who, {role: 'master'});
  post('purgeClub', {code: 'Other-Club', confirm: 'other-club'});
  assert.deepEqual(bumped.sort(), [AFF, 'other-club'].sort());
  bumped.length = 0;
  post('purgeClub', {code: AFF});
  assert.deepEqual(bumped, [AFF]);
});

console.log('\n' + passed + ' passed');
