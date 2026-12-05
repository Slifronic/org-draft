/**
 * The Org System — backend
 * ------------------------------------------------------------------
 * Deploy: Extensions > Apps Script from your club Sheet, paste this in,
 * then Deploy > New deployment > Web app,
 *   Execute as:      Me
 *   Who has access:  Anyone
 * "Anyone" is correct and is not a hole. It means Google will run this
 * script for an anonymous request; it does not mean the script trusts one.
 * Every request below must carry an ID token that Google signed, and the
 * role is looked up here from the Roles tab — never taken from the page.
 * Deploying "execute as user accessing" instead would break the plain
 * cross-origin fetch the page relies on, for no security gain.
 */

var CLIENT_ID    = '60468094639-p10c21qva7269q2p6lqhucg488g98caa.apps.googleusercontent.com';                        // <-- same OAuth Web client ID as index.html
var MASTER_EMAIL = 'bryguy.vo@gmail.com';     // <-- cannot be demoted or removed
var SHEET_ID     = '1FSS82LmwaoltYAZzEHLAvWsm9aWtlLDWWXf6cR_Xv30';                        // leave '' if this script is bound to the Sheet
/* A staging copy (its own project, pointed at a copy of the data sheet) sets
   this to true: it then sends no email, no phone notification, and never
   syncs with the chapter's real sheets, since the copied data holds real
   members' addresses and the real sheets' ids. The live backend keeps false. */
var STAGING      = false;

var RANK  = {none: 0, member: 1, admin: 2, master: 3};
var NEEDS = {
  whoami: 'member',      getAll: 'member',
  setTeams: 'admin',     addPointsBulk: 'admin',  addAttendanceBulk: 'admin',
  setConfig: 'admin',
  changePassword: 'member',
  /* Officers hand access on to the next board themselves (inside their own club; see setRole). */
  listRoles: 'admin',    setRole: 'admin',        removeRole: 'admin',
  listUsers: 'master',   createUser: 'master',    deleteUser: 'master',
  resetPassword: 'master', setUserRole: 'master',
  myProfile: 'member',   joinAffiliation: 'member',
  createAffiliation: 'master', updateAffiliation: 'master', deleteAffiliation: 'master',
  getProfile: 'member', saveProfile: 'member', setMyPassword: 'member',
  memberCard: 'member', formSchema: 'member', submitForm: 'member',
  listSignups: 'admin', deleteSignup: 'admin', setOrgName: 'member', pmSaveTeam: 'member',
  myFormAnswers: 'member', submitWork: 'member', calendarSync: 'admin',
  listSubmissions: 'admin', reviewSubmission: 'admin',
  formItems: 'admin', saveFormItems: 'admin',
  purgeClub: 'admin',
  clubRoster: 'admin', cloneForm: 'admin', republishForm: 'admin',
  forkClub: 'master',
  submitTeamRequest: 'member', withdrawTeamRequest: 'member', listTeamRequests: 'member',
  reviewTeamRequest: 'admin', editTeamRequest: 'admin', reviewSubmissions: 'admin', deleteTeamRequest: 'admin',
  syncMemberDrives: 'admin', ensureMyDrive: 'member',
  savePush: 'member', dropPush: 'member', testPush: 'member', googleSession: 'member',
  msgList: 'admin', msgSend: 'admin', msgCancel: 'admin', myInbox: 'member', sfCheck: 'member',
  linkedRead: 'admin', extRequest: 'member', extList: 'admin', extDecide: 'admin',
  syncStatus: 'admin', syncNow: 'admin', ticketList: 'admin', ticketDecide: 'admin', discordList: 'admin', discordLink: 'admin',
  rideList: 'member', rideSave: 'member', sbPicks: 'member', rideAssign: 'admin', rideSheet: 'admin', attMark: 'admin', batch: 'member', rideFormSetup: 'admin',
  formInfo: 'admin', formSuggest: 'admin', formWho: 'admin', myForms: 'member',
  /* EBOD training from a Drive folder, and QR check-in at meetings. */
  trainList: 'admin', trainMark: 'admin',
  ciStart: 'admin', ciTokens: 'admin', ciList: 'admin', ciEnd: 'admin', ciReview: 'admin', ciCheckIn: 'member'
};
/* The script runs as its owner, so anything it creates is owned by the master
   account and the officer who asked for it cannot open the form or read a
   single response. Sharing is what closes that, and it is done as editor
   rather than by transferring ownership on purpose: the club keeps its form
   and its answers when an officer graduates or is removed. */
function shareWithOfficers(fileIds, who) {
  var ok = [], failed = [];
  if (!who) return {shared: ok, failed: failed};
  fileIds.forEach(function (id) {
    if (!id) return;
    try { DriveApp.getFileById(id).addEditor(who); ok.push(id); }
    catch (e) { failed.push(String(e.message || e)); }
  });
  return {shared: ok, failed: failed};
}

/* Hand a file to the club's own Google account. The script's account is added
   as an editor before the transfer, because after it the script is no longer
   the owner and would otherwise lose the access it needs to publish the form
   and read the answers. Consumer accounts can refuse or defer a transfer, so a
   failure is reported rather than swallowed -- the file still exists and is
   still shared, it just did not change hands. */
function handOwnership(fileIds, newOwner) {
  var moved = [], failed = [];
  newOwner = String(newOwner || '').trim();
  if (!newOwner) return {moved: moved, failed: failed, skipped: true};
  if (newOwner.toLowerCase() === String(MASTER_EMAIL).toLowerCase())
    return {moved: moved, failed: failed, skipped: true};
  fileIds.forEach(function (fid) {
    if (!fid) return;
    try {
      var f = DriveApp.getFileById(fid);
      try { f.addEditor(MASTER_EMAIL); } catch (e) {}
      f.setOwner(newOwner);
      moved.push(fid);
    } catch (e) {
      failed.push(String(e.message || e));
    }
  });
  return {moved: moved, failed: failed, skipped: false};
}

/* A form copied through Drive arrives unpublished. Google's newer Forms
   publishing model then serves "This document is not published" on the very
   URL getPublishedUrl() hands back, which is exactly what a club sees when it
   opens its brand new form. The method names differ across Apps Script
   runtimes, so each is feature-detected and each failure is reported rather
   than swallowed -- a form that silently is not accepting answers is worse
   than one that says so. */
function publishForm(form) {
  var did = [], failed = [];
  if (typeof form.setPublished === 'function') {
    try { form.setPublished(true); did.push('published'); }
    catch (e) { failed.push('setPublished: ' + e.message); }
  }
  if (typeof form.setPublishedAudience === 'function') {
    try { form.setPublishedAudience('ANYONE'); did.push('audience=anyone'); }
    catch (e) { failed.push('setPublishedAudience: ' + e.message); }
  }
  try { form.setAcceptingResponses(true); did.push('accepting responses'); }
  catch (e) { failed.push('setAcceptingResponses: ' + e.message); }
  try { form.setRequireLogin(false); did.push('no sign-in required'); }
  catch (e) { /* consumer accounts reject this; not fatal */ }
  return {did: did, failed: failed};
}

/* ---------------- one-time authorisation ----------------
   Run this once from the editor after pasting or changing this file, and
   accept the prompt. Verifying a sign-in means calling Google's tokeninfo
   endpoint, which needs the script.external_request scope; a deployment
   authorised under an older version of this file will not have it, and every
   signed-in request fails with "You do not have permission to call
   UrlFetchApp.fetch" until someone grants it. It is deliberately the first
   function in the file so the editor's Run menu selects it by default. */
function authorize() {
  var r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=x',
                            {muteHttpExceptions: true});
  var sheets = book().getSheets().length;
  CacheService.getScriptCache().put('authcheck', '1', 10);
  var l = LockService.getScriptLock(); l.waitLock(2000); l.releaseLock();
  /* Apps Script works out which scopes to ask for from the calls it can see,
     so this has to perform the same writes cloneForm does, not just reads.
     Reading the template only earned drive.readonly, and makeCopy needs
     drive -- which is why the first real attempt still failed. Doing the
     whole sequence here and throwing the results away both requests the
     right scopes and proves the path works before a club depends on it. */
  var tpl  = DriveApp.getFileById(FORM_TEMPLATE_ID).getName();
  var q    = FormApp.openById(FORM_TEMPLATE_ID).getItems().length;
  var copy = DriveApp.getFileById(FORM_TEMPLATE_ID).makeCopy('Scope check \u2014 safe to delete');
  var form = FormApp.openById(copy.getId());
  var ss   = SpreadsheetApp.create('Scope check \u2014 safe to delete');
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  var pubres = publishForm(form);
  var pub  = form.getPublishedUrl();
  /* Fetch the published URL before throwing the copy away. Asking Google
     whether the form is reachable is the only check that means anything --
     setPublished can return without error and still leave "This document is
     not published" on the page a club would open. */
  var vis = 'not checked', got = -1;
  try {
    var chk = UrlFetchApp.fetch(pub, {muteHttpExceptions: true, followRedirects: true});
    got = chk.getResponseCode();
    var body = chk.getContentText();
    vis = (got === 200 && body.indexOf('not published') < 0) ? 'REACHABLE'
        : (body.indexOf('not published') > -1 ? 'STILL UNPUBLISHED' : 'HTTP ' + got);
  } catch (e) { vis = 'fetch failed: ' + e.message; }
  Logger.log('Publish step -- did: ' + pubres.did.join(', ') +
             (pubres.failed.length ? ' | FAILED: ' + pubres.failed.join(' ; ') : '') +
             '\nPublished URL: ' + pub +
             '\nRespondent view: ' + vis + ' (HTTP ' + got + ')');
  DriveApp.getFileById(copy.getId()).setTrashed(true);
  DriveApp.getFileById(ss.getId()).setTrashed(true);
  Logger.log('Authorised. tokeninfo reachable (HTTP ' + r.getResponseCode() +
             '), ' + sheets + ' sheets visible, cache and lock OK. ' +
             'Template \"' + tpl + '\" readable with ' + q + ' questions. ' +
             'Copy, response sheet and link all succeeded (' + pub.slice(0, 48) +
             '...) and both test files were trashed.');
}

/* Every account, merged from the two doors people come in through: a password
   row in Users, or a Google address in Roles. Profiles supplies the name and
   photo they set afterwards. Pass an affiliation to get just that club, or
   null for the whole system. Returns nothing credential-shaped -- no hash, no
   salt, no token -- because both callers hand this straight to a browser. */
function accountsFor(only) {
  var affNames = {};
  allAffiliations().forEach(function (a) { affNames[a.code] = a.name; });
  var profs = {};
  readTab('profiles').forEach(function (r) {
    profs[String(r.Email).toLowerCase() + '|' + normAff(r.Affiliation)] =
      {first: r.FirstName, last: r.LastName, photo: r.Photo,
       /* The onboarding answers, so officers can form Orgs straight from the
          people who signed up. Only ever returned to admin-level callers
          (clubRoster, listSignups); memberCard picks its own fields. */
       year: r.Year, track: r.Track, mbti: r.MBTI, avail: r.Availability,
       notes: r.FormNotes, prefs: r.Prefs};
  });
  var out = [];
  function push(who, kind, a, pr, r, joined, how, email) {
    if (only && a !== normAff(only)) return;
    out.push({who: who, kind: kind,
              first: capName_(r.FirstName || pr.first || ''), last: capName_(r.LastName || pr.last || ''),
              email: email, role: String(r.Role || 'member').toLowerCase(),
              aff: a, affName: affNames[a] || a, joined: joined || '',
              how: how || '', photo: pr.photo || '',
              year: String(pr.year || ''), track: String(pr.track || ''), mbti: fmtMbti_(pr.mbti),
              avail: String(pr.avail || ''), notes: String(pr.notes || ''), prefs: String(pr.prefs || '')});
  }
  readTab('users').forEach(function (r) {
    if (!r.Username) return;
    var a = normAff(r.Affiliation || DEFAULT_AFF);
    push(String(r.Username), 'password', a,
         profs[String(r.Username).toLowerCase() + '|' + a] || {}, r,
         r.CreatedAt, r.CreatedBy, r.Email || r.Username);
  });
  readTab('roles').forEach(function (r) {
    if (!r.Email) return;
    var a = normAff(r.Affiliation || DEFAULT_AFF);
    push(String(r.Email), 'google', a,
         profs[String(r.Email).toLowerCase() + '|' + a] || {}, r,
         r.GrantedAt, r.GrantedBy, String(r.Email));
  });

  /* The master holds no row in Roles -- the address is set in the script --
     so they were absent from every club's roster while being the one person
     who belongs to all of them. They show up as a member of the club being
     listed, with whatever name and photo they saved there, and keep the
     master role rather than being shown as an ordinary member. */
  var mE = String(MASTER_EMAIL).toLowerCase();
  if (mE) {
    var mA = only ? normAff(only) : DEFAULT_AFF;
    var mp = profs[mE + '|' + mA] || {};
    out.push({who: mE, kind: 'google', first: mp.first || '', last: mp.last || '',
              email: mE, role: 'master', aff: mA,
              affName: only ? (affNames[mA] || mA) : 'every club',
              joined: '', how: 'script', photo: mp.photo || '', isMaster: true});
  }
  return out;
}

/* 'login' is deliberately absent: it is the one action that runs before any
   identity exists, and it is handled ahead of the permission check. */

/* Password handling. Apps Script has no bcrypt/scrypt/argon2, and its crypto
   calls carry roughly 2ms of fixed overhead each, so an iterated KDF here is
   impractical -- 6000 rounds measured at twelve seconds per login.
   So the stretching happens in the browser instead: it runs PBKDF2-SHA256 at
   PBKDF2_ITERS over the password and sends only the derived key. Two things
   follow. The server never receives the password at all, and the work factor
   is set by a fast native implementation rather than by what Apps Script can
   afford. The server still salts and hashes what it receives, so the sheet
   never holds anything replayable on its own. */
var PBKDF2_ITERS = 210000;
var PW_MIN = 10;
var MAX_FAILS = 8;              // consecutive failures before a lockout
var LOCKOUT_MS = 15 * 60 * 1000;
var SESSION_MS = 7 * 24 * 60 * 60 * 1000;
/* Affiliation is appended to every tab that holds club data, and is always the
   LAST column, so a sheet written by an earlier version can be upgraded by
   adding cells rather than being rebuilt. One spreadsheet now holds several
   clubs side by side; nothing is read or written without a scope. */
var TAB = {
  roles:      {name: 'Roles',      cols: ['Email', 'Role', 'GrantedBy', 'GrantedAt', 'Affiliation']},
  /* Availability (Fall 2026) is appended after Affiliation rather than before
     it: ensureHeader widens a sheet in place only when the old header is a
     prefix of the new one, so inserting would archive the live Teams tab. */
  teams:      {name: 'Teams',      cols: ['MemberName', 'Org', 'Track', 'Year', 'MBTI', 'LeadInterest', 'IsLead', 'Notes', 'Affiliation',
                                          'Availability', 'Focus']},
  pointsLog:  {name: 'PointsLog',  cols: ['Timestamp', 'MemberName', 'ActionId', 'ActionLabel', 'Points', 'Track', 'Org', 'Affiliation']},
  /* Status and Note (Nov 2026) come from the chapter's attendance sheet through Sync.gs:
     "Present", "Excused Late"... and absences, which getAll never counts as a check-in. */
  attendance: {name: 'Attendance', cols: ['Timestamp', 'MemberName', 'EventLabel', 'Track', 'Org', 'Affiliation', 'Status', 'Note']},
  roster:     {name: 'Form Responses 1', cols: null, readOnly: true},
  config:     {name: 'Config',     cols: ['Key', 'Value']},
  /* New fields are appended, never inserted, so an existing Users sheet is
     widened in place and nobody's account is archived by an upgrade. */
  users:      {name: 'Users',      cols: ['Username', 'ClientSalt', 'ServerSalt', 'Hash', 'Iterations',
                                          'Role', 'FailCount', 'LockedUntil', 'CreatedBy', 'CreatedAt', 'Affiliation',
                                          'FirstName', 'LastName', 'Email']},
  affiliations: {name: 'Affiliations', cols: ['Code', 'Name', 'JoinCode', 'CreatedBy', 'CreatedAt']},
  /* Per-person editable details, separate from credentials so a Google user
     who has no Users row still has somewhere to keep a name and a picture. */
  submissions:{name: 'Submissions', cols: ['Affiliation', 'WorkId', 'WorkTitle', 'MemberName', 'Org',
                                           'FileId', 'FileName', 'FileUrl', 'SubmittedAt', 'Revision',
                                           'Status', 'Points', 'ReviewedBy', 'ReviewedAt', 'Comment',
                                           'FirstAt']},
  profiles:   {name: 'Profiles',   cols: ['Email', 'Affiliation', 'FirstName', 'LastName', 'Photo',
                                          'Year', 'Track', 'MBTI', 'LeadInterest', 'FormNotes', 'FormAt',
                                          'Birthday', 'Availability', 'Prefs']},
  /* One row per phone (or browser) a member turned notifications on from.
     Sub is the browser's subscription as JSON: its endpoint and keys are
     only good for sending that device a message, through api/push. */
  push:       {name: 'Push',       cols: ['Affiliation', 'Email', 'Name', 'Endpoint', 'Sub', 'CreatedAt']},
  /* Two-way sync with the chapter's sheets (Sync.gs): what both sides last
     agreed on, every copy it made, the bot's attendance tickets, and the
     bot's verified Discord profiles linked to members. */
  syncBase:   {name: 'SyncBase',   cols: ['Affiliation', 'Domain', 'Key', 'Value', 'Ref']},
  syncLog:    {name: 'SyncLog',    cols: ['At', 'Affiliation', 'Domain', 'Key', 'Direction', 'From', 'To', 'Why']},
  tickets:    {name: 'Tickets',    cols: ['Affiliation', 'TicketId', 'Meeting', 'Name', 'DiscordId', 'Username', 'Type', 'Label',
                                          'Reason', 'Status', 'OpenedAt', 'DecidedBy', 'DecidedAt', 'Thread']},
  discord:    {name: 'Discord',    cols: ['Affiliation', 'DiscordId', 'Username', 'Name', 'Major', 'CWID', 'VerifiedAt',
                                          'MemberName', 'MatchedBy', 'UpdatedAt']}
};
var DEFAULT_AFF = 'default';
/* The form every club starts from. Copied per club rather than shared, so one
   club editing its questions cannot change another club's form. */
var FORM_TEMPLATE_ID = '1J1Y-GqHHukEvjBSC12yN2rfcRpBxPXWkhY0Ve0JbRZ0';


/* ---------------- plumbing ---------------- */

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
/* Opening the spreadsheet costs a round trip inside Google every time, and one
   request used to open it once per tab it touched. One execution, one open. */
var BOOK_ = null;
function book() {
  if (!BOOK_) BOOK_ = SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActive();
  return BOOK_;
}
/* The Users sheet holds credentials, so its column order is load-bearing: read
   it with the wrong layout and every login silently fails against the wrong
   cell. If the header does not match what this version expects, the old sheet
   is renamed and kept rather than deleted -- nobody should lose data to a
   schema change they did not know was happening -- and a clean one is started.
   Accounts on the archived sheet need recreating; that is deliberate, because
   a credential read out of the wrong column is worse than an absent one. */
/* Every tab's header is checked against what this version expects. Columns
   added at the end are filled in place, because that is a widening and loses
   nothing. Anything else is a genuine mismatch: the old sheet is renamed and
   kept -- nobody should lose data to a schema change they did not know was
   happening -- and a clean one started. */
function ensureHeader(sh, cols, name, ss) {
  var width = Math.max(cols.length, sh.getLastColumn() || 0);
  var head = sh.getLastRow() ? sh.getRange(1, 1, 1, width).getValues()[0] : [];
  var blank = true;
  for (var b = 0; b < head.length; b++) if (String(head[b]) !== '') { blank = false; break; }
  if (blank) {
    sh.getRange(1, 1, 1, cols.length).setValues([cols]);
    sh.setFrozenRows(1);
    return sh;
  }
  /* head was read at the NEW width, so it is padded with blanks wherever this
     version added a column. Comparing against those blanks would make every
     append look like a mismatch and archive a perfectly good sheet -- which is
     exactly what happened to the Users tab once. Measure the real header
     first, then compare only that far. */
  var lastReal = 0;
  for (var k = 0; k < head.length; k++) if (String(head[k]) !== '') lastReal = k + 1;

  var isPrefix = true;
  for (var i = 0; i < lastReal && i < cols.length; i++)
    if (String(head[i]) !== cols[i]) { isPrefix = false; break; }
  if (isPrefix && lastReal <= cols.length) {
    for (var j = lastReal; j < cols.length; j++)
      sh.getRange(1, j + 1).setValue(cols[j]);
    return sh;
  }
  if (isPrefix) return sh;   // sheet has extra columns of its own; leave them
  sh.setName(name + ' (old ' + Utilities.formatDate(new Date(), 'UTC', 'yyyyMMdd-HHmmss') + ')');
  var fresh = ss.insertSheet(name);
  fresh.getRange(1, 1, 1, cols.length).setValues([cols]);
  fresh.setFrozenRows(1);
  return fresh;
}

/* Per-execution memo. A request reads 'config' three or four times and each
   read re-checked the header and re-pulled the whole tab. Reads are shared
   for the length of one request; anything that asks for a tab through tab()
   may be about to write to it, so that drops the cached rows for that tab. */
var TABS_ = {}, ROWS_ = {};
function tab(key) {
  delete ROWS_[key];
  return tabRead_(key);
}
function tabRead_(key) {
  if (TABS_.hasOwnProperty(key)) return TABS_[key];
  return (TABS_[key] = tabOpen_(key));
}
function tabOpen_(key) {
  var spec = TAB[key], ss = book(), sh = ss.getSheetByName(spec.name);
  if (!sh) {
    // The Form response tab belongs to the Form; never conjure a fake one.
    if (spec.readOnly) return null;
    sh = ss.insertSheet(spec.name);
    sh.getRange(1, 1, 1, spec.cols.length).setValues([spec.cols]);
    sh.setFrozenRows(1);
    return sh;
  }
  if (!spec.cols) return sh;
  return ensureHeader(sh, spec.cols, spec.name, ss);
}
function usersSheet() { return tab('users'); }

/* Reads a tab and keeps only the rows belonging to one affiliation. Rows
   written before affiliations existed have a blank one and belong to the
   default club, so an existing roster keeps working. */
function readScoped(key, aff) {
  aff = String(aff || DEFAULT_AFF).toLowerCase();
  return readTab(key).filter(function (r) {
    var a = String(r.Affiliation || DEFAULT_AFF).toLowerCase();
    return a === aff;
  });
}
/* Rows are only shared within a read-only request. A write request reads its
   own writes back, and holding stale rows there is how a duplicate slips in. */
var MEMO_ROWS_ = false;
function readTab(key) {
  if (!MEMO_ROWS_) return readTabFresh_(key);
  if (ROWS_.hasOwnProperty(key)) return ROWS_[key].slice();
  var rows = readTabFresh_(key);
  ROWS_[key] = rows;
  return rows.slice();
}
function readTabFresh_(key) {
  var sh = tabRead_(key);
  if (!sh) return [];
  var values = sh.getDataRange().getValues();
  if (values.length < 2) return [];
  var head = values[0], rows = [];
  for (var i = 1; i < values.length; i++) {
    var o = {}, blank = true;
    for (var c = 0; c < head.length; c++) {
      var v = values[i][c];
      o[head[c]] = v;
      if (v !== '' && v !== null) blank = false;
    }
    /* A row that simply repeats the header is not a member. */
    var echoesHeader = true;
    for (var d = 0; d < head.length; d++)
      if (String(values[i][d]) !== String(head[d])) { echoesHeader = false; break; }
    if (!blank && !echoesHeader) rows.push(o);
  }
  return rows;
}
function appendRows(key, objs) {
  if (!objs || !objs.length) return 0;
  var sh = tab(key), cols = TAB[key].cols;
  var block = objs.map(function (o) {
    return cols.map(function (c) { return o[c] === undefined ? '' : o[c]; });
  });
  sh.getRange(sh.getLastRow() + 1, 1, block.length, cols.length).setValues(block);
  return block.length;
}

/* ---------------- identity ----------------
   The token is verified by Google, not by us: tokeninfo checks the signature
   against Google's keys and rejects anything expired or altered. We then check
   the audience ourselves, because a validly-signed token minted for somebody
   else's app must not be accepted here. Verified results are cached briefly so
   a burst of writes doesn't mean a round trip each. */

function verifiedEmail(token) {
  var v = verifiedToken_(token);
  return v ? v.email : null;
}
/* The verified address, plus the name on the Google account. The name is
   what a Google member is known by until they put one on their profile;
   without it they were known only by their address, and nothing filed under
   their name -- their Org, teams, hand-ins -- ever matched them. */
function verifiedToken_(token) {
  if (!token) return null;
  if (!CLIENT_ID) return null;

  var cache = CacheService.getScriptCache();
  var key = 'tok2_' + Utilities.base64Encode(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  var hit = cache.get(key);
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }

  var res = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token),
    {muteHttpExceptions: true});
  if (res.getResponseCode() !== 200) return null;

  var p;
  try { p = JSON.parse(res.getContentText()); } catch (e) { return null; }

  if (p.aud !== CLIENT_ID) return null;
  if (p.iss !== 'accounts.google.com' && p.iss !== 'https://accounts.google.com') return null;
  if (String(p.email_verified) !== 'true') return null;
  if (!p.email) return null;

  var v = {email: String(p.email).toLowerCase(), name: String(p.name || '').slice(0, 80)};
  cache.put(key, JSON.stringify(v), 300);
  return v;
}

/* ---------------- passwords & sessions ----------------
   Sessions are stateless: a signed string, not a row. The signature is an
   HMAC over "username|expiry" using a secret generated once and kept in Script
   Properties, so the sheet never holds anything that can be replayed and there
   is no session table to prune. Changing the secret logs everyone out. */

function sessionSecret() {
  var props = PropertiesService.getScriptProperties();
  var k = props.getProperty('SESSION_SECRET');
  if (!k) {
    k = Utilities.base64Encode(Utilities.getUuid() + '|' + Utilities.getUuid());
    props.setProperty('SESSION_SECRET', k);
  }
  return k;
}
function b64url(bytesOrString) {
  return Utilities.base64EncodeWebSafe(bytesOrString).replace(/=+$/, '');
}
/* v2 sessions carry a stamp of the account's server salt, which a password
   reset or change replaces and a deleted-and-remade account never shares, so
   either ends every session signed before it. v1 sessions (no stamp) are
   still read until they expire on their own, so nobody is signed out by the
   change itself. */
function sessionStamp_(rec) { return String((rec && rec.serverSalt) || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 12); }
function signSession(username, expiresAt, stamp) {
  var body = b64url(username + '|' + expiresAt + (stamp ? '|' + stamp : ''));
  /* v2 signs its version prefix too, so a v2 body cannot be replayed as v1. */
  var mac = b64url(Utilities.computeHmacSha256Signature(stamp ? 'v2.' + body : body, sessionSecret()));
  return (stamp ? 'v2.' : 'v1.') + body + '.' + mac;
}
/* Returns the username (or, with full, {user, stamp}; stamp is null for v1),
   or null for anything altered, expired or malformed. */
function readSession(tok, full) {
  var t = String(tok || ''), v2 = t.indexOf('v2.') === 0;
  if (!v2 && t.indexOf('v1.') !== 0) return null;
  var parts = t.split('.');
  if (parts.length !== 3) return null;
  var expect = b64url(Utilities.computeHmacSha256Signature(v2 ? 'v2.' + parts[1] : parts[1], sessionSecret()));
  if (parts[2] !== expect) return null;
  var raw;
  try { raw = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[1])).getDataAsString(); }
  catch (e) { return null; }
  var stamp = null;
  if (v2) { var j = raw.lastIndexOf('|'); if (j < 0) return null; stamp = raw.slice(j + 1); raw = raw.slice(0, j); if (!stamp) return null; }
  var i = raw.lastIndexOf('|');
  if (i < 0) return null;
  var user = raw.slice(0, i).toLowerCase(), exp = Number(raw.slice(i + 1));
  if (!exp || exp < Date.now()) return null;
  return full ? {user: user, stamp: stamp} : user;
}

/* A Google sign-in kept for the home-screen app. There, Google's sign-in can
   only come back by a full-page redirect, so the hour-long Google token cannot
   be quietly renewed the way the browser tab does; the app swaps it for one
   of these instead. Signed like a password session but over a "g|" prefix,
   so neither kind can be passed off as the other. It proves an address and
   nothing more: the club and role are looked up again on every request. The
   app asks for a fresh one each time it opens, so only a month of not
   opening it signs a member out. */
var GSESSION_MS = 30 * 24 * 60 * 60 * 1000;
function signGoogleSession_(email, expiresAt) {
  var body = b64url(String(email).toLowerCase() + '|' + expiresAt);
  return 'g1.' + body + '.' + b64url(Utilities.computeHmacSha256Signature('g|' + body, sessionSecret()));
}
function readGoogleSession_(tok) {
  var parts = String(tok || '').split('.');
  if (parts.length !== 3 || parts[0] !== 'g1') return null;
  if (parts[2] !== b64url(Utilities.computeHmacSha256Signature('g|' + parts[1], sessionSecret()))) return null;
  var raw;
  try { raw = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[1])).getDataAsString(); }
  catch (e) { return null; }
  var i = raw.lastIndexOf('|');
  if (i < 0) return null;
  var email = raw.slice(0, i), exp = Number(raw.slice(i + 1));
  if (!exp || exp < Date.now() || email.indexOf('@') < 1) return null;
  return email.toLowerCase();
}

/* One cheap hash: the expensive stretching already happened in the browser. */
function hashDk(dk, serverSalt) {
  return Utilities.base64Encode(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, String(serverSalt) + '|' + String(dk), Utilities.Charset.UTF_8));
}
/* An unknown username must still get a salt, and the same one every time, or
   the reply becomes an oracle for which accounts exist. Deriving it from the
   session secret makes it stable and unguessable without leaking anything. */
function saltFor(username) {
  var rec = findUser(username);
  if (rec && rec.clientSalt) return {salt: rec.clientSalt, iterations: rec.iters};
  return {salt: b64url(Utilities.computeHmacSha256Signature('salt:' + normUser(username), sessionSecret())),
          iterations: PBKDF2_ITERS};
}
function normUser(u) { return String(u || '').toLowerCase().trim(); }

/* Finds a user row, addressed by column NAME rather than position. This table
   holds credentials, and reading a credential out of the wrong column is the
   kind of bug that fails silently and looks like a wrong password, so the
   layout is never assumed -- reorder or insert a column and this still reads
   the right cells. */
/* ---------------- affiliations ---------------- */
function normAff(a) { return String(a || '').toLowerCase().trim().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-'); }
function allAffiliations() {
  return readTab('affiliations').filter(function (r) { return r.Code; }).map(function (r) {
    return {code: normAff(r.Code), name: String(r.Name || r.Code), joinCode: String(r.JoinCode || '')};
  });
}
function findAff(code) {
  var c = normAff(code), all = allAffiliations();
  for (var i = 0; i < all.length; i++) if (all[i].code === c) return all[i];
  return null;
}
/* The affiliation a Google address belongs to, from the Roles tab. Every
   signed-in request asks, so the tab is read once and kept for five minutes;
   any write through the page drops the copy (see doPost). An edit made
   straight in the sheet shows within those five minutes. */
function affForEmail(email) {
  var e = String(email || '').toLowerCase().trim();
  return rolesMap_()[e] || null;
}
function rolesMap_() {
  var c = null, hit = null;
  try { c = CacheService.getScriptCache(); hit = c.get('rolesmap'); } catch (err) {}
  if (hit) { try { return JSON.parse(hit); } catch (err) {} }
  var m = {};
  readTab('roles').forEach(function (r) {
    var e = String(r.Email || '').toLowerCase().trim();
    if (e && !m[e]) m[e] = {aff: normAff(r.Affiliation || DEFAULT_AFF), role: String(r.Role || 'member').toLowerCase()};
  });
  try { var j = JSON.stringify(m); if (c && j.length < 90000) c.put('rolesmap', j, 300); } catch (err) {}
  return m;
}
function dropRoles_() { try { CacheService.getScriptCache().remove('rolesmap'); } catch (err) {} }

function findUser(username) {
  var u = normUser(username);
  if (!u) return null;
  var sh = usersSheet(), vals = sh.getDataRange().getValues();
  if (vals.length < 2) return null;
  var idx = {}, head = vals[0];
  for (var c = 0; c < head.length; c++) idx[String(head[c])] = c;
  if (idx.Username === undefined) return null;
  for (var i = 1; i < vals.length; i++) {
    if (normUser(vals[i][idx.Username]) !== u) continue;
    var g = function (name) {
      var k = idx[name];
      return k === undefined ? '' : vals[i][k];
    };
    return {row: i + 1, username: u, col: idx, sheet: sh,
            clientSalt: g('ClientSalt'), serverSalt: g('ServerSalt'), hash: g('Hash'),
            affiliation: normAff(g('Affiliation') || DEFAULT_AFF),
            iters: Number(g('Iterations')) || PBKDF2_ITERS,
            first: String(g('FirstName') || ''), last: String(g('LastName') || ''),
            email: String(g('Email') || ''),
            role: String(g('Role') || 'member').toLowerCase(),
            createdBy: String(g('CreatedBy') || ''),
            fails: Number(g('FailCount')) || 0,
            lockedUntil: Number(g('LockedUntil')) || 0};
  }
  return null;
}
/* Writes by column name too, for the same reason. */
function setUserField(rec, name, value) {
  var k = rec.col[name];
  if (k === undefined) return;
  rec.sheet.getRange(rec.row, k + 1).setValue(value);
}

/* The one place a password is checked. Never logs the password, and reports
   the same message for an unknown user and a wrong password so the endpoint
   cannot be used to enumerate who has an account. */
function doLogin(payload) {
  var u = normUser((payload || {}).username);
  var dk = String((payload || {}).dk || '');
  var generic = {ok: false, error: 'That username and password do not match.'};
  if (!u || !dk) return generic;

  var rec = findUser(u);
  if (!rec) { Utilities.sleep(250); return generic; }

  if (rec.lockedUntil && rec.lockedUntil > Date.now()) {
    return {ok: false, error: 'Too many failed attempts. Try again in ' +
      Math.ceil((rec.lockedUntil - Date.now()) / 60000) + ' minutes.'};
  }
  if (hashDk(dk, rec.serverSalt) !== rec.hash) {
    var fails = rec.fails + 1;
    setUserField(rec, 'FailCount', fails);
    if (fails >= MAX_FAILS) setUserField(rec, 'LockedUntil', Date.now() + LOCKOUT_MS);
    Utilities.sleep(250);
    return generic;
  }
  setUserField(rec, 'FailCount', 0);
  setUserField(rec, 'LockedUntil', '');
  var exp = Date.now() + SESSION_MS;
  var full = (rec.first + ' ' + rec.last).trim();
  return {ok: true, session: signSession(rec.username, exp, sessionStamp_(rec)), role: rec.role,
          username: rec.username, name: full || rec.username,
          email: rec.email || '', aff: rec.affiliation,
          affName: (findAff(rec.affiliation) || {}).name || rec.affiliation,
          expires: exp};
}

/* Self-service sign-up. Anyone may create an account, but only into an
   affiliation whose join code they can produce, and only ever as a member --
   role is not something a stranger gets to choose. */
/* The account is keyed by email address, because that is the thing a member
   already knows and cannot accidentally pick twice. First and last name are
   kept separately so the roster can be matched on a real name rather than a
   login handle. */
function doSignup(payload) {
  var p = payload || {};
  var first = capName_(p.firstName);
  var last  = capName_(p.lastName);
  var email = String(p.email || '').toLowerCase().trim();
  var aff = findAff(p.affiliation);
  var given = String(p.joinCode || '').trim();

  if (!first) return {ok: false, error: 'Enter your first name.'};
  if (!last)  return {ok: false, error: 'Enter your last name.'};
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))
    return {ok: false, error: 'Enter a valid email address.'};
  if (!aff) return {ok: false, error: 'Pick the club you are joining.'};
  if (!p.dk || !p.clientSalt) return {ok: false, error: 'The browser did not send a derived key.'};

  /* Wrong code and unknown club answer the same way, and both pause, so the
     endpoint cannot be used to hunt for valid codes. */
  if (String(aff.joinCode) !== given) {
    Utilities.sleep(400);
    return {ok: false, error: 'That join code does not match this club.'};
  }
  if (findUser(email)) return {ok: false, error: 'There is already an account for that email.'};
  /* A password account's identity is the email typed here, unverified. An
     address that already signs in with Google (or the master's) would have
     become that person: their profile, hand-ins, Drive folder and inbox. */
  if (email === String(MASTER_EMAIL).toLowerCase() || affForEmail(email))
    return {ok: false, error: 'That address signs in with Google. Use "Sign in with Google", then set a password on your profile if you want one.'};

  var ssalt = Utilities.getUuid();
  tab('users').appendRow([email, String(p.clientSalt), ssalt, hashDk(p.dk, ssalt),
                          Number(p.iterations) || PBKDF2_ITERS, 'member', 0, '',
                          'self sign-up', new Date(), aff.code, first, last, email]);
  bumpShared_(aff.code);
  var exp = Date.now() + SESSION_MS;
  return {ok: true, session: signSession(email, exp, sessionStamp_({serverSalt: ssalt})), role: 'member',
          username: email, name: (first + ' ' + last).trim(), email: email,
          aff: aff.code, affName: aff.name, expires: exp};
}

/* ---------------- one identity, two doors ----------------
   A request proves who it is with either a Google ID token or a session from
   a password login. Everything downstream sees the same {who, role} shape and
   does not care which door was used. */
function identify(body) {
  /* The home-screen app's Google session (see googleSession). It stands in
     for the Google token, and everything after it is the same Google path:
     the club and role are looked up again on every request. */
  if (body.session && String(body.session).indexOf('g1.') === 0) {
    var gEmail = readGoogleSession_(body.session);
    if (!gEmail) return {ok: false, error: 'Your session expired. Sign in again.'};
    var gid = identifyEmail_(body, gEmail, '');
    if (gid.ok) gid.bySession = true;
    return gid;
  }
  if (body.session) {
    var ss = readSession(body.session, true);
    if (!ss) return {ok: false, error: 'Your session expired. Sign in again.'};
    var rec = findUser(ss.user);
    if (!rec) return {ok: false, error: 'That account no longer exists.'};
    if (ss.stamp !== null && ss.stamp !== sessionStamp_(rec))
      return {ok: false, error: 'Your password was changed. Sign in again.'};
    var pRole = rec.role, pAff = normAff(rec.affiliation || DEFAULT_AFF);
    /* A password added to a Google account (setMyPassword) is the same person:
       the role and club come from the Roles tab on every request, as the
       Google door does, so a demotion or removal there applies here too. The
       role copied into its Users row when it was made is not trusted. */
    if (rec.createdBy === 'linked from Google' && rec.username === String(MASTER_EMAIL).toLowerCase()) {
      pRole = 'master'; pAff = normAff(body.aff || DEFAULT_AFF);
    } else if (rec.createdBy === 'linked from Google') {
      var live = affForEmail(rec.username);
      pRole = live && RANK[live.role] ? live.role : 'member';
      if (live) pAff = live.aff;
    }
    return {ok: true, who: rec.username, role: pRole, via: 'password',
            name: (rec.first + ' ' + rec.last).trim() || rec.username,
            aff: pAff};
  }
  var email, gName = '';
  try { var vt = verifiedToken_(body.token); email = vt && vt.email; gName = capName_((vt && vt.name) || ''); }
  catch (err) { return {ok: false, error: 'Token check failed: ' + err}; }
  if (!email) {
    return {ok: false, error: CLIENT_ID
      ? 'Sign-in could not be verified. Sign out and back in.'
      : 'The backend has no CLIENT_ID set, so no sign-in can be verified yet.'};
  }
  return identifyEmail_(body, email, gName);
}
function identifyEmail_(body, email, gName) {
  /* The global master belongs everywhere and may look at any club by asking
     for one; everyone else is pinned to the affiliation they joined. A Google
     address with no affiliation yet is signed in but unplaced, and the page
     shows them the join screen rather than another club's data. */
  if (email === String(MASTER_EMAIL).toLowerCase()) {
    var mAff = normAff(body.aff || DEFAULT_AFF);
    return {ok: true, who: email, role: 'master', via: 'google', aff: mAff, isRoot: true,
            name: profileName_(mAff, email) || gName};
  }
  var hit = affForEmail(email);
  if (!hit) return {ok: true, who: email, role: 'member', via: 'google', aff: '', needsAff: true, name: gName};
  /* The name on their profile is the one the roster was built from, so it
     wins; the Google account's own name covers anyone who has not saved one. */
  return {ok: true, who: email, role: RANK[hit.role] ? hit.role : 'member', via: 'google', aff: hit.aff,
          name: profileName_(hit.aff, email) || gName};
}

function roleFor(email) {
  if (!email) return 'none';
  if (email === String(MASTER_EMAIL).toLowerCase()) return 'master';
  var hit = affForEmail(email);
  return hit && RANK[hit.role] ? hit.role : 'member';
}

/* ---------------- entry points ---------------- */

function doGet(e) {
  /* The one GET: the members' calendar feed, which calendar apps fetch on
     their own and cannot sign in for. It is opened by a per-club key that
     only reaches signed-in members, and it holds exactly what members see
     on the Calendar tab. The officers' calendar itself stays private. */
  var p = (e && e.parameter) || {};
  if (p.feed === 'ics') {
    try {
      var fAff = normAff(p.club || DEFAULT_AFF);
      if (!findAff(fAff) || !p.key || String(p.key) !== feedKey_(fAff))
        return ContentService.createTextOutput('Not found').setMimeType(ContentService.MimeType.TEXT);
      /* Kept with the club's other cached reads, so it is rebuilt only after a
         change (or a calendar refresh), not every time a calendar app asks. */
      var ics = shared_('ics', fAff, function () { return {t: memberIcs_(fAff)}; }).t;
      return ContentService.createTextOutput(ics).setMimeType(ContentService.MimeType.ICAL);
    } catch (err) {
      try { console.error('feed: ' + (err && err.stack ? err.stack : err)); } catch (e2) {}
      return ContentService.createTextOutput('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//The Org System//EN\r\nEND:VCALENDAR\r\n')
        .setMimeType(ContentService.MimeType.ICAL);
    }
  }
  // Reads moved to POST so the token travels in the body, never in a URL.
  return out({ok: false, error: 'This endpoint expects a POST carrying a Google ID token.'});
}

/* ---- the members' calendar feed ----
   The season's fixed dates, as the page has them (F26.season in index.html):
   they live in the page, not on any calendar, so the feed needs its own copy.
   Keep the two in step. */
var SEASON_EVENTS_ = [
  {id: 'f26-orient', title: 'IM orientation', date: '2026-10-15'},
  {id: 'f26-boot1', title: 'Bootcamp 1 + team formation', date: '2026-10-20'},
  {id: 'f26-boot2', title: 'Bootcamp 2 \u2014 FLC / consulting split rooms', date: '2026-10-22'},
  {id: 'f26-mock', title: 'Mock case stations (week of Oct 27)', date: '2026-10-27'},
  {id: 'f26-flc1', title: 'FLC \u2014 Emeryville (day 1)', date: '2026-11-13', where: 'Emeryville'},
  {id: 'f26-flc2', title: 'FLC \u2014 Emeryville (day 2)', date: '2026-11-14', where: 'Emeryville'},
  {id: 'f26-flc3', title: 'FLC \u2014 Emeryville (day 3)', date: '2026-11-15', where: 'Emeryville'},
  {id: 'f26-final', title: 'Consulting finals', date: '2026-11-19'}
];
/* A random key per club, made the first time anyone asks. Changing it (delete
   the FEED_ property) cuts off every subscription made with the old one. */
function feedKey_(aff) {
  var props = PropertiesService.getScriptProperties(), k = 'FEED_' + normAff(aff);
  var v = props.getProperty(k);
  if (!v) { v = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8); props.setProperty(k, v); }
  return v;
}
/* What a member sees on the Calendar tab: the club's own events that are not
   EBOD-only, the season's dates, and the Google Calendar's events that are
   not hidden from members. */
function memberEvents_(aff) {
  var key = 'club:' + aff, cfg = {};
  readTab('config').forEach(function (r) {
    if (String(r.Key) === key) { try { cfg = JSON.parse(r.Value) || {}; } catch (e) {} }
  });
  var gAll = readGcal_(aff), pulledOk = !!(gAll && gAll.events);
  var off = {}, have = {}, seen = {}, out = [];
  (cfg.seasonOff || []).forEach(function (id) { off[id] = 1; });
  var flat = function (t) { return String(t || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
  var add = function (ev) {
    if (!ev || !ev.date || !/^\d{4}-\d{2}-\d{2}$/.test(String(ev.date))) return;
    var k = flat(ev.title) + '|' + ev.date;
    if (seen[k]) return;
    seen[k] = 1; out.push(ev);
  };
  (cfg.events || []).forEach(function (ev) {
    if (!ev || ev.ebod || off[ev.id]) return;
    if (ev.pulled && pulledOk) return;      /* superseded by the stored Google copy */
    have[ev.id] = 1; add(ev);
  });
  /* Google's copy first: when a season date is also on the calendar, that
     one carries the time and the room. */
  gcalFor_(gAll || {}, cfg, 'member').events.forEach(add);
  /* The built-in dates are 2026–27's: a club that has moved on to a new year (cfg.year) does not get them. */
  if (!cfg.year || cfg.year === '2026–27') SEASON_EVENTS_.forEach(function (ev) { if (!have[ev.id] && !off[ev.id]) add(ev); });
  out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  return out;
}
function icsText_(v) {
  return String(v || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}
/* Lines longer than 75 octets are folded, as the format requires. */
function icsFold_(line) {
  if (line.length <= 37) return line;          /* cannot reach 75 bytes even at 2 per char */
  var out = [], cur = '', n = 0;
  for (var i = 0; i < line.length; i++) {
    var code = line.charCodeAt(i), ch = line.charAt(i), b;
    if (code >= 0xD800 && code <= 0xDBFF && i + 1 < line.length) { ch += line.charAt(++i); b = 4; }
    else b = code < 0x80 ? 1 : code < 0x800 ? 2 : 3;
    if (n + b > 74) { out.push(cur); cur = ' '; n = 1; }
    cur += ch; n += b;
  }
  out.push(cur);
  return out.join('\r\n');
}
/* "5:00 pm", "7pm", "10:30 AM" -> [hours, minutes], or null when there is no
   clock time (an all-day event). */
function icsClock_(t) {
  var m = String(t || '').match(/^\s*(\d{1,2})(?::(\d{2}))?\s*([ap])\.?\s*m?\.?/i);
  if (!m) return null;
  var h = Number(m[1]) % 12 + (/p/i.test(m[3]) ? 12 : 0);
  return [h, Number(m[2] || 0)];
}
function memberIcs_(aff) {
  var tz = Session.getScriptTimeZone() || 'America/Los_Angeles';
  var name = (findAff(aff) || {}).name || aff;
  var stamp = Utilities.formatDate(new Date(), 'UTC', "yyyyMMdd'T'HHmmss'Z'");
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var ymd = function (d) { return String(d).replace(/-/g, ''); };
  var nextDay = function (d) {
    var p = String(d).split('-'), t = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + 1));
    return t.getUTCFullYear() + pad(t.getUTCMonth() + 1) + pad(t.getUTCDate());
  };
  var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//The Org System//' + icsText_(name) + '//EN',
           'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:' + icsText_(name),
           'X-WR-TIMEZONE:' + tz, 'X-PUBLISHED-TTL:PT1H', 'REFRESH-INTERVAL;VALUE=DURATION:PT1H'];
  memberEvents_(aff).forEach(function (ev) {
    var uid = String(ev.gid ? ev.id : ev.id || (ev.title + ev.date)).replace(/[^A-Za-z0-9_.-]/g, '') + '@org.deanzapbl.com';
    var clock = icsClock_(ev.time);
    L.push('BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + stamp);
    if (clock && !ev.end) {
      var s = ymd(ev.date) + 'T' + pad(clock[0]) + pad(clock[1]) + '00';
      var eh = clock[0] + 1, e2 = (eh < 24 ? ymd(ev.date) + 'T' + pad(eh) + pad(clock[1]) + '00' : ymd(ev.date) + 'T235900');
      L.push('DTSTART;TZID=' + tz + ':' + s, 'DTEND;TZID=' + tz + ':' + e2);
    } else {
      L.push('DTSTART;VALUE=DATE:' + ymd(ev.date), 'DTEND;VALUE=DATE:' + nextDay(ev.end || ev.date));
    }
    L.push('SUMMARY:' + icsText_(ev.title));
    if (ev.where) L.push('LOCATION:' + icsText_(ev.where));
    L.push('TRANSP:TRANSPARENT', 'END:VEVENT');
  });
  L.push('END:VCALENDAR');
  return L.map(icsFold_).join('\r\n') + '\r\n';
}

/* Every path returns JSON. An exception escaping this function makes Apps
   Script serve an HTML error page instead, which a fetch() caller can only
   see as an opaque failure -- so nothing here is allowed to throw. */
function doPost(e) {
  try {
    var body;
    try { body = JSON.parse(e.postData.contents); }
    catch (err) { return out({ok: false, error: 'Malformed request.'}); }

    var action = body.action;

    /* Logging in is the one request that cannot already have an identity. */
    /* The browser needs this user's salt before it can derive anything, so it
       is answerable without an identity. It reveals nothing: unknown names get
       a stable salt derived from the server secret. */
    /* Names only. The join code is never sent to the browser -- it is the
       thing being proved, so returning it would defeat the point. */
    if (action === 'listAffiliations') {
      /* The keep-warm ping (every ten minutes) also does the slow work a
         member's first page load used to do: reading the Google Calendar and
         building the club's cached snapshot. Members then find it ready. */
      if ((body.payload || {}).warm) { try { warmClubs_(); } catch (err) {} }
      try {
        return out({ok: true, affiliations: allAffiliations().map(function (a) {
          return {code: a.code, name: a.name};
        })});
      } catch (err) { return out({ok: false, error: 'Could not list affiliations: ' + err}); }
    }

    if (action === 'signup') {
      var lockS = LockService.getScriptLock(), su;
      try { lockS.waitLock(20000); } catch (e) { return out({ok: false, error: 'Busy, try again.'}); }
      try { su = doSignup(body.payload); }
      catch (err) { return out({ok: false, error: 'Sign-up failed: ' + err}); }
      finally { try { lockS.releaseLock(); } catch (e2) {} }
      /* Everything the page would ask for next rides along, so a new account
         opens in one round trip rather than two. Built after the lock is
         released, so it does not hold up anybody else signing up. */
      if (su && su.ok) {
        MEMO_ROWS_ = true;
        try { su.all = dispatch('getAll', null, su.email, 'member',
                                {who: su.email, role: 'member', via: 'password', aff: su.aff, name: su.name}); }
        catch (e3) {}
      }
      return out(su);
    }

    if (action === 'getSalt') {
      try { return out({ok: true, salt: saltFor((body.payload || {}).username).salt,
                        iterations: saltFor((body.payload || {}).username).iterations}); }
      catch (err) { return out({ok: false, error: 'Salt lookup failed: ' + err}); }
    }

    if (action === 'login') {
      var lock0 = LockService.getScriptLock();
      try { lock0.waitLock(20000); } catch (e) { return out({ok: false, error: 'Busy, try again.'}); }
      try { return out(doLogin(body.payload)); }
      catch (err) { return out(failRef_('doLogin', err)); }
      finally { try { lock0.releaseLock(); } catch (e2) {} }
    }

    if (!NEEDS[action]) return out({ok: false, error: 'Unknown action.'});

    MEMO_ROWS_ = !!READ_ONLY[action];
    var id;
    try { id = identify(body); }
    catch (err) { return out(failRef_('identify', err)); }
    if (!id.ok) return out({ok: false, error: id.error});

    var email = id.who, role = id.role;

    if (RANK[role] < RANK[NEEDS[action]]) {
      return out({ok: false, error: 'Your account is ' + role + '. That action needs ' +
        NEEDS[action] + '.', role: role});
    }

    /* A Google account that has not joined a club yet is signed in but
       belongs nowhere. Without this it fell through to the default club and
       could read that club's roster and points with no join code at all. It
       may learn who it is and join; nothing else. */
    if (id.needsAff && action !== 'joinAffiliation' && action !== 'whoami') {
      if (action === 'getAll')
        return out({ok: true, role: role, email: email, name: id.name || email, via: id.via,
                    aff: '', needsAff: true});
      return out({ok: false, error: 'Join your club first.', needsAff: true});
    }

    /* Several reads in one request. Every call to the web app costs two to
       three seconds before it does any work, and an officer's page load used
       to make about twenty. Only read-only actions may ride along, each checked
       against NEEDS exactly as if it had been sent on its own. */
    if (action === 'batch') {
      var calls = Array.isArray(body.payload) ? body.payload.slice(0, 20) : [];
      var results = calls.map(function (c) {
        var a = String((c && c.action) || '');
        if (!NEEDS[a] || !READ_ONLY[a] || a === 'batch') return {ok: false, error: 'Unknown action.'};
        if (RANK[role] < RANK[NEEDS[a]]) return {ok: false, error: 'Your account is ' + role + '. That action needs ' + NEEDS[a] + '.', role: role};
        try { return dispatch(a, c.payload, email, role, id); } catch (err) { return failRef_('batch:' + a, err); }
      });
      runAfter_();
      return out({ok: true, results: results});
    }

    /* Reads do not queue behind the write lock. At a meeting, forty members
       opening the page at once were served one at a time, each waiting on
       whoever was ahead -- a read cannot corrupt anything, so it skips the
       line. Writes still hold the lock exactly as before. */
    var lock = null;
    if (!READ_ONLY[action]) {
      try { lock = LockService.getScriptLock(); lock.waitLock(20000); }
      catch (err) { return out({ok: false, error: 'Sheet busy, try again.'}); }
    }
    var res, rebuild = false;
    /* The page retries a request whose answer never arrived. If the first try
       did land, its answer is still here under the same rid, and the write is
       not done a second time (a message sent twice, a notice posted twice). */
    var ridKey = !READ_ONLY[action] && typeof body.rid === 'string' && /^[a-z0-9]{6,40}$/.test(body.rid) ?
      'rid:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, email + '|' + body.rid)).slice(0, 40) : null;
    if (ridKey) {
      var seen = null;
      try { seen = CacheService.getScriptCache().get(ridKey); } catch (e) {}
      if (seen) { try { if (lock) lock.releaseLock(); } catch (e) {} return out(JSON.parse(seen)); }
    }
    try {
      res = dispatch(action, body.payload, email, role, id);
      if (!READ_ONLY[action]) flush_();
      if (ridKey && res && res.ok !== false) {
        try { var js = JSON.stringify(res); if (js.length < 90000) CacheService.getScriptCache().put(ridKey, js, 600); } catch (e) {}
      }
      /* A member's own folder is not part of what the club sees, and it is
         touched on every visit -- bumping for it would empty the cache for
         everyone each time a member opened the page. */
      if (!READ_ONLY[action] && clubWide_(action, body.payload)) { bumpShared_(id.aff || DEFAULT_AFF); rebuild = true; }
      /* Master acting on another club: that club's cached snapshot is the one
         that changed, so it is refreshed too (it served the old roster for up
         to 25 minutes). */
      var xField = CROSS_AFF_[action], xAff = xField && body.payload ? normAff(body.payload[xField] || '') : '';
      if (xAff && xAff !== normAff(id.aff || DEFAULT_AFF) && res && res.ok !== false) { try { bumpShared_(xAff); } catch (e) {} }
      if (OWN_BITS_[action]) dropMe_(normAff(id.aff || DEFAULT_AFF), email);
      if (!READ_ONLY[action]) dropRoles_();
    } catch (err) {
      return out(failRef_('dispatch:' + action, err));
    } finally {
      try { if (lock) lock.releaseLock(); } catch (err2) {}
    }
    /* The write emptied the club's cached snapshot. Rebuilding it here, after
       the lock is let go, costs the officer's background save a few seconds;
       leaving it cost the next member to open the page the same seconds,
       with a spinner in front of them. */
    if (rebuild && res && res.ok !== false) {
      try { ROWS_ = {}; MEMO_ROWS_ = true; clubSnapshot_(normAff(id.aff || DEFAULT_AFF)); } catch (err3) {}
    }
    runAfter_();
    return out(res);
  } catch (fatal) {
    return out(failRef_('doPost', fatal));
  }
}

/* Exceptions carry sheet names, row numbers and stack frames. The caller gets a
   generic line and a short reference; the detail stays in the script's own
   execution log, which only the owner can read. */
function failRef_(where, err) {
  var ref = Utilities.getUuid().slice(0, 8);
  try { console.error('[' + ref + '] ' + where + ': ' + (err && err.stack ? err.stack : err)); } catch (e) {}
  return {ok: false, error: 'Something went wrong on the server. Reference ' + ref + '.', ref: ref};
}

/* Actions that may name a club other than the caller's, and the payload field that names it. */
var CROSS_AFF_ = {deleteSignup: 'aff', updateAffiliation: 'code', deleteAffiliation: 'code', setRole: 'club', purgeClub: 'code'};

var READ_ONLY = {getAll: 1, whoami: 1, myProfile: 1, listUsers: 1, listRoles: 1,
                 listSignups: 1, listSubmissions: 1, getProfile: 1, memberCard: 1,
                 clubRoster: 1, formSchema: 1, formItems: 1, msgList: 1, myInbox: 1, linkedRead: 1, extList: 1,
                 syncStatus: 1, ticketList: 1, discordList: 1, rideList: 1, batch: 1,
                 formInfo: 1, formSuggest: 1, formWho: 1, myForms: 1,
                 trainList: 1, ciTokens: 1, ciList: 1,
                 /* Only reads: as a write it took the lock and emptied the club's cache for every member opening Teams. */
                 listTeamRequests: 1};

/* ---- homework tracks (Fall 2026) ----
   Every member's homework is curated toward consulting ('c') or case
   competition ('k'). An officer's pick is the Focus column; until there is
   one, a member drafted into either track is taken to be on it. Polaris and
   undecided members have none until an officer picks, and in the meantime
   see both kinds, so nothing set for them is missed. */
var FOCUS_IDS_ = {c: 1, k: 1};
function focusOf_(r) {
  var f = String(r && r.Focus || '').toLowerCase();
  if (FOCUS_IDS_[f]) return f;
  var t = String(r && r.Track || '').toLowerCase();
  return FOCUS_IDS_[t] ? t : '';
}
/* Whether an assignment is for a member with this homework track. */
function focusFits_(w, memberFocus) {
  var f = String(w && w.focus || '');
  return !FOCUS_IDS_[f] || !memberFocus || f === memberFocus;
}
/* Homework track by flattened name, for the cup counts. */
function focusIndex_(aff, flat) {
  var idx = {};
  readScoped('teams', aff).forEach(function (r) { if (r.MemberName) idx[flat(r.MemberName)] = focusOf_(r); });
  return idx;
}

/* ---- the Team Cup ----
   Computed here because only the server can see everybody's hand-in times,
   and members get the totals, never who handed in what. Each assignment with
   a due date is worth up to 100 to every team it was set for: the share of
   that team's members whose first hand-in landed by the end of the due day. */
function teamBoard_(aff, cfg) {
  cfg = cfg || {};
  var teams = cfg.teams || [], work = (cfg.work || []).filter(function (w) { return w && w.id && w.due; });
  if (!teams.length) return [];
  var flat = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
  var first = {}, foc = focusIndex_(aff, flat);
  readTab('submissions').forEach(function (r) {
    if (normAff(r.Affiliation) !== aff) return;
    var at = r.FirstAt || r.SubmittedAt;
    if (at) first[String(r.WorkId) + '|' + flat(r.MemberName)] = new Date(at).getTime();
  });
  return teams.map(function (t) {
    var pts = 0, got = 0, of = 0, works = 0;
    work.forEach(function (w) {
      /* Consulting homework is not counted against a team's case-comp members. */
      var members = (t.members || []).filter(function (m) { return focusFits_(w, foc[flat(m)]); });
      /* An assignment set for one Org is that Org's business, not every
         team's: Fall 2026 posts carry team:'all' plus an org. */
      var target = (w.team && w.team !== 'all') ? w.team
        : ((w.org !== undefined && w.org !== null && w.org !== '' && w.org !== 'all') ? 'org' : 'all');
      if (target !== 'all' && target !== t.id) return;
      if (!members.length) return;
      var p = String(w.due).split('-');
      var end = new Date(+p[0], +p[1] - 1, +p[2], 23, 59, 59).getTime();
      var g = 0;
      members.forEach(function (m) {
        var at = first[w.id + '|' + flat(m)];
        if (at && at <= end) g++;
      });
      got += g; of += members.length; works++;
      pts += Math.round(100 * g / members.length);
    });
    return {id: t.id, pts: pts, got: got, of: of, works: works};
  });
}

/* ---- Org Cups (Fall 2026) ----
   EBOD moved the Cup to the Org level. For each assignment with a due date
   that was set for everyone or for one Org, this counts how many of each
   Org's members handed it in by the end of the due day. The page turns that
   into cups (80% or more on time); members see counts, never who. */
function orgBoard_(aff, cfg) {
  cfg = cfg || {};
  var work = (cfg.work || []).filter(function (w) {
    return w && w.id && w.due && (!w.team || w.team === 'all');
  });
  var flat = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
  var orgs = {}, order = [];
  readScoped('teams', aff).forEach(function (r) {
    var o = String(r.Org || ''); if (!o || !r.MemberName) return;
    if (!orgs[o]) { orgs[o] = []; order.push(o); }
    orgs[o].push(flat(r.MemberName));
  });
  if (!order.length) return [];
  var first = {}, foc = focusIndex_(aff, flat);
  readTab('submissions').forEach(function (r) {
    if (normAff(r.Affiliation) !== aff) return;
    var at = r.FirstAt || r.SubmittedAt;
    if (at) first[String(r.WorkId) + '|' + flat(r.MemberName)] = new Date(at).getTime();
  });
  return order.map(function (o) {
    return {org: o, works: work.filter(function (w) {
      return w.org === undefined || w.org === null || w.org === '' || w.org === 'all' || String(w.orgName || '') === o;
    }).map(function (w) {
      var p = String(w.due).split('-');
      var end = new Date(+p[0], +p[1] - 1, +p[2], 23, 59, 59).getTime();
      var got = 0, set = orgs[o].filter(function (m) { return focusFits_(w, foc[m]); });
      set.forEach(function (m) { var at = first[w.id + '|' + m]; if (at && at <= end) got++; });
      return {id: w.id, got: got, of: set.length};
    })};
  });
}

/* FLC preferences arrive as JSON text from the member's own page. Parsed and
   rebuilt here so only the known shape is stored: the member's ranking of
   the consulting clients (up to ten), up to three event names,
   one requested teammate, whether they can attend, and the rooming answers --
   which rooming group, up to three roommates asked for, and a short note only
   officers read. Everyone who attends stays at the conference hotel, so
   "hotel" simply follows "attend"; it is kept for pages still sending it. */
function cleanPrefs_(raw) {
  var o;
  try { o = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { return null; }
  if (!o || typeof o !== 'object') return null;
  var txt = function (v, n) { return String(v || '').replace(/[<>\u0000-\u001F]/g, '').slice(0, n); };
  var flc = (o.flc || []).slice(0, 3).map(function (v) { return txt(v, 40); }).filter(String);
  var clients = (o.clients || []).slice(0, 10).map(function (v) { return txt(v, 60); }).filter(String);
  var roomies = (o.roomies || []).slice(0, 3).map(function (v) { return txt(v, 60); }).filter(String);
  var group = ['w', 'm', 'x'].indexOf(String(o.group)) > -1 ? String(o.group) : '';
  return JSON.stringify({flc: flc, clients: clients, mate: txt(o.mate, 60), attend: o.attend !== false,
    hotel: o.attend !== false, group: group, roomies: roomies, rnote: txt(o.rnote, 160),
    at: Number(o.at) || Date.now()});
}

/* ---- members forming their own teams ----
   Kept under a key of their own rather than on the club record: officers
   save the club record whole, so a request a member sent while an officer
   had the page open would be written over by that officer's next save. */
var TEAMREQ_KINDS = {consulting: 14, flc: 4, other: 14};
function cfgRow_(key) {
  var sh = tab('config'), v = sh.getDataRange().getValues();
  for (var i = 1; i < v.length; i++) if (String(v[i][0]) === key) return {sh: sh, row: i + 1, val: v[i][1]};
  return {sh: sh, row: -1, val: ''};
}
function readReqs_(aff) {
  var r = cfgRow_('teamreqs:' + aff);
  try { return JSON.parse(r.val || '[]') || []; } catch (e) { return []; }
}
function writeReqs_(aff, list) {
  var r = cfgRow_('teamreqs:' + aff), j = JSON.stringify(list);
  if (r.row > 0) r.sh.getRange(r.row, 2).setValue(j); else r.sh.appendRow(['teamreqs:' + aff, j]);
}
/* Called from inside doPost, which already holds the script lock: releasing
   it here let the next writer in before doPost had finished. Only a lock
   taken here is let go here, after the writes are flushed. */
function withLock_(fn) {
  var l = LockService.getScriptLock(), had = l.hasLock();
  if (!had && !l.tryLock(10000)) return {ok: false, error: 'Busy -- try again in a moment.'};
  try { return fn(); } finally { if (!had) { flush_(); l.releaseLock(); } }
}
/* Sheets buffers writes; Google's advice is to flush before letting the lock
   go, or the next writer (and any reader caching a snapshot) sees old values. */
function flush_() { try { SpreadsheetApp.flush(); } catch (e) {} }

/* Officers see the whole club record. Members get the same record without
   the events kept for officers, the links to the club's own files (the
   response sheet holds every member's answers), and every hotel room but
   their own -- who rooms with whom, and in which group, is not club news. */
var MEMBER_HIDDEN_CFG_ = ['sheetUrl', 'sheetId', 'formEditUrl', 'formId', 'ownerEmail', 'calHide', 'handinTo',
                          /* The dashboard's officer-made tags on members ("Needs a ride"). */
                          'memberTags', 'tagSources',
                          /* Warnings and meetings officers logged under the member contract. */
                          'standingLog',
                          /* Links the Links page keeps for officers only (internal sheets, edit pages). */
                          'officerLinks',
                          /* The EBOD training folder and the check-in places. */
                          'trainFolder', 'ciPlaces'];
function memberCfg_(cfg, meName) {
  if (!cfg) return cfg;
  var c = {};
  for (var k in cfg) if (Object.prototype.hasOwnProperty.call(cfg, k)) c[k] = cfg[k];
  MEMBER_HIDDEN_CFG_.forEach(function (k) { delete c[k]; });
  if (cfg.events) c.events = cfg.events.filter(function (e) { return !(e && e.ebod); });
  /* Board-only schedule rows and hidden coaching slots stay with officers. */
  if (cfg.sfSchedule) c.sfSchedule = cfg.sfSchedule.filter(function (x) { return !(x && x.board); });
  if (cfg.sfCoaching) c.sfCoaching = cfg.sfCoaching.filter(function (x) { return !(x && (x.hidden || (cfg.sfCoachOff || []).indexOf(x.event) > -1)); });
  /* The same for SBLC (sb* keys, dash-app/sblc.js), and members see only their own SBLC room. */
  if (cfg.sbSchedule) c.sbSchedule = cfg.sbSchedule.filter(function (x) { return !(x && x.board); });
  if (cfg.sbCoaching) c.sbCoaching = cfg.sbCoaching.filter(function (x) { return !(x && (x.hidden || (cfg.sbCoachOff || []).indexOf(x.event) > -1)); });
  /* Members may pass the carpool form's link around; the sheet behind it stays with officers. */
  if (cfg.rideForm) c.rideForm = {formUrl: cfg.rideForm.formUrl};
  if (cfg.rooms) {
    var me = flatName_(meName);
    c.rooms = me ? cfg.rooms.filter(function (r) {
      return (r && r.members || []).some(function (m) { return flatName_(m) === me; });
    }) : [];
  }
  /* Linked carpool sheets hold phone numbers: officers only. */
  delete c.tripSheets;
  if (cfg.sbRooms) {
    var sbMe = flatName_(meName);
    c.sbRooms = sbMe ? cfg.sbRooms.filter(function (r) {
      return (r && r.members || []).some(function (m) { return flatName_(m) === sbMe; });
    }) : [];
  }
  return c;
}

/* What a member's browser gets of the club's rows. Everybody's name, Org,
   year and track is ordinary club knowledge -- it is on every Org page. A
   personality type, availability, leadership interest and officer notes are
   not, and neither are anybody else's points or attendance. These used to
   ride along to every member and were only hidden on screen, so anyone could
   read them out of the page or the browser's saved copy. */
function memberRows_(kind, rows, meName) {
  var me = flatName_(meName);
  if (kind === 'pointsLog' || kind === 'attendance')
    return rows.filter(function (r) { return me && flatName_(r.MemberName) === me; });
  return rows.map(function (r) {
    var mine = me && flatName_(r.MemberName) === me, c = {};
    for (var k in r) if (Object.prototype.hasOwnProperty.call(r, k)) c[k] = r[k];
    c.Notes = '';
    if (!mine) { c.MBTI = ''; c.LeadInterest = ''; c.Availability = ''; }
    return c;
  });
}

/* ---- the chapter's Google Calendar, as members see it ----
   Everything on the connected calendar is shared with members unless an
   officer hides it -- one occurrence, or every occurrence of a repeating
   event. What came back from Google lives under a key of its own rather than
   on the club record: a season of weekly meetings is a few hundred rows, and
   the club record is one spreadsheet cell, which Sheets caps at 50,000
   characters. The hide list is small and stays on the club record
   (cfg.calHide), where officers already save. */
var GCAL_BACK_DAYS = 30, GCAL_AHEAD_DAYS = 240, GCAL_STALE_MS = 30 * 60 * 1000, GCAL_MAX_CHARS = 45000;
var GCAL_LATE_MS = 6 * 60 * 60 * 1000;
function readGcal_(aff) {
  var r = cfgRow_('gcal:' + aff);
  try { return JSON.parse(r.val || '{}') || {}; } catch (e) { return {}; }
}
function writeGcal_(aff, g) {
  /* Kept under the cell limit by dropping the furthest-out events first: the
     next refresh brings them back as they come into range. */
  while (g.events && g.events.length && JSON.stringify(g).length > GCAL_MAX_CHARS) g.events.pop();
  var r = cfgRow_('gcal:' + aff), j = JSON.stringify(g);
  if (r.row > 0) r.sh.getRange(r.row, 2).setValue(j); else r.sh.appendRow(['gcal:' + aff, j]);
}
function gcalHidden_(cfg, ev) {
  var h = (cfg && cfg.calHide) || {};
  return (h.ids || []).indexOf(ev.id) > -1 || (!!ev.gid && (h.series || []).indexOf(ev.gid) > -1);
}
/* Reads the calendar over the window and returns plain rows. Events the page
   itself put there (ownGids) are skipped: the page already shows them. */
function pullGcal_(cal, ownGids) {
  var tz = Session.getScriptTimeZone(), out = [], seen = {};
  var from = new Date(); from.setDate(from.getDate() - GCAL_BACK_DAYS);
  var to = new Date(); to.setDate(to.getDate() + GCAL_AHEAD_DAYS);
  cal.getEvents(from, to).forEach(function (gev) {
    var gid = gev.getId(), st = gev.getStartTime(), all = gev.isAllDayEvent();
    var day = Utilities.formatDate(all ? gev.getAllDayStartDate() : st, tz, 'yyyy-MM-dd');
    if (ownGids[gid + '|' + day] || seen[gid + '|' + day]) return;
    seen[gid + '|' + day] = true;
    /* A meeting link is not a place, and members should not be handed one
       from an officer's calendar. */
    var where = String(gev.getLocation() || '');
    if (/^https?:|teams\.microsoft|zoom\.us|meet\.google/i.test(where)) where = 'Online';
    var row = {
      id: 'g' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(
        Utilities.DigestAlgorithm.MD5, gid + '|' + day)).replace(/[^a-z0-9]/gi, '').slice(0, 14),
      gid: gid, title: String(gev.getTitle() || 'Event').slice(0, 80), date: day,
      time: all ? '' : Utilities.formatDate(st, tz, 'h:mm a').toLowerCase(),
      where: where.slice(0, 60)
    };
    if (all) {
      /* Google's all-day end is the day after; the page wants the last day. */
      var last = new Date(gev.getAllDayEndDate().getTime() - 86400000);
      var lastDay = Utilities.formatDate(last, tz, 'yyyy-MM-dd');
      if (lastDay > day) row.end = lastDay;
    }
    try { if (gev.isRecurringEvent()) row.rec = 1; } catch (e) {}
    out.push(row);
  });
  out.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
  return out;
}
/* Brings the stored copy up to date when it is older than GCAL_STALE_MS.
   Cheap to call: it only talks to Google when the copy is stale, and only
   one request at a time does that -- anyone else is answered from the copy
   already there instead of queueing behind it. */
function refreshGcal_(aff, cfg, force) {
  var g = readGcal_(aff);
  if (!cfg || !cfg.gcalId) return g;
  if (!force && g.syncedAt && (new Date().getTime() - g.syncedAt) < GCAL_STALE_MS && g.calId === cfg.gcalId) return g;
  var lock = LockService.getScriptLock(), hadG = lock.hasLock();
  if (!hadG && !lock.tryLock(force ? 10000 : 50)) return g;
  try {
    var cal = null;
    try { cal = CalendarApp.getCalendarById(cfg.gcalId); } catch (e) { cal = null; }
    if (!cal) { g.error = 'The connected calendar cannot be opened.'; return g; }
    var own = {};
    (cfg.events || []).forEach(function (ev) { if (ev && ev.gid && !ev.pulled) own[ev.gid + '|' + ev.date] = true; });
    g = {calId: cfg.gcalId, syncedAt: new Date().getTime(), events: pullGcal_(cal, own)};
    writeGcal_(aff, g);
    return g;
  } catch (e) {
    g.error = String(e.message || e);
    return g;
  } finally { if (!hadG) { flush_(); lock.releaseLock(); } }
}
/* What the page gets: officers see every event with its hidden state;
   members only ever receive what is shared with them. */
function gcalFor_(g, cfg, role) {
  var isAdmin = RANK[role] >= RANK.admin, list = [];
  (g.events || []).forEach(function (ev) {
    var hid = gcalHidden_(cfg, ev);
    if (hid && !isAdmin) return;
    var c = {}; for (var k in ev) c[k] = ev[k];
    if (hid) c.hidden = 1;
    list.push(c);
  });
  return {events: list, syncedAt: g.syncedAt || 0, calId: g.calId || '', error: isAdmin ? (g.error || '') : ''};
}

/* One club as every page load sees it, before anything is trimmed for the
   caller's role. Cached (see shared_); photos and passwords never go in. */
function clubSnapshot_(aff) {
  return shared_('all', aff, function () {
    /* The club's vocabulary lives in the sheet too, so a second officer
       opening the page sees the same words as the officer who set them. */
    var key = 'club:' + aff, cfg = null;
    readTab('config').forEach(function (r) {
      if (String(r.Key) === key) { try { cfg = JSON.parse(r.Value); } catch (e) {} }
    });
    /* The connected calendar refreshes itself here, at most every half hour,
       so members see what is on it without an officer pressing anything. */
    /* The calendar is refreshed by the keep-warm ping, off the request
       path: reading 270 days of Google Calendar inline added seconds to
       whichever member happened to arrive when it was stale. Only a copy
       much older than that (the ping has stopped) is refreshed here. */
    var gAll = {};
    try {
      gAll = readGcal_(aff);
      if (cfg && cfg.gcalId && (!gAll.syncedAt || new Date().getTime() - gAll.syncedAt > GCAL_LATE_MS))
        gAll = refreshGcal_(aff, cfg, false);
    } catch (e) { gAll = {}; }
    var drive = {};
    var dm = readDrive_(aff).members || {};
    Object.keys(dm).forEach(function (k) { if (dm[k] && dm[k].f) drive[k] = 1; });
    return {cfg: cfg, gcal: gAll, drive: drive, reqs: readReqs_(aff),
            memberNames: memberNames_(aff), affName: (findAff(aff) || {}).name || aff,
            teamBoard: teamBoard_(aff, cfg), orgBoard: orgBoard_(aff, cfg),
            teams: readScoped('teams', aff), pointsLog: readScoped('pointsLog', aff),
            /* Absences synced from the attendance sheet are kept for the sync, never counted as check-ins. */
            attendance: readScoped('attendance', aff).filter(function (r) { return !attAbsent_(r.Status); }),
            /* Excused absences, for officers only: Standing must not count them as missed. */
            excused: readScoped('attendance', aff).filter(function (r) { return attCode_(r.Status) === 'EA'; })
              .map(function (r) { return {MemberName: r.MemberName, EventLabel: r.EventLabel}; }),
            /* Every marked absence, excused or not, for officers taking attendance with statuses. */
            absences: readScoped('attendance', aff).filter(function (r) { return attAbsent_(r.Status); })
              .map(function (r) { return {MemberName: r.MemberName, EventLabel: r.EventLabel, Status: r.Status, Note: r.Note || ''}; })};
  });
}

/* Called by the keep-warm ping. Refreshes each club's calendar when it is
   stale and makes sure the club's snapshot is cached, so no member is the one
   who waits for either. Quick when there is nothing to do. */
function warmClubs_() {
  allAffiliations().forEach(function (a) {
    var key = 'club:' + a.code, cfg = null;
    readTab('config').forEach(function (r) {
      if (String(r.Key) === key) { try { cfg = JSON.parse(r.Value); } catch (e) {} }
    });
    if (cfg && cfg.gcalId) {
      var before = readGcal_(a.code);
      if (!before.syncedAt || new Date().getTime() - before.syncedAt > GCAL_STALE_MS) {
        var after = refreshGcal_(a.code, cfg, false);
        if (after.syncedAt !== before.syncedAt) bumpShared_(a.code);
      }
    }
    clubSnapshot_(a.code);
  });
}

/* Run every ten minutes by a time-driven trigger on this project (Triggers >
   Add trigger > keepWarm > Time-driven > Minutes timer > Every 10 minutes),
   added once as the account the web app runs as. GitHub's scheduled
   keep-warm ping was meant to do this, but GitHub delays and skips frequent
   schedules on small repositories -- it ran once in an afternoon -- so the
   club snapshot (kept SHARED_TTL_ seconds) lapsed between visits and a
   member's first page load rebuilt it from a dozen tabs. Google runs its own
   triggers on time. It also sends the hand-in alerts below, which need the
   send-mail permission: run authorizeScopes once after pasting this file. */
function keepWarm() {
  try { warmClubs_(); } catch (e) { Logger.log('warmClubs_: ' + (e && e.message || e)); }
  try { handinAlerts_(false); } catch (e) { Logger.log('handinAlerts_: ' + (e && e.message || e)); }
  try { pushHomework_(); } catch (e) { Logger.log('pushHomework_: ' + (e && e.message || e)); }
  try { dashAuto_(); } catch (e) { Logger.log('dashAuto_: ' + (e && e.message || e)); }
  try { syncKeepWarm_(); } catch (e) { Logger.log('syncKeepWarm_: ' + (e && e.message || e)); }
}

/* ---------------- hand-in alerts ----------------
   Each keepWarm run emails a club's officers one message listing what was
   handed in since the last one. Batched on purpose: a deadline night brings
   eighty hand-ins, and an email apiece would bury the inbox and run into
   Gmail's daily limit (100 recipients a day on a personal account). Only the
   trigger sends; a web request never does, so a member's hand-in is never
   slowed by mail. The first run for a club only notes the time, so switching
   this on does not send the season's history. Homework alerts turns it off and
   (Homework tab) names the addresses; with none named it goes to the club Google account. */
var SITE_URL_ = 'https://org.deanzapbl.com';
var HANDIN_ROWS_MAX_ = 60;

function handinRecipients_(cfg) {
  var ok = function (x) { return /^[^@\s<>,;]+@[^@\s<>,;]+\.[^@\s<>,;]+$/.test(x); };
  var list = String(cfg.handinTo || '').split(/[\s,;]+/).filter(ok);
  if (!list.length && ok(String(cfg.ownerEmail || '').trim())) list = [String(cfg.ownerEmail).trim()];
  if (!list.length) { try { var me = Session.getEffectiveUser().getEmail(); if (ok(me)) list = [me]; } catch (e) {} }
  var seen = {};
  return list.filter(function (x) { var k = x.toLowerCase(); if (seen[k]) return false; return (seen[k] = true); }).slice(0, 10);
}

/* Pass true (handinAlertTest) to send the latest few hand-ins whatever the
   clock says, without moving it. */
function handinAlerts_(test) {
  var props = PropertiesService.getScriptProperties(), cfgs = {};
  readTab('config').forEach(function (r) {
    var k = String(r.Key);
    if (k.indexOf('club:') === 0) { try { cfgs[normAff(k.slice(5))] = JSON.parse(r.Value) || {}; } catch (e) {} }
  });
  var subs = readTab('submissions'), report = [];
  allAffiliations().forEach(function (a) {
    var cfg = cfgs[a.code];
    if (!cfg) return;
    var key = 'HANDIN_AT_' + a.code, since = Number(props.getProperty(key)) || 0;
    var time = function (r) { var t = r.SubmittedAt ? new Date(r.SubmittedAt).getTime() : 0; return isNaN(t) ? 0 : t; };
    var mine = subs.filter(function (r) { return normAff(r.Affiliation || DEFAULT_AFF) === a.code && time(r); });
    mine.sort(function (x, y) { return time(x) - time(y); });
    var latest = mine.length ? time(mine[mine.length - 1]) : 0;
    /* Switched off, the clock still moves, so turning alerts back on does not
       send everything handed in meanwhile. */
    if (!test && (!since || cfg.handinMail === false)) {
      props.setProperty(key, String(Math.max(latest, since) || new Date().getTime()));
      return;
    }
    if (test && cfg.handinMail === false) return;
    var fresh = test ? mine.slice(-3) : mine.filter(function (r) { return time(r) > since; });
    if (!fresh.length) return;
    var to = handinRecipients_(cfg);
    if (STAGING) { report.push(a.name + ': staging copy, no email sent'); return; }
    if (!to.length) { report.push(a.name + ': no address to send to'); return; }
    if (MailApp.getRemainingDailyQuota() < to.length) {
      report.push(a.name + ': daily mail limit reached, will retry');
      return;
    }
    var msg = handinMessage_(a, cfg, fresh);
    MailApp.sendEmail({to: to.join(','), subject: (test ? '[Test] ' : '') + msg.subject,
                       body: msg.text, htmlBody: msg.html, name: a.name + ' Org System'});
    if (!test) props.setProperty(key, String(time(fresh[fresh.length - 1])));
    report.push(a.name + ': ' + fresh.length + ' hand-in(s) sent to ' + to.join(', '));
  });
  if (report.length) Logger.log(report.join('\n'));
  return report.join('\n');
}

function handinMessage_(aff, cfg, rows) {
  var tz = Session.getScriptTimeZone();
  var h = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]; }); };
  var works = {};
  (cfg.work || []).forEach(function (w) { if (w && w.id) works[w.id] = w; });
  var shown = rows.slice(-HANDIN_ROWS_MAX_), more = rows.length - shown.length;
  var items = shown.map(function (r) {
    var w = works[String(r.WorkId)], end = dueEnd_(w), at = new Date(r.SubmittedAt);
    var rev = Number(r.Revision) || 1;
    var when = end ? (at.getTime() <= end ? 'On time' : 'Late') : 'No due date';
    if (rev > 1) when += ' · replaced (version ' + rev + ')';
    return {name: String(r.MemberName || ''), org: String(r.Org || ''),
            work: String(r.WorkTitle || (w && w.title) || 'Assignment'),
            at: Utilities.formatDate(at, tz, 'EEE MMM d, h:mm a'), when: when,
            late: end && at.getTime() > end, url: String(r.FileUrl || '')};
  });
  var titles = {};
  items.forEach(function (it) { titles[it.work] = 1; });
  var subject = rows.length === 1
    ? items[0].name + ' handed in ' + items[0].work
    : rows.length + ' new hand-ins: ' + Object.keys(titles).slice(0, 3).join(', ') +
      (Object.keys(titles).length > 3 ? ', …' : '');
  var footer = 'Review them on the Homework tab: ' + SITE_URL_ + '\n' +
    'Sent by the Org System every 10 minutes when something new is handed in. ' +
    'Change who gets these, or turn them off, in Homework → Homework alerts.';
  var text = items.map(function (it) {
    return '• ' + it.name + (it.org ? ' (' + it.org + ')' : '') + ' — ' + it.work + '\n  ' +
           it.at + ' · ' + it.when + (it.url ? '\n  ' + it.url : '');
  }).join('\n') + (more > 0 ? '\n…and ' + more + ' more.' : '') + '\n\n' + footer;
  var td = 'style="padding:8px 10px;border-bottom:1px solid #e5e7eb;vertical-align:top"';
  var html = '<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;font-size:14px;color:#111827">' +
    '<p style="margin:0 0 12px">' + h(aff.name) + ': ' + rows.length + ' new hand-in' + (rows.length === 1 ? '' : 's') + '.</p>' +
    '<table style="border-collapse:collapse;width:100%;max-width:720px">' +
    '<tr style="text-align:left;color:#6b7280;font-size:12px"><th ' + td + '>Member</th><th ' + td + '>Assignment</th>' +
    '<th ' + td + '>Handed in</th><th ' + td + '></th></tr>' +
    items.map(function (it) {
      return '<tr><td ' + td + '><b>' + h(it.name) + '</b>' + (it.org ? '<br><span style="color:#6b7280">' + h(it.org) + '</span>' : '') + '</td>' +
             '<td ' + td + '>' + h(it.work) + '</td>' +
             '<td ' + td + '>' + h(it.at) + '<br><span style="color:' + (it.late ? '#b91c1c' : '#6b7280') + '">' + h(it.when) + '</span></td>' +
             '<td ' + td + '>' + (/^https:\/\//.test(it.url) ? '<a href="' + h(it.url) + '">Open</a>' : '') + '</td></tr>';
    }).join('') + '</table>' +
    (more > 0 ? '<p>…and ' + more + ' more.</p>' : '') +
    '<p style="margin-top:16px"><a href="' + SITE_URL_ + '">Review them on the Homework tab</a></p>' +
    '<p style="color:#6b7280;font-size:12px">Sent by the Org System every 10 minutes when something new is handed in. ' +
    'Change who gets these, or turn them off, in Homework → Homework alerts.</p></div>';
  return {subject: subject, text: text, html: html};
}

/* Run from the editor: emails each club's latest three hand-ins to its alert
   addresses, marked [Test], so you can see what officers will get. */
function handinAlertTest() { return handinAlerts_(true) || 'No club has hand-ins or alerts turned on.'; }

/* Late means after 11:59 pm on the due date, as the Org Cup counts it.
   0 for an assignment with no due date. */
function dueEnd_(w) {
  if (!w || !/^\d{4}-\d{2}-\d{2}$/.test(String(w.due || ''))) return 0;
  var p = String(w.due).split('-');
  return new Date(+p[0], +p[1] - 1, +p[2], 23, 59, 59).getTime();
}

/* ---------------- phone notifications ----------------
   Members turn these on from the Homework tab, on the phone where the Org
   System is on their home screen (an iPhone allows nothing else). Three
   things notify them: an assignment set for them is posted, the evening
   before it is due if they have not handed it in, and their own hand-in
   arriving. Apps Script cannot encrypt a Web Push message, so the site's
   api/push function sends them; PUSH_SECRET, set in this project's Script
   properties and in Vercel, is how it knows the request came from here.
   With no PUSH_SECRET nothing is sent and nothing is slowed down. */
var PUSH_ACTIONS_ = {savePush: 1, dropPush: 1, testPush: 1, googleSession: 1};
/* The push services browsers use; the same list api/push holds. */
var PUSH_HOSTS_ = [/^fcm\.googleapis\.com$/, /(^|\.)push\.apple\.com$/,
                   /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];
var PUSH_REMIND_HOUR_ = 18;   // the evening before: 6 pm, script time zone

function pushSubOk_(s) {
  if (!s || typeof s.endpoint !== 'string' || s.endpoint.length > 1000 || !s.keys) return false;
  var k1 = String(s.keys.p256dh || ''), k2 = String(s.keys.auth || '');
  if (!/^[A-Za-z0-9_=-]{40,200}$/.test(k1) || !/^[A-Za-z0-9_=-]{8,64}$/.test(k2)) return false;
  var m = /^https:\/\/([^\/:?#]+)(:\d+)?(\/|$)/.exec(s.endpoint);
  return !!m && PUSH_HOSTS_.some(function (re) { return re.test(m[1].toLowerCase()); });
}

function pushConfig_() {
  var p = PropertiesService.getScriptProperties();
  return {secret: p.getProperty('PUSH_SECRET') || '', url: p.getProperty('PUSH_URL') || SITE_URL_ + '/api/push'};
}

/* Work that should not hold the write lock -- a call out to api/push takes a
   second -- runs once doPost has let the lock go, just before it answers. */
var AFTER_ = [];
function afterLock_(fn) { AFTER_.push(fn); }
function runAfter_() {
  var list = AFTER_; AFTER_ = [];
  list.forEach(function (fn) { try { fn(); } catch (e) { Logger.log('after: ' + (e && e.message || e)); } });
}

/* A club's devices, each with the name its member goes by on the roster. */
function pushRows_(aff) {
  var out = [];
  readTab('push').forEach(function (r) {
    if (normAff(r.Affiliation || DEFAULT_AFF) !== aff || !r.Sub) return;
    var sub; try { sub = JSON.parse(r.Sub); } catch (e) { return; }
    var email = String(r.Email || '').toLowerCase();
    out.push({email: email, endpoint: String(r.Endpoint), sub: sub,
              name: profileName_(aff, email) || String(r.Name || '')});
  });
  return out;
}

function dropPushRows_(match) {
  var lock = LockService.getScriptLock(), had = lock.hasLock();
  if (!had) lock.waitLock(10000);
  try {
    var sh = tab('push'), v = sh.getDataRange().getValues(), n = 0;
    var head = v[0];
    for (var r = v.length - 1; r >= 1; r--) {
      var o = {}; for (var c = 0; c < head.length; c++) o[head[c]] = v[r][c];
      if (match(o)) { sh.deleteRow(r + 1); n++; }
    }
    return n;
  } finally { if (!had) lock.releaseLock(); }
}

/* Hands messages to api/push and forgets devices the push service says are
   gone for good (the app was deleted, or notifications were turned off). */
function pushSend_(msgs) {
  if (STAGING) return {ok: false, off: true, error: 'Staging copy: phone notifications are off.'};
  var conf = pushConfig_();
  if (!conf.secret) return {ok: false, off: true, error: 'Phone notifications are not set up on the backend yet.'};
  if (!msgs.length) return {ok: true, sent: 0, gone: 0};
  var sent = 0, gone = {};
  for (var i = 0; i < msgs.length; i += 500) {
    var part = msgs.slice(i, i + 500);
    var res = UrlFetchApp.fetch(conf.url, {method: 'post', contentType: 'application/json',
      headers: {'x-push-secret': conf.secret}, muteHttpExceptions: true,
      payload: JSON.stringify({messages: part})});
    var body = null;
    try { body = JSON.parse(res.getContentText()); } catch (e) {}
    if (res.getResponseCode() !== 200 || !body || !body.ok)
      return {ok: false, sent: sent, error: 'The notification sender answered ' + res.getResponseCode() +
              ((body && body.error) ? ': ' + body.error : '') + '.'};
    (body.results || []).forEach(function (r, j) {
      if (r && r.ok) sent++;
      else if (r && r.gone && part[j]) gone[part[j].sub.endpoint] = 1;
    });
  }
  var nGone = Object.keys(gone).length;
  if (nGone) dropPushRows_(function (o) { return !!gone[String(o.Endpoint)]; });
  return {ok: true, sent: sent, gone: nGone};
}

/* Who an assignment is for, out of the devices that have notifications on:
   everyone, one Org or one team, then only those on its homework track --
   the page's hwMine, and the rule the Org Cup counts by. */
function pushTargets_(aff, cfg, w, rows) {
  var flat = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
  var info = {};
  readScoped('teams', aff).forEach(function (r) {
    if (r.MemberName) info[flat(r.MemberName)] = {org: String(r.Org || ''), focus: focusOf_(r)};
  });
  var team = null;
  if (w.team && w.team !== 'all') {
    team = {};
    ((cfg.teams || []).filter(function (t) { return t && t.id === w.team; })[0] || {members: []})
      .members.forEach(function (m) { team[flat(m)] = 1; });
  }
  var byOrg = !team && w.org !== undefined && w.org !== null && w.org !== '' && w.org !== 'all';
  return rows.filter(function (r) {
    var me = info[flat(r.name)] || {};
    if (!focusFits_(w, me.focus)) return false;
    if (team) return !!team[flat(r.name)];
    if (byOrg) return !!w.orgName && me.org === String(w.orgName);
    return true;
  });
}

function dueWords_(w, tz) {
  var end = dueEnd_(w);
  return end ? Utilities.formatDate(new Date(end), tz, 'EEE, MMM d') : '';
}

/* Run by keepWarm. New assignments are found by comparing the club's list
   with the one seen last run; the first run only takes note, so turning this
   on does not announce the whole season. Reminders go out on the first run
   after 6 pm the day before the due date, once per assignment. A failed send
   changes nothing, so the next run tries again. */
function pushHomework_() {
  if (!pushConfig_().secret) return '';
  var props = PropertiesService.getScriptProperties(), tz = Session.getScriptTimeZone(), now = new Date();
  var today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  var tomorrow = Utilities.formatDate(new Date(now.getTime() + 24 * 3600 * 1000), tz, 'yyyy-MM-dd');
  var evening = Number(Utilities.formatDate(now, tz, 'H')) >= PUSH_REMIND_HOUR_;
  var flat = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
  var cfgs = {}, report = [];
  readTab('config').forEach(function (r) {
    var k = String(r.Key);
    if (k.indexOf('club:') === 0) { try { cfgs[normAff(k.slice(5))] = JSON.parse(r.Value) || {}; } catch (e) {} }
  });
  var list = function (k) { try { return JSON.parse(props.getProperty(k) || '[]') || []; } catch (e) { return []; } };
  allAffiliations().forEach(function (a) {
    var cfg = cfgs[a.code];
    if (!cfg) return;
    var work = (cfg.work || []).filter(function (w) { return w && w.id && w.title; });
    var ids = work.map(function (w) { return w.id; });
    var seenKey = 'PUSH_SEEN_' + a.code, dueKey = 'PUSH_DUE_' + a.code;
    if (props.getProperty(seenKey) === null) { props.setProperty(seenKey, JSON.stringify(ids)); return; }
    var seen = list(seenKey), reminded = list(dueKey), msgs = [], rows = null;
    var devices = function () { return rows || (rows = pushRows_(a.code)); };

    work.forEach(function (w) {
      if (seen.indexOf(w.id) > -1 || (w.due && w.due < today)) return;
      var when = w.due === tomorrow ? 'Due tomorrow, ' + dueWords_(w, tz) + '.'
        : w.due ? 'Due ' + dueWords_(w, tz) + '.' : 'No due date.';
      pushTargets_(a.code, cfg, w, devices()).forEach(function (r) {
        msgs.push({sub: r.sub, title: 'New homework: ' + w.title,
                   body: (when + (w.note ? ' ' + w.note : '')).slice(0, 240), url: '/homework', tag: 'w:' + w.id});
      });
      /* Posted the evening before it is due: this note is the reminder. */
      if (w.due === tomorrow && evening) reminded.push(w.id);
    });

    var due = evening ? work.filter(function (w) {
      return w.due === tomorrow && reminded.indexOf(w.id) < 0;
    }) : [];
    if (due.length) {
      var handed = {};
      readTab('submissions').forEach(function (r) {
        if (normAff(r.Affiliation || DEFAULT_AFF) === a.code) handed[String(r.WorkId) + '|' + flat(r.MemberName)] = 1;
      });
      due.forEach(function (w) {
        pushTargets_(a.code, cfg, w, devices()).forEach(function (r) {
          if (handed[w.id + '|' + flat(r.name)]) return;
          msgs.push({sub: r.sub, title: 'Due tomorrow: ' + w.title,
                     body: 'You have not handed this in yet. It is due by 11:59 pm ' + dueWords_(w, tz) + '.',
                     url: '/homework', tag: 'w:' + w.id});
        });
        reminded.push(w.id);
      });
    }

    var res = pushSend_(msgs);
    if (!res.ok) { report.push(a.name + ': ' + res.error); return; }
    props.setProperty(seenKey, JSON.stringify(ids));
    props.setProperty(dueKey, JSON.stringify(reminded.filter(function (id, i) {
      return ids.indexOf(id) > -1 && reminded.indexOf(id) === i;
    })));
    if (msgs.length) report.push(a.name + ': ' + res.sent + ' of ' + msgs.length + ' notifications sent');
  });
  if (report.length) Logger.log(report.join('\n'));
  return report.join('\n');
}

/* The member's own receipt, on every device they turned notifications on. */
function pushReceipt_(aff, email, cfg, workId, title, at, rev) {
  if (!pushConfig_().secret) return;
  var mine = pushRows_(aff).filter(function (r) { return r.email === String(email).toLowerCase(); });
  if (!mine.length) return;
  var w = ((cfg && cfg.work) || []).filter(function (x) { return x && x.id === workId; })[0];
  var end = dueEnd_(w), tz = Session.getScriptTimeZone();
  var body = 'Received ' + Utilities.formatDate(at, tz, 'EEE h:mm a') + '.' +
    (end ? (at.getTime() <= end ? ' On time.' : ' After the due date.') : '') +
    (rev > 1 ? ' Version ' + rev + ' replaces your earlier one.' : '');
  pushSend_(mine.map(function (r) {
    return {sub: r.sub, title: 'Handed in: ' + title, body: body, url: '/homework', tag: 'r:' + workId};
  }));
}

/* The names members registered under, for picking teammates and roommates.
   Names only: no addresses, no roles, nothing a member could not already
   read off the roster once the Orgs are formed. */
function memberNames_(aff) {
  var seen = {}, out = [];
  accountsFor(aff).forEach(function (u) {
    var nm = String(((u.first || '') + ' ' + (u.last || '')).trim()).replace(/[<>\u0000-\u001F]/g, '').slice(0, 60);
    var k = nm.toLowerCase().replace(/[^a-z]/g, '');
    if (!k || seen[k]) return;
    seen[k] = 1; out.push(nm);
  });
  return out.sort(function (a, b) { return a.toLowerCase() < b.toLowerCase() ? -1 : 1; });
}

/* A hand-in that is a link rather than a file. Same one-row-per-member rule
   and the same first-hand-in timestamp as a file, so it counts for the Org
   Cup exactly the same way. */
/* A page's changes to the club, merged into what is stored: {set: {key: value},
   del: [key], items: {key: {up: [item], rm: [id], order: [id]}}}. Items that
   another officer added in the meantime are kept, after the ones this page
   ordered. */
/* Several officers -- often several browsers on the one club account -- edit
   at once, each from the copy they last read. A page sends what it changed
   together with what that thing looked like when it read it (`was`), and
   this keeps both people's changes: a field this page did not touch keeps
   what is stored; a list of names gets this page's additions and removals
   applied to the stored list; anything both changed goes to the later save. */
function merge3_(srv, cli, was) {
  var J = function (v) { return JSON.stringify(v === undefined ? null : v); };
  if (was === undefined || srv === undefined) return cli;
  if (J(cli) === J(was)) return srv;           /* this page did not change it */
  if (J(srv) === J(was)) return cli;           /* nobody else did */
  var isSet = function (a) {
    if (!Array.isArray(a)) return false;
    var seen = {};
    for (var i = 0; i < a.length; i++) {
      var v = a[i];
      if ((typeof v !== 'string' && typeof v !== 'number') || v === '' || seen['k' + v]) return false;
      seen['k' + v] = 1;
    }
    return true;
  };
  if (isSet(srv) && isSet(cli) && isSet(was)) {
    var key = function (v) { return 'k' + v; }, inCli = {}, inWas = {}, outSet = {};
    cli.forEach(function (v) { inCli[key(v)] = 1; });
    was.forEach(function (v) { inWas[key(v)] = 1; });
    var res = srv.filter(function (v) { return !(inWas[key(v)] && !inCli[key(v)]); });
    res.forEach(function (v) { outSet[key(v)] = 1; });
    cli.forEach(function (v) { if (!inWas[key(v)] && !outSet[key(v)]) { res.push(v); outSet[key(v)] = 1; } });
    return res;
  }
  var plain = function (o) { return o && typeof o === 'object' && !Array.isArray(o); };
  if (plain(srv) && plain(cli) && plain(was)) {
    var res2 = {}, keys = {};
    [srv, cli, was].forEach(function (o) { Object.keys(o).forEach(function (k) { keys[k] = 1; }); });
    Object.keys(keys).forEach(function (k) {
      var inC = Object.prototype.hasOwnProperty.call(cli, k), inW = Object.prototype.hasOwnProperty.call(was, k),
          inS = Object.prototype.hasOwnProperty.call(srv, k);
      if (!inC && inW) { if (inS && J(srv[k]) !== J(was[k])) res2[k] = srv[k]; return; }  /* removed here; kept if changed there */
      if (!inS) { if (inC) res2[k] = cli[k]; return; }
      res2[k] = inC ? merge3_(srv[k], cli[k], inW ? was[k] : undefined) : srv[k];
    });
    return res2;
  }
  return cli;
}
function applyCfgPatch_(base, p) {
  var out = {};
  for (var k in base) if (Object.prototype.hasOwnProperty.call(base, k)) out[k] = base[k];
  var set = p.set || {}, del = p.del || [], items = p.items || {}, wasSet = p.was || {};
  Object.keys(set).forEach(function (k) {
    if (k === '__patch') return;
    out[k] = Object.prototype.hasOwnProperty.call(wasSet, k) ? merge3_(out[k], set[k], wasSet[k]) : set[k];
  });
  del.forEach(function (k) { delete out[k]; });
  Object.keys(items).forEach(function (k) {
    var ch = items[k] || {}, list = Array.isArray(out[k]) ? out[k].slice() : [];
    var rm = {}; (ch.rm || []).forEach(function (id) { rm[String(id)] = 1; });
    list = list.filter(function (it) { return !(it && rm[String(it.id)]); });
    var wasItems = ch.was || {};
    (ch.up || []).forEach(function (it) {
      if (!it || it.id === undefined) return;
      var at = -1; for (var i = 0; i < list.length; i++) if (list[i] && String(list[i].id) === String(it.id)) { at = i; break; }
      var w = wasItems[String(it.id)];
      if (at > -1) list[at] = w ? merge3_(list[at], it, w) : it; else list.push(it);
    });
    if (Array.isArray(ch.order)) {
      var pos = {}; ch.order.forEach(function (id, i) { pos[String(id)] = i; });
      list.sort(function (a, b) {
        var pa = pos.hasOwnProperty(String(a && a.id)) ? pos[String(a.id)] : 1e9 + list.indexOf(a);
        var pb = pos.hasOwnProperty(String(b && b.id)) ? pos[String(b.id)] : 1e9 + list.indexOf(b);
        return pa - pb;
      });
    }
    out[k] = list;
  });
  return out;
}

/* This club's saved setup. */
function clubCfg_(aff) {
  var key = 'club:' + aff, c = {};
  readTab('config').forEach(function (r) {
    if (String(r.Key) === key) { try { c = JSON.parse(r.Value) || {}; } catch (e) {} }
  });
  return c;
}
/* Where a form's answers are posted, from the link members open. Mirrors the
   address formSchema reads the questions from. */
function formAction_(formUrl) {
  var f = String(formUrl || '');
  if (!/^https:\/\/docs\.google\.com\/forms\//.test(f)) return '';
  var v = f.replace(/\/edit.*$/, '/viewform').replace(/\?.*$/, '');
  if (v.indexOf('/viewform') < 0) v = v.replace(/\/*$/, '') + '/viewform';
  return v.replace(/\/viewform$/, '/formResponse');
}

/* Whether a hand-in's first bytes match what its extension says it is.
   Office files are either the old compound format or a zip; text has to be
   text, and never markup a browser would run. */
function looksLike_(ext, b) {
  var u = function (i) { return (b[i] + 256) % 256; };
  var starts = function (sig) { for (var i = 0; i < sig.length; i++) if (u(i) !== sig[i]) return false; return true; };
  var ole = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1], zip = [0x50, 0x4B, 0x03, 0x04];
  switch (ext) {
    case 'pdf':  return starts([0x25, 0x50, 0x44, 0x46]);                       // %PDF
    case 'png':  return starts([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
    case 'jpg': case 'jpeg': return starts([0xFF, 0xD8, 0xFF]);
    case 'webp': return starts([0x52, 0x49, 0x46, 0x46]) && u(8) === 0x57 && u(9) === 0x45 && u(10) === 0x42 && u(11) === 0x50;
    case 'heic': return b.length > 12 && u(4) === 0x66 && u(5) === 0x74 && u(6) === 0x79 && u(7) === 0x70; // ....ftyp
    case 'doc': case 'xls': case 'ppt': return starts(ole);
    case 'docx': case 'xlsx': case 'pptx': return starts(zip);
    case 'csv': case 'txt': case 'md': {
      var n = Math.min(b.length, 4096), head = '';
      for (var i = 0; i < n; i++) { if (u(i) === 0) return false; head += String.fromCharCode(u(i)); }
      return !/<\s*(script|html|iframe|svg|object|embed)\b/i.test(head);
    }
  }
  return false;
}

function submitLink_(aff, id, email, swId, link) {
  var flatW = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
  var myOrg = '', myName = String(id.name || email);
  readScoped('teams', aff).forEach(function (r) {
    if (flatW(r.MemberName) !== flatW(id.name || email)) return;
    myOrg = String(r.Org || ''); myName = String(r.MemberName || myName);
  });
  if (!myOrg) myOrg = 'Not drafted yet';
  var wKey = 'club:' + aff, wCfg = {};
  readTab('config').forEach(function (r) {
    if (String(r.Key) === wKey) { try { wCfg = JSON.parse(r.Value) || {}; } catch (e) {} }
  });
  var task = ((wCfg.work || []).filter(function (w) { return w.id === swId; })[0] || {}).title;
  if (!task) return {ok: false, error: 'That assignment no longer exists.'};
  var sh = tab('submissions'), v = sh.getDataRange().getValues();
  var ix = {}; for (var c = 0; c < v[0].length; c++) ix[String(v[0][c])] = c;
  var mine = -1, prevRev = 0, prevFirst = '';
  for (var r = 1; r < v.length; r++) {
    if (normAff(v[r][ix.Affiliation]) !== aff) continue;
    if (String(v[r][ix.WorkId]) !== swId) continue;
    if (flatW(v[r][ix.MemberName]) !== flatW(myName)) continue;
    mine = r + 1; prevRev = Number(v[r][ix.Revision]) || 1;
    prevFirst = v[r][ix.FirstAt] || v[r][ix.SubmittedAt] || '';
    var last = v[r][ix.SubmittedAt];
    if (last && (new Date().getTime() - new Date(last).getTime()) < 60000)
      return {ok: false, error: 'You handed this in less than a minute ago. Give it a moment before replacing it.'};
    if (prevRev >= 12) return {ok: false, error: 'This has been replaced too many times. Ask an officer to reset it.'};
    break;
  }
  var now = new Date(), rev = prevRev ? prevRev + 1 : 1, row = [];
  for (var k = 0; k < v[0].length; k++) row.push('');
  row[ix.Affiliation] = aff;   row[ix.WorkId] = swId;     row[ix.WorkTitle] = task;
  row[ix.MemberName] = myName; row[ix.Org] = myOrg;       row[ix.FileId] = '';
  row[ix.FileName] = 'Link';   row[ix.FileUrl] = link;    row[ix.SubmittedAt] = now;
  row[ix.Revision] = rev;      row[ix.Status] = 'submitted';
  if (ix.FirstAt !== undefined) row[ix.FirstAt] = prevFirst || now;
  if (mine > 0) sh.getRange(mine, 1, 1, row.length).setValues([row]);
  else sh.appendRow(row);
  afterLock_(function () { pushReceipt_(aff, email, wCfg, swId, task, now, rev); });
  return {ok: true, filed: task + ' / ' + myOrg + ' / ' + myName, revision: rev, replaced: rev > 1};
}

function dispatch(action, payload, email, role, id) {
  var aff = normAff((id && id.aff) || DEFAULT_AFF);
  switch (action) {

    case 'whoami':
      return {ok: true, role: role, email: email, name: id.name || email, aff: aff,
              affName: (findAff(aff) || {}).name || aff,
              needsAff: !!id.needsAff, via: id.via};

    /* ---- password accounts ---- */

    case 'listUsers': {
      var rows = [];
      readScoped('users', aff).forEach(function (r) {
        if (!r.Username) return;
        rows.push({username: normUser(r.Username),
                   role: String(r.Role || 'member').toLowerCase(),
                   locked: Number(r.LockedUntil) > Date.now(),
                   createdBy: r.CreatedBy || '', createdAt: r.CreatedAt || ''});
      });
      return {ok: true, users: rows};
    }

    case 'createUser': {
      var nu = normUser((payload || {}).username);
      var ndk = String((payload || {}).dk || '');
      var nsalt = String((payload || {}).clientSalt || '');
      var niters = Number((payload || {}).iterations) || PBKDF2_ITERS;
      var nrole = String((payload || {}).role || 'member').toLowerCase();
      if (!/^[a-z0-9._-]{3,32}$/.test(nu))
        return {ok: false, error: 'Usernames are 3-32 characters: letters, digits, dot, dash, underscore.'};
      if (!ndk || !nsalt) return {ok: false, error: 'The browser did not send a derived key.'};
      if (!RANK[nrole] || nrole === 'none') return {ok: false, error: 'Unknown role.'};
      if (findUser(nu)) return {ok: false, error: 'That username is taken.'};

      var ssalt = Utilities.getUuid();
      tab('users').appendRow([nu, nsalt, ssalt, hashDk(ndk, ssalt), niters,
                              nrole, 0, '', email, new Date(), aff]);
      return {ok: true, created: nu, role: nrole, aff: aff};
    }

    /* A password account's role lives in its Users row, not the email-keyed
       Roles tab, so it needs its own action rather than reusing setRole. */
    case 'setUserRole': {
      var su = normUser((payload || {}).username);
      var srole = String((payload || {}).role || '').toLowerCase();
      if (!RANK[srole] || srole === 'none') return {ok: false, error: 'Unknown role.'};
      var recS = findUser(su);
      if (!recS) return {ok: false, error: 'No such account.'};
      setUserField(recS, 'Role', srole);
      return {ok: true, updated: su, role: srole};
    }

    /* Everything one person is allowed to know about themselves, in one
       reply, so the profile page does not have to pull the whole club. */
    case 'myProfile': {
      /* A username like "jordan.lee" and a roster name like "Jordan Lee" are
         the same person, so both sides are flattened to letters and digits
         before comparing. An officer may pass a name to look up instead. */
      var flat = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
      /* Only an officer may look somebody else up. A member is matched on
         who they signed in as -- a name in the payload let any member read
         another's teams row, points and history. */
      var askName = RANK[role] >= RANK.admin ? (payload || {}).name : '';
      var meName = flat(askName || id.name || email);
      var mine = null;
      readScoped('teams', aff).forEach(function (r) {
        if (flat(r.MemberName) === meName) mine = r;
      });
      var pts = 0, evts = 0, hist = [];
      readScoped('pointsLog', aff).forEach(function (r) {
        if (flat(r.MemberName) !== meName) return;
        evts++; pts += Number(r.Points) || 0;
        hist.push({label: r.ActionLabel, points: Number(r.Points) || 0, when: r.Timestamp});
      });
      var prow = null;
      readTab('profiles').forEach(function (r) {
        if (String(r.Email).toLowerCase() !== String(email).toLowerCase()) return;
        if (normAff(r.Affiliation) !== aff) return;
        prow = r;
      });
      /* Officers' notes on a member stay with officers (memberRows_ blanks them the same way). */
      if (mine && RANK[role] < RANK.admin) { mine = JSON.parse(JSON.stringify(mine)); mine.Notes = ''; }
      return {ok: true, profile: mine, points: pts, entries: evts,
              history: hist.slice(-25), aff: aff, role: role, who: email,
              answers: prow ? {year: prow.Year, track: prow.Track, mbti: prow.MBTI,
                               lead: prow.LeadInterest, notes: prow.FormNotes, avail: prow.Availability || '',
                               bday: bdayText_(prow.Birthday),
                               at: prow.FormAt} : null};
    }

    /* ---- the member's own form answers ----
       The responses land in the club's spreadsheet under whatever the officer
       titled the questions, and nothing was carrying them back to the account
       that wrote them. This finds the caller's own row -- by the email Google
       collected, or failing that by name -- and files the answers against
       their profile. It reads only the caller's row and writes only the
       caller's profile, so it is safe at member level. */
    case 'myFormAnswers': {
      var fKey = 'club:' + aff, fCfg = {};
      readTab('config').forEach(function (r) {
        if (String(r.Key) === fKey) { try { fCfg = JSON.parse(r.Value) || {}; } catch (e) {} }
      });
      if (!fCfg.sheetUrl && !fCfg.sheetId)
        return {ok: false, error: 'This club has not linked a response spreadsheet yet.'};

      var rss;
      try {
        rss = fCfg.sheetId ? SpreadsheetApp.openById(fCfg.sheetId)
                           : SpreadsheetApp.openByUrl(fCfg.sheetUrl);
      } catch (e) {
        return {ok: false, error: 'Could not open the response spreadsheet: ' + e.message};
      }
      var rsh = rss.getSheets()[0], rv = rsh.getDataRange().getValues();
      if (rv.length < 2) return {ok: false, error: 'No responses in that spreadsheet yet.'};

      var heads = rv[0].map(function (x) { return String(x || '').toLowerCase(); });
      function findCol(res) {
        for (var i = 0; i < heads.length; i++) if (res.test(heads[i])) return i;
        return -1;
      }
      var cEmail = findCol(/e-?mail/),
          cName  = findCol(/full name|your name|^name$|first name|name/),
          cYear  = findCol(/year|tenure|how long/),
          cTrack = findCol(/track|division|which side|lean|interest/),
          cMbti  = findCol(/mbti|personality|16 ?personalities|four letters|type/),
          cLead  = findCol(/lead|officer|leadership/),
          cAvail = findCol(/availab|when are you|free time|schedule/),
          cNote  = findCol(/anything|note|comment|else/);

      var flatF = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
      var meEmail = String(email).toLowerCase().trim();
      var meFlat  = flatF(id.name || email);
      var hit = null;
      /* Latest matching response wins -- somebody who filled it in twice meant
         the second one. */
      for (var ri = 1; ri < rv.length; ri++) {
        var byEmail = cEmail > -1 && String(rv[ri][cEmail]).toLowerCase().trim() === meEmail;
        var byName  = cName  > -1 && flatF(rv[ri][cName]) === meFlat && meFlat;
        if (byEmail || byName) hit = rv[ri];
      }
      if (!hit) return {ok: false, error: 'No response in that spreadsheet matches your account yet.'};

      var got = {
        year:  cYear  > -1 ? String(hit[cYear]  || '') : '',
        track: cTrack > -1 ? String(hit[cTrack] || '') : '',
        mbti:  cMbti  > -1 ? fmtMbti_(hit[cMbti]) : '',
        lead:  cLead  > -1 ? String(hit[cLead]  || '') : '',
        avail: cAvail > -1 ? String(hit[cAvail] || '').slice(0, 120) : '',
        notes: cNote  > -1 ? String(hit[cNote]  || '').slice(0, 500) : ''
      };

      var shF = tab('profiles'), vF = shF.getDataRange().getValues();
      var iF = {}; for (var cF = 0; cF < vF[0].length; cF++) iF[String(vF[0][cF])] = cF;
      var when = new Date();
      var wrote = false;
      for (var rf = 1; rf < vF.length && !wrote; rf++) {
        if (String(vF[rf][iF.Email]).toLowerCase() !== meEmail) continue;
        if (normAff(vF[rf][iF.Affiliation]) !== aff) continue;
        shF.getRange(rf + 1, iF.Year + 1).setValue(got.year);
        shF.getRange(rf + 1, iF.Track + 1).setValue(got.track);
        shF.getRange(rf + 1, iF.MBTI + 1).setValue(got.mbti);
        shF.getRange(rf + 1, iF.LeadInterest + 1).setValue(got.lead);
        shF.getRange(rf + 1, iF.FormNotes + 1).setValue(got.notes);
        if (iF.Availability !== undefined) shF.getRange(rf + 1, iF.Availability + 1).setValue(got.avail);
        shF.getRange(rf + 1, iF.FormAt + 1).setValue(when);
        wrote = true;
      }
      if (!wrote) {
        var rowF = [];
        for (var k2 = 0; k2 < vF[0].length; k2++) rowF.push('');
        rowF[iF.Email] = meEmail; rowF[iF.Affiliation] = aff;
        rowF[iF.Year] = got.year; rowF[iF.Track] = got.track; rowF[iF.MBTI] = got.mbti;
        rowF[iF.LeadInterest] = got.lead; rowF[iF.FormNotes] = got.notes; rowF[iF.FormAt] = when;
        if (iF.Availability !== undefined) rowF[iF.Availability] = got.avail;
        shF.appendRow(rowF);
      }
      got.at = when;
      return {ok: true, answers: got, matchedBy: (cEmail > -1 ? 'email' : 'name')};
    }

    /* ---- Google Calendar ----
       Two-way and deliberately additive. The chapter's calendar gains anything
       posted in the page; anything somebody put straight into Google turns up
       in the page. A sync never deletes on either side, because the two sides
       disagree for legitimate reasons all the time -- an officer drafting in
       one, a member being invited to the other -- and the destructive reading
       of that disagreement is always the wrong one. */
    case 'calendarSync': {
      var cKey = 'club:' + aff, cSheet = tab('config'), cVals = cSheet.getDataRange().getValues();
      var cRow = -1, cCfg = {};
      for (var ci = 1; ci < cVals.length; ci++) {
        if (String(cVals[ci][0]) === cKey) {
          cRow = ci + 1;
          try { cCfg = JSON.parse(cVals[ci][1]) || {}; } catch (e) { cCfg = {}; }
          break;
        }
      }
      var clubNm = (findAff(aff) || {}).name || aff;
      var calName = clubNm + ' — chapter calendar';
      var calWas = cCfg.gcalId || '';

      /* Writing the config back is its own step, because the calendar id has
         to survive even if the rest of this call does not. The first version
         saved only at the end, so a slow run left no id behind and the next
         attempt made a second calendar, and a third. */
      function saveCfg() {
        var j = JSON.stringify(cCfg);
        if (cRow > 0) cSheet.getRange(cRow, 2).setValue(j);
        else { cSheet.appendRow([cKey, j]); cRow = cSheet.getLastRow(); }
      }

      var incoming = (payload || {}).events || [];
      var cal = null;
      if (STAGING) return {ok: false, error: 'Staging copy: the chapter Google Calendar is not touched.'};

      /* Linking the chapter's existing calendar instead of one this script
         makes. Checked before anything is saved: an id this account cannot
         open is refused, and the club keeps the calendar it had. */
      var wantId = String((payload || {}).calendarId || '').trim();
      if (wantId && wantId !== cCfg.gcalId) {
        if (!/^[^\s<>"]{3,200}$/.test(wantId)) return {ok: false, error: 'That does not look like a calendar ID.'};
        try { cal = CalendarApp.getCalendarById(wantId); } catch (e) { cal = null; }
        /* Worded without asking Session who the script runs as: that call
           needs a scope of its own, and a new scope stops the deployed web
           app for everyone until the owner approves it again. */
        if (!cal) return {ok: false, error: 'The Google account that owns this script cannot open ' + wantId +
          '. Share that calendar with it ("Make changes to events") and try again.'};
        /* Ids from the old calendar mean nothing in the new one. The page's
           own events are sent again; ones that only came from the old
           calendar are left behind with it. */
        incoming = incoming.filter(function (ev) { return !ev.pulled && !(ev.gid && /^g/.test(String(ev.id))); })
          .map(function (ev) { var c = {}; for (var k in ev) if (k !== 'gid') c[k] = ev[k]; return c; });
        cCfg.gcalId = cal.getId();
        cCfg.gcalUrl = 'https://calendar.google.com/calendar/u/0/r?cid=' + encodeURIComponent(cCfg.gcalId);
        cCfg.gcalLinked = true;
        saveCfg();
      }
      if (!cal && cCfg.gcalId) { try { cal = CalendarApp.getCalendarById(cCfg.gcalId); } catch (e) { cal = null; } }
      if (!cal && cCfg.gcalLinked)
        return {ok: false, error: 'The linked calendar (' + cCfg.gcalId + ') cannot be opened any more. Check it is still shared with this script, or link another.'};
      /* A calendar this club already made, from a run that did not get to
         record it. Adopt it rather than making another. */
      if (!cal) {
        try {
          var found = CalendarApp.getCalendarsByName(calName);
          if (found && found.length) cal = found[0];
        } catch (e) {}
      }
      if (!cal) {
        try { cal = CalendarApp.createCalendar(calName); }
        catch (e) { return {ok: false, error: 'Could not create a calendar: ' + e.message}; }
      }
      if (cCfg.gcalId !== cal.getId()) {
        cCfg.gcalId = cal.getId();
        cCfg.gcalUrl = 'https://calendar.google.com/calendar/u/0/r?cid=' + encodeURIComponent(cCfg.gcalId);
        saveCfg();          /* banked before anything slow happens */
      }

      /* Only a calendar this script made is handed to the club account. A
         linked one already belongs to the chapter, and its sharing is the
         chapter's business, not something every sync should touch. */
      var calOwner = '', calShareErr = '';
      if (cCfg.ownerEmail && !cCfg.gcalLinked) {
        try { cal.addEditor(cCfg.ownerEmail); calOwner = cCfg.ownerEmail; }
        catch (e) { calShareErr = String(e.message || e); }
      }

      /* Keyed by event and day: every instance of a recurring event shares
         one id, so the id alone brought a weekly meeting back only once. */
      var byGid = {}, pushed = 0, pulled = 0, adopted = 0, remaining = 0;
      incoming.forEach(function (ev) { if (ev.gid) byGid[ev.gid + '|' + ev.date] = true; });
      var flatT = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };

      function whenOf(ev) {
        var p = String(ev.date || '').split('-');
        if (p.length !== 3) return null;
        var t = String(ev.time || '').trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i);
        if (!t) return {allDay: true, start: new Date(+p[0], +p[1] - 1, +p[2])};
        var h = +t[1], mi = +(t[2] || 0), ap = (t[3] || '').toLowerCase();
        if (ap === 'pm' && h < 12) h += 12;
        if (ap === 'am' && h === 12) h = 0;
        var st = new Date(+p[0], +p[1] - 1, +p[2], h, mi);
        return {allDay: false, start: st, end: new Date(st.getTime() + 3600000)};
      }

      /* Out, but bounded. Creating events is the slow part, and a web app that
         runs past its limit gets killed with nothing saved. Twenty a run, the
         rest next time, and the caller is told how many are left. */
      var PUSH_MAX = 20, started = new Date().getTime();
      /* An officer adding one event sends just that one; the rest wait for
         an explicit Connect & refresh, so nothing is pushed by surprise. */
      var pushOnly = (payload || {}).pushOnly;
      pushOnly = Array.isArray(pushOnly) ? pushOnly.map(String) : null;
      for (var pi = 0; pi < incoming.length; pi++) {
        var ev = incoming[pi];
        if (ev.gid || ev.pulled) continue;
        if (pushOnly && pushOnly.indexOf(String(ev.id)) < 0) continue;
        if (pushed >= PUSH_MAX || (new Date().getTime() - started) > 60000) { remaining++; continue; }
        var w = whenOf(ev);
        if (!w) continue;
        /* Already there under much the same name -- the chapter calendar has
           "IM Orientation MEETING" where the page says "IM orientation".
           Adopt it rather than putting a second one beside it. */
        var twin = null, ft = flatT(ev.title);
        try {
          cal.getEventsForDay(w.start).forEach(function (g) {
            var fg = flatT(g.getTitle());
            if (!twin && ft && fg && (fg.indexOf(ft) > -1 || ft.indexOf(fg) > -1)) twin = g;
          });
        } catch (e) {}
        if (twin) { ev.gid = twin.getId(); byGid[ev.gid + '|' + ev.date] = true; adopted++; continue; }
        try {
          var made = w.allDay
            ? cal.createAllDayEvent(String(ev.title || 'Event'), w.start,
                {location: String(ev.where || ''), description: String(clubNm)})
            : cal.createEvent(String(ev.title || 'Event'), w.start, w.end,
                {location: String(ev.where || ''), description: String(clubNm)});
          ev.gid = made.getId();
          byGid[ev.gid + '|' + ev.date] = true;
          pushed++;
        } catch (e) {}
      }

      /* The club record keeps only the page's own events. Everything else on
         the calendar is read back into its own store (see refreshGcal_), shared
         with members unless an officer has hidden it. Older versions kept
         those on the club record, marked pulled; they are dropped here. */
      var own = incoming.filter(function (ev) { return !ev.pulled; });
      /* The page's copy can be older than the record: an event another officer
         added since that page loaded is kept, not dropped. Deleting stays
         setConfig's job (it takes events out of the record itself). */
      var sent = {}, offS = {};
      own.forEach(function (ev) { if (ev && ev.id) sent[String(ev.id)] = 1; });
      (cCfg.seasonOff || []).forEach(function (x) { offS[String(x)] = 1; });
      (cCfg.events || []).forEach(function (ev) {
        if (!ev || !ev.id || ev.pulled || sent[String(ev.id)] || offS[String(ev.id)]) return;
        /* After switching calendars an old Google id means nothing: the event goes out again next time. */
        if (ev.gid && cCfg.gcalId !== calWas) { var c2 = {}; for (var k2 in ev) if (k2 !== 'gid') c2[k2] = ev[k2]; ev = c2; }
        own.push(ev);
      });
      cCfg.events = own;
      saveCfg();
      var gNow = {}, gErr = '';
      try { gNow = refreshGcal_(aff, cCfg, true); gErr = gNow.error || ''; }
      catch (e) { gErr = String(e.message || e); }
      pulled = (gNow.events || []).length;

      return {ok: true, events: own, gcal: gcalFor_(gNow, cCfg, role), pushed: pushed, pulled: pulled, adopted: adopted,
              remaining: remaining, calendarId: cCfg.gcalId, calendarUrl: cCfg.gcalUrl || '', linked: !!cCfg.gcalLinked,
              sharedWith: calOwner, shareError: calShareErr || gErr};
    }

    /* ---- handing in work ----
       One member's own file, filed under the club, then the Org they were
       drafted into, then their name. The browser sends the bytes and nothing
       else -- where it lands is decided here, from the roster, so nobody can
       drop a file into somebody else's folder by relabelling the request. */
    case 'submitWork': {
      var swName = String((payload || {}).name || 'submission');
      var swMime = String((payload || {}).mime || '');
      var swData = String((payload || {}).data || '');
      var swId   = String((payload || {}).workId || '');
      var swLink = String((payload || {}).link || '').trim();
      if (!swId)   return {ok: false, error: 'No assignment was named.'};
      /* A link instead of a file (a Google Doc, a deck). Only https, and
         recorded as the link itself: nothing is fetched or copied. */
      if (swLink) {
        if (!/^https:\/\/[^\s<>"']{4,}$/.test(swLink) || swLink.length > 500)
          return {ok: false, error: 'That does not look like a full https:// link.'};
        return submitLink_(aff, id, email, swId, swLink);
      }
      if (!swData) return {ok: false, error: 'No file arrived.'};

      /* Base64 is about a third larger than the bytes it carries, so this is
         roughly an 8 MB file. */
      if (swData.length > 11000000) return {ok: false, error: 'That file is over 8 MB.'};

      /* What a member may hand in. An allowlist rather than a blocklist: the
         set of things a chapter actually collects is short and known, and a
         blocklist is a promise you cannot keep. Extension and declared type
         must agree, because either one alone is trivially wrong. */
      var ALLOW = {
        pdf:  ['application/pdf'],
        doc:  ['application/msword'],
        docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
        ppt:  ['application/vnd.ms-powerpoint'],
        pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
        xls:  ['application/vnd.ms-excel'],
        xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
        /* Windows with Excel installed labels every .csv as an Excel sheet. */
        csv:  ['text/csv', 'application/csv', 'text/plain', 'application/vnd.ms-excel'],
        txt:  ['text/plain'],
        md:   ['text/markdown', 'text/plain'],
        png:  ['image/png'],
        jpg:  ['image/jpeg'],
        jpeg: ['image/jpeg'],
        heic: ['image/heic'],
        webp: ['image/webp']
      };
      /* Only the last extension counts, so "brief.pdf.html" is an html file. */
      var bits = swName.split('.');
      var ext = (bits.length > 1 ? bits.pop() : '').toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!ALLOW[ext])
        return {ok: false, error: 'That kind of file is not accepted. Use a PDF, a document, a spreadsheet, or an image.'};
      /* A browser that does not know a type (.md, .heic on many machines)
         reports none, and the page then sends octet-stream. That is no claim
         at all, so it is not held against the file: the byte check below
         still decides. */
      var swClaim = swMime.split(';')[0].trim().toLowerCase();
      if (swClaim && swClaim !== 'application/octet-stream' && ALLOW[ext].indexOf(swClaim) < 0)
        return {ok: false, error: 'That file says it is a ' + swMime + ' but is named .' + ext + '.'};
      /* The name and the declared type are both the sender's say-so. The
         bytes are checked too, so a web page or a program renamed to .pdf is
         refused, and the file is stored with the type its extension implies
         rather than whatever the browser claimed. */
      var swBytes;
      try { swBytes = Utilities.base64Decode(swData); }
      catch (e) { return {ok: false, error: 'That file did not arrive intact. Try again.'}; }
      if (!swBytes.length) return {ok: false, error: 'That file is empty.'};
      if (!looksLike_(ext, swBytes))
        return {ok: false, error: 'That file is not really a .' + ext + ' file. Save it again as one and hand it in.'};
      swMime = ALLOW[ext][0];
      /* Rebuilt from the parts rather than trusting the string: no directory
         separators, no leading dots, no control characters, bounded length. */
      var stem = bits.join('.').replace(/[^A-Za-z0-9 _-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!stem) stem = 'submission';
      var safeName = stem + '.' + ext;

      var flatW = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
      var meW = flatW(id.name || email), myOrg = '', myName = String(id.name || email);
      readScoped('teams', aff).forEach(function (r) {
        if (flatW(r.MemberName) !== meW) return;
        myOrg = String(r.Org || ''); myName = String(r.MemberName || myName);
      });
      if (!myOrg) myOrg = 'Not drafted yet';

      var wKey = 'club:' + aff, wCfg = {};
      readTab('config').forEach(function (r) {
        if (String(r.Key) === wKey) { try { wCfg = JSON.parse(r.Value) || {}; } catch (e) {} }
      });
      var task = ((wCfg.work || []).filter(function (w) { return w.id === swId; })[0] || {}).title;
      if (!task) return {ok: false, error: 'That assignment no longer exists.'};
      var taskFolder = String(task).replace(/[\\/:*?"<>|]/g, '-').slice(0, 80);

      /* One row per member per assignment. Handing in again replaces the file
         and bumps the revision -- it does not add a second row, so an officer
         always sees exactly one current answer per person. */
      var shS = tab('submissions'), vS = shS.getDataRange().getValues();
      var iS = {}; for (var cS = 0; cS < vS[0].length; cS++) iS[String(vS[0][cS])] = cS;
      var mine = -1, prevRev = 0, prevFile = '', prevFirst = '';
      for (var rS = 1; rS < vS.length; rS++) {
        if (normAff(vS[rS][iS.Affiliation]) !== aff) continue;
        if (String(vS[rS][iS.WorkId]) !== swId) continue;
        if (flatW(vS[rS][iS.MemberName]) !== flatW(myName)) continue;
        mine = rS + 1;
        prevRev = Number(vS[rS][iS.Revision]) || 1;
        prevFile = String(vS[rS][iS.FileId] || '');
        prevFirst = vS[rS][iS.FirstAt] || vS[rS][iS.SubmittedAt] || '';
        /* Not a rate limit for its own sake: a resubmission loop uploading
           megabytes would fill the club's Drive and nothing else stops it. */
        var last = vS[rS][iS.SubmittedAt];
        if (last && (new Date().getTime() - new Date(last).getTime()) < 60000)
          return {ok: false, error: 'You handed this in less than a minute ago. Give it a moment before replacing it.'};
        if (prevRev >= 12)
          return {ok: false, error: 'This has been replaced too many times. Ask an officer to reset it.'};
        break;
      }

      var clubName = (findAff(aff) || {}).name || aff;
      var root = folderUnder(null, clubName + ' — handed in');
      var f3 = folderUnder(folderUnder(folderUnder(root, taskFolder), myOrg), myName);

      /* The file itself goes in the member's own folder, under this
         assignment, where they can open it; the officers' tree gets a
         shortcut to it. If the member folder cannot be reached the file
         still lands in the officers' tree, as it always did. */
      var dest = f3, inMine = false;
      try { dest = workFolderFor_(aff, wCfg, acctFor_(aff, email, id), swId).folder; inMine = true; }
      catch (e) { dest = f3; }

      var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HHmm');
      var file;
      try {
        var blob = Utilities.newBlob(swBytes, swMime, stamp + ' ' + safeName);
        file = dest.createFile(blob);
      } catch (e) {
        return {ok: false, error: 'That file could not be saved: ' + e.message};
      }
      if (inMine) { try { f3.createShortcut(file.getId()); } catch (e) {} }
      /* The replaced file goes to the bin rather than being erased, so an
         officer can recover a version a member overwrote by accident. Its
         shortcut goes with it, so officers are not left with a dead link. */
      if (prevFile) {
        try { DriveApp.getFileById(prevFile).setTrashed(true); } catch (e) {}
        try {
          var scs = f3.getFilesByType('application/vnd.google-apps.shortcut');
          while (scs.hasNext()) { var sc = scs.next(); if (sc.getTargetId() === prevFile) sc.setTrashed(true); }
        } catch (e) {}
      }
      try { if (wCfg.ownerEmail) shareOnce_(root, wCfg.ownerEmail); } catch (e) {}

      var now = new Date(), rev = prevRev ? prevRev + 1 : 1;
      var row = [];
      for (var k = 0; k < vS[0].length; k++) row.push('');
      row[iS.Affiliation] = aff;      row[iS.WorkId] = swId;
      row[iS.WorkTitle] = task;       row[iS.MemberName] = myName;
      row[iS.Org] = myOrg;            row[iS.FileId] = file.getId();
      row[iS.FileName] = safeName;    row[iS.FileUrl] = file.getUrl();
      row[iS.SubmittedAt] = now;      row[iS.Revision] = rev;
      /* The Team Cup scores the first hand-in, so replacing a file after the
         deadline does not cost the on-time credit it already earned. */
      if (iS.FirstAt !== undefined) row[iS.FirstAt] = prevFirst || now;
      row[iS.Status] = 'submitted';   row[iS.Points] = '';
      row[iS.ReviewedBy] = '';        row[iS.ReviewedAt] = ''; row[iS.Comment] = '';
      if (mine > 0) shS.getRange(mine, 1, 1, row.length).setValues([row]);
      else shS.appendRow(row);
      afterLock_(function () { pushReceipt_(aff, email, wCfg, swId, task, now, rev); });

      return {ok: true, filed: inMine ? 'the club Drive, under ' + myName + ' / ' + task : task + ' / ' + myOrg + ' / ' + myName,
              fileId: file.getId(), revision: rev, replaced: rev > 1};
    }

    /* ---- phone notifications ----
       The page sends the browser's push subscription once the member allows
       notifications; it is kept per device, so a phone and a laptop both
       get them. Re-sending the same device just updates whose it is. */
    case 'savePush': {
      var ps = (payload || {}).sub;
      if (typeof ps === 'string') { try { ps = JSON.parse(ps); } catch (e) { ps = null; } }
      if (!pushSubOk_(ps)) return {ok: false, error: 'That is not a notification subscription this site can use.'};
      var clean = {endpoint: String(ps.endpoint), keys: {p256dh: String(ps.keys.p256dh), auth: String(ps.keys.auth)}};
      var shP = tab('push'), vP2 = shP.getDataRange().getValues();
      var iP = {}; for (var cP = 0; cP < vP2[0].length; cP++) iP[String(vP2[0][cP])] = cP;
      var rowP2 = vP2[0].map(function () { return ''; });
      rowP2[iP.Affiliation] = aff;           rowP2[iP.Email] = String(email).toLowerCase();
      rowP2[iP.Name] = String(id.name || ''); rowP2[iP.Endpoint] = clean.endpoint;
      rowP2[iP.Sub] = JSON.stringify(clean);  rowP2[iP.CreatedAt] = new Date();
      var mineP = 0, at = -1;
      for (var rP = 1; rP < vP2.length; rP++) {
        if (String(vP2[rP][iP.Endpoint]) === clean.endpoint) at = rP + 1;
        else if (String(vP2[rP][iP.Email]).toLowerCase() === rowP2[iP.Email]) mineP++;
      }
      if (at < 0 && mineP >= 10) return {ok: false, error: 'Notifications are already on for ten of your devices. Turn one off first.'};
      if (at > 0) shP.getRange(at, 1, 1, rowP2.length).setValues([rowP2]);
      else shP.appendRow(rowP2);
      return {ok: true};
    }

    case 'dropPush': {
      var dEnd = String((payload || {}).endpoint || '');
      var gone = dEnd ? dropPushRows_(function (r) {
        return String(r.Endpoint) === dEnd && String(r.Email).toLowerCase() === String(email).toLowerCase();
      }) : 0;
      return {ok: true, removed: gone};
    }

    /* "Send a test" on the page: proves the whole path, phone included. */
    case 'testPush': {
      var mine2 = pushRows_(aff).filter(function (r) { return r.email === String(email).toLowerCase(); });
      if (!mine2.length) return {ok: false, error: 'No device has notifications on for you yet.'};
      var sent2 = pushSend_(mine2.map(function (r) {
        return {sub: r.sub, title: 'Notifications are on',
                body: 'You will hear about new homework, the evening before it is due, and when a hand-in arrives.',
                url: '/homework', tag: 'test'};
      }));
      if (!sent2.ok) return {ok: false, error: sent2.error};
      return {ok: true, sent: sent2.sent, devices: mine2.length};
    }

    /* The home-screen app trades a Google sign-in, or the session it got last
       time, for a fresh month-long session. See signGoogleSession_. */
    case 'googleSession': {
      if (id.via !== 'google') return {ok: false, error: 'Only for Google sign-ins.'};
      return {ok: true, session: signGoogleSession_(email, new Date().getTime() + GSESSION_MS)};
    }

    /* What has been handed in, for the officers who have to read it. */
    case 'listSubmissions': {
      var lsW = String((payload || {}).workId || '');
      var out = [];
      readTab('submissions').forEach(function (r) {
        if (normAff(r.Affiliation) !== aff) return;
        if (lsW && String(r.WorkId) !== lsW) return;
        out.push({workId: String(r.WorkId), workTitle: String(r.WorkTitle || ''),
                  name: String(r.MemberName || ''), org: String(r.Org || ''),
                  fileName: String(r.FileName || ''), fileUrl: String(r.FileUrl || ''),
                  at: r.SubmittedAt, first: r.FirstAt || r.SubmittedAt, revision: Number(r.Revision) || 1,
                  status: String(r.Status || 'submitted'),
                  points: r.Points === '' ? null : Number(r.Points),
                  reviewedBy: String(r.ReviewedBy || ''), comment: String(r.Comment || '')});
      });
      return {ok: true, submissions: out};
    }

    /* Marking one piece of work. Points awarded here also land in the Cup log,
       because a point that exists in two places and agrees in neither is worse
       than no point at all. */
    case 'reviewSubmission': {
      var rvW = String((payload || {}).workId || '');
      var rvN = String((payload || {}).name || '');
      var rvS = String((payload || {}).status || 'checked');
      var rvP = (payload || {}).points;
      var rvC = String((payload || {}).comment || '').slice(0, 300);
      if (!rvW || !rvN) return {ok: false, error: 'Which submission?'};

      var shR = tab('submissions'), vR = shR.getDataRange().getValues();
      var iR = {}; for (var cR = 0; cR < vR[0].length; cR++) iR[String(vR[0][cR])] = cR;
      var flatR = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
      var hitRow = -1, title = '', orgR = '';
      for (var rr = 1; rr < vR.length; rr++) {
        if (normAff(vR[rr][iR.Affiliation]) !== aff) continue;
        if (String(vR[rr][iR.WorkId]) !== rvW) continue;
        if (flatR(vR[rr][iR.MemberName]) !== flatR(rvN)) continue;
        hitRow = rr + 1; title = String(vR[rr][iR.WorkTitle] || ''); orgR = String(vR[rr][iR.Org] || '');
        break;
      }
      if (hitRow < 0) return {ok: false, error: 'No submission from that member.'};

      shR.getRange(hitRow, iR.Status + 1).setValue(rvS);
      shR.getRange(hitRow, iR.ReviewedBy + 1).setValue(email);
      shR.getRange(hitRow, iR.ReviewedAt + 1).setValue(new Date());
      shR.getRange(hitRow, iR.Comment + 1).setValue(rvC);

      var awarded = 0;
      if (rvP !== undefined && rvP !== null && rvP !== '') {
        awarded = Math.max(0, Math.min(999, Number(rvP) || 0));
        shR.getRange(hitRow, iR.Points + 1).setValue(awarded);
        /* Only the difference from what this hand-in already earned is logged:
           checking it again, or unchecking and re-checking, used to pay out
           again, and a corrected grade added to the old one. */
        var before = 0;
        readScoped('pointsLog', aff).forEach(function (r) {
          if (String(r.ActionId) === 'work:' + rvW && flatR(r.MemberName) === flatR(rvN)) before += Number(r.Points) || 0;
        });
        var delta = awarded - before;
        if (delta !== 0) {
          appendRows('pointsLog', [{Timestamp: new Date(), MemberName: rvN,
            ActionId: 'work:' + rvW, ActionLabel: (title || 'Assignment') + (before ? ' (regraded)' : ''),
            Points: delta, Track: '', Org: orgR, Affiliation: aff}]);
        }
      }
      return {ok: true, status: rvS, points: awarded};
    }

    /* Check off many hand-ins to one assignment at once ("everything that came
       in on time"). One call instead of one per member -- seventy-nine of them
       took minutes. No points: those are given one at a time, on purpose. */
    case 'reviewSubmissions': {
      var bW = String((payload || {}).workId || '');
      var bNames = ((payload || {}).names || []).slice(0, 500);
      if (!bW || !bNames.length) return {ok: false, error: 'Nothing to check off.'};
      var flatB = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
      var want = {}; bNames.forEach(function (n) { want[flatB(n)] = 1; });
      var shB = tab('submissions'), vB = shB.getDataRange().getValues();
      var iB = {}; for (var cB = 0; cB < vB[0].length; cB++) iB[String(vB[0][cB])] = cB;
      var nowB = new Date(), doneB = 0;
      for (var rb = 1; rb < vB.length; rb++) {
        if (normAff(vB[rb][iB.Affiliation]) !== aff) continue;
        if (String(vB[rb][iB.WorkId]) !== bW) continue;
        if (!want[flatB(vB[rb][iB.MemberName])]) continue;
        if (String(vB[rb][iB.Status]) === 'checked') continue;
        vB[rb][iB.Status] = 'checked'; vB[rb][iB.ReviewedBy] = email; vB[rb][iB.ReviewedAt] = nowB;
        doneB++;
      }
      if (doneB) shB.getRange(1, 1, vB.length, vB[0].length).setValues(vB);
      return {ok: true, checked: doneB};
    }

    /* A signed-in Google address that has not joined a club yet. Same join
       code rule as sign-up, and always as a member. */
    case 'joinAffiliation': {
      var ja = findAff((payload || {}).affiliation);
      var jcode = String((payload || {}).joinCode || '').trim();
      if (!ja) return {ok: false, error: 'Pick the club you are joining.'};
      if (String(ja.joinCode) !== jcode) {
        Utilities.sleep(400);
        return {ok: false, error: 'That join code does not match this club.'};
      }
      if (id.via !== 'google') return {ok: false, error: 'Password accounts are placed when they are created.'};
      var already = affForEmail(email);
      if (already) return {ok: false, error: 'You are already in ' + already.aff + '.'};
      tab('roles').appendRow([email, 'member', 'self join', new Date(), ja.code]);
      bumpShared_(ja.code);
      /* The page used to ask for everything again right after joining; it
         rides along instead, one round trip fewer for a new member. */
      var jAll = null;
      try { jAll = dispatch('getAll', null, email, 'member',
                            {who: email, role: 'member', via: 'google', aff: ja.code, name: id.name}); } catch (e) {}
      return {ok: true, joined: ja.code, name: ja.name, all: jAll};
    }

    /* Renaming a club or rotating its join code, without touching its data. */
    case 'updateAffiliation': {
      var uc = normAff((payload || {}).code);
      var un = String((payload || {}).name || '').trim();
      var uj = String((payload || {}).joinCode || '').trim();
      var shA = tab('affiliations'), vA = shA.getDataRange().getValues();
      for (var z = 1; z < vA.length; z++) {
        if (normAff(vA[z][0]) !== uc) continue;
        if (un) shA.getRange(z + 1, 2).setValue(un);
        if (uj) {
          if (uj.length < 6) return {ok: false, error: 'Join codes must be at least 6 characters.'};
          shA.getRange(z + 1, 3).setValue(uj);
        }
        return {ok: true, updated: uc};
      }
      return {ok: false, error: 'No club with that code.'};
    }

    case 'createAffiliation': {
      var ac = normAff((payload || {}).code);
      var an = String((payload || {}).name || '').trim();
      var aj = String((payload || {}).joinCode || '').trim();
      if (!/^[a-z0-9-]{3,32}$/.test(ac)) return {ok: false, error: 'Codes are 3-32 characters: letters, digits, dashes.'};
      if (!an) return {ok: false, error: 'Give the club a display name.'};
      if (aj.length < 6) return {ok: false, error: 'Join codes must be at least 6 characters.'};
      if (findAff(ac)) return {ok: false, error: 'That code is taken.'};
      tab('affiliations').appendRow([ac, an, aj, email, new Date()]);
      return {ok: true, created: ac, name: an};
    }

    case 'getProfile': {
      var meE = String(email).toLowerCase(), got = null;
      readScoped('profiles', aff).forEach(function (r) {
        if (String(r.Email).toLowerCase() === meE) got = r;
      });
      return {ok: true, profile: got || null};
    }

    case 'saveProfile': {
      var pE = String(email).toLowerCase();
      var pf = capName_((payload || {}).firstName);
      var pl = capName_((payload || {}).lastName);
      var ph = String((payload || {}).photo || '');
      if (ph === 'none') ph = ' ';   /* explicit clear */
      if (ph.length > 200000) return {ok: false, error: 'That picture is too large.'};
      /* Shown to everyone who opens this member's card, so only an inline
         picture is kept. A web address here would load from somewhere else
         every time an officer looked at them, telling that site who and when. */
      if (ph && ph !== ' ' && !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/]+=*$/.test(ph))
        return {ok: false, error: 'That picture could not be used. Choose a JPEG or PNG.'};
      var shP = tab('profiles'), vP = shP.getDataRange().getValues();
      var idxP = {}; for (var c0 = 0; c0 < vP[0].length; c0++) idxP[String(vP[0][c0])] = c0;
      /* The roster, homework, PM and carpool checks recognise a member by their
         name, so a name another account in this club already goes by is not
         theirs to take: it would make them that person to the server. */
      if (pf || pl) {
        var fl = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
        var curP = profileName_(aff, pE).split(' '), wantN = fl((pf || curP[0] || '') + ' ' + (pl || curP.slice(1).join(' ') || ''));
        var taken = false;
        for (var q0 = 1; q0 < vP.length && !taken; q0++) {
          if (String(vP[q0][idxP.Email]).toLowerCase() === pE || normAff(vP[q0][idxP.Affiliation]) !== aff) continue;
          if (fl(vP[q0][idxP.FirstName] + ' ' + vP[q0][idxP.LastName]) === wantN) taken = true;
        }
        if (!taken) readTab('users').forEach(function (u) {
          var ue = String(u.Email || u.Username || '').toLowerCase();
          if (ue !== pE && normAff(u.Affiliation || DEFAULT_AFF) === aff && fl((u.FirstName || '') + ' ' + (u.LastName || '')) === wantN) taken = true;
        });
        if (wantN && taken) return {ok: false, error: 'Another account in this club already goes by that name. Ask an officer if it is yours.'};
      }
      /* A birthday is a plain date, kept as text: a Date cell moved a day when
         the sheet's and the script's time zones differ, and junk broke myProfile. */
      if ((payload || {}).bday !== undefined && payload.bday !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(String(payload.bday)))
        return {ok: false, error: 'Birthdays look like 2006-04-21.'};
      for (var i0 = 1; i0 < vP.length; i0++) {
        if (String(vP[i0][idxP.Email]).toLowerCase() !== pE) continue;
        if (normAff(vP[i0][idxP.Affiliation]) !== aff) continue;
        if (pf) shP.getRange(i0 + 1, idxP.FirstName + 1).setValue(pf);
        if (pl) shP.getRange(i0 + 1, idxP.LastName + 1).setValue(pl);
        if (ph) shP.getRange(i0 + 1, idxP.Photo + 1).setValue(ph);
        /* A member correcting what the form recorded about them. Only their
           own row, and only the fields that are theirs to change -- year and
           leadership interest stay with the officers who read them. */
        var pay = payload || {};
        if (pay.track !== undefined && idxP.Track !== undefined)
          shP.getRange(i0 + 1, idxP.Track + 1).setValue(String(pay.track).slice(0, 40));
        if (pay.mbti !== undefined && idxP.MBTI !== undefined)
          shP.getRange(i0 + 1, idxP.MBTI + 1).setValue(fmtMbti_(pay.mbti));
        if (pay.notes !== undefined && idxP.FormNotes !== undefined)
          shP.getRange(i0 + 1, idxP.FormNotes + 1).setValue(String(pay.notes).slice(0, 300));
        if (pay.bday !== undefined && idxP.Birthday !== undefined)
          shP.getRange(i0 + 1, idxP.Birthday + 1).setValue(pay.bday ? "'" + String(pay.bday).slice(0, 10) : '');
        if (pay.availability !== undefined && idxP.Availability !== undefined)
          shP.getRange(i0 + 1, idxP.Availability + 1).setValue(String(pay.availability).slice(0, 120));
        if (pay.prefs !== undefined && idxP.Prefs !== undefined) {
          var pv = cleanPrefs_(pay.prefs);
          if (pv === null) return {ok: false, error: 'Those preferences could not be read.'};
          shP.getRange(i0 + 1, idxP.Prefs + 1).setValue(pv);
        }
        return {ok: true, saved: true};
      }
      /* First save for this account. Built against the header rather than a
         fixed five cells, so preferences sent before any other detail are not
         silently dropped. */
      var rowP = [];
      for (var kP = 0; kP < vP[0].length; kP++) rowP.push('');
      rowP[idxP.Email] = pE; rowP[idxP.Affiliation] = aff;
      rowP[idxP.FirstName] = pf; rowP[idxP.LastName] = pl; rowP[idxP.Photo] = ph;
      var pay0 = payload || {};
      /* The same member-owned fields the update above writes. A first save
         used to keep only the name and photo and still answer "saved". */
      if (pay0.track !== undefined && idxP.Track !== undefined)
        rowP[idxP.Track] = String(pay0.track).slice(0, 40);
      if (pay0.mbti !== undefined && idxP.MBTI !== undefined)
        rowP[idxP.MBTI] = fmtMbti_(pay0.mbti);
      if (pay0.notes !== undefined && idxP.FormNotes !== undefined)
        rowP[idxP.FormNotes] = String(pay0.notes).slice(0, 300);
      if (pay0.bday !== undefined && idxP.Birthday !== undefined)
        rowP[idxP.Birthday] = pay0.bday ? "'" + String(pay0.bday).slice(0, 10) : '';
      if (pay0.availability !== undefined && idxP.Availability !== undefined)
        rowP[idxP.Availability] = String(pay0.availability).slice(0, 120);
      if (pay0.prefs !== undefined && idxP.Prefs !== undefined) {
        var pv0 = cleanPrefs_(pay0.prefs);
        if (pv0 === null) return {ok: false, error: 'Those preferences could not be read.'};
        rowP[idxP.Prefs] = pv0;
      }
      shP.appendRow(rowP);
      return {ok: true, saved: true};
    }

    /* Lets a Google account also gain a password, so the same person can come
       in either door. Keyed on the verified email, never on anything typed. */
    case 'setMyPassword': {
      var mE = String(email).toLowerCase();
      if (id.via !== 'google') return {ok: false, error: 'You already sign in with a password.'};
      var mdk = String((payload || {}).dk || ''), msalt = String((payload || {}).clientSalt || '');
      if (!mdk || !msalt) return {ok: false, error: 'The browser did not send a derived key.'};
      var ex = findUser(mE);
      var ss2 = Utilities.getUuid();
      if (ex) {
        setUserField(ex, 'ClientSalt', msalt);
        setUserField(ex, 'ServerSalt', ss2);
        setUserField(ex, 'Hash', hashDk(mdk, ss2));
        setUserField(ex, 'Iterations', Number((payload || {}).iterations) || PBKDF2_ITERS);
        return {ok: true, updated: true};
      }
      tab('users').appendRow([mE, msalt, ss2, hashDk(mdk, ss2),
        Number((payload || {}).iterations) || PBKDF2_ITERS, 'member', 0, '',
        'linked from Google', new Date(), aff,
        capName_((payload || {}).firstName), capName_((payload || {}).lastName), mE]);
      return {ok: true, created: true};
    }

    /* One member's public card: what any clubmate may see. Personality type
       and points are withheld unless the asker is an officer or it is them. */
    case 'memberCard': {
      var flatN = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
      var want = flatN((payload || {}).name);
      var row = null;
      readScoped('teams', aff).forEach(function (r) { if (flatN(r.MemberName) === want) row = r; });
      /* Somebody who has signed up but has not been drafted has no row in
         Teams, and answering "no such member" for a name the officer is
         looking at in the roster is just wrong. Fall back to the account. */
      if (!row) {
        var acct = accountsFor(aff).filter(function (u) {
          return flatN(String(u.first) + String(u.last)) === want ||
                 flatN(u.who) === want || flatN(u.email) === want;
        })[0];
        if (!acct) return {ok: false, error: 'No such member in this club.'};
        var selfA = flatN(id.name || email) === want ||
                    String(acct.who).toLowerCase() === String(email).toLowerCase();
        return {ok: true, full: RANK[role] >= RANK.admin || selfA, undrafted: true,
                member: {name: ((acct.first || '') + ' ' + (acct.last || '')).trim() || acct.who,
                         email: (RANK[role] >= RANK.admin || selfA) ? (acct.email || acct.who) : '',
                         org: '', track: '', mbti: '', lead: '', notes: '',
                         /* How someone signs in, their role and when they joined
                            are account details: officers and the member only. */
                         role: (RANK[role] >= RANK.admin || selfA) ? acct.role : '',
                         joined: (RANK[role] >= RANK.admin || selfA) ? acct.joined : '',
                         kind: (RANK[role] >= RANK.admin || selfA) ? acct.kind : '',
                         points: null, entries: null, photo: acct.photo || null}};
      }
      var self = flatN(id.name || email) === want;
      var full = RANK[role] >= RANK.admin || self;
      var pts = 0, evts = 0;
      if (full) readScoped('pointsLog', aff).forEach(function (r) {
        if (flatN(r.MemberName) !== want) return;
        evts++; pts += Number(r.Points) || 0;
      });
      var ph = null;
      readScoped('profiles', aff).forEach(function (r) {
        if (flatN(String(r.FirstName) + String(r.LastName)) === want) ph = r.Photo;
      });
      return {ok: true, full: full, member: {
        name: row.MemberName, org: row.Org, track: row.Track,
        mbti: full ? row.MBTI : '', lead: row.IsLead,
        notes: RANK[role] >= RANK.admin ? row.Notes : '',
        points: full ? pts : null, entries: full ? evts : null, photo: ph}};
    }

    /* Reads a Google Form's own published page and pulls the question list
       out of FB_PUBLIC_LOAD_DATA_, the blob the form itself renders from. That
       gives the entry ids needed to prefill and to submit, without anyone
       copying field ids by hand. */
    case 'formSchema': {
      var furl = String((payload || {}).formUrl || '');
      /* Officers check any form they are about to link. A member only ever
         reads their own club's, so the script cannot be pointed elsewhere. */
      if (RANK[role] < RANK.admin) furl = String(clubCfg_(aff).formUrl || '');
      if (!/^https:\/\/docs\.google\.com\/forms\//.test(furl))
        return {ok: false, error: 'That is not a Google Forms link.'};
      var viewUrl = furl.replace(/\/edit.*$/, '/viewform').replace(/\?.*$/, '');
      if (viewUrl.indexOf('/viewform') < 0) viewUrl = viewUrl.replace(/\/*$/, '') + '/viewform';
      var res = UrlFetchApp.fetch(viewUrl, {muteHttpExceptions: true, followRedirects: true});
      if (res.getResponseCode() !== 200)
        return {ok: false, error: 'Could not open that form. Is it accepting responses and visible to anyone with the link?'};
      var html = res.getContentText();
      var m = html.match(/FB_PUBLIC_LOAD_DATA_\s*=\s*(\[[\s\S]*?\]);\s*<\/script>/);
      if (!m) return {ok: false, error: 'That form did not return a readable question list.'};
      var data;
      try { data = JSON.parse(m[1]); } catch (e) { return {ok: false, error: 'Could not parse that form.'}; }
      var title = (data[3] || data[1] && data[1][8]) || 'Club sign-up form';
      var raw = (data[1] && data[1][1]) || [], fields = [];
      raw.forEach(function (q) {
        var type = q[3], title2 = q[1] || '', entries = q[4] || [];
        entries.forEach(function (en) {
          var opts = (en[1] || []).map(function (o) { return String(o[0]); }).filter(String);
          fields.push({id: 'entry.' + en[0], label: String(title2), type: type,
                       required: !!en[2], options: opts});
        });
      });
      return {ok: true, title: String(title), action: viewUrl.replace(/\/viewform$/, '/formResponse'),
              fields: fields};
    }

    case 'submitForm': {
      /* Posted only to this club's own form, worked out here rather than
         taken from the page -- otherwise any signed-in member could have the
         club's script post answers into any Google Form at all. */
      var act = formAction_(clubCfg_(aff).formUrl);
      if (!act) return {ok: false, error: 'This club has no sign-up form linked.'};
      if (STAGING) return {ok: false, error: 'Staging copy: answers are not sent to the real sign-up form.'};
      if (!/^https:\/\/docs\.google\.com\/forms\/.*formResponse$/.test(act))
        return {ok: false, error: 'Bad form target.'};
      /* Only question fields, as bounded text, go through to Google. */
      var raw2 = (payload || {}).answers || {}, body2 = {};
      Object.keys(raw2).slice(0, 80).forEach(function (k) {
        if (!/^entry\.\d+$/.test(k)) return;
        var v = raw2[k];
        body2[k] = Array.isArray(v) ? v.slice(0, 30).map(function (x) { return String(x).slice(0, 500); })
                                    : String(v == null ? '' : v).slice(0, 3000);
      });
      var r2 = UrlFetchApp.fetch(act, {method: 'post', payload: body2,
                                       muteHttpExceptions: true, followRedirects: true});
      var code = r2.getResponseCode();
      if (code !== 200 && code !== 302)
        return {ok: false, error: 'The form rejected that (HTTP ' + code + ').'};
      /* Filed on the account straight away. The page holds a member at the
         form until their profile says it was sent, and reading it back from
         the club's response sheet can fail (no sheet linked, a name that does
         not match), which would ask them again on every other device. What
         the sheet says, once read back, still replaces these. */
      try { stampFormSent_(aff, email, (payload || {}).summary || {}); } catch (e) {}
      return {ok: true, submitted: true};
    }

    /* Every account on the system, with the club it belongs to. Master only,
       and deliberately does not return anything credential-shaped. */
    case 'listSignups': {
      /* A master runs the system and sees every club; an admin runs one club
         and sees only the accounts in it. The scope is decided here rather
         than in the browser so a filter cannot be edited around. */
      var sgScope = (role === 'master') ? null : aff;
      return {ok: true, signups: accountsFor(sgScope)};
    }

    /* Removing an account is two different writes depending on how the person
       gets in, so the browser says who and this decides where the row lives.
       An admin can only reach into their own club, and nobody can delete the
       master or themselves. */
    case 'deleteSignup': {
      var dsWho  = String((payload || {}).who || '').trim();
      var dsAff  = normAff((payload || {}).aff || aff);
      if (!dsWho) return {ok: false, error: 'No account was named.'};
      /* An admin runs one club, so the club being written to is confined here
         rather than in the browser -- a UI that only offers your own club is
         a suggestion, not a control. */
      if (RANK[role] < RANK.master && dsAff !== aff)
        return {ok: false, error: 'You can only remove accounts in your own club.'};
      if (dsWho.toLowerCase() === String(MASTER_EMAIL).toLowerCase())
        return {ok: false, error: 'The master account cannot be removed here.'};
      if (dsWho.toLowerCase() === String(email || '').toLowerCase())
        return {ok: false, error: 'You cannot remove the account you are signed in with.'};
      /* Confirm the account really is in that club before deleting anything,
         so a mistyped name cannot take out a row from somewhere else. */
      var dsFound = accountsFor(dsAff).filter(function (u) {
        return String(u.who).toLowerCase() === dsWho.toLowerCase();
      })[0];
      if (!dsFound) return {ok: false, error: 'No such account in this club.'};
      if (String(dsFound.role).toLowerCase() === 'master' && RANK[role] < RANK.master)
        return {ok: false, error: 'Only the master can remove a master account.'};

      var removed = 0;
      /* The kind comes from the record, never from the browser: the same person
         can hold a Google row in one club and a password row in another, and a
         payload claiming the wrong kind would otherwise reach across clubs. */
      if (String(dsFound.kind) === 'password') {
        var recS = findUser(normUser(dsWho));
        if (!recS) return {ok: false, error: 'No such account.'};
        if (normAff(recS.affiliation) !== dsAff)
          return {ok: false, error: 'No such account in this club.'};
        recS.sheet.deleteRow(recS.row);
        removed++;
      } else {
        var shS = tab('roles'), vS = shS.getDataRange().getValues();
        var hdrS = vS[0].map(function (x) { return String(x).trim(); });
        var cEm = hdrS.indexOf('Email'), cAf = hdrS.indexOf('Affiliation');
        for (var k = vS.length - 1; k >= 1; k--) {
          if (String(vS[k][cEm]).toLowerCase().trim() !== dsWho.toLowerCase()) continue;
          if (cAf > -1 && normAff(vS[k][cAf]) !== dsAff) continue;
          shS.deleteRow(k + 1);
          removed++;
        }
        if (!removed) return {ok: false, error: 'No such account in this club.'};
      }
      /* Their saved profile goes with them, so a re-signup starts clean. */
      try {
        var shP = tab('profiles'), vP = shP.getDataRange().getValues();
        var hP = vP[0].map(function (x) { return String(x).trim(); });
        var pEm = hP.indexOf('Email'), pAf = hP.indexOf('Affiliation');
        for (var q = vP.length - 1; q >= 1; q--) {
          if (String(vP[q][pEm]).toLowerCase().trim() === dsWho.toLowerCase() &&
              (pAf < 0 || normAff(vP[q][pAf]) === dsAff)) shP.deleteRow(q + 1);
        }
      } catch (e) {}
      return {ok: true, removed: dsWho, rows: removed};
    }

    /* The club's roster is the people who actually signed up for it -- not a
       spreadsheet someone imported. Officers of a club get their own club's
       list; nothing here is credential-shaped. */
    case 'clubRoster': return {ok: true, roster: accountsFor(aff)};

    /* Starts a new club and hands the officer who asked for it the keys, so a
       draft can be run somewhere new instead of over the top of a running
       club's teams. Deliberately narrower than createAffiliation, which stays
       master-only: this one cannot name an existing club, copies the current
       club's setup so the new one speaks the same vocabulary, and grants admin
       only to the caller. Nothing is read from or written to the club being
       left behind. */
    case 'forkClub': {
      /* An admin's identity is pinned to the club they joined, so every write
         after the fork still landed in the old club -- replacing its teams and
         renaming it. Only master can be pointed at a different club. */
      if (RANK[role] < RANK.master) return {ok: false, error: 'Only the master account can start a new club.'};
      var fc = normAff((payload || {}).code);
      var fn = String((payload || {}).name || '').trim();
      var fj = String((payload || {}).joinCode || '').trim();
      if (!/^[a-z0-9-]{3,32}$/.test(fc))
        return {ok: false, error: 'Codes are 3-32 characters: letters, digits, dashes.'};
      if (!fn) return {ok: false, error: 'Give the new club a display name.'};
      if (fj.length < 6) return {ok: false, error: 'Join codes must be at least 6 characters.'};
      if (findAff(fc)) return {ok: false, error: 'That code is taken.'};

      tab('affiliations').appendRow([fc, fn, fj, email, new Date()]);

      /* The caller has to be an officer of the club they just made, or they
         would be locked out of it the moment they switched. Master already
         reaches every club and needs no row. */
      if (RANK[role] < RANK.master) {
        tab('roles').appendRow([String(email).toLowerCase(), 'admin', String(email).toLowerCase(),
                                new Date(), fc]);
      }

      /* Carry the setup across -- track names, roles, whether MBTI is used --
         but not the form or sheet links, which belong to the old club. */
      var srcKey = 'club:' + aff, cfgSheet = tab('config');
      var cfgVals = cfgSheet.getDataRange().getValues(), srcCfg = null;
      for (var fi = 1; fi < cfgVals.length; fi++) {
        if (String(cfgVals[fi][0]) === srcKey) {
          try { srcCfg = JSON.parse(cfgVals[fi][1]); } catch (e) { srcCfg = null; }
          break;
        }
      }
      if (srcCfg) {
        delete srcCfg.formUrl; delete srcCfg.sheetUrl; delete srcCfg.formId;
        /* Everything else that points at the old club's own files, calendar
           and inboxes stays with it: the copy would have read the old club's
           response sheet and written into its calendar and carpool sheet. */
        ['sheetId', 'formEditUrl', 'ownerEmail', 'gcalId', 'gcalUrl', 'gcalLinked', 'rideForm', 'handinTo', 'calHide']
          .forEach(function (k) { delete srcCfg[k]; });
        /* Its events come along, without the old calendar's ids or the copies pulled from it. */
        srcCfg.events = (srcCfg.events || []).filter(function (e) { return e && !e.pulled; })
          .map(function (e) { var c = {}; for (var k in e) if (k !== 'gid') c[k] = e[k]; return c; });
        srcCfg.clubName = fn;
        cfgSheet.appendRow(['club:' + fc, JSON.stringify(srcCfg)]);
      }

      return {ok: true, code: fc, name: fn, copiedSetup: !!srcCfg};
    }

    /* Republishes a club's existing form. Forms created before the publish
       step above exist but serve "This document is not published", and there
       is otherwise no way to fix one from here: the saved link is a published
       URL, not a file id, so an older club's form is found by name in Drive. */
    /* ---- editing the club's own sign-up form ----
       The script owns every form it created, so it can read and rewrite the
       questions directly. Officers get a plain list rather than a link to
       Google Forms, because the form is the club's front door and sending an
       officer into another product to change one word is where clubs stop
       maintaining it. Only forms this script made are editable; a form
       somebody pasted a link to is opened in Google Forms as before. */
    case 'formItems': {
      var fiForm = clubForm_(aff);
      if (fiForm.error) return {ok: false, error: fiForm.error};
      return {ok: true, title: fiForm.form.getTitle(),
              description: fiForm.form.getDescription(),
              editUrl: fiForm.form.getEditUrl(),
              items: readFormItems_(fiForm.form)};
    }

    case 'saveFormItems': {
      var sfForm = clubForm_(aff);
      if (sfForm.error) return {ok: false, error: sfForm.error};
      var form = sfForm.form;
      var wanted = (payload || {}).items || [];
      if (!wanted.length) return {ok: false, error: 'A form needs at least one question.'};

      if ((payload || {}).title !== undefined)
        form.setTitle(String((payload || {}).title || '').slice(0, 200));
      if ((payload || {}).description !== undefined)
        form.setDescription(String((payload || {}).description || '').slice(0, 2000));

      var existing = form.getItems(), byId = {};
      existing.forEach(function (it) { byId[String(it.getId())] = it; });
      var keep = {}, order = [];

      /* Section headers, page breaks, images, grids and the rest are shown in
         the editor as read-only and are never sent back, so without this they
         would fall through to the delete sweep below and the first save would
         strip the form of everything it cannot edit. */
      existing.forEach(function (it) {
        if (FORM_TYPES.indexOf(String(it.getType())) < 0) keep[String(it.getId())] = true;
      });

      wanted.forEach(function (w) {
        var title = String(w.title || '').slice(0, 300);
        if (!title) return;
        var type = String(w.type || 'TEXT').toUpperCase();
        var opts = (w.options || []).map(function (o) { return String(o).slice(0, 200); })
                                    .filter(String);
        var item = w.id ? byId[String(w.id)] : null;

        /* Changing a question's type is a different Forms item, so the old one
           goes and a new one takes its place at the same position. */
        if (item && String(item.getType()) !== type) { form.deleteItem(item); item = null; }
        if (!item) item = addFormItem_(form, type);
        if (!item) return;
        keep[String(item.getId())] = true;
        order.push(item);
        applyFormItem_(item, type, title, String(w.help || '').slice(0, 500), !!w.required, opts);
      });

      /* Anything the officer removed from the list is removed from the form,
         deleted back to front so indexes stay valid mid-loop. */
      var live = form.getItems();
      for (var di = live.length - 1; di >= 0; di--) {
        if (!keep[String(live[di].getId())]) form.deleteItem(live[di]);
      }

      /* Order by the items themselves. Keying this by title looked tidier and
         was wrong: two questions called "Name" resolved to the same item, so
         one was moved twice and the other never at all. */
      order.forEach(function (it, k) { form.moveItem(it, k); });

      return {ok: true, items: readFormItems_(form), title: form.getTitle()};
    }

    case 'republishForm': {
      var rKey = 'club:' + aff, rSheet = tab('config'), rVals = rSheet.getDataRange().getValues();
      var rRow = -1, rCfg = {};
      for (var ri = 1; ri < rVals.length; ri++) {
        if (String(rVals[ri][0]) === rKey) {
          rRow = ri + 1;
          try { rCfg = JSON.parse(rVals[ri][1]) || {}; } catch (e) { rCfg = {}; }
          break;
        }
      }
      if (!rCfg.formUrl) return {ok: false, error: 'This club has no form yet.'};
      var rName = ((findAff(aff) || {}).name || aff) + ' sign-up', rForm = null;
      try {
        if (rCfg.formId) rForm = FormApp.openById(rCfg.formId);
        else {
          var it = DriveApp.getFilesByName(rName);
          if (it.hasNext()) rForm = FormApp.openById(it.next().getId());
        }
      } catch (e) {
        return {ok: false, error: 'Could not open the form: ' + e.message};
      }
      if (!rForm)
        return {ok: false, error: 'Could not find a form named "' + rName + '" in Drive.'};

      var rres = publishForm(rForm);
      rCfg.formUrl = rForm.getPublishedUrl();
      rCfg.formId  = rForm.getId();
      rCfg.formEditUrl = rForm.getEditUrl();
      /* Forms made before officers were given access are fixed here too --
         re-sharing is harmless when they already have it, and it is the only
         route back in for the ones created before this existed. */
      var rDest = rForm.getDestinationId ? rForm.getDestinationId() : null;
      if (rDest) rCfg.sheetId = rDest;
      var rShared = shareWithOfficers([rForm.getId(), rDest], email);
      var rJson = JSON.stringify(rCfg);
      if (rRow > 0) rSheet.getRange(rRow, 2).setValue(rJson);
      else rSheet.appendRow([rKey, rJson]);

      return {ok: true, formUrl: rCfg.formUrl, editUrl: rCfg.formEditUrl,
              did: rres.did, failed: rres.failed,
              sharedWith: email, shareFailed: rShared.failed};
    }

    /* Gives a club its own copy of the standard sign-up form, with a response
       spreadsheet attached, and writes both links into the club's setup so the
       rest of the tool picks them up without anyone pasting a URL. Copying
       rather than sharing matters: a club that edits its questions must not be
       editing another club's form. Refuses to run twice -- a second copy would
       split the club's answers across two spreadsheets. */
    case 'cloneForm': {
      var cfKey = 'club:' + aff, cfSheet = tab('config'), cfVals = cfSheet.getDataRange().getValues();
      var cfRow = -1, cfg = {};
      for (var ci = 1; ci < cfVals.length; ci++) {
        if (String(cfVals[ci][0]) === cfKey) {
          cfRow = ci + 1;
          try { cfg = JSON.parse(cfVals[ci][1]) || {}; } catch (e) { cfg = {}; }
          break;
        }
      }
      if (cfg.formUrl && !(payload || {}).replace)
        return {ok: false, error: 'This club already has a form. Clear the link first if you really want a new one.'};

      var clubName = (findAff(aff) || {}).name || aff;
      var title = clubName + ' sign-up';
      var copy, form, ss;
      try {
        copy = DriveApp.getFileById(FORM_TEMPLATE_ID).makeCopy(title);
        form = FormApp.openById(copy.getId());
        form.setTitle(title);
        ss = SpreadsheetApp.create(title + ' (responses)');
        form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
        publishForm(form);
      } catch (e) {
        return {ok: false, error: 'Could not copy the form: ' + e.message};
      }

      cfg.formUrl  = form.getPublishedUrl();
      cfg.sheetUrl = ss.getUrl();
      /* Kept so the form can be reopened later -- the published URL is not the
         file id, so without this a form can only be found by guessing at its
         name in Drive. */
      cfg.formId   = copy.getId();
      cfg.sheetId  = ss.getId();
      /* The published link is for answering the form. Editing the questions
         needs a different URL entirely, and without it an officer has no way
         in even once they have been given access. */
      cfg.formEditUrl = form.getEditUrl();
      cfg.ownerEmail  = String(((payload || {}).ownerEmail || cfg.ownerEmail || '')).trim();
      var shared = shareWithOfficers([copy.getId(), ss.getId()], email);
      /* A club's form and its answers belong to the club, not to whoever's
         account happens to run this script. Ownership moves to the address the
         club nominated; the script's own account is added as an editor first
         so the handover cannot lock this system out of the file it just made
         and still has to publish, read and edit. */
      var handover = handOwnership([copy.getId(), ss.getId()], cfg.ownerEmail);
      var cfJson = JSON.stringify(cfg);
      if (cfRow > 0) cfSheet.getRange(cfRow, 2).setValue(cfJson);
      else cfSheet.appendRow([cfKey, cfJson]);

      return {ok: true, formUrl: cfg.formUrl, sheetUrl: cfg.sheetUrl,
              editUrl: cfg.formEditUrl, title: title,
              sharedWith: email, shareFailed: shared.failed,
              owner: cfg.ownerEmail || '', ownerMoved: handover.moved.length,
              ownerSkipped: !!handover.skipped, ownerFailed: handover.failed};
    }

    /* Clears a club's roster, points and attendance but keeps the club, its
       accounts and its setup. Used to hand a club over between semesters. */
    case 'purgeClub': {
      var pc = normAff((payload || {}).code || aff);
      /* Officers may clear their own club and only their own. The club being
         cleared arrives in the payload, so confining it to the caller has to
         happen here -- a UI that only offers your own club is not a control,
         it is a suggestion. Master runs the whole system and may clear any. */
      if (RANK[role] < RANK.master && pc !== aff)
        return {ok: false, error: 'You can only clear your own club.'};
      /* The code is normalised on the way in but the typed confirmation was
         compared raw, so a single capital letter -- "Deanza-pbl" -- was
         refused with a message telling you to type the code you had just
         typed. Both sides are normalised now: it still has to be the code,
         but case and stray spacing no longer decide it. */
      if (normAff((payload || {}).confirm) !== pc)
        return {ok: false, error: 'That is not the code for this club. Type ' + pc + ' to confirm.'};
      var wiped = {};
      ['teams', 'pointsLog', 'attendance'].forEach(function (k) {
        var sh = tab(k); if (!sh) return;
        var v = sh.getDataRange().getValues(), col = -1, cnt = 0;
        for (var c = 0; c < v[0].length; c++) if (String(v[0][c]) === 'Affiliation') col = c;
        if (col < 0) return;
        for (var r3 = v.length - 1; r3 >= 1; r3--)
          if (normAff(v[r3][col]) === pc) { sh.deleteRow(r3 + 1); cnt++; }
        wiped[k] = cnt;
      });
      /* The sync's memory of what both sides agreed on would read every purged
         attendance mark as "removed here" and clear it from the chapter's
         attendance sheet (or stop every run). Forgetting it means the next
         sync reads the sheet afresh, which never deletes anything. */
      if (wiped.attendance && typeof syncBaseWrite_ === 'function') { try { syncBaseWrite_(pc, 'attendance', {}); } catch (e) {} }
      bumpShared_(pc);
      return {ok: true, purged: pc, wiped: wiped};
    }

    case 'deleteAffiliation': {
      var dcode = normAff((payload || {}).code);
      if (!dcode || dcode === DEFAULT_AFF) return {ok: false, error: 'That club cannot be deleted.'};
      if (normAff((payload || {}).confirm) !== dcode)
        return {ok: false, error: 'That is not the code for this club. Type ' + dcode + ' to confirm.'};
      /* Rows are removed bottom-up so earlier deletions do not shift the
         indexes of rows not yet examined. */
      ['teams', 'pointsLog', 'attendance', 'users', 'roles', 'profiles'].forEach(function (k) {
        var sh = tab(k); if (!sh) return;
        var v = sh.getDataRange().getValues();
        var col = -1;
        for (var c = 0; c < v[0].length; c++) if (String(v[0][c]) === 'Affiliation') col = c;
        if (col < 0) return;
        for (var r2 = v.length - 1; r2 >= 1; r2--)
          if (normAff(v[r2][col]) === dcode) sh.deleteRow(r2 + 1);
      });
      var shC = tab('config'), vC = shC.getDataRange().getValues();
      for (var q2 = vC.length - 1; q2 >= 1; q2--)
        if (String(vC[q2][0]) === 'club:' + dcode || String(vC[q2][0]) === 'teamreqs:' + dcode) shC.deleteRow(q2 + 1);
      var shA2 = tab('affiliations'), vA2 = shA2.getDataRange().getValues();
      for (var z2 = vA2.length - 1; z2 >= 1; z2--)
        if (normAff(vA2[z2][0]) === dcode) shA2.deleteRow(z2 + 1);
      return {ok: true, deleted: dcode};
    }

    case 'deleteUser': {
      var du = normUser((payload || {}).username);
      var recD = findUser(du);
      if (!recD) return {ok: false, error: 'No such account.'};
      recD.sheet.deleteRow(recD.row);
      return {ok: true, removed: du};
    }

    case 'resetPassword': {
      var ru = normUser((payload || {}).username);
      var rdk = String((payload || {}).dk || '');
      var rsalt = String((payload || {}).clientSalt || '');
      if (!rdk || !rsalt) return {ok: false, error: 'The browser did not send a derived key.'};
      var recR = findUser(ru);
      if (!recR) return {ok: false, error: 'No such account.'};
      var ssaltR = Utilities.getUuid();
      setUserField(recR, 'ClientSalt', rsalt);
      setUserField(recR, 'ServerSalt', ssaltR);
      setUserField(recR, 'Hash', hashDk(rdk, ssaltR));
      setUserField(recR, 'Iterations', Number((payload || {}).iterations) || PBKDF2_ITERS);
      setUserField(recR, 'FailCount', 0);
      setUserField(recR, 'LockedUntil', '');
      return {ok: true, reset: ru};
    }

    /* Changing your own password needs the old one, so a borrowed session
       cannot be used to lock the real owner out. */
    case 'changePassword': {
      if (id.via !== 'password')
        return {ok: false, error: 'You are signed in with Google, which has no password here.'};
      var oldDk = String((payload || {}).oldDk || '');
      var newDk = String((payload || {}).newDk || '');
      var newSalt = String((payload || {}).clientSalt || '');
      if (!oldDk || !newDk || !newSalt)
        return {ok: false, error: 'The browser did not send a derived key.'};
      var recC = findUser(email);
      if (!recC) return {ok: false, error: 'No such account.'};
      if (hashDk(oldDk, recC.serverSalt) !== recC.hash)
        return {ok: false, error: 'That is not your current password.'};
      var ssaltC = Utilities.getUuid();
      setUserField(recC, 'ClientSalt', newSalt);
      setUserField(recC, 'ServerSalt', ssaltC);
      setUserField(recC, 'Hash', hashDk(newDk, ssaltC));
      setUserField(recC, 'Iterations', Number((payload || {}).iterations) || PBKDF2_ITERS);
      return {ok: true, changed: true};
    }

    /* A member sends a team they put together themselves: what it is for
       (a client, an FLC event, a track), a name, who is on it, and a note.
       It is only a request -- nothing about the club's teams changes until
       an officer has checked it and approved it. One open request per
       member per kind; sending again replaces it. */
    case 'submitTeamRequest': {
      var tq = payload || {};
      var kind = String(tq.kind || '');
      if (!TEAMREQ_KINDS[kind]) return {ok: false, error: 'Pick what kind of team this is.'};
      var clip = function (v, n) { return String(v || '').replace(/[<>\u0000-\u001F]/g, '').trim().slice(0, n); };
      var target = clip(tq.target, 60), tname = clip(tq.name, 60), note = clip(tq.note, 200);
      /* The name they registered with. A Google account with no name on it
         reports its address as the name, and that is what officers ended up
         reading on the request and on the team. */
      var meClip = clip(tq.me, 60);
      var byName = profileName_(aff, email) || (meClip && meClip.indexOf('@') < 0 ? meClip : '') ||
        (String(id.name || '').indexOf('@') < 0 ? String(id.name || '') : '') || String(email).split('@')[0];
      if (kind !== 'other' && !target) return {ok: false, error: kind === 'flc' ? 'Pick the event.' : 'Pick the client.'};
      var seen = {}, mem = [byName].concat(tq.members || []).map(function (m) { return clip(m, 60); })
        .filter(function (m) { var k = m.toLowerCase().replace(/[^a-z]/g, ''); if (!k || seen[k]) return false; seen[k] = 1; return true; });
      if (mem.length > TEAMREQ_KINDS[kind])
        return {ok: false, error: 'That is ' + mem.length + ' people; this kind of team takes up to ' + TEAMREQ_KINDS[kind] + '.'};
      var who = String(email).toLowerCase();
      return withLock_(function () {
        var list = readReqs_(aff).filter(function (r) {
          return !(r.by === who && r.kind === kind && r.status !== 'approved');
        });
        if (list.length >= 400) return {ok: false, error: 'This club has too many open team requests. Ask EBOD to clear some.'};
        var req = {id: 'q' + new Date().getTime().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
          by: who, byName: byName, kind: kind, target: target, name: tname, members: mem, note: note,
          status: 'pending', at: new Date().toISOString()};
        list.push(req);
        writeReqs_(aff, list);
        return {ok: true, request: req};
      });
    }

    case 'withdrawTeamRequest': {
      var wid = String((payload || {}).id || ''), whoW = String(email).toLowerCase();
      return withLock_(function () {
        var list = readReqs_(aff), n = list.length;
        list = list.filter(function (r) { return !(r.id === wid && r.by === whoW && r.status !== 'approved'); });
        if (list.length === n) return {ok: false, error: 'That request is not yours to withdraw, or it was already approved.'};
        writeReqs_(aff, list);
        return {ok: true, withdrawn: wid};
      });
    }

    /* Officers delete a request outright -- any status -- or every request
       that became a team they have just deleted, so nobody is left looking at
       "Approved" for a team that no longer exists. */
    case 'deleteTeamRequest': {
      var dq = payload || {}, dId = String(dq.id || ''), dTeam = String(dq.teamId || '');
      if (!dId && !dTeam) return {ok: false, error: 'Which request?'};
      return withLock_(function () {
        var list = readReqs_(aff), n = list.length;
        list = list.filter(function (r) { return !((dId && r.id === dId) || (dTeam && r.teamId === dTeam)); });
        if (list.length !== n) writeReqs_(aff, list);
        return {ok: true, deleted: n - list.length};
      });
    }

    /* Officers see every request. A member sees the ones they sent and the
       ones that list them, so they know when someone has put them on a team. */
    case 'listTeamRequests': {
      var all = readReqs_(aff);
      if (RANK[role] >= RANK.admin) return {ok: true, requests: all};
      var whoL = String(email).toLowerCase();
      var flatN = function (x) { return String(x || '').toLowerCase().replace(/[^a-z]/g, ''); };
      /* Matched on who they signed in as. A name in the payload let a member
         list every request naming somebody else. */
      var meN = flatN(id.name || '');
      return {ok: true, requests: all.filter(function (r) {
        return r.by === whoL || (meN && (r.members || []).some(function (m) { return flatN(m) === meN; }));
      }).map(function (r) {
        var c = {}; for (var k in r) if (k !== 'by') c[k] = r[k];
        c.mine = r.by === whoL; return c;
      })};
    }

    /* Officers change who is on a request -- before approving it, or after,
       when the team it became changes. The page updates the team itself;
       this keeps the request members see in step with it. */
    case 'editTeamRequest': {
      var ed = payload || {}, eid = String(ed.id || '');
      var clipE = function (v) { return String(v || '').replace(/[<>\u0000-\u001F]/g, '').trim().slice(0, 60); };
      return withLock_(function () {
        var list = readReqs_(aff), hit = null;
        list.forEach(function (r) { if (r.id === eid) hit = r; });
        if (!hit) return {ok: false, error: 'That request was withdrawn.'};
        var seenE = {}, mem = (ed.members || []).map(clipE).filter(function (m) {
          var k = m.toLowerCase().replace(/[^a-z]/g, ''); if (!k || seenE[k]) return false; seenE[k] = 1; return true; });
        if (!mem.length) return {ok: false, error: 'A team needs at least one member.'};
        if (mem.length > TEAMREQ_KINDS[hit.kind]) return {ok: false, error: 'This kind of team takes up to ' + TEAMREQ_KINDS[hit.kind] + '.'};
        hit.members = mem;
        /* Officers can rename a request, or point it at another event or
           client, where it sits. Only what was sent is changed. */
        if (ed.name !== undefined) hit.name = clipE(ed.name);
        if (ed.target) hit.target = clipE(ed.target);
        hit.editedBy = String(email); hit.editedAt = new Date().toISOString();
        writeReqs_(aff, list);
        return {ok: true, request: hit};
      });
    }

    /* Lays out member Drive folders for the whole club, as far as the time
       allows; the page calls again until nothing is left. */
    case 'syncMemberDrives': {
      var lockD = docLock_();
      if (!lockD.tryLock(5000)) return {ok: false, error: 'Another officer is setting up folders right now. Try again in a minute.'};
      try { return syncDrivesFor_(aff, Math.min(Number((payload || {}).budgetMs) || 40000, 240000)); }
      finally { lockD.releaseLock(); }
    }

    /* A member's own folder, made the first time they open the page. */
    case 'ensureMyDrive': {
      var lockM = docLock_();
      if (!lockM.tryLock(8000)) return {ok: false, error: 'busy'};
      try {
        var mCfg = null; readTab('config').forEach(function (r) { if (String(r.Key) === 'club:' + aff) { try { mCfg = JSON.parse(r.Value); } catch (e) {} } });
        var md = readDrive_(aff);
        ensureMemberDrive_(aff, mCfg || {}, md, acctFor_(aff, email, id), rosterIndex_(aff));
        writeDrive_(aff, md);
        /* No link back: the folder is the officers', not shared with the member. */
        return {ok: true};
      } finally { lockM.releaseLock(); }
    }

    case 'reviewTeamRequest': {
      var rv = payload || {}, rid = String(rv.id || ''), st = String(rv.status || '');
      if (st !== 'approved' && st !== 'returned') return {ok: false, error: 'Approve or return it.'};
      return withLock_(function () {
        var list = readReqs_(aff), hit = null;
        list.forEach(function (r) { if (r.id === rid) hit = r; });
        if (!hit) return {ok: false, error: 'That request was withdrawn.'};
        hit.status = st;
        hit.review = String(rv.note || '').replace(/[<>\u0000-\u001F]/g, '').slice(0, 200);
        hit.teamId = st === 'approved' ? String(rv.teamId || '').slice(0, 40) : '';
        hit.reviewedBy = String(email); hit.reviewedAt = new Date().toISOString();
        writeReqs_(aff, list);
        return {ok: true, request: hit};
      });
    }

    /* ---- the dashboard (/dash); see dashAuto_ ---- */
    case 'msgList': {
      var mlDone = dashRow_('sfdone:' + aff, {});
      return {ok: true, msgs: readMsgs_(aff).slice().reverse(), reach: dashReach_(aff), done: mlDone,
              pushOn: !!pushConfig_().secret, mailLeft: (function () { try { return MailApp.getRemainingDailyQuota(); } catch (e) { return null; } })()};
    }
    case 'msgSend': return dashMsgSend_(aff, payload, email);
    case 'msgCancel': {
      var mcId = String((payload || {}).id || ''), mcL = readMsgs_(aff), mcHit = false;
      mcL.forEach(function (m) { if (m.id === mcId && m.status === 'scheduled') { m.status = 'cancelled'; mcHit = true; } });
      if (!mcHit) return {ok: false, error: 'Only a scheduled message that has not gone out can be cancelled.'};
      writeMsgs_(aff, mcL);
      return {ok: true};
    }
    case 'myInbox': {
      var ibMe = flatName_(id.name || email), ibDone = dashRow_('sfdone:' + aff, {}), ibMine = {};
      Object.keys(ibDone).forEach(function (k) { if ((ibDone[k] || []).indexOf(ibMe) > -1) ibMine[k] = 1; });
      var ibExt = dashRow_('ext:' + aff, []).filter(function (x) { return x.who === ibMe; });
      /* What officers logged about this member under the contract: the kind and when, never the note. */
      var ibLog = (((clubCfg_(aff) || {}).standingLog || {})[ibMe] || []).map(function (l) { return {type: l.type, at: l.at}; });
      return {ok: true, done: ibMine, ext: ibExt, standing: ibLog, msgs: readMsgs_(aff).filter(function (m) {
        return m.status === 'sent' && (m.to || []).indexOf(ibMe) > -1;
      }).reverse().slice(0, 60).map(function (m) {
        return {id: m.id, title: m.title, body: m.body, url: m.url, at: m.sentAt || m.created, auto: !!m.auto};
      })};
    }
    case 'sfCheck': {
      var scId = dashClean_((payload || {}).id, 40), scMe = flatName_(id.name || email);
      if (!scId || !scMe) return {ok: false, error: 'Nothing to tick.'};
      var scAll = dashRow_('sfdone:' + aff, {}), scL = scAll[scId] || [];
      scL = scL.filter(function (n) { return n !== scMe; });
      if ((payload || {}).done) scL.push(scMe);
      scAll[scId] = scL;
      dashWrite_('sfdone:' + aff, scAll);
      return {ok: true};
    }

    /* An officer's linked sheet (the SFBLC master sheet, the Discord bot's
       records, an attendance sheet), read as the club account. Only the
       columns the page names come back -- never phone numbers or IDs it did
       not ask for -- and only to officers. */
    case 'linkedRead': return linkedRead_(payload, aff);

    /* Two-way sync with the chapter's sheets and the PBL Verify bot (Sync.gs). */
    case 'syncStatus': case 'syncNow': case 'ticketList': case 'ticketDecide': case 'discordList': case 'discordLink':
      return syncAction_(action, payload, aff, id, email);

    /* Deadline extensions, as the member contract has them: asked for at
       least three days before the due date, decided by an officer. An
       approved one means a late hand-in is not counted against the member. */
    case 'extRequest': {
      var erP = payload || {}, erW = dashClean_(erP.workId, 40), erMe = flatName_(id.name || email);
      var erWork = ((clubCfg_(aff) || {}).work || []).filter(function (w) { return w && w.id === erW; })[0];
      if (!erWork) return {ok: false, error: 'That assignment was not found.'};
      if (erWork.due) {
        var erDue = Utilities.parseDate(erWork.due + ' 23:59', Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm').getTime();
        if (erDue - new Date().getTime() < 3 * 24 * 3600000)
          return {ok: false, error: 'Extensions have to be asked for at least three days before the due date. Talk to the President or Vice President.'};
      }
      var erList = dashRow_('ext:' + aff, []).filter(function (x) { return !(x.who === erMe && x.workId === erW && x.status === 'waiting'); });
      var erItem = {id: 'x' + new Date().getTime().toString(36), workId: erW, work: String(erWork.title || ''), who: erMe, name: id.name || email,
                    reason: dashClean_(erP.reason, 300), until: dashClean_(erP.until, 10), status: 'waiting', at: new Date().toISOString()};
      erList.push(erItem);
      dashWrite_('ext:' + aff, erList.slice(-300));
      return {ok: true, ext: erItem};
    }
    case 'extList': return {ok: true, ext: dashRow_('ext:' + aff, [])};

    /* Forms page (dash-app/forms.js). Officers list the club's Google Forms in
       the club record (cfg.forms); the script reads a form only when the club
       account can edit it. A member gets back only their own response, an
       officer only who answered, never anyone's answers. */
    case 'formInfo': return formInfo_(String((payload || {}).url || ''));
    case 'formSuggest': return formSuggest_(aff);
    case 'formWho': {
      var fwF = formOf_(aff, (payload || {}).id);
      if (!fwF) return {ok: false, error: 'That form is not on the Forms page.'};
      var fwX = formIndex_(fwF.formId);
      if (!fwX) return {ok: false, error: 'The club account cannot open this form. Share it with the club account as an editor.'};
      return {ok: true, keys: Object.keys(fwX.byKey), total: fwX.total};
    }
    case 'myForms': {
      var mfMe = ['e:' + String(email).toLowerCase().trim(), 'n:' + flatName_(id.name || email)];
      var mfOut = {};
      ((clubCfg_(aff) || {}).forms || []).forEach(function (f) {
        if (!f || !f.id) return;
        if (!f.formId) { mfOut[f.id] = {readable: false}; return; }
        var x = formIndex_(f.formId, !!(payload || {}).fresh);
        if (!x) { mfOut[f.id] = {readable: false}; return; }
        var hit = null;
        mfMe.forEach(function (k) { var r = x.byKey[k]; if (r && (!hit || r.at > hit.at)) hit = r; });
        mfOut[f.id] = {readable: true, canEdit: x.canEdit, answered: !!hit,
                       at: hit ? hit.at : '', answers: hit ? hit.answers : [], edit: hit && x.canEdit ? hit.edit : ''};
      });
      return {ok: true, forms: mfOut};
    }
    /* EBOD training (dash-app/training.js): the folder's tree, and this officer's watched marks. */
    case 'trainList': return trainList_(aff, email, !!(payload || {}).fresh);
    case 'trainMark': return trainMark_(aff, email, id.name || email, payload || {});

    /* QR check-in at meetings (dash-app/checkin.js). */
    case 'ciStart': return ciStart_(aff, email, id.name || email, payload || {});
    case 'ciTokens': return ciTokensFor_(aff, payload || {});
    case 'ciList': return ciList_(aff, payload || {});
    case 'ciEnd': return ciEnd_(aff, payload || {});
    case 'ciReview': return ciReview_(aff, id.name || email, payload || {});
    case 'ciCheckIn': return ciCheckIn_(aff, email, id, payload || {});

    case 'extDecide': {
      var edP = payload || {}, edL = dashRow_('ext:' + aff, []), edHit = null;
      edL.forEach(function (x) { if (x.id === String(edP.id || '')) { x.status = edP.ok ? 'approved' : 'declined'; x.by = id.name || email; x.decidedAt = new Date().toISOString(); x.note = dashClean_(edP.note, 200); edHit = x; } });
      if (!edHit) return {ok: false, error: 'That request was not found.'};
      dashWrite_('ext:' + aff, edL);
      return {ok: true, ext: edHit};
    }

    /* Carpools for the trip (SFBLC first). Each person keeps their own entry --
       driving with seats, riding, or getting there on their own -- in its own
       row (rides:<club>), because a member cannot write the club record. A
       phone number and a pickup address go only to officers and to the people
       in the same car; everyone sees the area (a city or neighborhood). */
    /* Each trip keeps its own list. SFBLC's is the original rides:<club>; any
       other trip (SBLC, a social, an Org outing) is rides:<club>:<trip id>.
       The answer names the trip, so a page can tell this backend knows trips. */
    case 'rideList':
      return {ok: true, trip: rideTrip_(payload), rides: ridesFor_(dashRow_(rideKey_(aff, payload), []), flatName_(id.name || email), RANK[role] >= RANK.admin)};
    case 'rideSave': {
      var rsP = payload || {}, rsMe = flatName_(id.name || email), rsKey = rideKey_(aff, rsP), rsL = dashRow_(rsKey, []);
      if (!rsMe) return {ok: false, error: 'Your account has no name yet.'};
      var rsRole = String(rsP.role || ''), rsOld = rsL.filter(function (x) { return x.who === rsMe; })[0];
      if (rsRole === 'none') {
        rsL = rsL.filter(function (x) { return x.who !== rsMe; });
        rideFreeCar_(rsL, rsMe);
      } else {
        if (['driver', 'rider', 'own'].indexOf(rsRole) < 0) return {ok: false, error: 'Choose driving, riding or your own way.'};
        /* "Join this car" sends only the car, so whatever is left out keeps what was saved before. */
        var rsGet = function (k, n) { return dashClean_(k in rsP ? rsP[k] : (rsOld || {})[k], n); };
        var rsFrom = rideFrom_(rsGet('from', 10)), rsLeave = rsGet('leave', 5);
        var rsE = {who: rsMe, name: dashClean_(id.name || email, 80), role: rsRole,
                   from: rsFrom, addr: rsFrom === 'addr' ? rsGet('addr', 140) : '', area: rsGet('area', 40), fromNote: rsGet('fromNote', 80),
                   leave: /^\d{2}:\d{2}$/.test(rsLeave) ? rsLeave : '', back: 'back' in rsP ? !!rsP.back : !!(rsOld && rsOld.back),
                   phone: rsGet('phone', 30), note: rsGet('note', 200), at: new Date().toISOString()};
        if (rsFrom === 'addr' && !rsE.addr) return {ok: false, error: 'Add the pickup address or cross streets.'};
        if (rsRole === 'own') { rsE.from = 'deanza'; rsE.addr = ''; }
        if (rsRole === 'driver') {
          var rsSeats = Math.floor(+('seats' in rsP ? rsP.seats : (rsOld || {}).seats)) || 0, rsTaken = rideRiders_(rsL, rsMe, '').length;
          if (rsSeats < 1 || rsSeats > 7) return {ok: false, error: 'Seats for riders go from 1 to 7.'};
          if (rsSeats < rsTaken) return {ok: false, error: 'You have ' + rsTaken + ' riders. Ask an officer to move someone before cutting seats.'};
          if (rsFrom === 'hotel') return {ok: false, error: 'Drivers start from De Anza or an address.'};
          rsE.seats = rsSeats;
          /* The order the driver picks riders up in; anyone not listed goes last, in the order they joined. */
          var rsMine = rideRiders_(rsL, rsMe, '').map(function (x) { return x.who; });
          rsE.stops = (Array.isArray(rsP.stops) ? rsP.stops : (rsOld && rsOld.stops) || [])
            .map(function (w) { return dashClean_(w, 80); }).filter(function (w, i, a) { return rsMine.indexOf(w) > -1 && a.indexOf(w) === i; });
        } else { rsE.leave = ''; rideFreeCar_(rsL, rsMe); }
        if (rsRole === 'rider') {
          var rsCar = 'car' in rsP ? dashClean_(rsP.car, 80) : String((rsOld && rsOld.role === 'rider' && rsOld.car) || '');
          /* "Find me a seat": the car near them (same area) with the most room. */
          if (rsCar === 'auto') {
            rsCar = rideAutoCar_(rsL, rsMe, rsGet('area', 40));
            if (!rsCar) return {ok: false, error: 'No car has an open seat yet. You stay on the waiting list.'};
          }
          var rsNo = rsCar ? rideCanJoin_(rsL, rsCar, rsMe) : '';
          if (rsNo) return {ok: false, error: rsNo};
          rsE.car = rsCar;
        }
        rsL = rsL.filter(function (x) { return x.who !== rsMe; });
        rsL.push(rsE);
      }
      dashWrite_(rsKey, rsL.slice(-400));
      if (rideTrip_(rsP) === 'sfblc') rideSynced_(aff);
      rideSheetSoon_(aff, rideTrip_(rsP));
      return {ok: true, trip: rideTrip_(rsP), rides: ridesFor_(rsL, rsMe, RANK[role] >= RANK.admin)};
    }
    case 'sbPicks': {
      /* SBLC event picks: each member reads and changes only their own; officers get everyone's. */
      var spP = payload || {}, spMe = flatName_(id.name || email), spKey = 'sbpicks:' + aff, spL = dashRow_(spKey, []), spAdm = RANK[role] >= RANK.admin;
      if (spP.save) {
        if (!spMe) return {ok: false, error: 'Your account has no name yet.'};
        spL = spL.filter(function (x) { return x.who !== spMe; });
        if (!spP.clear) {
          var spGo = String(spP.going || '');
          if (['yes', 'maybe', 'no'].indexOf(spGo) < 0) return {ok: false, error: 'Say whether you are going.'};
          var spList = function (v, n) { return (Array.isArray(v) ? v : []).map(function (x) { return dashClean_(x, 80); }).filter(function (x, i, a) { return x && a.indexOf(x) === i; }).slice(0, n); };
          var spNo = spGo === 'no';
          spL.push({who: spMe, name: dashClean_(id.name || email, 80), going: spGo, perf: spNo ? [] : spList(spP.perf, 3), tests: spNo ? [] : spList(spP.tests, 3),
                    chapter: spNo ? '' : dashClean_(spP.chapter, 80), partners: dashClean_(spP.partners, 200), note: dashClean_(spP.note, 300), at: new Date().toISOString()});
        }
        dashWrite_(spKey, spL.slice(-400));
      }
      return {ok: true, mine: spL.filter(function (x) { return x.who === spMe; })[0] || null, all: spAdm ? spL : null};
    }
    case 'rideAssign': {
      var raP = payload || {}, raKey = rideKey_(aff, raP), raL = dashRow_(raKey, []), raWho = dashClean_(raP.who, 80);
      /* Officers: put everyone still waiting into the open seats in one go. */
      if (raP.auto) {
        var raPut = 0;
        raL.filter(function (x) { return x.role === 'rider' && !x.car; }).forEach(function (x) {
          var c = rideAutoCar_(raL, x.who, x.area);
          if (c) { x.car = c; x.by = id.name || email; raPut++; }
        });
        dashWrite_(raKey, raL);
        if (rideTrip_(raP) === 'sfblc') rideSynced_(aff);
        rideSheetSoon_(aff, rideTrip_(raP));
        return {ok: true, trip: rideTrip_(raP), rides: raL, placed: raPut, left: raL.filter(function (x) { return x.role === 'rider' && !x.car; }).length};
      }
      var raE = raL.filter(function (x) { return x.who === raWho; })[0];
      if (!raE) return {ok: false, error: 'That person has no carpool entry.'};
      if (raP.remove) {
        raL = raL.filter(function (x) { return x.who !== raWho; });
        rideFreeCar_(raL, raWho);
      } else {
        if (raE.role !== 'rider') return {ok: false, error: 'Only riders can be put in a car.'};
        var raCar = dashClean_(raP.car, 80), raNo = raCar ? rideCanJoin_(raL, raCar, raWho) : '';
        if (raNo) return {ok: false, error: raNo};
        raE.car = raCar; raE.by = id.name || email;
      }
      dashWrite_(raKey, raL);
      if (rideTrip_(raP) === 'sfblc') rideSynced_(aff);
      rideSheetSoon_(aff, rideTrip_(raP));
      return {ok: true, trip: rideTrip_(raP), rides: raL};
    }
    /* A Google Sheet for one trip's carpools: officers link one they have
       (shared with the club account) or have one made. The Org System writes
       the trip's list to its "Org carpools" tab after every change; it does
       not read edits back (only SFBLC's Form sheet syncs both ways). */
    case 'rideSheet': {
      var shP = payload || {}, shTrip = rideTrip_(shP), shCfg = clubCfg_(aff), shAll = shCfg.tripSheets || {};
      if (shP.unlink) {
        delete shAll[shTrip];
      } else {
        var shId = '', shUrl = '';
        if (shP.make) {
          var shName = ((findAff(aff) || {}).name || aff) + ' · ' + (dashClean_(shP.name, 60) || shTrip) + ' carpools';
          try { var shSS = SpreadsheetApp.create(shName); shId = shSS.getId(); shUrl = shSS.getUrl(); }
          catch (e) { return {ok: false, error: 'Could not make the sheet: ' + (e && e.message || e)}; }
          shareWithOfficers([shId], email);
        } else {
          var shM = String(shP.url || '').match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,80})/) || String(shP.url || '').match(/^([A-Za-z0-9_-]{20,80})$/);
          if (!shM) return {ok: false, error: 'Paste the link to a Google Sheet.'};
          shId = shM[1];
          try { shUrl = SpreadsheetApp.openById(shId).getUrl(); }
          catch (e) { return {ok: false, error: 'The club account cannot open that sheet. Share it with the club account as an editor, then try again.'}; }
        }
        shAll[shTrip] = {sheetId: shId, sheetUrl: shUrl, by: email, at: new Date().toISOString()};
      }
      shCfg = clubCfg_(aff); shCfg.tripSheets = shAll;
      syncCfgSave_(aff, shCfg);
      bumpShared_(aff);
      var shWrote = shP.unlink ? null : rideSheetWrite_(aff, shTrip);
      return {ok: true, tripSheets: shAll, wrote: shWrote};
    }
    /* The carpool sign-up for people who would rather scan a QR code: a Google
       Form whose answers land in a spreadsheet with a Carpools tab, which the
       sync keeps in step with the rides here both ways (Sync.gs, domain
       "rides"). Made once per club and shared like the sign-up form. */
    case 'rideFormSetup': {
      var rfCfg = clubCfg_(aff);
      if (rfCfg.rideForm && rfCfg.rideForm.formId && !(payload || {}).replace) return {ok: true, rideForm: rfCfg.rideForm, existed: true};
      var rfMade;
      try { rfMade = rideFormMake_(((findAff(aff) || {}).name || aff) + ' · SFBLC carpools', (clubCfg_(aff).sfInfo || {}).venue || 'Hilton Garden Inn in Emeryville'); }
      catch (e) { return {ok: false, error: 'Could not make the form: ' + (e && e.message || e)}; }
      var rfShared = shareWithOfficers([rfMade.formId, rfMade.sheetId], email);
      var rfOwner = handOwnership([rfMade.formId, rfMade.sheetId], rfCfg.ownerEmail);
      rfCfg = clubCfg_(aff);
      rfCfg.rideForm = rfMade;
      syncCfgSave_(aff, rfCfg);
      bumpShared_(aff);
      var rfSync = null;
      try { syncInstall_(); rfSync = syncRun_(aff, ['rides'], 'carpool sheet made'); } catch (e) {}
      return {ok: true, rideForm: rfMade, sharedWith: email, shareFailed: rfShared.failed, ownerFailed: rfOwner.failed,
              synced: !!(rfSync && rfSync.ok)};
    }

    case 'getAll': {
      /* Everything the club looks like, shared by every caller and read
         through the short-lived cache above. */
      var sh = clubSnapshot_(aff);
      var cfg = sh.cfg, me = String(email).toLowerCase();
      var officer = RANK[role] >= RANK.admin, meRow = id.name || email;
      var myP = meBits_(aff, me);
      /* What the page used to ask for in three more calls after this one --
         whether the sign-up form is in, the member's FLC choices, and the
         team requests that involve them -- rides along, so a member's page is
         ready after one round trip instead of two. */
      var meN = String(id.name || '').toLowerCase().replace(/[^a-z]/g, '');
      var myReqs = officer ? sh.reqs : sh.reqs.filter(function (r) {
        return r.by === me || (meN && (r.members || []).some(function (m) {
          return String(m).toLowerCase().replace(/[^a-z]/g, '') === meN; }));
      }).map(function (r) { var c = {}; for (var k in r) if (k !== 'by') c[k] = r[k]; c.mine = r.by === me; return c; });
      return {
        /* Whether this person's folder exists yet; the page asks for it in the
           background if not. No link: members are not given access. */
        myDriveReady: !!sh.drive[me],
        gcal:        gcalFor_(sh.gcal, cfg, role),
        /* Opens the members' calendar feed (see doGet). */
        calFeedKey:  feedKey_(aff),
        memberNames: sh.memberNames,
        ok: true, role: role, email: email, name: id.name || email, via: id.via,
        config: officer ? cfg : memberCfg_(cfg, id.name || email),
        aff: aff, affName: sh.affName,
        needsAff: !!id.needsAff,
        affiliations: id.isRoot ? allAffiliations().map(function (a) {
          return {code: a.code, name: a.name}; }) : null,
        teamBoard:  sh.teamBoard,
        orgBoard:   sh.orgBoard,
        me: {formSent: !!myP.formAt, prefs: myP.prefs || '', requests: myReqs},
        /* The raw form-responses tab used to ride along here, for every club,
           to any signed-in member. Nothing in the page read it; officers get
           the roster they need from clubRoster, scoped to their own club. */
        teams:      officer ? sh.teams : memberRows_('teams', sh.teams, meRow),
        pointsLog:  officer ? sh.pointsLog : memberRows_('pointsLog', sh.pointsLog, meRow),
        attendance: officer ? sh.attendance : memberRows_('attendance', sh.attendance, meRow),
        excused:    officer ? (sh.excused || []) : [],
        absences:   officer ? (sh.absences || []) : []
      };
    }

    case 'setConfig': {
      var ckey = 'club:' + aff;
      /* SFBLC teams, rooms and the itinerary are on the master sheet too: an
         edit to them here is copied there before the page hears back. */
      var cPay = payload || {}, cTouched = function (k) {
        return cPay.__patch ? !!((cPay.set || {}).hasOwnProperty(k) || (cPay.items || {})[k] || (cPay.del || []).indexOf(k) > -1)
                            : cPay[k] !== undefined;
      };
      var cSync = ['teams', 'rooms', 'sfSchedule'].filter(cTouched)
        .map(function (k) { return k === 'sfSchedule' ? 'itinerary' : k; });
      var cDone = function (cfg) {
        if (!cSync.length || !SYNC_[aff]) return {ok: true, saved: true, cfg: cfg};
        var sr = syncAfterOrg_(aff, cSync);
        return {ok: true, saved: true, cfg: clubCfg_(aff), synced: !!(sr && sr.ok)};
      };
      var sh0 = tab('config'), v0 = sh0.getDataRange().getValues(), next = payload || {};
      /* Two officers saving at once used to cost one of them their change:
         each save replaced the whole club. A page now sends only what it
         changed -- whole values for most settings, and item by item for the
         lists of things with ids (teams, rooms, cups, assignments, events) --
         and it is merged into what is stored, under the write lock. */
      if (next.__patch) {
        var base0 = {};
        for (var qp = 1; qp < v0.length; qp++) if (String(v0[qp][0]) === ckey) { try { base0 = JSON.parse(v0[qp][1]) || {}; } catch (e) {} }
        next = applyCfgPatch_(base0, next);
      }
      for (var q = 1; q < v0.length; q++) {
        if (String(v0[q][0]) === ckey) {
          /* The browser saves the whole club, but only the server ever learns
             the file ids of a form it made. A save that does not carry them
             would otherwise drop them, and the in-app form editor with them.
             They are kept only while the form is still the same one. */
          var prev0 = {};
          try { prev0 = JSON.parse(v0[q][1]) || {}; } catch (e) {}
          if (prev0.formUrl && next.formUrl === prev0.formUrl) {
            ['formId', 'sheetId'].forEach(function (k) {
              if (next[k] === undefined && prev0[k]) next[k] = prev0[k];
            });
          }
          sh0.getRange(q + 1, 2).setValue(JSON.stringify(next));
          /* A new club year, or this year's copy of a synced sheet: the sync's
             memory of the old sheet goes, so it reads the new one afresh
             instead of taking every missing row as a deletion. */
          if (typeof syncBaseWrite_ === 'function') {
            var ys0 = yearSheets_(prev0), ys1 = yearSheets_(next), yrMoved = String(prev0.year || '') !== String(next.year || ''), forget = [];
            if (yrMoved || ys0.attendance !== ys1.attendance) forget.push('attendance', 'tickets');
            if (yrMoved || ys0.master !== ys1.master) forget.push('teams', 'rooms', 'itinerary');
            forget.forEach(function (d) { try { syncBaseWrite_(aff, d, {}); } catch (e) {} });
          }
          /* The merged result goes back, so this page shows what the others
             saved too, straight away. */
          return cDone(next);
        }
      }
      var json = JSON.stringify(next);
      sh0.appendRow([ckey, json]);
      return cDone(next);
    }

    /* An Org Lead runs their own Org, and naming it is the one piece of that
       the system was making them ask an officer for. The caller is matched
       against the roster by name and has to actually be a lead of the Org
       being renamed -- the browser sends which Org it means, and this decides
       whether that is true. Officers go through setTeams as before. */
    case 'setOrgName': {
      var onFrom = String((payload || {}).from || '').trim();
      var onTo   = String((payload || {}).to || '').trim();
      if (!onFrom || !onTo) return {ok: false, error: 'Both names are required.'};
      if (onTo.length > 60) return {ok: false, error: 'That name is too long.'};
      if (/[<>]/.test(onTo)) return {ok: false, error: 'Names cannot contain < or >.'};

      var meName = String(id.name || email || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      var sh = tab('teams'), vals = sh.getDataRange().getValues();
      var hd = vals[0].map(function (x) { return String(x).trim(); });
      var cName = hd.indexOf('MemberName'), cOrg = hd.indexOf('Org'),
          cLead = hd.indexOf('IsLead'), cAff = hd.indexOf('Affiliation');
      if (cName < 0 || cOrg < 0) return {ok: false, error: 'The Teams tab is missing columns.'};

      var mayRename = RANK[role] >= RANK.admin;
      if (!mayRename) {
        for (var i = 1; i < vals.length && !mayRename; i++) {
          if (cAff > -1 && normAff(vals[i][cAff] || DEFAULT_AFF) !== aff) continue;
          if (String(vals[i][cOrg]).trim() !== onFrom) continue;
          var rn = String(vals[i][cName] || '').toLowerCase().replace(/[^a-z0-9]/g, '');
          if (rn && rn === meName && /^y/i.test(String(vals[i][cLead] || ''))) mayRename = true;
        }
      }
      if (!mayRename)
        return {ok: false, error: 'Only an officer or a lead of that ' + onFrom + ' can rename it.'};

      var changed = 0;
      for (var j = 1; j < vals.length; j++) {
        if (cAff > -1 && normAff(vals[j][cAff] || DEFAULT_AFF) !== aff) continue;
        if (String(vals[j][cOrg]).trim() !== onFrom) continue;
        sh.getRange(j + 1, cOrg + 1).setValue(onTo);
        changed++;
      }
      return {ok: true, renamed: onTo, rows: changed};
    }

    /* A consulting client team's two project managers run it day to day:
       its initiatives, who works on which, and how far along it is. They are
       members, not officers, so this is the one write they get. The page
       says which team it means; this checks the caller's name (matched as
       setOrgName matches it) against that team's PMs on the stored club
       record, and changes only those fields of that one team. doPost already
       holds the write lock. */
    case 'pmSaveTeam': {
      var pmPay = payload || {};
      var pmAllowed = {teamId: 1, initiatives: 1, assign: 1, stage: 1};
      var pmExtra = Object.keys(pmPay).filter(function (k) { return !pmAllowed[k]; });
      if (pmExtra.length) return {ok: false, error: 'A PM can change initiatives, assignments and the stage only (not ' + pmExtra.join(', ') + ').'};
      var pmTeamId = String(pmPay.teamId || '');
      if (!pmTeamId || pmTeamId.length > 80) return {ok: false, error: 'Which team?'};
      if (JSON.stringify(pmPay).length > 8000) return {ok: false, error: 'That is too much to save at once.'};

      var pmRow = cfgRow_('club:' + aff), pmCfg;
      if (pmRow.row < 0) return {ok: false, error: 'This club has no saved setup yet.'};
      try { pmCfg = JSON.parse(pmRow.val || '{}') || {}; } catch (e) { return {ok: false, error: 'The club record could not be read.'}; }
      var pmT = (Array.isArray(pmCfg.teams) ? pmCfg.teams : []).filter(function (t) { return t && String(t.id) === pmTeamId; })[0];
      var pmKind = pmT ? (pmT.kind || (pmT.track === 'c' ? 'consulting' : '')) : '';
      if (!pmT || pmKind !== 'consulting') return {ok: false, error: 'That client team was not found.'};

      var pmMe = flatName_(id.name || email);
      var pmIsPm = !!pmMe && (pmT.pms || []).some(function (n) { return flatName_(n) === pmMe; });
      if (!pmIsPm && RANK[role] < RANK.admin)
        return {ok: false, error: 'Only a project manager of ' + (pmT.client || pmT.name || 'that team') + ' can change it.'};

      var pmText = function (v) { return String(v == null ? '' : v).replace(/[<>]/g, '').replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 60); };
      /* Initiative assignments are keyed the way the classic page keys them (normName). */
      var pmNorm = function (s) {
        s = String(s || '').trim();
        if (s.indexOf(',') > -1) { var pp = s.split(','); s = pp[1] + ' ' + pp[0]; }
        return s.toLowerCase().replace(/[^a-z\s]/g, '').replace(/\s+/g, ' ').trim();
      };
      if (pmPay.initiatives !== undefined) {
        if (!Array.isArray(pmPay.initiatives)) return {ok: false, error: 'Initiatives are a list.'};
        if (pmPay.initiatives.length > 8) return {ok: false, error: 'A team can have up to 8 initiatives.'};
        var pmSeen = {}, pmList = [];
        pmPay.initiatives.forEach(function (x) {
          var v = pmText(x);
          if (v && !pmSeen[v.toLowerCase()]) { pmSeen[v.toLowerCase()] = 1; pmList.push(v); }
        });
        pmT.initiatives = pmList;
      }
      var pmInits = Array.isArray(pmT.initiatives) ? pmT.initiatives : [];
      if (pmPay.assign !== undefined) {
        var pmAs = pmPay.assign;
        if (!pmAs || typeof pmAs !== 'object' || Array.isArray(pmAs)) return {ok: false, error: 'Assignments are name: initiative.'};
        var paKeys = Object.keys(pmAs);
        if (paKeys.length > 60) return {ok: false, error: 'Too many assignments.'};
        var pmOn = {};
        (pmT.members || []).forEach(function (m) { var k = flatName_(m); if (k) pmOn[k] = String(m); });
        var pmNext = {}, pmBad = '';
        paKeys.forEach(function (k) {
          if (pmBad) return;
          var who = pmOn[flatName_(k)], v = pmText(pmAs[k]);
          if (!who) { pmBad = String(k).slice(0, 60) + ' is not on this team.'; return; }
          if (!v) return;
          if (pmInits.indexOf(v) < 0) { pmBad = '“' + v + '” is not one of this team’s initiatives.'; return; }
          pmNext[pmNorm(who)] = v;
        });
        if (pmBad) return {ok: false, error: pmBad};
        pmT.assign = pmNext;
      }
      /* Anyone left on an initiative that is gone has none, rather than one nobody sees. */
      var pmKept = {}, pmA = pmT.assign && typeof pmT.assign === 'object' ? pmT.assign : {};
      Object.keys(pmA).forEach(function (k) { if (pmInits.indexOf(pmA[k]) > -1) pmKept[k] = pmA[k]; });
      pmT.assign = pmKept;
      if (pmPay.stage !== undefined) {
        var pmStage = String(pmPay.stage);
        if (['scope', 'research', 'deliver', 'done'].indexOf(pmStage) < 0) return {ok: false, error: 'Unknown stage.'};
        var pmSt = {}, pmOld = pmCfg.consultStage && typeof pmCfg.consultStage === 'object' ? pmCfg.consultStage : {};
        Object.keys(pmOld).forEach(function (k) { pmSt[k] = pmOld[k]; });
        pmSt[pmTeamId] = pmStage;
        pmCfg.consultStage = pmSt;
      }
      var pmJson = JSON.stringify(pmCfg);
      if (pmJson.length > 50000) return {ok: false, error: 'The club record is full. Ask an officer to trim it.'};
      pmRow.sh.getRange(pmRow.row, 2).setValue(pmJson);
      return {ok: true, team: pmT, stage: (pmCfg.consultStage || {})[pmTeamId] || 'scope'};
    }

    case 'setTeams': {
      /* Replaces only this club's rows. Clearing the whole sheet would delete
         every other affiliation's roster, so the surviving rows are read
         first and written back alongside the new ones. */
      var sh = tab('teams'), cols = TAB.teams.cols, allT = readTab('teams');
      var others = allT.filter(function (r) {
        return String(r.Affiliation || DEFAULT_AFF).toLowerCase() !== aff;
      });
      /* Moving one member, or renaming an Org, sends only the rows that
         changed, each with what it looked like when that page read it. Two
         officers rearranging at once then both keep their moves. A new
         draft still sends every row and replaces the club's roster. */
      if (payload && payload.__patch) {
        var flatT = function (n) { return String(n || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
        var cur = allT.filter(function (r) { return String(r.Affiliation || DEFAULT_AFF).toLowerCase() === aff; });
        var byN = {}, order = [];
        cur.forEach(function (r) { var k = flatT(r.MemberName); if (k && !byN[k]) { byN[k] = r; order.push(k); } });
        (payload.rm || []).forEach(function (n) { delete byN[flatT(n)]; });
        (payload.up || []).forEach(function (u) {
          var row = u && u.row; if (!row || !row.MemberName) return;
          var k = flatT(row.MemberName), was = u.was, have = byN[k];
          if (!have) { byN[k] = row; order.push(k); return; }
          Object.keys(row).forEach(function (f) {
            if (was && String(row[f] === undefined ? '' : row[f]) === String(was[f] === undefined ? '' : was[f])) return;
            have[f] = row[f];
          });
        });
        payload = order.filter(function (k) { return byN[k]; }).map(function (k) { return byN[k]; });
      }
      var mine = (payload || []).map(function (r) {
        r.Affiliation = aff;
        if (r.MemberName) r.MemberName = capName_(r.MemberName);
        if (r.MBTI) r.MBTI = fmtMbti_(r.MBTI);
        return r;
      });
      /* Written over the old rows in one go, then only the leftover rows
         cleared. Clearing the sheet first left it empty, for every club, if
         anything failed before the rows were written back. Columns past the
         known ones are blanked as clear() used to, header kept. */
      var width = Math.max(cols.length, sh.getLastColumn()), oldN = sh.getLastRow();
      var head = cols.slice();
      if (width > cols.length) head = head.concat(sh.getRange(1, cols.length + 1, 1, width - cols.length).getValues()[0]);
      var block = [head].concat(others.concat(mine).map(function (o) {
        var row = cols.map(function (c) { return o[c] === undefined ? '' : o[c]; });
        while (row.length < width) row.push('');
        return row;
      }));
      sh.getRange(1, 1, block.length, width).setValues(block);
      if (oldN > block.length) sh.getRange(block.length + 1, 1, oldN - block.length, width).clearContent();
      sh.setFrozenRows(1);
      return {ok: true, wrote: mine.length, kept: others.length};
    }

    case 'addPointsBulk': {
      var now = new Date();
      (payload || []).forEach(function (r) { if (!r.Timestamp) r.Timestamp = now; r.Affiliation = aff; });
      return {ok: true, wrote: appendRows('pointsLog', payload || [])};
    }

    case 'addAttendanceBulk': {
      var t = new Date();
      (payload || []).forEach(function (r) { if (!r.Timestamp) r.Timestamp = t; r.Affiliation = aff; });
      var wrote = appendRows('attendance', payload || []);
      /* A check-in at "Meeting 10/29" goes onto that meeting's tab of the attendance sheet. */
      if ((payload || []).some(function (r) { return meetTab_(r.EventLabel); })) syncAfterOrg_(aff, ['attendance']);
      return {ok: true, wrote: wrote};
    }

    /* One event's attendance with the statuses the chapter's sheet uses (Present,
       Excused/Unexcused Late, Excused/Unexcused Abscence), one row per member per
       event, the shape the sync and Standing already read. A check-in is a row
       with no Status, so it is Present here too. bc true/false sets the Note to
       "Not in business casual" or clears it (the sheet's Bus Casual box); left out,
       the Note stays as it is. payload: {event, marks: [{name, s: 'P'|'EL'|'UL'|'EA'|'UA'|'', bc?}]};
       '' removes the member's row for the event. */
    case 'attMark': {
      var amP = payload || {}, amEv = dashClean_(amP.event, 80).trim(), amMarks = Array.isArray(amP.marks) ? amP.marks.slice(0, 400) : [];
      if (!amEv) return {ok: false, error: 'Name the event first.'};
      var amSh = tab('attendance'), amV = amSh.getDataRange().getValues(), amH = amV[0], amC = {};
      amH.forEach(function (c, i) { amC[c] = i; });
      if (amC.Status == null) return {ok: false, error: 'The Attendance tab has no Status column yet.'};
      var amAt = {}, amDrop = {};
      for (var ai = 1; ai < amV.length; ai++) {
        if (String(amV[ai][amC.Affiliation] || DEFAULT_AFF).toLowerCase() !== aff || String(amV[ai][amC.EventLabel]) !== amEv) continue;
        var ak = flatName_(amV[ai][amC.MemberName]);
        if (amAt[ak] == null) amAt[ak] = ai; else amDrop[ai] = 1;
      }
      var amPeople = {};
      readScoped('teams', aff).forEach(function (r) { amPeople[flatName_(r.MemberName)] = r; });
      var amAdd = [], amN = 0;
      amMarks.forEach(function (m) {
        var nm = dashClean_(m && m.name, 80).trim(), k = flatName_(nm), code = String((m && m.s) || '');
        if (!k || (code && !ATT_TEXT_[code])) return;
        amN++;
        if (!code) { if (amAt[k] != null) amDrop[amAt[k]] = 1; return; }
        var bcNote = typeof m.bc === 'boolean' && amC.Note != null ? (m.bc ? 'Not in business casual' : '') : null;
        if (amAt[k] != null) {
          amV[amAt[k]][amC.Status] = ATT_TEXT_[code];
          if (bcNote != null) amV[amAt[k]][amC.Note] = bcNote;
          return;
        }
        var p = amPeople[k] || {}, row = amH.map(function () { return ''; });
        row[amC.Timestamp] = new Date(); row[amC.MemberName] = p.MemberName || nm; row[amC.EventLabel] = amEv;
        row[amC.Track] = p.Track || ''; row[amC.Org] = p.Org || ''; row[amC.Affiliation] = aff; row[amC.Status] = ATT_TEXT_[code];
        if (bcNote != null) row[amC.Note] = bcNote;
        amAdd.push(row);
      });
      var amRows = amV.filter(function (r, i) { return !amDrop[i]; }).concat(amAdd);
      amSh.getRange(1, 1, amRows.length, amH.length).setValues(amRows);
      if (amV.length > amRows.length) amSh.getRange(amRows.length + 1, 1, amV.length - amRows.length, amH.length).clearContent();
      /* "Meeting 11/2" goes onto that meeting's tab of the attendance sheet, statuses and all. */
      var amSync = meetTab_(amEv) ? syncAfterOrg_(aff, ['attendance']) : null;
      return {ok: true, marked: amN, synced: !!amSync, bc: true};
    }

    case 'listRoles': {
      var affNm = {};
      allAffiliations().forEach(function (a) { affNm[a.code] = a.name; });
      var out2 = [{email: String(MASTER_EMAIL).toLowerCase(), role: 'master', locked: true,
                   aff: '', affName: 'every club'}];
      /* Master is answering "who runs what" across the whole system, so this
         is not scoped to the club being viewed -- that scoping is why an
         officer of another club was invisible from here. */
      var src = RANK[role] >= RANK.master ? readTab('roles') : readScoped('roles', aff);
      src.forEach(function (r) {
        var em = String(r.Email).toLowerCase().trim();
        if (!em || em === String(MASTER_EMAIL).toLowerCase()) return;
        var a = normAff(r.Affiliation || DEFAULT_AFF);
        out2.push({email: em, role: String(r.Role).toLowerCase().trim() || 'member',
                   locked: false, aff: a, affName: affNm[a] || a});
      });
      return {ok: true, roles: out2, scoped: RANK[role] < RANK.master};
    }

    case 'setRole': {
      var em2 = String((payload || {}).email || '').toLowerCase().trim();
      var newRole = String((payload || {}).role || '').toLowerCase().trim();
      if (!em2 || em2.indexOf('@') < 0) return {ok: false, error: 'Not an email address.'};
      if (!RANK[newRole] || newRole === 'none') return {ok: false, error: 'Unknown role.'};
      if (em2 === String(MASTER_EMAIL).toLowerCase())
        return {ok: false, error: 'The master account is set in the script, not here.'};
      /* An officer can make someone an officer or a member of their own club,
         and nothing more: no master, no other club, not their own row (so
         nobody locks themselves out by mistake). */
      if (RANK[role] < RANK.master) {
        if (RANK[newRole] > RANK.admin) return {ok: false, error: 'Only the master account can grant that.'};
        if (em2 === String(email).toLowerCase().trim()) return {ok: false, error: 'Ask another officer to change your own access.'};
        var vOwn = tab('roles').getDataRange().getValues();
        for (var q = 1; q < vOwn.length; q++) {
          if (String(vOwn[q][0]).toLowerCase().trim() === em2 && normAff(vOwn[q][4] || DEFAULT_AFF) !== aff)
            return {ok: false, error: 'That account belongs to another club.'};
        }
      }

      /* Which club the officer runs is part of granting the role, not a
         consequence of whichever club the master happened to be viewing.
         Master may name any club; anyone else can only grant inside theirs. */
      var askedClub = String((payload || {}).club || '').trim();
      if (askedClub && RANK[role] < RANK.master) askedClub = '';
      var wantAff = askedClub ? normAff(askedClub) : aff;
      if (askedClub && wantAff !== DEFAULT_AFF && !findAff(wantAff))
        return {ok: false, error: 'No club with the code "' + wantAff + '".'};

      var sh2 = tab('roles'), vals = sh2.getDataRange().getValues();
      for (var i = 1; i < vals.length; i++) {
        if (String(vals[i][0]).toLowerCase().trim() === em2) {
          sh2.getRange(i + 1, 2).setValue(newRole);
          sh2.getRange(i + 1, 3).setValue(email);
          sh2.getRange(i + 1, 4).setValue(new Date());
          /* Affiliation was never rewritten here, so an officer could not be
             moved between clubs -- the grant looked like it worked and left
             them where they were. One row per address is what pins a person
             to one club, so it is updated rather than duplicated.

             Only when a club was actually named, though. Falling back to the
             club being viewed would mean changing somebody's role from the
             roles table -- which sends no club -- silently moved them into
             whichever club happened to be on screen. */
          var keptAff = normAff(vals[i][4] || DEFAULT_AFF);
          if (askedClub) { sh2.getRange(i + 1, 5).setValue(wantAff); keptAff = wantAff; }
          return {ok: true, updated: em2, role: newRole, aff: keptAff};
        }
      }
      sh2.appendRow([em2, newRole, email, new Date(), wantAff]);
      return {ok: true, added: em2, role: newRole, aff: wantAff};
    }

    case 'removeRole': {
      var em3 = String((payload || {}).email || '').toLowerCase().trim();
      if (em3 === String(MASTER_EMAIL).toLowerCase())
        return {ok: false, error: 'The master account cannot be removed here.'};
      var mine3 = RANK[role] < RANK.master;
      if (mine3 && em3 === String(email).toLowerCase().trim()) return {ok: false, error: 'Ask another officer to change your own access.'};
      var sh3 = tab('roles'), v3 = sh3.getDataRange().getValues();
      for (var j = v3.length - 1; j >= 1; j--) {
        if (String(v3[j][0]).toLowerCase().trim() !== em3) continue;
        if (mine3 && normAff(v3[j][4] || DEFAULT_AFF) !== aff) return {ok: false, error: 'That account belongs to another club.'};
        sh3.deleteRow(j + 1);
      }
      return {ok: true, removed: em3};
    }
  }
  return {ok: false, error: 'Unhandled action.'};
}


/* ================= FORM EDITING HELPERS =================
   Kept out of dispatch so both the read and the write use exactly the same
   idea of what a question is. */

var FORM_TYPES = ['TEXT', 'PARAGRAPH_TEXT', 'MULTIPLE_CHOICE', 'CHECKBOX', 'LIST'];

/* The club's own form, or a reason it cannot be edited here. */
function clubForm_(aff) {
  var key = 'club:' + aff, vals = tab('config').getDataRange().getValues(), cfg = {};
  for (var i = 1; i < vals.length; i++) {
    if (String(vals[i][0]) === key) {
      try { cfg = JSON.parse(vals[i][1]) || {}; } catch (e) { cfg = {}; }
      break;
    }
  }
  if (!cfg.formUrl) return {error: 'This club has no sign-up form yet.'};
  if (!cfg.formId)
    return {error: 'This form was linked by URL rather than created here, so its questions ' +
                   'are edited in Google Forms.'};
  try {
    return {form: FormApp.openById(cfg.formId)};
  } catch (e) {
    return {error: 'Could not open the form: ' + e.message};
  }
}

function readFormItems_(form) {
  return form.getItems().map(function (it) {
    var type = String(it.getType()), out = {
      id: String(it.getId()), title: it.getTitle(), help: it.getHelpText(),
      type: type, required: false, options: [], editable: FORM_TYPES.indexOf(type) > -1
    };
    try {
      if (type === 'TEXT')                { var a = it.asTextItem();           out.required = a.isRequired(); }
      else if (type === 'PARAGRAPH_TEXT') { var b = it.asParagraphTextItem();  out.required = b.isRequired(); }
      else if (type === 'MULTIPLE_CHOICE'){ var c = it.asMultipleChoiceItem(); out.required = c.isRequired();
                                            out.options = c.getChoices().map(function (x) { return x.getValue(); }); }
      else if (type === 'CHECKBOX')       { var d = it.asCheckboxItem();       out.required = d.isRequired();
                                            out.options = d.getChoices().map(function (x) { return x.getValue(); }); }
      else if (type === 'LIST')           { var e2 = it.asListItem();          out.required = e2.isRequired();
                                            out.options = e2.getChoices().map(function (x) { return x.getValue(); }); }
    } catch (e) {}
    return out;
  });
}

function addFormItem_(form, type) {
  if (type === 'TEXT')            return form.addTextItem();
  if (type === 'PARAGRAPH_TEXT')  return form.addParagraphTextItem();
  if (type === 'MULTIPLE_CHOICE') return form.addMultipleChoiceItem();
  if (type === 'CHECKBOX')        return form.addCheckboxItem();
  if (type === 'LIST')            return form.addListItem();
  return null;
}

function applyFormItem_(item, type, title, help, required, options) {
  /* A choice question with no choices throws, so it falls back to one blank
     option rather than failing the whole save. */
  var choices = options && options.length ? options : ['Option 1'];
  if (type === 'TEXT') {
    item.asTextItem().setTitle(title).setHelpText(help).setRequired(required);
  } else if (type === 'PARAGRAPH_TEXT') {
    item.asParagraphTextItem().setTitle(title).setHelpText(help).setRequired(required);
  } else if (type === 'MULTIPLE_CHOICE') {
    item.asMultipleChoiceItem().setTitle(title).setHelpText(help)
        .setRequired(required).setChoiceValues(choices);
  } else if (type === 'CHECKBOX') {
    item.asCheckboxItem().setTitle(title).setHelpText(help)
        .setRequired(required).setChoiceValues(choices);
  } else if (type === 'LIST') {
    item.asListItem().setTitle(title).setHelpText(help)
        .setRequired(required).setChoiceValues(choices);
  }
}

/* Find or make a folder by name, at the Drive root when parent is null. Drive
   allows two folders with the same name in one place, so an existing one is
   always reused rather than a second being made every submission. */
function folderUnder(parent, name) {
  /* Searched rather than listed by name: getFoldersByName also returns
     folders in the bin, and at the root DriveApp.getFoldersByName searches
     everything shared with this account too, so a club could file work into a
     trashed folder or one somebody else owns. */
  var p = parent || DriveApp.getRootFolder();
  var q = 'title = "' + String(name).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '" and trashed = false';
  var it = p.searchFolders(q);
  if (it.hasNext()) return it.next();
  return p.createFolder(name);
}

/* addEditor emails a "Folder shared with you" notice every time it is called,
   even to someone who already has access, so a folder touched on every hand-in
   flooded the owner's inbox. Share only when they cannot already edit it. */
function shareOnce_(item, email) {
  if (STAGING) return;
  var who = String(email).toLowerCase();
  try { if (item.getOwner().getEmail().toLowerCase() === who) return; } catch (e) {}
  var eds = item.getEditors();
  for (var i = 0; i < eds.length; i++) if (eds[i].getEmail().toLowerCase() === who) return;
  item.addEditor(email);
}

/* ================= MEMBER DRIVE FOLDERS =================
   Every member gets one folder in the club's Drive with a subfolder for each
   assignment set for them, and their hand-ins are filed there. The folders
   are for officers: they are not shared with members (EBOD's decision), who
   keep handing in through the page. Officers also keep their usual tree,
   "<club> — handed in / assignment / Org / name", which now holds a shortcut
   to each file.

   The map of who has which folder lives under its own Config row
   ("drive:<club>"), kept small: one folder id and a stamp of which
   assignments were last laid out, per member. */
var MEMBER_ROOT_SUFFIX = ' — member folders';
var WORK_TAG = 'Org System assignment: ';
function readDrive_(aff) {
  var r = cfgRow_('drive:' + aff), d;
  try { d = JSON.parse(r.val || '{}') || {}; } catch (e) { d = {}; }
  /* The folders belong to whichever account runs this script. When that
     changes (the club moved the backend to its own account), a tree owned by
     the old account is left where it is and a fresh one is laid out in the
     new account's Drive. Checked once every few hours, not on every call. */
  if (d.root) {
    var cache = CacheService.getScriptCache(), ck = 'drootok:' + d.root;
    if (!cache.get(ck)) {
      var mine = false;
      try {
        var rf = DriveApp.getFolderById(d.root);
        mine = !rf.isTrashed() && rf.getOwner() && rf.getOwner().getEmail() === myDriveEmail_();
      } catch (e) { mine = false; }
      if (mine) cache.put(ck, '1', 6 * 3600);
      else d = {movedFrom: d.root};
    }
  }
  return d;
}
var MY_DRIVE_EMAIL_ = '';
function myDriveEmail_() {
  if (!MY_DRIVE_EMAIL_) { try { MY_DRIVE_EMAIL_ = DriveApp.getRootFolder().getOwner().getEmail(); } catch (e) { MY_DRIVE_EMAIL_ = ''; } }
  return MY_DRIVE_EMAIL_;
}
function writeDrive_(aff, d) {
  var r = cfgRow_('drive:' + aff), j = JSON.stringify(d);
  if (r.row > 0) r.sh.getRange(r.row, 2).setValue(j); else r.sh.appendRow(['drive:' + aff, j]);
}
function flatName_(x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
/* Every word of a name starts with a capital, after a hyphen or apostrophe
   too; the rest stays as typed ("mary-jane o'neil" -> "Mary-Jane O'Neil"). */
function capName_(v) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim()
    .replace(/(^|[\s\-'\u2019])([a-z\u00df-\u00ff])/g, function (m, a, b) { return a + b.toUpperCase(); });
}
/* A personality type in capitals: a proper four letters pulled out of
   whatever surrounds them ("enfp-t" -> "ENFP"), else just upper-cased. */
function fmtMbti_(v) {
  var u = String(v == null ? '' : v).toUpperCase().replace(/[^A-Z]/g, '');
  var m = u.match(/[EI][SN][TF][JP]/);
  return m ? m[0] : u.slice(0, 4);
}
function folderUrl_(id) { return 'https://drive.google.com/drive/folders/' + id; }
function safeFolderName_(x) { return String(x || '').replace(/[\\/:*?"<>|\u0000-\u001F]/g, '-').trim().slice(0, 90) || 'Untitled'; }
/* The assignments a member should see: everyone's, their Org's, their teams',
   narrowed to their homework track. */
function workForMember_(cfg, rosterName, orgLabel, focus) {
  var n = flatName_(rosterName);
  return (cfg.work || []).filter(function (w) {
    if (!w || !w.id) return false;
    if (!focusFits_(w, focus)) return false;
    if (w.team && w.team !== 'all') {
      var t = (cfg.teams || []).filter(function (x) { return x.id === w.team; })[0];
      return !!t && (t.members || []).some(function (m) { return flatName_(m) === n; });
    }
    if (w.org !== undefined && w.org !== null && w.org !== '' && w.org !== 'all')
      return !!orgLabel && flatName_(w.orgName) === flatName_(orgLabel);
    return true;
  });
}
/* Changes when an assignment is added, removed, renamed or re-dated. */
function workStamp_(list) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,
    list.map(function (w) { return w.id + ':' + w.title + ':' + (w.due || ''); }).sort().join('|'))).slice(0, 12);
}
/* The club roster rows (name, Org and homework track), for working out whose assignments are whose. */
function rosterIndex_(aff) {
  var idx = {};
  readScoped('teams', aff).forEach(function (r) {
    if (r.MemberName) idx[flatName_(r.MemberName)] = {name: String(r.MemberName), org: String(r.Org || ''), focus: focusOf_(r)};
  });
  return idx;
}
/* Makes sure one member's folder exists, is shared with them, and holds a
   subfolder for each of their assignments (renaming ones whose title or due
   date changed). Returns the map entry. Safe to call again: it only does what
   is missing. */
function ensureMemberDrive_(aff, cfg, d, acct, roster) {
  var key = String(acct.email || acct.who || '').toLowerCase().trim();
  if (!key) return null;
  /* A real name when there is one: what they registered, else the name on
     their Google account (only known when they themselves are signed in).
     Failing both, the start of their address -- and a folder is never
     renamed back to that from a real name. */
  var realName = String(((acct.first || '') + ' ' + (acct.last || '')).trim() ||
    (acct.name && String(acct.name).indexOf('@') < 0 ? acct.name : '')).slice(0, 60);
  var display = realName || key.split('@')[0];
  var rr = roster[flatName_(display)] || null;
  var rosterName = rr ? rr.name : display;
  d.members = d.members || {};
  var e = d.members[key] || {};

  if (!d.root) {
    var clubName = (findAff(aff) || {}).name || aff;
    var rootF = folderUnder(null, clubName + MEMBER_ROOT_SUFFIX);
    d.root = rootF.getId();
    try { if (cfg.ownerEmail) rootF.addEditor(cfg.ownerEmail); } catch (x) {}
  }
  var root = DriveApp.getFolderById(d.root);
  var folder = null;
  if (e.f) { try { folder = DriveApp.getFolderById(e.f); if (folder.isTrashed()) folder = null; } catch (x) { folder = null; } }
  if (!folder) { folder = root.createFolder(safeFolderName_(rosterName)); e.f = folder.getId(); e.w = ''; }
  else if (realName && folder.getName() !== safeFolderName_(rosterName)) { try { folder.setName(safeFolderName_(rosterName)); } catch (x) {} }

  var list = workForMember_(cfg, rosterName, rr ? rr.org : '', rr ? rr.focus : '');
  var stamp = workStamp_(list);
  if (e.w !== stamp) {
    var have = {};
    var it = folder.getFolders();
    while (it.hasNext()) {
      var sub = it.next(), desc = String(sub.getDescription() || '');
      var at = desc.indexOf(WORK_TAG);
      if (at > -1) have[desc.slice(at + WORK_TAG.length).split(/\s/)[0]] = sub;
    }
    list.forEach(function (w) {
      var nm = safeFolderName_((w.due ? 'Due ' + w.due + ' · ' : '') + w.title);
      var sub = have[w.id];
      if (!sub) {
        sub = folder.createFolder(nm);
        sub.setDescription((w.brief ? String(w.brief).slice(0, 900) + '\n\n' : '') + WORK_TAG + w.id);
      } else if (sub.getName() !== nm) { try { sub.setName(nm); } catch (x) {} }
    });
    e.w = stamp;
  }
  e.n = rosterName; e.at = new Date().getTime();
  d.members[key] = e;
  return e;
}
/* Lays out folders for a whole club for up to budgetMs; reports what is left. */
function syncDrivesFor_(aff, budgetMs) {
  var t0 = new Date().getTime();
  var dCfg = null; readTab('config').forEach(function (r) { if (String(r.Key) === 'club:' + aff) { try { dCfg = JSON.parse(r.Value); } catch (e) {} } });
  dCfg = dCfg || {};
  var dd = readDrive_(aff), roster = rosterIndex_(aff), accts = accountsFor(aff), seenA = {};
  accts = accts.filter(function (u) { var k = String(u.email || u.who || '').toLowerCase(); if (!k || seenA[k]) return false; seenA[k] = 1; return true; });
  var done = 0, left = 0, failed = [];
  for (var ai = 0; ai < accts.length; ai++) {
    if (new Date().getTime() - t0 > budgetMs) { left = accts.length - ai; break; }
    try { ensureMemberDrive_(aff, dCfg, dd, accts[ai], roster); done++; }
    catch (e) { failed.push(String(((accts[ai].first || '') + ' ' + (accts[ai].last || '')).trim() || accts[ai].email) + ': ' + String(e.message || e).slice(0, 120)); }
    if (ai % 10 === 9) writeDrive_(aff, dd);      /* banked as it goes */
  }
  writeDrive_(aff, dd);
  var mm = dd.members || {}, ks = Object.keys(mm);
  return {ok: true, processed: done, remaining: left, failed: failed, total: accts.length,
    folders: ks.length, rootUrl: dd.root ? folderUrl_(dd.root) : ''};
}
/* Records that this account sent the club's form, with the few answers the
   page could pick out, on its Profiles row. Only empty cells are filled: the
   read-back from the response sheet is the better source and wins. */
function stampFormSent_(aff, email, sum) {
  var e = String(email || '').toLowerCase();
  var sh = tab('profiles'), v = sh.getDataRange().getValues(), ix = {};
  for (var c = 0; c < v[0].length; c++) ix[String(v[0][c])] = c;
  var clip = function (x, n) { return String(x || '').replace(/[<>\u0000-\u001F]/g, ' ').slice(0, n); };
  var fill = {Year: clip(sum.year, 40), Track: clip(sum.track, 40),
              MBTI: fmtMbti_(clip(sum.mbti, 40)),
              Availability: clip(sum.avail, 120), FormNotes: clip(sum.notes, 500)};
  for (var r = 1; r < v.length; r++) {
    if (String(v[r][ix.Email]).toLowerCase() !== e) continue;
    if (normAff(v[r][ix.Affiliation]) !== aff) continue;
    Object.keys(fill).forEach(function (k) {
      if (ix[k] !== undefined && fill[k] && !String(v[r][ix[k]] || '').trim())
        sh.getRange(r + 1, ix[k] + 1).setValue(fill[k]);
    });
    if (ix.FormAt !== undefined) sh.getRange(r + 1, ix.FormAt + 1).setValue(new Date());
    return;
  }
  var row = [];
  for (var k2 = 0; k2 < v[0].length; k2++) row.push('');
  row[ix.Email] = e; row[ix.Affiliation] = aff;
  Object.keys(fill).forEach(function (k) { if (ix[k] !== undefined) row[ix[k]] = fill[k]; });
  if (ix.FormAt !== undefined) row[ix.FormAt] = new Date();
  sh.appendRow(row);
}

/* The Drive work below keeps a document lock so an editor run and a web
   request cannot lay out the same folders at once. Apps Script can answer
   null for a document lock inside a web app call, and calling tryLock on that
   threw before any folder was made. Every web path here already runs under
   doPost's script lock, so a stand-in that always succeeds is safe there. */
function docLock_() {
  var l = null;
  try { l = LockService.getDocumentLock(); } catch (e) {}
  return l || {tryLock: function () { return true; }, waitLock: function () {},
               releaseLock: function () {}, hasLock: function () { return true; }};
}

/* Run from the editor to give every existing member of every club a folder
   now, instead of waiting for each to open the app. Safe to run again: it
   only does what is missing. Stops after about five minutes; run it again if
   the log says some are left. */
function setUpMemberFolders() {
  var lock = docLock_();
  if (!lock.tryLock(10000)) { Logger.log('Another run is going. Try again in a minute.'); return; }
  try {
    var t0 = new Date().getTime(), lines = [];
    allAffiliations().forEach(function (a) {
      var left = 300000 - (new Date().getTime() - t0);
      if (left < 15000) { lines.push((a.name || a.code) + ': not reached, run again'); return; }
      var r = syncDrivesFor_(normAff(a.code), left - 10000);
      lines.push((a.name || a.code) + ': ' + r.folders + ' member folders' +
        (r.remaining ? ', ' + r.remaining + ' left (run again)' : '') +
        (r.failed.length ? ', failed: ' + r.failed.join('; ') : '') + (r.rootUrl ? '\n  ' + r.rootUrl : ''));
    });
    Logger.log(lines.join('\n'));
  } finally { lock.releaseLock(); }
}
/* The subfolder one member's hand-in for one assignment goes into. */
function workFolderFor_(aff, cfg, acct, workId) {
  var lock = docLock_();
  if (!lock.tryLock(15000)) throw new Error('The club Drive is busy. Try again in a moment.');
  try {
    var d = readDrive_(aff);
    var e = ensureMemberDrive_(aff, cfg, d, acct, rosterIndex_(aff));
    writeDrive_(aff, d);
    var folder = DriveApp.getFolderById(e.f), it = folder.getFolders();
    while (it.hasNext()) {
      var sub = it.next();
      if (String(sub.getDescription() || '').indexOf(WORK_TAG + workId) > -1) return {folder: sub, entry: e};
    }
    var w = (cfg.work || []).filter(function (x) { return x.id === workId; })[0] || {title: 'Assignment'};
    var made = folder.createFolder(safeFolderName_((w.due ? 'Due ' + w.due + ' · ' : '') + w.title));
    made.setDescription(WORK_TAG + workId);
    return {folder: made, entry: e};
  } finally { lock.releaseLock(); }
}
/* The account record for whoever is calling, shaped like accountsFor's rows. */
function acctFor_(aff, email, id) {
  var k = String(email || '').toLowerCase();
  var hit = accountsFor(aff).filter(function (u) { return String(u.email || u.who || '').toLowerCase() === k; })[0];
  if (hit && !String((hit.first || '') + (hit.last || '')).trim() && id && id.name) { hit = JSON.parse(JSON.stringify(hit)); hit.name = id.name; }
  return hit || {email: k, who: k, first: '', last: '', name: id && id.name};
}
/* Writes that change only the caller's own things. They leave the club's
   cache alone (forty members sending the sign-up form at orientation would
   otherwise empty it forty times) and refresh just that member's bits. A
   profile save that changes a name does touch the club: names are on the
   roster everybody picks teammates from. */
var OWN_BITS_ = {saveProfile: 1, submitForm: 1, myFormAnswers: 1};
function clubWide_(action, payload) {
  if (action === 'ensureMyDrive' || action === 'submitForm' || action === 'myFormAnswers' ||
      action === 'changePassword' || action === 'setMyPassword' || PUSH_ACTIONS_[action] ||
      action === 'msgSend' || action === 'msgCancel' || action === 'sfCheck' ||
      action === 'extRequest' || action === 'extDecide' ||
      /* An officer's own watched marks; a check-in session's tokens. A member's
         check-in writes attendance, but forty of them at a meeting would empty
         the cache forty times: ciEnd and ciReview refresh it once instead. */
      action === 'trainMark' || action === 'ciStart' || action === 'ciCheckIn') return false;
  if (action === 'saveProfile') return !!(payload && (payload.firstName || payload.lastName));
  return true;
}

/* ---- what every page load reads, kept for a couple of minutes ----
   Opening the page cost about eight seconds, nearly all of it reading the
   same dozen sheets for every member of the club in turn. The club-wide part
   is now kept in the script cache, compressed, under a version number that
   every write through this script bumps -- so anyone who changes something
   sees it at once. Edits made straight in the spreadsheet show up within
   SHARED_TTL_ seconds. Nothing per-person is cached here except what that
   person is allowed to see anyway, and photos never are. */
/* Every write through the page bumps the version, so the TTL only bounds how
   long an edit made straight in the sheet takes to show. The keep-warm ping
   rebuilds it every ten minutes, inside this window. */
var SHARED_TTL_ = 1500, SHARED_CHUNK_ = 90000;
function sharedVer_(aff) {
  try { return CacheService.getScriptCache().get('ver:' + aff) || '0'; } catch (e) { return '0'; }
}
function bumpShared_(aff) {
  try { CacheService.getScriptCache().put('ver:' + normAff(aff), Utilities.getUuid().slice(0, 8), 21600); } catch (e) {}
}
function sharedGet_(name, aff, ver) {
  try {
    var c = CacheService.getScriptCache(), base = 'sh:' + name + ':' + aff + ':' + ver;
    var n = Number(c.get(base) || 0); if (!n) return null;
    var keys = []; for (var i = 0; i < n; i++) keys.push(base + ':' + i);
    var got = c.getAll(keys), b64 = '';
    for (var j = 0; j < n; j++) { if (!got[keys[j]]) return null; b64 += got[keys[j]]; }
    var blob = Utilities.newBlob(Utilities.base64Decode(b64), 'application/x-gzip');
    return JSON.parse(Utilities.ungzip(blob).getDataAsString());
  } catch (e) { return null; }
}
function sharedPut_(name, aff, ver, obj) {
  try {
    var b64 = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(obj), 'application/json')).getBytes());
    var n = Math.ceil(b64.length / SHARED_CHUNK_); if (n > 20) return;   // too big to be worth it
    var c = CacheService.getScriptCache(), base = 'sh:' + name + ':' + aff + ':' + ver, put = {};
    for (var i = 0; i < n; i++) put[base + ':' + i] = b64.slice(i * SHARED_CHUNK_, (i + 1) * SHARED_CHUNK_);
    c.putAll(put, SHARED_TTL_ + 30);
    c.put(base, String(n), SHARED_TTL_);
  } catch (e) {}
}
/* Read through the cache: the version is taken before anything is read, so
   a write landing mid-way files this copy under a version nobody asks for. */
function shared_(name, aff, compute) {
  var ver = sharedVer_(aff), hit = sharedGet_(name, aff, ver);
  if (hit) return hit;
  /* Forty members opening the page together after a change all missed the
     cache at once and all rebuilt it -- forty times the work, and Apps Script
     only runs thirty at a time. The first one rebuilds; the rest wait a few
     seconds for its result rather than starting their own. */
  var c = null, flag = 'bld:' + name + ':' + aff + ':' + ver;
  try { c = CacheService.getScriptCache(); } catch (e) {}
  if (c && c.get(flag)) {
    for (var w = 0; w < 16; w++) {
      Utilities.sleep(500);
      hit = sharedGet_(name, aff, ver);
      if (hit) return hit;
    }
  }
  try { if (c) c.put(flag, '1', 30); } catch (e) {}
  var val = compute();
  sharedPut_(name, aff, ver, val);
  try { if (c) c.remove(flag); } catch (e) {}
  return val;
}
/* One member's own bits for the page (form sent, FLC choices), kept apart
   from the club so that a member saving them does not empty the club's cache
   for everyone else. */
function meBits_(aff, email) {
  var k = 'me:' + aff + ':' + String(email).toLowerCase(), c = null;
  try { c = CacheService.getScriptCache(); var got = c.get(k); if (got) return JSON.parse(got); } catch (e) {}
  var me = {formAt: false, prefs: ''};
  readTab('profiles').forEach(function (r) {
    if (normAff(r.Affiliation) !== aff || String(r.Email).toLowerCase() !== String(email).toLowerCase()) return;
    me = {formAt: !!(r.FormAt || r.Year || r.Track || r.MBTI), prefs: String(r.Prefs || '')};
  });
  try { if (c) c.put(k, JSON.stringify(me), 21600); } catch (e) {}
  return me;
}
function dropMe_(aff, email) {
  try { CacheService.getScriptCache().remove('me:' + aff + ':' + String(email).toLowerCase()); } catch (e) {}
}

/* The name a member registered with, for labels other people read. Asked on
   every request from a Google account, so it comes from the cache too. */
/* Birthdays saved before 2026-12 are Date cells; newer ones are text. */
function bdayText_(v) {
  if (!v) return '';
  if (typeof v === 'string') return /^\d{4}-\d{2}-\d{2}$/.test(v.trim()) ? v.trim() : '';
  try { return Utilities.formatDate(new Date(v), SpreadsheetApp.openById(SHEET_ID).getSpreadsheetTimeZone(), 'yyyy-MM-dd'); } catch (e) { return ''; }
}
function profileName_(aff, email) {
  var k = String(email || '').toLowerCase();
  var names = shared_('names', aff, function () {
    var m = {};
    readTab('profiles').forEach(function (r) {
      if (normAff(r.Affiliation) !== aff || !r.Email) return;
      m[String(r.Email).toLowerCase()] = capName_((r.FirstName || '') + ' ' + (r.LastName || '')).slice(0, 60);
    });
    return m;
  });
  return String(names[k] || '');
}

/* Run from the editor: checks every way the backend touches Google Drive and
   says which work. It creates one test folder, a test file and a shortcut,
   then puts all three in the bin. Nothing belonging to a club is changed. */
function checkDriveIntegrations() {
  var out = [], t0 = new Date().getTime(), tmp = null;
  var step = function (label, fn) {
    try { var r = fn(); out.push('OK    ' + label + (r ? ' — ' + r : '')); }
    catch (e) { out.push('FAIL  ' + label + ' — ' + (e && e.message ? e.message : e)); }
  };
  step('Drive reachable (My Drive root)', function () { return DriveApp.getRootFolder().getName() + ' of ' + myDriveEmail_(); });
  step('Folder lookup skips the bin', function () {
    tmp = DriveApp.createFolder('Org System Drive check — safe to delete');
    var again = folderUnder(null, 'Org System Drive check — safe to delete');
    if (again.getId() !== tmp.getId()) throw new Error('found a different folder');
    return 'reuses the live folder';
  });
  step('Create a file in a folder (hand-ins)', function () {
    var f = tmp.createFile(Utilities.newBlob('check', 'text/plain', 'check.txt'));
    return f.getName();
  });
  step('Shortcut in the officers’ tree', function () {
    var f = tmp.getFilesByName('check.txt').next();
    var sc = tmp.createShortcut(f.getId());
    if (sc.getTargetId() !== f.getId()) throw new Error('shortcut points elsewhere');
    return 'points at the file';
  });
  step('Member folders stay private', function () {
    var viewers = tmp.getViewers().length + tmp.getEditors().length;
    return viewers + ' people besides the owner on a new folder';
  });
  step('Form template readable (club sign-up forms)', function () {
    return DriveApp.getFileById(FORM_TEMPLATE_ID).getName();
  });
  step('Hand-in folders', function () {
    var n = 0, names = [];
    allAffiliations().forEach(function (a) {
      var it = DriveApp.getRootFolder().searchFolders('title = "' + (a.name || a.code) + ' — handed in" and trashed = false');
      if (it.hasNext()) { n++; names.push(a.name || a.code); }
    });
    return n + ' club' + (n === 1 ? '' : 's') + (names.length ? ' (' + names.join(', ') + ')' : '');
  });
  step('Member folders', function () {
    return allAffiliations().map(function (a) {
      var d = readDrive_(normAff(a.code)), ks = Object.keys(d.members || {});
      return (a.name || a.code) + ': ' + ks.length + ' folders';
    }).join('; ');
  });
  step('Submissions sheet links open', function () {
    var rows = readTab('submissions').filter(function (r) { return r.FileId; }).slice(-5), bad = 0;
    rows.forEach(function (r) { try { DriveApp.getFileById(String(r.FileId)).getName(); } catch (e) { bad++; } });
    if (bad) throw new Error(bad + ' of the last ' + rows.length + ' hand-in files cannot be opened');
    return rows.length + ' most recent hand-in files open';
  });
  if (tmp) { try { tmp.setTrashed(true); out.push('      (test folder moved to the bin)'); } catch (e) {} }
  var msg = out.join('\n') + '\nChecked in ' + Math.round((new Date().getTime() - t0) / 100) / 10 + ' s.';
  Logger.log(msg);
  return msg;
}

/* ================= ONE-TIME AUTHORISATION =================
   Apps Script grants scopes when a person runs the code, not when it is
   deployed. Calendar and Drive were added after this project was last
   authorised, so the web app could compile, deploy and run and still be
   refused the moment it touched either one — which is exactly what
   "The script does not have permission to perform that action" means.

   Run this once from the editor and approve the prompt. It touches Calendar
   and Drive in the most harmless way each allows: it counts things. Nothing is
   created, changed or deleted. After it succeeds, the sync and the homework
   uploads work for everyone, because the web app runs as the account that
   approved it. */
function authorizeScopes() {
  var out = [];

  try {
    var cals = CalendarApp.getAllOwnedCalendars();
    out.push('Calendar: OK (' + cals.length + ' calendars visible)');
  } catch (e) {
    out.push('Calendar: FAILED — ' + e.message);
  }

  try {
    var it = DriveApp.getRootFolder().getFolders();
    var n = 0;
    while (it.hasNext() && n < 5) { it.next(); n++; }
    out.push('Drive: OK');
  } catch (e) {
    out.push('Drive: FAILED — ' + e.message);
  }

  try {
    out.push('Sheet: OK (' + book().getName() + ')');
  } catch (e) {
    out.push('Sheet: FAILED — ' + e.message);
  }

  /* Hand-in alerts send from this account. Reading the quota is enough for
     Google to ask for the send-mail permission; nothing is sent. */
  try {
    out.push('Mail: OK (' + MailApp.getRemainingDailyQuota() + ' emails left today)');
  } catch (e) {
    out.push('Mail: FAILED — ' + e.message);
  }

  var msg = out.join('\n');
  Logger.log(msg);
  return msg;
}

/* Lists the chapter calendars this account owns, so duplicates left behind by
   the runs that timed out can be found and removed by hand. Read-only. */
function listChapterCalendars() {
  var rows = [];
  CalendarApp.getAllOwnedCalendars().forEach(function (c) {
    if (c.getName().indexOf('chapter calendar') > -1) rows.push(c.getName() + '  —  ' + c.getId());
  });
  var msg = rows.length ? rows.join('\n') : 'No chapter calendars found.';
  Logger.log(msg);
  return msg;
}

/* ---------------- the dashboard (/dash): messages, SFBLC reminders, team notices ----------------
   The dashboard keeps the SFBLC schedule, coaching sessions and checklist on
   the club record (sfSchedule, sfCoaching, sfChecklist, sfInfo, sfAuto), where
   officers already save, item by item. What cannot live there does live here:
   the message log names who each message went to, and members must only ever
   read their own, so it sits under its own Config row (msgs:<club>), like team
   requests. Checklist ticks are per member and saved by members, so they get
   their own row too (sfdone:<club>) -- a member cannot write the club record.
   Who a message or a schedule item is for is a list of tags (all, yr:2,
   ev:Finance, team:<id>, org:<name>, tr:<track>, client:<name>, sfblc,
   tag:<officer tag>) plus names. Tags are resolved here, when it is sent, so a
   reminder set a week ahead still reaches whoever is on that team by then. */
var DASH_MSG_KEEP_ = 150, DASH_CELL_MAX_ = 45000;

function dashRow_(key, fallback) {
  var r = cfgRow_(key);
  try { return JSON.parse(r.val || '') || fallback; } catch (e) { return fallback; }
}
function dashWrite_(key, value) {
  var r = cfgRow_(key), j = JSON.stringify(value);
  if (r.row > 0) r.sh.getRange(r.row, 2).setValue(j); else r.sh.appendRow([key, j]);
}
/* Carpools (rideList/rideSave/rideAssign). A car is its driver's `who`.
   A trip id is letters, digits and dashes; none (or "sfblc") is SFBLC's list,
   the one the carpool Form and sheet sync with. */
function rideTrip_(p) { var t = String((p || {}).trip || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 40); return t || 'sfblc'; }
function rideKey_(aff, p) { var t = rideTrip_(p); return t === 'sfblc' ? 'rides:' + aff : 'rides:' + aff + ':' + t; }
function rideRiders_(list, car, except) {
  return list.filter(function (x) { return x.role === 'rider' && x.car === car && x.who !== except; });
}
function rideCanJoin_(list, car, who) {
  var d = list.filter(function (x) { return x.who === car && x.role === 'driver'; })[0];
  if (!d) return 'That car is no longer offered.';
  return rideRiders_(list, car, who).length >= (d.seats || 0) ? 'That car is full.' : '';
}
/* When a driver stops driving, their riders go back to waiting rather than riding a car that is gone. */
function rideFreeCar_(list, car) {
  list.forEach(function (x) { if (x.role === 'rider' && x.car === car) x.car = ''; });
}
function ridesFor_(list, me, officer) {
  if (officer) return list;
  var mine = list.filter(function (x) { return x.who === me; })[0];
  var car = mine ? (mine.role === 'driver' ? me : mine.role === 'rider' ? mine.car || '' : '') : '';
  return list.map(function (x) {
    var c = {}; for (var k in x) if (Object.prototype.hasOwnProperty.call(x, k)) c[k] = x[k];
    var same = x.who === me || (car && (x.who === car || (x.role === 'rider' && x.car === car)));
    /* A home address is as private as a phone number; its details line can name the house too. */
    if (!same) { delete c.phone; delete c.addr; if (rideFrom_(x.from) === 'addr') delete c.fromNote; }
    delete c.by;
    return c;
  });
}
/* The car for a rider who asks to be placed: a car with an open seat, one
   from their own area first, then the one with the most room. '' if none. */
function rideAutoCar_(list, who, area) {
  var a = String(area || '').toLowerCase().trim(), best = '', score = -1;
  list.forEach(function (d) {
    if (d.role !== 'driver' || d.who === who) return;
    var open = (d.seats || 0) - rideRiders_(list, d.who, who).length;
    if (open < 1) return;
    var sc = (a && String(d.area || '').toLowerCase().trim() === a ? 100 : 0) + open;
    if (sc > score) { score = sc; best = d.who; }
  });
  return best;
}
/* Writes one trip's carpools to its linked sheet's "Org carpools" tab. Runs
   after the lock is let go, so a slow sheet never holds up a sign-up. */
function rideSheetSoon_(aff, trip) {
  var t = ((clubCfg_(aff) || {}).tripSheets || {})[trip];
  if (t && t.sheetId) afterLock_(function () { try { rideSheetWrite_(aff, trip); } catch (e) {} });
}
function rideSheetWrite_(aff, trip) {
  if (typeof STAGING !== 'undefined' && STAGING) return {ok: false, error: 'Staging copy: sheets are not written.'};
  var t = ((clubCfg_(aff) || {}).tripSheets || {})[trip];
  if (!t || !t.sheetId) return {ok: false, error: 'No sheet linked.'};
  var ss;
  try { ss = SpreadsheetApp.openById(t.sheetId); } catch (e) { return {ok: false, error: 'The club account cannot open the linked sheet.'}; }
  var sh = ss.getSheetByName('Org carpools') || ss.insertSheet('Org carpools');
  var list = dashRow_(rideKey_(aff, {trip: trip}), []), names = {};
  list.forEach(function (x) { names[x.who] = x.name; });
  var role = {driver: 'Driving', rider: 'Riding', own: 'Own way'};
  var order = function (x) { return x.role === 'driver' ? x.who + '0' : x.role === 'rider' ? (x.car || '~') + '1' + x.name : '~~' + x.name; };
  var rows = list.slice().sort(function (a, b) { return order(a) < order(b) ? -1 : 1; }).map(function (x) {
    var open = x.role === 'driver' ? (x.seats || 0) - rideRiders_(list, x.who, '').length : '';
    return [x.name, role[x.role] || x.role, x.role === 'driver' ? (x.seats || 0) : '', x.role === 'driver' ? open : '',
            x.role === 'rider' ? (names[x.car] || (x.car ? x.car : 'Waiting')) : x.role === 'driver' ? x.name : '',
            x.role === 'own' ? '' : rideFrom_(x.from) === 'addr' ? x.addr || 'An address' : rideFrom_(x.from) === 'hotel' ? 'Meet there' : 'De Anza College',
            x.area || '', x.leave || '', x.role === 'own' ? '' : x.back ? 'Yes' : 'No', x.phone || '', x.note || '', x.at || ''];
  });
  var head = ['Name', 'Role', 'Seats', 'Open seats', 'Car (driver)', 'Pickup', 'Area', 'Leaves', 'Back too', 'Phone', 'Note', 'Updated'];
  sh.clearContents();
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
  if (rows.length) sh.getRange(2, 1, rows.length, head.length).setValues(rows);
  sh.setFrozenRows(1);
  return {ok: true, rows: rows.length};
}
/* Where someone starts: De Anza, an address (older entries said "other"), or the hotel. */
function rideFrom_(v) { v = String(v || ''); return v === 'other' ? 'addr' : ['deanza', 'addr', 'hotel'].indexOf(v) > -1 ? v : 'deanza'; }
/* An edit here is copied to the carpool sheet straight away, once the club has one. */
function rideSynced_(aff) {
  var rf = (clubCfg_(aff) || {}).rideForm;
  if (rf && rf.sheetId && typeof syncAfterOrg_ === 'function') syncAfterOrg_(aff, ['rides'], 'edited in the Org System');
}
/* The questions are matched by these words when the answers are read (rideFormRead_ in Sync.gs). */
var RIDE_FORM_ = {
  role: ['I can drive', 'I need a ride', 'I have my own way there'],
  from: ['De Anza College', 'At my address (fill it in below)', 'Meet at the hotel'],
  sheetHead: ['Name', 'Role', 'Seats', 'Pickup', 'Address', 'Area', 'Details', 'Leave Friday', 'Back Sunday', 'Phone', 'Note', 'Car', 'Updated']
};
function rideFormMake_(title, venue) {
  var form = FormApp.create(title);
  form.setDescription('Tell the officers how you are getting to SFBLC. Your phone number and pickup address are only shared with officers and the people in your car.');
  form.setCollectEmail(true);
  form.addTextItem().setTitle('Your full name').setRequired(true);
  form.addMultipleChoiceItem().setTitle('How are you getting there?').setChoiceValues(RIDE_FORM_.role).setRequired(true);
  form.addListItem().setTitle('Drivers: seats for riders').setChoiceValues(['1', '2', '3', '4', '5', '6', '7'])
    .setHelpText('Not counting yourself.');
  form.addMultipleChoiceItem().setTitle('Where should the carpool start or pick you up?')
    .setChoiceValues(RIDE_FORM_.from).setHelpText('The hotel is the ' + (venue || 'conference hotel') + '. Drivers start from De Anza or an address.');
  form.addTextItem().setTitle('Pickup address or cross streets').setHelpText('Only officers and your car see it.');
  form.addTextItem().setTitle('City or neighborhood').setHelpText('Shown to everyone, so riders can find a car near them.');
  form.addTimeItem().setTitle('Drivers: leaving Friday at');
  form.addMultipleChoiceItem().setTitle('Riding or driving back on Sunday too?').setChoiceValues(['Yes', 'No']);
  form.addTextItem().setTitle('Phone number').setHelpText('So your car can reach you on the day.');
  form.addParagraphTextItem().setTitle('Anything else');
  var ss = SpreadsheetApp.create(title + ' (sheet)');
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  publishForm(form);
  /* The tab the sync reads and writes. Plain text throughout, so times and
     phone numbers stay as typed instead of turning into dates and numbers. */
  var first = ss.getSheetByName('Sheet1') || ss.insertSheet('Carpools', 0);
  first.setName('Carpools');
  first.getRange(1, 1, 400, RIDE_FORM_.sheetHead.length).setNumberFormat('@');
  first.getRange(1, 1, 1, RIDE_FORM_.sheetHead.length).setValues([RIDE_FORM_.sheetHead]).setFontWeight('bold');
  first.setFrozenRows(1);
  var url = form.getPublishedUrl();
  try { url = form.shortenFormUrl(url); } catch (e) {}
  return {formId: form.getId(), formUrl: url, formEditUrl: form.getEditUrl(), sheetId: ss.getId(), sheetUrl: ss.getUrl()};
}
function readMsgs_(aff) { return dashRow_('msgs:' + aff, []); }
function writeMsgs_(aff, list) {
  list = list.slice(-DASH_MSG_KEEP_);
  while (list.length > 20 && JSON.stringify(list).length > DASH_CELL_MAX_) list.shift();
  dashWrite_('msgs:' + aff, list);
}

function dashYear_(v) { return /2/.test(String(v || '')) ? 2 : (String(v || '') ? 1 : 0); }
function dashTrack_(cfg, v) {
  var s = String(v || ''), t = ((cfg && cfg.tracks) || []).filter(function (x) { return x && (x.id === s || x.label === s); })[0];
  return t ? t.label : s;
}

/* Everyone on the club roster, with what tags are matched against. */
function dashPeople_(aff, cfg) {
  var f = flatName_, ppl = {};
  accountsFor(aff).forEach(function (u) {
    var nm = String(((u.first || '') + ' ' + (u.last || '')).trim());
    var k = f(nm);
    if (!k || ppl[k]) return;
    var pr = {};
    try { pr = JSON.parse(u.prefs || '{}') || {}; } catch (e) {}
    ppl[k] = {name: nm, email: String(u.email || '').toLowerCase(), year: dashYear_(u.year),
              track: dashTrack_(cfg, u.track), org: '', prefs: pr, teams: {}, events: [], clients: []};
  });
  readScoped('teams', aff).forEach(function (r) {
    var k = f(r.MemberName);
    if (!k) return;
    var p = ppl[k] || (ppl[k] = {name: String(r.MemberName), email: '', year: 0, track: '', org: '',
                                  prefs: {}, teams: {}, events: [], clients: []});
    p.org = String(r.Org || '');
    if (!p.year) p.year = dashYear_(r.Year);
    if (!p.track) p.track = dashTrack_(cfg, r.Track);
  });
  ((cfg && cfg.teams) || []).forEach(function (t) {
    (t && t.members || []).forEach(function (m) {
      var p = ppl[f(m)];
      if (!p) return;
      p.teams[t.id] = 1;
      if (t.kind === 'flc' && t.event) p.events.push(String(t.event));
      if (t.client) p.clients.push(String(t.client));
    });
  });
  Object.keys(ppl).forEach(function (k) {
    var p = ppl[k];
    p.going = p.events.length > 0 || (p.prefs && p.prefs.attend === true);
  });
  return ppl;
}

function dashMatch_(p, tag, cfg) {
  var f = flatName_, s = String(tag || ''), i = s.indexOf(':');
  var kind = i > 0 ? s.slice(0, i) : s, val = i > 0 ? s.slice(i + 1) : '';
  switch (kind) {
    case 'all':    return true;
    case 'sfblc':  return !!p.going;
    case 'name':   return f(p.name) === f(val);
    case 'yr':     return p.year === Number(val);
    case 'tr':     return f(p.track) === f(val);
    case 'org':    return !!p.org && f(p.org) === f(val);
    case 'team':   return !!p.teams[val];
    case 'ev':     return p.events.some(function (e) { return f(e) === f(val); });
    case 'client': return p.clients.some(function (c) { return f(c) === f(val); });
    case 'tag':    return (((cfg && cfg.memberTags) || {})[f(p.name)] || []).some(function (t) { return f(t) === f(val); });
  }
  return false;
}

/* target: {tags: [...], names: [...], all: true|false (match every tag rather than any)} */
function dashResolve_(ppl, cfg, target) {
  var t = target || {}, tags = (t.tags || []).slice(0, 20), names = {};
  (t.names || []).slice(0, 300).forEach(function (n) { names[flatName_(n)] = 1; });
  if (!tags.length && !Object.keys(names).length) tags = ['all'];
  return Object.keys(ppl).map(function (k) { return ppl[k]; }).filter(function (p) {
    if (names[flatName_(p.name)]) return true;
    if (!tags.length) return false;
    return t.every ? tags.every(function (g) { return dashMatch_(p, g, cfg); })
                   : tags.some(function (g) { return dashMatch_(p, g, cfg); });
  });
}

/* Push to every device of the people named, and email them if asked. */
function dashDeliver_(aff, msg, people) {
  var f = flatName_, want = {}, wantMail = {};
  people.forEach(function (p) { want[f(p.name)] = 1; if (p.email) wantMail[p.email] = 1; });
  var res = {to: people.map(function (p) { return f(p.name); }), pushed: 0, mailed: 0, notes: []};
  if (pushConfig_().secret) {
    var devs = pushRows_(aff).filter(function (r) { return want[f(r.name)] || wantMail[r.email]; });
    var sent = pushSend_(devs.map(function (r) {
      return {sub: r.sub, title: msg.title, body: msg.body, url: msg.url || '/dash#inbox', tag: 'm:' + msg.id};
    }));
    if (sent.ok) res.pushed = sent.sent; else res.notes.push(sent.error);
    var reached = {};
    devs.forEach(function (r) { reached[f(r.name)] = 1; });
    res.reach = Object.keys(reached).length;
  } else res.notes.push('Phone notifications are not set up on the backend.');
  if (msg.email) {
    var list = Object.keys(wantMail).filter(function (x) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x); });
    if (list.length && !STAGING && MailApp.getRemainingDailyQuota() >= list.length) {
      var me = '';
      try { me = Session.getEffectiveUser().getEmail(); } catch (e) {}
      for (var i = 0; i < list.length; i += 45) {
        MailApp.sendEmail({to: me || list[i], bcc: list.slice(i, i + 45).join(','), subject: msg.title,
                           /* Says who sent it and why, and how to stop: a club email with no way out reads as spam. */
                           body: msg.body + '\n\nOpen the dashboard: ' + SITE_URL_ + (msg.url || '/dash#inbox') +
                                 '\n\n--\nSent by the officers of ' + ((findAff(aff) || {}).name || 'your club') +
                                 ' through the Org System, because you are a member. To stop these emails, reply and ask an officer.',
                           name: (findAff(aff) || {}).name || 'Org System'});
      }
      res.mailed = list.length;
    } else if (list.length) res.notes.push('Not emailed: ' + list.length + ' addresses but only ' +
                                          MailApp.getRemainingDailyQuota() + ' emails left today.');
  }
  return res;
}

/* Logs a message as sent and delivers it. Used by msgSend and the automations. */
function dashSendNow_(aff, cfg, msg, ppl) {
  var people = dashResolve_(ppl || dashPeople_(aff, cfg), cfg, msg.target);
  var res = dashDeliver_(aff, msg, people);
  msg.status = 'sent'; msg.sentAt = new Date().toISOString();
  msg.to = res.to; msg.pushed = res.pushed; msg.mailed = res.mailed; msg.reach = res.reach || 0;
  msg.notes = res.notes;
  return msg;
}

function dashClean_(v, n) { return String(v == null ? '' : v).replace(/[<>]/g, '').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '').slice(0, n); }
function dashTarget_(t) {
  t = t || {};
  return {tags: (t.tags || []).slice(0, 20).map(function (x) { return dashClean_(x, 80); }),
          names: (t.names || []).slice(0, 300).map(function (x) { return dashClean_(x, 60); }),
          every: !!t.every};
}

function dashMsgSend_(aff, payload, email) {
  var p = payload || {}, cfg = clubCfg_(aff) || {};
  var msg = {id: 'm' + new Date().getTime().toString(36) + Math.floor(Math.random() * 1e4).toString(36),
             title: dashClean_(p.title, 80), body: dashClean_(p.body, 600),
             url: /^\/[A-Za-z0-9\/#?=&._-]*$/.test(String(p.url || '')) ? String(p.url) : '/dash#inbox',
             target: dashTarget_(p.target), email: !!p.email, by: email, created: new Date().toISOString()};
  if (!msg.title) return {ok: false, error: 'A message needs a title.'};
  var at = p.at ? new Date(p.at) : null;
  if (at && !isNaN(at.getTime()) && at.getTime() > new Date().getTime() + 60000) {
    msg.at = at.toISOString(); msg.status = 'scheduled';
    var list = readMsgs_(aff); list.push(msg); writeMsgs_(aff, list);
    return {ok: true, msg: msg};
  }
  /* Sent once the lock is let go: pushing and mailing take seconds. */
  msg.status = 'sending';
  var list0 = readMsgs_(aff); list0.push(msg); writeMsgs_(aff, list0);
  afterLock_(function () {
    var done = dashSendNow_(aff, cfg, msg);
    withLock_(function () {
      var l = readMsgs_(aff);
      l.forEach(function (m, i) { if (m.id === done.id) l[i] = done; });
      writeMsgs_(aff, l);
      return {ok: true};
    });
  });
  return {ok: true, msg: msg};
}

function dashReach_(aff) {
  var out = {};
  try { pushRows_(aff).forEach(function (r) { out[flatName_(r.name)] = 1; }); } catch (e) {}
  return out;
}

/* Run by keepWarm. Everything here is switched on per club in sfAuto. Each
   reminder and notice is sent once: what went out is remembered by key in the
   script properties. Team notices compare the SFBLC teams with the last run's;
   the first run only takes note, so turning this on announces nothing old. */
function dashAuto_() {
  var props = PropertiesService.getScriptProperties(), tz = Session.getScriptTimeZone(), now = new Date();
  var f = flatName_, report = [];
  var cfgs = {};
  readTab('config').forEach(function (r) {
    var k = String(r.Key);
    if (k.indexOf('club:') === 0) { try { cfgs[normAff(k.slice(5))] = JSON.parse(r.Value) || {}; } catch (e) {} }
  });
  allAffiliations().forEach(function (a) {
    var cfg = cfgs[a.code];
    if (!cfg) return;
    var auto = cfg.sfAuto || {}, out = [], ppl = null;
    var people = function () { return ppl || (ppl = dashPeople_(a.code, cfg)); };
    var sentKey = 'DASH_SENT_' + a.code, sent = [];
    try { sent = JSON.parse(props.getProperty(sentKey) || '[]') || []; } catch (e) {}
    var once = function (k) { if (sent.indexOf(k) > -1) return false; sent.push(k); return true; };

    /* Scheduled messages whose time has come. */
    var mine = {}, changed = false;
    readMsgs_(a.code).forEach(function (m) {
      if (m.status === 'scheduled' && m.at && new Date(m.at).getTime() <= now.getTime()) {
        mine[m.id] = dashSendNow_(a.code, cfg, m, people()); changed = true;
      }
    });

    var when = function (it) {
      if (!it || !it.date) return null;
      try { return Utilities.parseDate(it.date + ' ' + (it.start || '09:00'), tz, 'yyyy-MM-dd HH:mm'); } catch (e) { return null; }
    };
    var fmt = function (d) { return Utilities.formatDate(d, tz, 'EEE h:mm a'); };
    if (auto.on) {
      var items = (cfg.sfSchedule || []).map(function (x) { return {it: x, kind: 'Schedule'}; })
        .concat((cfg.sfCoaching || []).map(function (x) { return {it: x, kind: 'Coaching'}; }));
      items.forEach(function (o) {
        var it = o.it, d = when(it);
        /* An item with no start time yet (a tentative day) is not reminded about. */
        if (!d || !it.start || it.remind === false || !it.id) return;
        var left = d.getTime() - now.getTime(), where = it.where ? ' · ' + it.where : '';
        var title = o.kind === 'Coaching' ? 'Coaching: ' + (it.topic || it.title || 'session') : (it.title || 'SFBLC');
        if (auto.dayBefore !== false && left > 75 * 60000 && left <= 24 * 3600000 && once('d:' + it.id + ':' + it.date + it.start))
          out.push({title: 'Tomorrow · ' + title, body: fmt(d) + where + (it.coach ? ' · with ' + it.coach : ''), target: it['for']});
        if (auto.hourBefore !== false && left > 0 && left <= 75 * 60000 && once('h:' + it.id + ':' + it.date + it.start))
          out.push({title: 'Starting soon · ' + title, body: fmt(d) + where, target: it['for']});
      });
      /* Checklist items, the evening before they are due, to whoever has not ticked them. */
      var evening = Number(Utilities.formatDate(now, tz, 'H')) >= 18;
      var tomorrow = Utilities.formatDate(new Date(now.getTime() + 24 * 3600000), tz, 'yyyy-MM-dd');
      var done = dashRow_('sfdone:' + a.code, {});
      (cfg.sfChecklist || []).forEach(function (c) {
        if (!c || !c.id || c.due !== tomorrow || !evening || auto.checklist === false) return;
        if (!once('c:' + c.id + ':' + c.due)) return;
        var ticked = {};
        (done[c.id] || []).forEach(function (n) { ticked[n] = 1; });
        var names = dashResolve_(people(), cfg, c['for']).filter(function (p) { return !ticked[f(p.name)]; })
          .map(function (p) { return p.name; });
        if (names.length) out.push({title: 'Due tomorrow · ' + c.label, body: (c.detail || 'Tick it off on the dashboard once it is done.'),
                                    target: {names: names}});
      });
    }

    /* SFBLC team notices. */
    var teamKey = 'DASH_TEAMS_' + a.code, before = props.getProperty(teamKey), snap = {};
    (cfg.teams || []).forEach(function (t) {
      if (t && t.kind === 'flc' && t.id) snap[t.id] = (t.members || []).map(f).filter(Boolean);
    });
    if (before !== null && auto.on && auto.teams !== false) {
      var prev = {};
      try { prev = JSON.parse(before) || {}; } catch (e) {}
      (cfg.teams || []).forEach(function (t) {
        if (!t || t.kind !== 'flc' || !t.id) return;
        var was = {};
        (prev[t.id] || []).forEach(function (n) { was[n] = 1; });
        var added = (t.members || []).filter(function (m) { return m && !was[f(m)]; });
        if (!added.length) return;
        var mates = (t.members || []).filter(Boolean);
        out.push({title: 'Your SFBLC team: ' + (t.event || '') + (t.name ? ' · ' + t.name : ''),
                  body: 'Team: ' + mates.join(', ') + '. Your schedule and coaching sessions are on the dashboard.',
                  target: {names: added}, url: '/dash#teams'});
      });
    }
    props.setProperty(teamKey, JSON.stringify(snap));

    out.forEach(function (o) {
      var sm = (dashSendNow_(a.code, cfg, {id: 'a' + now.getTime().toString(36) + Math.floor(Math.random() * 1e5).toString(36),
        title: dashClean_(o.title, 80), body: dashClean_(o.body, 600), url: o.url || '/dash#sfblc',
        target: dashTarget_(o.target), auto: true, by: 'automation', created: now.toISOString()}, people()));
      mine[sm.id] = sm; changed = true;
    });
    /* Read again under the lock, so whatever an officer sent meanwhile is kept. */
    if (changed) withLock_(function () {
      var cur = readMsgs_(a.code), seen = {};
      cur.forEach(function (m, i) { if (mine[m.id]) { cur[i] = mine[m.id]; seen[m.id] = 1; } });
      Object.keys(mine).forEach(function (k) { if (!seen[k]) cur.push(mine[k]); });
      writeMsgs_(a.code, cur);
      return {ok: true};
    });
    props.setProperty(sentKey, JSON.stringify(sent.slice(-400)));
    if (out.length) report.push(a.name + ': ' + out.length + ' automated message(s)');
  });
  if (report.length) Logger.log(report.join('\n'));
  return report.join('\n');
}

/* The sheets each club's officers may read through linkedRead. The script runs
   as the master account, which can open every club's files (every response
   sheet holds all of a club's answers), so an officer can only name a sheet
   listed here for their own club. Add a sheet here and redeploy to link it;
   the ids match dash-app/sources.js. */
var LINKED_SHEETS_ = {
  'deanza-pbl': [
    '1oKlEes6653hEO8pJj2sExZzAI1daXZLVRCMaDWQtVJY',  // SFBLC 2026 Master Sheet
    '19xazg1JCkQl-JJADMmgZqKfx0l35u1uNPct33MPcq8E',  // PBL Verify Records (Discord bot)
    '11epr7XrJQbhJwWWnVH9pUsHlMZAx3XoUzjmYjVr5p3A',  // Fall 26' Attendance
    '1NTWldqi2UpApSSo7jbZ8wNMBlQ45oU_zPNiEYsnyMgY',  // De Anza PBL sign-up (responses)
    '1pOsiOmbX9yYzhFoMyLbLZD1p05cMoL3jqvvtWu4fNiA',  // Fall 26 Track Interest Form
    '1aejSol5F1hHqUY0WlfK9UrNcaIh_Vp0TSaMwC5KYsB8',  // Fall 26' IM Re-enrollment
    '1GAULwXMwynTCfAaFv1G5tJo5zdoEqDPTfzRRMg5UTSQ'   // Winter IM master sheet
  ]
};

/* The sheets a club may read: the fixed list above, plus this year's copies
   officers paste under Club settings → Year (cfg.yearSheets). */
var YEAR_SLOTS_ = ['attendance', 'master', 'signup', 'track', 'reenroll'];
function yearSheets_(cfg) {
  var own = (cfg && cfg.yearSheets) || {}, out = {};
  YEAR_SLOTS_.forEach(function (k) { var v = String(own[k] || ''); if (/^[A-Za-z0-9_-]{20,80}$/.test(v)) out[k] = v; });
  return out;
}
function linkedIds_(aff) {
  var list = (LINKED_SHEETS_[aff] || []).slice(), own = yearSheets_(clubCfg_(aff));
  Object.keys(own).forEach(function (k) { if (list.indexOf(own[k]) < 0) list.push(own[k]); });
  return list;
}

/* payload: {sheetId, tabs: ['Teams'] | ['*'] (every tab) | ['#first'], cols: ['Person', 'Major', '#1' (a column by position)]}
   The header row is the first of the top six rows that names any wanted column. */
/* Opening a spreadsheet is the slow part (a second or more each), and an
   officer's page reads about nine of them on every load. The answer is kept
   in the script cache under the file's last-edited time, so it is reused
   only until someone changes that sheet. */
function linkedRead_(payload, aff) {
  var p = payload || {}, id = String(p.sheetId || '');
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(id)) return {ok: false, error: 'That is not a Google Sheets id.'};
  if (linkedIds_(aff).indexOf(id) < 0)
    return {ok: false, error: 'That sheet is not linked to this club. Add it under Club settings → Year → This year’s sheets.'};
  var key = null, cache = null;
  try {
    var edited = DriveApp.getFileById(id).getLastUpdated().getTime();
    key = 'lr:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,
      [id, edited, JSON.stringify(p.tabs || []), JSON.stringify(p.cols || [])].join('|')));
    cache = CacheService.getScriptCache();
    var hit = cache.get(key);
    if (hit) return JSON.parse(hit);
  } catch (e) { key = null; }
  var res = linkedReadFresh_(p, id);
  if (key && res.ok) {
    var j = JSON.stringify(res);
    /* The cache holds up to 100 KB a key; a bigger sheet is simply read each time. */
    if (j.length < 95000) try { cache.put(key, j, 21600); } catch (e) {}
  }
  return res;
}
function linkedReadFresh_(p, id) {
  var want = (p.cols || []).slice(0, 20).map(function (c) { return String(c).toLowerCase().trim(); }).filter(String);
  if (!want.length) return {ok: false, error: 'Name the columns to read.'};
  var ss;
  try { ss = SpreadsheetApp.openById(id); } catch (e) { return {ok: false, error: 'The club account cannot open that sheet. Share it with the club account.'}; }
  var all = ss.getSheets(), tabs = p.tabs || ['#first'];
  var pick = tabs[0] === '*' ? all : tabs[0] === '#first' ? all.slice(0, 1)
    : all.filter(function (sh) { return tabs.indexOf(sh.getName()) > -1; });
  var out = pick.slice(0, 30).map(function (sh) {
    var nr = Math.min(sh.getLastRow(), 700), nc = Math.min(sh.getLastColumn(), 30);
    if (nr < 1 || nc < 1) return {name: sh.getName(), headers: [], rows: []};
    var v = sh.getRange(1, 1, nr, nc).getDisplayValues(), hr = -1, cols = [];
    for (var r = 0; r < Math.min(6, v.length) && hr < 0; r++) {
      var hit = [];
      v[r].forEach(function (h, c) {
        var hl = String(h).toLowerCase().trim();
        want.forEach(function (w) {
          if ((w.charAt(0) === '#' && +w.slice(1) === c) || (w.charAt(0) !== '#' && hl && hl.indexOf(w) > -1)) if (hit.indexOf(c) < 0) hit.push(c);
        });
      });
      if (hit.some(function (c) { return String(v[r][c]).trim(); })) { hr = r; cols = hit.sort(function (a, b) { return a - b; }); }
    }
    if (hr < 0) return {name: sh.getName(), headers: [], rows: []};
    return {name: sh.getName(), idx: cols, headers: cols.map(function (c) { return String(v[hr][c]).trim() || ('#' + c); }),
            rows: v.slice(hr + 1).map(function (row) { return cols.map(function (c) { return String(row[c]).slice(0, 120); }); })
              .filter(function (row) { return row.some(function (x) { return String(x).trim(); }); })};
  });
  return {ok: true, title: ss.getName(), tabs: out};
}


/* ---- Forms page ----
   A Google Form is read through FormApp, which needs the club account to be
   able to edit it; a link to anyone else's form is kept as a plain link. */
function formIdOf_(url) {
  var m = String(url || '').match(/\/forms\/d\/(?!e\/)([\w-]{20,})/);
  return m ? m[1] : '';
}
function formInfo_(url) {
  url = String(url || '').trim();
  if (!/^https:\/\/(docs\.google\.com\/forms|forms\.gle)\//.test(url)) return {ok: false, error: 'Paste a Google Forms link.'};
  var form = null, fid = formIdOf_(url);
  try { form = fid ? FormApp.openById(fid) : FormApp.openByUrl(url); } catch (e) { form = null; }
  if (!form) return {ok: true, readable: false, url: url, formId: ''};
  return {ok: true, readable: true, formId: form.getId(), title: form.getTitle(), url: form.getPublishedUrl(),
          canEdit: form.canEditResponse(), collectsEmail: form.collectsEmail(), responses: form.getResponses().length,
          open: form.isAcceptingResponses()};
}
/* Forms the club already uses: the sign-up form and the forms behind its linked sheets. */
function formSuggest_(aff) {
  var cfg = clubCfg_(aff) || {}, have = {}, out = [], seen = {};
  (cfg.forms || []).forEach(function (f) { if (f && f.formId) have[f.formId] = 1; });
  var add = function (form, from) {
    if (!form) return;
    var id = form.getId();
    if (have[id] || seen[id]) return;
    seen[id] = 1;
    out.push({formId: id, title: form.getTitle(), url: form.getPublishedUrl(), from: from, responses: form.getResponses().length});
  };
  if (cfg.formId) { try { add(FormApp.openById(cfg.formId), 'The sign-up form'); } catch (e) {} }
  linkedIds_(aff).forEach(function (sid) {
    try {
      var ss = SpreadsheetApp.openById(sid), fu = ss.getFormUrl();
      if (fu) add(FormApp.openByUrl(fu), ss.getName());
    } catch (e) {}
  });
  return {ok: true, forms: out};
}
function formOf_(aff, id) {
  return ((clubCfg_(aff) || {}).forms || []).filter(function (f) { return f && f.id === String(id || '') && f.formId; })[0] || null;
}
/* Every response keyed by who sent it ('e:' email, 'n:' flattened name), the
   latest one per key, kept a few minutes: a member opening the page and an
   officer checking who answered read the same copy. */
var FORM_TTL_ = 300;
function formIndex_(formId, fresh) {
  var cache = null, key = 'formidx:' + formId;
  try { cache = CacheService.getScriptCache(); } catch (e) {}
  if (cache && !fresh) {
    var c = cache.get(key);
    if (c) { try { return JSON.parse(c); } catch (e) {} }
  }
  var form;
  try { form = FormApp.openById(formId); } catch (e) { return null; }
  var collects = false;
  try { collects = form.collectsEmail(); } catch (e) {}
  var byKey = {}, list = form.getResponses();
  list.forEach(function (r) {
    var keys = formKeys_(r, collects), at = r.getTimestamp().toISOString();
    if (!keys.length) return;
    var row = {at: at, edit: '', answers: formAnswers_(r)};
    try { row.edit = r.getEditResponseUrl() || ''; } catch (e) {}
    keys.forEach(function (k) { if (!byKey[k] || byKey[k].at < at) byKey[k] = row; });
  });
  var out = {byKey: byKey, total: list.length, canEdit: form.canEditResponse()};
  if (cache) { try { cache.put(key, JSON.stringify(out), FORM_TTL_); } catch (e) {} }   // over 100 KB just is not cached
  return out;
}
/* Who a response is from: the email the form collected, or the email and name questions people fill in. */
function formKeys_(r, collects) {
  var keys = [], first = '', last = '';
  if (collects) { try { var em = String(r.getRespondentEmail() || '').toLowerCase().trim(); if (em) keys.push('e:' + em); } catch (e) {} }
  r.getItemResponses().forEach(function (ir) {
    var t = String(ir.getItem().getTitle() || '').toLowerCase(), a = ir.getResponse();
    if (typeof a !== 'string') return;
    a = a.trim();
    if (/e-?mail/.test(t) && a.indexOf('@') > 0) keys.push('e:' + a.toLowerCase());
    else if (/first\s*name/.test(t)) first = a;
    else if (/last\s*name|surname/.test(t)) last = a;
    else if (/\bname\b/.test(t) && !/org|team|club|company|school|preferred|nick|parent|guardian/.test(t)) keys.push('n:' + flatName_(a));
  });
  if (first) {
    keys.push('n:' + flatName_(first + ' ' + last));
    if (/\s/.test(first)) keys.push('n:' + flatName_(first));   // "Jane Doe" typed into First name
  }
  return keys.filter(function (k) { return k.length > 2; });
}
function formAnswers_(r) {
  return r.getItemResponses().map(function (ir) {
    var it = ir.getItem(), a = ir.getResponse(), txt;
    if (it.getType() === FormApp.ItemType.FILE_UPLOAD) txt = 'File uploaded';
    else if (Array.isArray(a)) txt = a.map(function (x) { return Array.isArray(x) ? x.join(', ') : String(x); }).join('; ');
    else txt = String(a == null ? '' : a);
    return {q: String(it.getTitle() || '').slice(0, 200), a: txt.slice(0, 2000)};
  });
}


/* ---- EBOD training (dash-app/training.js) ----
   Officers keep training videos and docs in one Drive folder (cfg.trainFolder,
   never sent to members). Its subfolders are the modules and its files the
   lessons, in the order of a number at the front of each name ("01 Welcome").
   Walking a folder costs a Drive call per folder, so the tree is cached the way
   linkedRead_ caches a sheet: under the root folder's last-edited time. Drive
   does not always touch that time when a file deep inside changes, so the copy
   also expires after TRAIN_TTL_, and Refresh reads the folder again. */
var TRAIN_TTL_ = 1800, TRAIN_MAX_ = 80;
function trainFolderId_(v) {
  var s = String(v || '').trim(), m = s.match(/\/folders\/([A-Za-z0-9_-]{20,80})/) || s.match(/[?&]id=([A-Za-z0-9_-]{20,80})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{20,80}$/.test(s) ? s : '';
}
/* "01 Welcome.mp4" -> {n: 1, title: 'Welcome'}; "1.2 - Budgets" -> {n: 1.2, ...}; no number -> n null. */
function trainName_(name, google) {
  var raw = String(name || '').trim(), base = google ? raw : raw.replace(/\.(mp4|mov|m4v|webm|avi|mkv|pdf|docx?|pptx?|xlsx?|key|txt|png|jpe?g|gif)$/i, '');
  var m = base.match(/^(\d{1,3}(?:\.\d{1,3})?)(?:\s*[-–—_.):]\s*|\s+)(\S.*)$/);
  return m ? {n: parseFloat(m[1]), title: m[2].trim()} : {n: null, title: base};
}
function trainSort_(list) {
  return list.sort(function (a, b) {
    if (a.n != null && b.n != null && a.n !== b.n) return a.n - b.n;
    if ((a.n == null) !== (b.n == null)) return a.n == null ? 1 : -1;
    return String(a.title).toLowerCase() < String(b.title).toLowerCase() ? -1 : String(a.title).toLowerCase() > String(b.title).toLowerCase() ? 1 : 0;
  });
}
var TRAIN_KINDS_ = {'application/vnd.google-apps.document': 'doc', 'application/vnd.google-apps.presentation': 'slides',
                    'application/vnd.google-apps.spreadsheet': 'sheet', 'application/vnd.google-apps.form': 'form',
                    'application/pdf': 'pdf'};
function trainLesson_(f, group) {
  try { if (f.isTrashed && f.isTrashed()) return null; } catch (e) {}
  var mime = String(f.getMimeType() || ''), fid = f.getId();
  /* A shortcut opens what it points at. */
  if (mime === 'application/vnd.google-apps.shortcut') {
    try { var tid = f.getTargetId(); var tm = f.getTargetMimeType ? String(f.getTargetMimeType() || '') : ''; if (tid) { fid = tid; mime = tm; } } catch (e) { return null; }
  }
  var kind = /^video\//.test(mime) ? 'video' : /^image\//.test(mime) ? 'image' : TRAIN_KINDS_[mime] || 'file';
  var nm = trainName_(f.getName(), /^application\/vnd\.google-apps\./.test(mime));
  var url = kind === 'doc' ? 'https://docs.google.com/document/d/' + fid + '/edit'
    : kind === 'slides' ? 'https://docs.google.com/presentation/d/' + fid + '/edit'
    : kind === 'sheet' ? 'https://docs.google.com/spreadsheets/d/' + fid + '/edit'
    : kind === 'form' ? 'https://docs.google.com/forms/d/' + fid + '/viewform'
    : 'https://drive.google.com/file/d/' + fid + '/view';
  var upd = '';
  try { upd = f.getLastUpdated().toISOString(); } catch (e) {}
  return {id: fid, n: nm.n, title: nm.title.slice(0, 140), group: group || '', kind: kind, url: url,
          embed: kind === 'video' || kind === 'pdf' || kind === 'image' ? 'https://drive.google.com/file/d/' + fid + '/preview' : '',
          updated: upd};
}
/* Every file in a folder and, one level down, in its subfolders (named as a group). */
function trainFiles_(folder, group, depth, into) {
  var files = [], it = folder.getFiles();
  while (it.hasNext() && into.length + files.length < TRAIN_MAX_) { var l = trainLesson_(it.next(), group); if (l) files.push(l); }
  trainSort_(files).forEach(function (l) { into.push(l); });
  if (depth > 0) {
    var subs = [], fi = folder.getFolders();
    while (fi.hasNext() && subs.length < 20) { var sf = fi.next(), sn = trainName_(sf.getName(), true); subs.push({f: sf, n: sn.n, title: sn.title}); }
    trainSort_(subs).forEach(function (s) { if (into.length < TRAIN_MAX_) trainFiles_(s.f, (group ? group + ' · ' : '') + s.title, depth - 1, into); });
  }
  return into;
}
function trainTree_(root) {
  var mods = [], fi = root.getFolders();
  while (fi.hasNext() && mods.length < 30) {
    var f = fi.next(), nm = trainName_(f.getName(), true);
    mods.push({id: f.getId(), n: nm.n, title: nm.title.slice(0, 120), lessons: trainFiles_(f, '', 1, [])});
  }
  return {title: String(root.getName() || ''), url: root.getUrl ? root.getUrl() : 'https://drive.google.com/drive/folders/' + root.getId(),
          loose: trainFiles_(root, '', 0, []), modules: trainSort_(mods).filter(function (m) { return m.lessons.length; })};
}
function trainList_(aff, email, fresh) {
  var seen = dashRow_('trainseen:' + aff, {}), fid = trainFolderId_((clubCfg_(aff) || {}).trainFolder);
  if (!fid) return {ok: true, configured: false, seen: seen};
  var root;
  try { root = DriveApp.getFolderById(fid); root.getName(); }
  catch (e) { return {ok: false, configured: true, seen: seen, error: 'The club account cannot open that folder. Share it with the club account (Viewer is enough), or check the link.'}; }
  var key = null, cache = null;
  try {
    key = 'train:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, fid + '|' + root.getLastUpdated().getTime()));
    cache = CacheService.getScriptCache();
    var hit = fresh ? null : cache.get(key);
    if (hit) { var o = JSON.parse(hit); o.seen = seen; o.cached = true; return o; }
  } catch (e) { key = null; }
  var res = trainTree_(root);
  res.ok = true; res.configured = true; res.folderId = fid; res.readAt = new Date().toISOString();
  if (key) { var j = JSON.stringify(res); if (j.length < 95000) try { cache.put(key, j, TRAIN_TTL_); } catch (e) {} }
  res.seen = seen;
  return res;
}
/* payload {id: a lesson's file id, done}. Kept per officer, by email. */
function trainMark_(aff, email, name, p) {
  var fid = String(p.id || '');
  if (!/^[A-Za-z0-9_-]{10,80}$/.test(fid)) return {ok: false, error: 'No lesson was named.'};
  var who = String(email || '').toLowerCase().trim();
  if (!who) return {ok: false, error: 'Sign in again.'};
  var all = dashRow_('trainseen:' + aff, {}), mine = all[who] || {name: '', ids: {}};
  mine.name = dashClean_(name, 80);
  if (p.done) mine.ids[fid] = new Date().toISOString(); else delete mine.ids[fid];
  var ids = Object.keys(mine.ids);
  if (ids.length > 400) ids.sort(function (a, b) { return mine.ids[a] < mine.ids[b] ? -1 : 1; }).slice(0, ids.length - 400).forEach(function (k) { delete mine.ids[k]; });
  all[who] = mine;
  dashWrite_('trainseen:' + aff, all);
  return {ok: true, id: fid, done: !!p.done, at: mine.ids[fid] || ''};
}

/* ---- QR check-in (dash-app/checkin.js) ----
   An officer opens check-in for a meeting; the screen shows a QR code whose
   token changes every CI_WIN_ ms. A token is the session, its 30-second window
   and an HMAC of both under the server's secret, so the page can show tokens
   but never make one, and a screenshot sent to someone at home stops working
   within CI_GRACE_ windows. The member's browser adds where it is; a check-in
   from outside the meeting's radius, or with no location, is kept and flagged
   for an officer rather than refused. */
var CI_WIN_ = 30000, CI_GRACE_ = 3, CI_AHEAD_ = 20, CI_HOURS_ = 4;
function ciMac_(aff, sid, win) {
  return b64url(Utilities.computeHmacSha256Signature('ci|' + aff + '|' + sid + '|' + win, sessionSecret())).slice(0, 16);
}
function ciToken_(aff, sid, win) { return sid + '.' + win.toString(36) + '.' + ciMac_(aff, sid, win); }
function ciTokenList_(aff, sid, now) {
  var w0 = Math.floor(now / CI_WIN_), out = [];
  for (var i = 0; i < CI_AHEAD_; i++) out.push({w: w0 + i, t: ciToken_(aff, sid, w0 + i)});
  return out;
}
function ciSessions_(aff) { return dashRow_('ci:' + aff, []); }
function ciLogKey_(aff, sid) { return 'cilog:' + aff + ':' + sid; }
function ciOpen_(s, now) { return !!s && !s.endedAt && now < Number(s.until || 0); }
/* Metres between two points (haversine). */
function ciDist_(a, b) {
  var R = 6371000, rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}
function ciPlace_(p) {
  p = p || {};
  var lat = Number(p.lat), lng = Number(p.lng), r = Math.round(Number(p.r) || 75);
  if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
  return {name: dashClean_(p.name, 60).trim() || 'Meeting place', lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6,
          r: Math.max(25, Math.min(2000, r))};
}
function ciPublic_(s, now) {
  return {id: s.id, event: s.event, start: s.start, late: s.late, place: s.place, by: s.by, at: s.at, until: s.until,
          endedAt: s.endedAt || '', open: ciOpen_(s, now)};
}
/* payload {event, start (ms), late (minutes), place {name, lat, lng, r}} */
function ciStart_(aff, email, name, p) {
  var ev = dashClean_(p.event, 80).trim(), now = new Date().getTime(), place = ciPlace_(p.place);
  if (!ev) return {ok: false, error: 'Name the meeting first.'};
  if (!place) return {ok: false, error: 'Choose where the meeting is.'};
  var start = Number(p.start), late = Math.round(Number(p.late));
  if (!isFinite(start) || Math.abs(start - now) > 24 * 3600000) start = now;
  if (!isFinite(late) || late < 0) late = 10;
  late = Math.min(late, 180);
  var list = ciSessions_(aff);
  /* One open check-in per meeting: opening it again replaces the old one. */
  list.forEach(function (s) { if (s.event === ev && ciOpen_(s, now)) s.endedAt = now; });
  var s = {id: (now.toString(36) + Math.floor(Math.random() * 1296).toString(36)).slice(-9), event: ev, start: start, late: late, place: place,
           by: dashClean_(name, 80), at: now, until: Math.max(start, now) + CI_HOURS_ * 3600000, endedAt: 0};
  list.push(s);
  dashWrite_('ci:' + aff, list.slice(-30));
  return {ok: true, session: ciPublic_(s, now), tokens: ciTokenList_(aff, s.id, now), now: now, win: CI_WIN_};
}
function ciFind_(aff, sid) { return ciSessions_(aff).filter(function (s) { return s.id === String(sid || ''); })[0] || null; }
function ciTokensFor_(aff, p) {
  var s = ciFind_(aff, p.id), now = new Date().getTime();
  if (!s) return {ok: false, error: 'That check-in was not found.'};
  if (!ciOpen_(s, now)) return {ok: false, error: 'Check-in for ' + s.event + ' has closed.', closed: true};
  return {ok: true, tokens: ciTokenList_(aff, s.id, now), now: now, win: CI_WIN_};
}
/* The recent sessions, and who checked in to one (the open one, or the newest). */
function ciList_(aff, p) {
  var now = new Date().getTime(), list = ciSessions_(aff).slice().reverse();
  var pick = p.id ? list.filter(function (s) { return s.id === String(p.id); })[0] : (list.filter(function (s) { return ciOpen_(s, now); })[0] || list[0]);
  return {ok: true, now: now, sessions: list.slice(0, 12).map(function (s) { return ciPublic_(s, now); }),
          id: pick ? pick.id : '', log: pick ? dashRow_(ciLogKey_(aff, pick.id), []) : []};
}
function ciEnd_(aff, p) {
  var list = ciSessions_(aff), now = new Date().getTime(), hit = null;
  list.forEach(function (s) { if (s.id === String(p.id || '') && !s.endedAt) { s.endedAt = now; hit = s; } });
  if (!hit) return {ok: false, error: 'That check-in is already closed.'};
  dashWrite_('ci:' + aff, list);
  var synced = meetTab_(hit.event) ? !!syncAfterOrg_(aff, ['attendance'], 'QR check-in closed') : false;
  return {ok: true, session: ciPublic_(hit, now), synced: synced};
}
/* The member's row for this meeting on the Attendance tab: added, or a marked
   absence turned into this check-in. A row that already says they came stays
   as it is (an officer may have marked them, or excused them being late). */
function ciAttend_(aff, ev, name, code) {
  var sh = tab('attendance'), v = sh.getDataRange().getValues(), h = v[0], c = {};
  h.forEach(function (x, i) { c[x] = i; });
  var k = flatName_(name), text = ATT_TEXT_[code];
  for (var i = 1; i < v.length; i++) {
    if (String(v[i][c.Affiliation] || DEFAULT_AFF).toLowerCase() !== aff || String(v[i][c.EventLabel]) !== ev || flatName_(v[i][c.MemberName]) !== k) continue;
    var was = String(v[i][c.Status] || '');
    if (!attAbsent_(was)) return {kept: true, status: was || 'Present'};
    sh.getRange(i + 1, c.Status + 1).setValue(text);
    return {kept: false, status: text};
  }
  var p = readScoped('teams', aff).filter(function (r) { return flatName_(r.MemberName) === k; })[0] || {};
  var row = h.map(function () { return ''; });
  row[c.Timestamp] = new Date(); row[c.MemberName] = p.MemberName || name; row[c.EventLabel] = ev; row[c.Track] = p.Track || '';
  row[c.Org] = p.Org || ''; row[c.Affiliation] = aff; if (c.Status != null) row[c.Status] = text;
  sh.getRange(sh.getLastRow() + 1, 1, 1, h.length).setValues([row]);
  return {kept: false, status: text};
}
/* A meeting's sheet tab hears about check-ins within a minute, in one sync run
   for the lot, the way an edit on the sheet books one (Sync.gs syncOnChange). */
function ciSyncSoon_(aff) {
  try {
    if (!syncIds_(aff)) return;
    syncStampOrg_(aff, 'attendance');
    var p = syncProps_();
    if (Number(p.getProperty('syncDueAt') || 0) > Date.now()) return;
    p.setProperty('syncDueAt', String(Date.now() + 30000));
    ScriptApp.newTrigger('syncDue').timeBased().after(30000).create();
  } catch (e) { Logger.log('ciSyncSoon_: ' + (e && e.message || e)); }
}
var CI_GEO_ = {ok: 1, denied: 1, unavailable: 1, timeout: 1, insecure: 1};
/* payload {t: token from the QR, geo: 'ok'|'denied'|..., lat, lng, acc (metres)} */
function ciCheckIn_(aff, email, id, p) {
  var m = String(p.t || '').match(/^([a-z0-9]{4,12})\.([a-z0-9]{1,10})\.([A-Za-z0-9_-]{16})$/);
  if (!m) return {ok: false, error: 'That is not a check-in code. Scan the code on the screen.'};
  var s = ciFind_(aff, m[1]), w = parseInt(m[2], 36), now = new Date().getTime(), nowW = Math.floor(now / CI_WIN_);
  if (!s || ciMac_(aff, s.id, w) !== m[3]) return {ok: false, error: 'That code is not from this club’s check-in. Scan the code on the screen again.'};
  if (w > nowW + 1 || w < nowW - CI_GRACE_) return {ok: false, expired: true, error: 'That code has expired. Scan the code on the screen again.'};
  if (!ciOpen_(s, now)) return {ok: false, closed: true, error: 'Check-in for ' + s.event + ' has closed. Ask an officer to mark you.'};
  var me = String(id.name || email || '').trim(), k = flatName_(me);
  if (!k) return {ok: false, error: 'Your account has no name yet. Add it on your Profile, then scan again.'};
  var key = ciLogKey_(aff, s.id), log = dashRow_(key, []);
  var had = log.filter(function (x) { return x.who === k; })[0];
  if (had) return {ok: true, already: true, event: s.event, place: s.place.name, entry: had};
  var geo = CI_GEO_[p.geo] ? String(p.geo) : 'unavailable', lat = Number(p.lat), lng = Number(p.lng), acc = Math.round(Number(p.acc) || 0);
  if (geo === 'ok' && (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)) geo = 'unavailable';
  var flags = [], dist = null;
  if (geo !== 'ok') flags.push('noloc');
  else {
    dist = Math.round(ciDist_({lat: lat, lng: lng}, s.place));
    /* A phone indoors is often 20-50 m off, so some of its own error is forgiven, not all of it. */
    if (dist > s.place.r + Math.min(Math.max(acc, 0), 50)) flags.push('outside');
    if (acc > 250) flags.push('imprecise');
  }
  var code = now <= Number(s.start) + Number(s.late) * 60000 ? 'P' : 'UL';
  var att = ciAttend_(aff, s.event, me, code);
  var entry = {who: k, name: dashClean_(me, 80), at: new Date(now).toISOString(), s: code, status: att.status, kept: att.kept,
               geo: geo, dist: dist, acc: geo === 'ok' ? acc : null, flags: flags, review: ''};
  log.push(entry);
  dashWrite_(key, log.slice(-400));
  if (meetTab_(s.event)) ciSyncSoon_(aff);
  return {ok: true, event: s.event, place: s.place.name, entry: entry};
}
/* payload {id: session, who: flattened name, keep}. Keep clears the flag;
   otherwise the check-in is taken off the meeting's attendance. */
function ciReview_(aff, by, p) {
  var s = ciFind_(aff, p.id);
  if (!s) return {ok: false, error: 'That check-in was not found.'};
  var key = ciLogKey_(aff, s.id), log = dashRow_(key, []), e = log.filter(function (x) { return x.who === String(p.who || ''); })[0];
  if (!e) return {ok: false, error: 'That check-in was not found.'};
  e.review = p.keep ? 'kept' : 'removed'; e.by = dashClean_(by, 80); e.reviewedAt = new Date().toISOString();
  if (!p.keep && !e.kept) {
    var sh = tab('attendance'), v = sh.getDataRange().getValues(), c = {};
    v[0].forEach(function (x, i) { c[x] = i; });
    for (var i = v.length - 1; i >= 1; i--) {
      if (String(v[i][c.Affiliation] || DEFAULT_AFF).toLowerCase() === aff && String(v[i][c.EventLabel]) === s.event && flatName_(v[i][c.MemberName]) === e.who) sh.deleteRow(i + 1);
    }
  }
  dashWrite_(key, log);
  var synced = !p.keep && meetTab_(s.event) ? !!syncAfterOrg_(aff, ['attendance'], 'QR check-in removed') : false;
  return {ok: true, entry: e, synced: synced};
}
