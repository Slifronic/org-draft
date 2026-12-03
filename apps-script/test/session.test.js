/* Password sessions: a v2 session ends when the account's server salt changes
   (password reset or change, or the account deleted and made again); old v1
   sessions keep working until they expire; tampering is refused.
   node apps-script/test/session.test.js */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert'), crypto = require('crypto');

const bytes = (x) => Buffer.isBuffer(x) ? x : Buffer.from(Array.isArray(x) ? x.map((b) => b & 255) : String(x), 'utf8');
const ctx = {
  console, Logger: {log() {}},
  PropertiesService: {getScriptProperties: () => ({getProperty: (k) => k === 'SESSION_SECRET' ? 'test-secret' : null, setProperty() {}, deleteProperty() {}})},
  CacheService: {getScriptCache: () => ({get: () => null, put() {}, remove() {}, getAll: () => ({}), putAll() {}})},
  LockService: {getScriptLock: () => ({hasLock: () => true, tryLock: () => true, waitLock() {}, releaseLock() {}})},
  Session: {getScriptTimeZone: () => 'America/Los_Angeles'},
  Utilities: {
    getUuid: () => crypto.randomUUID(),
    formatDate: (d) => new Date(d).toISOString(),
    computeHmacSha256Signature: (v, k) => Array.from(crypto.createHmac('sha256', bytes(k)).update(bytes(v)).digest()),
    base64Encode: (v) => bytes(v).toString('base64'),
    base64EncodeWebSafe: (v) => bytes(v).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
    base64DecodeWebSafe: (s) => Array.from(Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
    newBlob: (b) => ({getDataAsString: () => Buffer.from(b).toString('utf8')})
  }
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8'), ctx);
let passed = 0;
function test(name, fn) { fn(); passed++; console.log('ok  ' + name); }

let USER = null;
ctx.__user = () => USER;
vm.runInContext("findUser = function () { return __user(); }; affForEmail = function () { return null; };", ctx);
const later = Date.now() + 3600e3;

test('a v2 session works until the password changes, then is refused', () => {
  USER = {username: 'treasurer', role: 'admin', createdBy: 'off@x.com', affiliation: 'deanza-pbl', serverSalt: 'aaaa-1111-bbbb-2222'};
  const tok = ctx.signSession('treasurer', later, ctx.sessionStamp_(USER));
  assert.match(tok, /^v2\./);
  assert.equal(ctx.identify({session: tok}).ok, true);
  USER = Object.assign({}, USER, {serverSalt: 'cccc-3333-dddd-4444'});
  const r = ctx.identify({session: tok});
  assert.equal(r.ok, false); assert.match(r.error, /password was changed/);
});

test('an old v1 session still works until it expires', () => {
  USER = {username: 'treasurer', role: 'admin', createdBy: 'off@x.com', affiliation: 'deanza-pbl', serverSalt: 'x'};
  assert.equal(ctx.identify({session: ctx.signSession('treasurer', later)}).ok, true);
  assert.equal(ctx.identify({session: ctx.signSession('treasurer', Date.now() - 1)}).ok, false);
});

test('a v2 body cannot be replayed as v1, and edited tokens are refused', () => {
  const tok = ctx.signSession('treasurer', later, 'abc');
  assert.equal(ctx.readSession('v1.' + tok.slice(3)), null);
  const p = tok.split('.');
  assert.equal(ctx.readSession(p[0] + '.' + p[1] + 'x.' + p[2]), null);
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.readSession(tok, true))), {user: 'treasurer', stamp: 'abc'});
});

console.log('\n' + passed + ' passed');
