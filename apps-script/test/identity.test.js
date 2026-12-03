/* Identity: a self sign-up cannot take an address that signs in with Google,
   and a password added to a Google account follows that account's live role.
   node apps-script/test/identity.test.js */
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
const set = (code) => vm.runInContext(code, ctx);
let ROLES = {}, USER = null;
ctx.__roles = () => ROLES; ctx.__user = () => USER;
set("rolesMap_ = function () { return __roles(); }; readSession = function (t, full) { return full ? {user: 'pat@x.com', stamp: null} : 'pat@x.com'; }; findUser = function () { return __user(); };");
const MASTER = String(vm.runInContext('MASTER_EMAIL', ctx)).toLowerCase();

test('a linked password login follows the Roles tab, not the role stored when it was made', () => {
  USER = {username: 'pat@x.com', role: 'admin', createdBy: 'linked from Google', affiliation: AFF, first: 'Pat', last: 'Lee'};
  ROLES = {'pat@x.com': {aff: AFF, role: 'admin'}};
  assert.equal(ctx.identify({session: 's'}).role, 'admin');
  ROLES = {'pat@x.com': {aff: AFF, role: 'member'}};
  assert.equal(ctx.identify({session: 's'}).role, 'member', 'demoted');
  ROLES = {};
  assert.equal(ctx.identify({session: 's'}).role, 'member', 'removed');
});

test('accounts an officer made with a password keep their own Users role', () => {
  USER = {username: 'treasurer', role: 'admin', createdBy: 'off@x.com', affiliation: AFF, first: '', last: ''};
  ROLES = {};
  assert.equal(ctx.identify({session: 's'}).role, 'admin');
});

test('self sign-up refuses an address that signs in with Google, and the master\'s', () => {
  set("findAff = function () { return {code: '" + AFF + "', name: 'De Anza PBL', joinCode: 'J1'}; }; findUser = function () { return null; }; Utilities.sleep = function () {};");
  ROLES = {'pat@x.com': {aff: AFF, role: 'member'}};
  const base = {firstName: 'Mal', lastName: 'Lory', affiliation: AFF, joinCode: 'J1', dk: 'k', clientSalt: 's'};
  let r = ctx.doSignup(Object.assign({}, base, {email: 'pat@x.com'}));
  assert.equal(r.ok, false); assert.match(r.error, /Google/);
  r = ctx.doSignup(Object.assign({}, base, {email: MASTER}));
  assert.equal(r.ok, false);
});

test('a member cannot take a name another account in the club goes by', () => {
  set("profileName_ = function () { return ''; };");
  const sh = org.getSheetByName('Profiles') || org.insertSheet('Profiles');
  const cols = vm.runInContext('TAB.profiles.cols', ctx);
  sh.v = [cols.slice(), cols.map((c) => ({Email: 'jane@x.com', FirstName: 'Jane', LastName: 'Doe', Affiliation: AFF})[c] || '')];
  ctx.TABS_ = {}; ctx.ROWS_ = {};
  const id = {who: 'mal@x.com', role: 'member', aff: AFF, name: 'Mal Lory'};
  let r = ctx.dispatch('saveProfile', {firstName: 'jane', lastName: 'DOE'}, 'mal@x.com', 'member', id);
  assert.equal(r.ok, false); assert.match(r.error, /already goes by/);
  ctx.TABS_ = {}; ctx.ROWS_ = {};
  r = ctx.dispatch('saveProfile', {firstName: 'Mal', lastName: 'Lory'}, 'mal@x.com', 'member', id);
  assert.ok(r.ok, r.error);
  ctx.TABS_ = {}; ctx.ROWS_ = {};
  r = ctx.dispatch('saveProfile', {bday: 'tomorrow'}, 'mal@x.com', 'member', id);
  assert.equal(r.ok, false);
});

console.log('\n' + passed + ' passed');
