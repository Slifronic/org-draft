/* Roles: officers hand access on inside their own club, and no further.
   node apps-script/test/roles.test.js */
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
const AFF = 'deanza-pbl', OTHER = 'sjsu-pbl';
const org = new Book('ORG', {
  Config: [['Key', 'Value'], ['club:' + AFF, JSON.stringify({clubName: 'De Anza PBL'})]],
  Roles: [['Email', 'Role', 'GrantedBy', 'GrantedAt', 'Affiliation'],
    ['off@x.com', 'admin', 'm', '', AFF], ['mem@x.com', 'member', 'm', '', AFF], ['far@x.com', 'admin', 'm', '', OTHER]]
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
const roles = () => org.getSheetByName('Roles').v.slice(1).filter((r) => r[0]).map((r) => r[0] + ':' + r[1] + ':' + r[4]);
const call = (action, payload, who, role) => { ctx.TABS_ = {}; ctx.ROWS_ = {}; return ctx.dispatch(action, payload, who, role || 'admin', {who, role: role || 'admin', aff: AFF}); };
const MASTER = String(vm.runInContext('MASTER_EMAIL', ctx)).toLowerCase();

test('officers may now list, grant and remove roles (NEEDS)', () => {
  const N = vm.runInContext('NEEDS', ctx);
  assert.equal(N.setRole, 'admin'); assert.equal(N.removeRole, 'admin'); assert.equal(N.listRoles, 'admin');
  assert.equal(N.forkClub, 'master');
});

test('an officer makes a new officer in their own club', () => {
  const r = call('setRole', {email: 'New@X.com', role: 'admin'}, 'off@x.com');
  assert.ok(r.ok, r.error); assert.equal(r.aff, AFF);
  assert.ok(roles().includes('new@x.com:admin:' + AFF));
});

test('an officer promotes a member of their club, and can demote them again', () => {
  assert.ok(call('setRole', {email: 'mem@x.com', role: 'admin'}, 'off@x.com').ok);
  assert.ok(roles().includes('mem@x.com:admin:' + AFF));
  assert.ok(call('setRole', {email: 'mem@x.com', role: 'member'}, 'off@x.com').ok);
  assert.ok(roles().includes('mem@x.com:member:' + AFF));
});

test('an officer cannot grant master, touch another club, their own row, or the master account', () => {
  let r = call('setRole', {email: 'mem@x.com', role: 'master'}, 'off@x.com'); assert.equal(r.ok, false);
  r = call('setRole', {email: 'far@x.com', role: 'member'}, 'off@x.com'); assert.equal(r.ok, false); assert.match(r.error, /another club/);
  r = call('setRole', {email: 'off@x.com', role: 'member'}, 'off@x.com'); assert.equal(r.ok, false); assert.match(r.error, /own access/);
  r = call('setRole', {email: MASTER, role: 'member'}, 'off@x.com'); assert.equal(r.ok, false);
  r = call('setRole', {email: 'x@x.com', role: 'admin', club: OTHER}, 'off@x.com');
  assert.ok(r.ok); assert.equal(r.aff, AFF, 'a named club is ignored for officers');
  assert.ok(roles().includes('far@x.com:admin:' + OTHER), 'other club untouched');
});

test('removing: own club only, never yourself', () => {
  let r = call('removeRole', {email: 'far@x.com'}, 'off@x.com'); assert.equal(r.ok, false);
  r = call('removeRole', {email: 'off@x.com'}, 'off@x.com'); assert.equal(r.ok, false);
  r = call('removeRole', {email: 'new@x.com'}, 'off@x.com'); assert.ok(r.ok, r.error);
  assert.ok(!roles().some((x) => x.startsWith('new@x.com')));
  assert.ok(roles().includes('far@x.com:admin:' + OTHER));
});

test('the master still grants anywhere', () => {
  const r = call('setRole', {email: 'far@x.com', role: 'member'}, MASTER, 'master');
  assert.ok(r.ok, r.error); assert.ok(roles().includes('far@x.com:member:' + OTHER));
});

console.log('\n' + passed + ' passed');
