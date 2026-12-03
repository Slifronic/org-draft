/* Year sheets: this year's copies of the yearly sheets are readable and synced, last year's stop
   being synced in a new club year, and the sync forgets the old sheet when one changes.
   node apps-script/test/yearsheets.test.js */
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
  deleteRow(at) { this.v.splice(at - 1, 1); }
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
const AFF = 'deanza-pbl', NEW_ATT = 'N'.repeat(30), NEW_MASTER = 'M'.repeat(30);
const OLD_ATT = '11epr7XrJQbhJwWWnVH9pUsHlMZAx3XoUzjmYjVr5p3A', RECORDS = '19xazg1JCkQl-JJADMmgZqKfx0l35u1uNPct33MPcq8E';
const org = new Book('ORG', {
  Config: [['Key', 'Value'], ['club:' + AFF, JSON.stringify({clubName: 'De Anza PBL'})]],
  SyncBase: [['Affiliation', 'Domain', 'Key', 'Value', 'Ref'], [AFF, 'attendance', 'ann|10/29', 'Present', ''], [AFF, 'teams', 't1', 'x', ''], [AFF, 'discord', 'd1', 'y', '']]
});
const ctx = {
  console, Logger: {log() {}},
  SpreadsheetApp: {openById: () => org, getActive: () => org},
  LockService: {getScriptLock: () => ({hasLock: () => true, tryLock: () => true, waitLock() {}, releaseLock() {}})},
  PropertiesService: {getScriptProperties: () => ({getProperty: () => null, setProperty() {}, deleteProperty() {}})},
  ScriptApp: {getProjectTriggers: () => [], deleteTrigger() {}},
  DriveApp: {getFileById: () => ({getLastUpdated: () => new Date()})},
  Session: {getScriptTimeZone: () => 'America/Los_Angeles'},
  Utilities: {formatDate: (d) => new Date(d).toISOString(), getUuid: () => require('crypto').randomUUID()},
  CacheService: {getScriptCache: () => ({get: () => null, put() {}, remove() {}, getAll: () => ({}), putAll() {}})},
  ContentService: {MimeType: {JSON: 'json'}, createTextOutput: (s) => ({setMimeType: () => ({body: JSON.parse(s)})})}
};
vm.createContext(ctx);
const dir = path.join(__dirname, '..');
vm.runInContext(fs.readFileSync(path.join(dir, 'Code.gs'), 'utf8') + '\n' + fs.readFileSync(path.join(dir, 'Sync.gs'), 'utf8'), ctx);
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok  ' + name); }
const fresh = () => { ctx.TABS_ = {}; ctx.ROWS_ = {}; };
const save = (set, del) => { fresh(); return ctx.dispatch('setConfig', {__patch: 1, set: set || {}, was: {}, del: del || [], items: {}}, 'off@x.com', 'admin', {who: 'off@x.com', role: 'admin', aff: AFF}); };
const base = () => org.getSheetByName('SyncBase').v.slice(1).filter((r) => r[0]).map((r) => r[1]);

test('in 2026–27 the built-in sheets are synced, as before', () => {
  fresh(); const ids = ctx.syncIds_(AFF);
  assert.equal(ids.attendance, OLD_ATT); assert.equal(ids.records, RECORDS);
});

test('pasting this year\'s attendance sheet makes it readable and synced, and forgets the old sheet', () => {
  const r = save({yearSheets: {attendance: NEW_ATT, bogus: 'x'.repeat(30), master: 'not an id'}});
  assert.ok(r.ok, r.error);
  fresh();
  assert.ok(ctx.linkedIds_(AFF).includes(NEW_ATT));
  assert.ok(!ctx.linkedIds_(AFF).includes('x'.repeat(30)), 'unknown slots are ignored');
  assert.equal(ctx.syncIds_(AFF).attendance, NEW_ATT);
  assert.ok(!base().includes('attendance'), 'attendance memory cleared');
  assert.ok(base().includes('teams') && base().includes('discord'), 'other domains kept');
});

test('a new club year stops syncing last year\'s sheets but keeps the bot\'s records', () => {
  save({yearSheets: {}, year: '2027–28'});
  fresh(); const ids = ctx.syncIds_(AFF);
  assert.equal(ids.attendance, undefined); assert.equal(ids.master, undefined);
  assert.equal(ids.records, RECORDS);
  assert.ok(!base().includes('teams'), 'master-sheet memory cleared with the year');
  assert.ok(base().includes('discord'));
  save({yearSheets: {master: NEW_MASTER}});
  fresh(); assert.equal(ctx.syncIds_(AFF).master, NEW_MASTER);
});

test('the calendar feed leaves out 2026–27\'s built-in dates once the year moves on', () => {
  fresh(); ctx.readGcal_ = () => null;
  const evs = ctx.memberEvents_(AFF);
  assert.ok(!evs.some((e) => /^f26-/.test(e.id)));
});

console.log('\n' + passed + ' passed');
