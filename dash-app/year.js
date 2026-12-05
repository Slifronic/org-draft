/* Club settings → Year. The club year (July to June) at a glance: what the
   next board needs before it takes over, who can change things, past years,
   and starting the next year. Starting a year saves a short summary of the
   old one (cfg.history), downloads a full copy, and clears what belongs to
   the old year; setup, links, positions and accounts stay. */
'use strict';
var YR = {roles: null, busy: false, err: ''};

/* ---- the year's summary, kept on the club record after it ends ---- */
function yearStats() {
  var ppl = M.people.filter(function (p) { return p.role === 'member'; });
  var orgs = M.orgs.slice().sort(function (a, b) { return b.cups - a.cups; });
  var t = today();
  return {year: clubYear(), members: ppl.length,
    orgs: orgs.map(function (o) { return {name: o.name, cups: o.cups}; }),
    top: orgs[0] && orgs[0].cups ? orgs[0].name : '',
    homework: works().length,
    teams: M.teams.filter(function (x) { return x.kind === 'flc'; }).length,
    clients: M.teams.filter(function (x) { return x.kind !== 'flc'; }).length,
    events: calEvents().filter(function (e) { return inYear(e.date) && e.date <= t && e.src !== 'due' && !e.hidden; }).length,
    board: ebod().map(function (b) { return b.name; }).filter(Boolean).slice(0, 12),
    saved: t};
}
function yearLine(h) {
  return [plural(h.members, 'member'), h.orgs && h.orgs.length ? plural(h.orgs.length, 'Org') : '', h.top ? h.top + ' won the Org Cup' : '',
    h.teams ? plural(h.teams, 'competition team') : '', h.homework ? plural(h.homework, 'assignment') : '', h.events ? plural(h.events, 'event') : '']
    .filter(Boolean).join(' · ');
}

/* ---- who can change things: the Roles tab, read once per visit ---- */
function yrOfficers() {
  if (!YR.roles) return null;
  return YR.roles.filter(function (r) { return r.role === 'admin' && (!r.aff || r.aff === (M.aff || 'default') || M.demo); });
}
function yrLoadRoles() {
  if (YR.busy) return;
  YR.busy = true; YR.err = '';
  call('listRoles').then(function (r) {
    YR.busy = false;
    if (r && r.ok) YR.roles = r.roles || []; else YR.err = (r && r.error) || 'Could not read who has access.';
    if (ROUTE.view === 'club') render();
  });
}

/* ---- the hand-over checklist: each line checks itself ---- */
function yearChecks() {
  var off = yrOfficers(), t = today();
  return [
    {done: off ? off.length >= 2 : null, label: 'Two or more officers can make changes', go: '#club/year', act: 'yrFocusAdd'},
    {done: ebod().length > 0, label: 'The board is entered', go: '#orgchart'},
    {done: !!M.cfg.formUrl, label: 'This year’s sign-up form is connected', go: '#club/form'},
    {done: calEvents().some(function (e) { return inYear(e.date) && e.date >= t && e.src !== 'due' && e.src !== 'season'; }), label: 'Meetings are on the calendar', go: '#club/calendar'},
    {done: sfSet() && inYear(sfInfo().start), label: 'Competition dates are set', go: '#sfblc/about'}
  ];
}

function yearTab() {
  if (!YR.roles && !YR.busy && !YR.err) yrLoadRoles();
  var cur = clubYear(), now = clubYearOf(today()), checks = yearChecks(), done = checks.filter(function (c) { return c.done; }).length;
  var h = '<div class="yrgrid">';
  /* This year */
  h += '<section class="card yrnow"><header><h3>' + esc(cur) + '</h3>' + (cur !== now ? '<span class="badge bad">' + esc(now) + ' has started</span>' : '<span class="count">This year</span>') + '</header>' +
    '<p class="yrline">' + esc(yearLine(yearStats())) + '</p>' +
    '<div class="rowacts"><button class="btn' + (cur !== now ? '' : ' ghost') + '" data-act="yrStart">' + icon('arrow') + 'Start ' + esc(nextYear(cur)) + '</button>' +
    '<button class="btn ghost" data-act="yrBackup">' + icon('download') + 'Download a copy</button></div></section>';
  /* Hand-over */
  h += '<section class="card"><header><h3>Ready for the next board</h3><span class="count">' + done + ' of ' + checks.length + '</span></header><ul class="yrchecks">' +
    checks.map(function (c) {
      return '<li class="' + (c.done ? 'ok' : c.done === null ? 'wait' : '') + '"><span class="yrc" aria-hidden="true">' + (c.done ? icon('check') : '') + '</span>' +
        '<a href="' + c.go + '"' + (c.act ? ' data-act="' + c.act + '"' : '') + '>' + esc(c.label) + '</a></li>';
    }).join('') + '</ul></section>';
  /* Officers */
  var off = yrOfficers();
  h += '<section class="card"><header><h3>Officers</h3>' + (off ? '<span class="count">' + off.length + '</span>' : '') + '</header>';
  if (YR.err) h += '<p class="meta">' + esc(YR.err) + '</p>';
  else if (!off) h += '<p class="meta">Reading…</p>';
  else {
    if (off.length < 2) h += '<p class="note warn"><span>Add a second officer, so the club never depends on one account.</span></p>';
    h += '<ul class="yroff">' + off.map(function (r) {
      var self = r.email === String(M.email || '').toLowerCase();
      return '<li><span class="pn">' + esc(r.email) + (self ? ' <span class="hint">you</span>' : '') + '</span>' +
        (self ? '' : '<button class="qbtn" data-act="yrDrop" data-email="' + esc(r.email) + '" aria-label="Remove officer access for ' + esc(r.email) + '">' + icon('close') + '</button>') + '</li>';
    }).join('') + '</ul>';
  }
  h += '<form class="yradd" data-act="yrAdd" novalidate><input id="yremail" name="email" type="email" placeholder="Their Google email" aria-label="New officer’s email" autocomplete="off">' +
    '<button class="btn sm">' + icon('plus') + 'Add officer</button></form></section>';
  /* This year's sheets */
  if (typeof YEAR_SLOTS !== 'undefined') {
    var own = M.cfg.yearSheets || {};
    h += '<form class="card form" data-act="yrSheets" novalidate><header><h3>This year’s sheets</h3></header><p class="meta">Paste each Google Sheet the club uses this year. Last year’s sheets stop being read when the year changes.</p>' +
      YEAR_SLOTS.map(function (sl) {
        var built = SOURCES.filter(function (x) { return x.slot === sl[0] && (!x.year || x.year === clubYear()); })[0];
        return '<label class="fld"><span>' + esc(sl[1]) + '</span><input name="' + sl[0] + '" type="url" value="' + (own[sl[0]] ? 'https://docs.google.com/spreadsheets/d/' + esc(own[sl[0]]) + '/edit' : '') + '" placeholder="' +
          esc(built ? 'Using ' + built.label.replace(/ · .*$/, '') : 'https://docs.google.com/spreadsheets/d/…') + '"></label>';
      }).join('') + '<div class="sendrow"><button class="btn sm">Save sheets</button></div></form>';
  }
  /* Past years */
  var hist = (M.cfg.history || []).slice().reverse();
  if (hist.length) h += '<section class="card"><header><h3>Past years</h3><span class="count">' + hist.length + '</span></header><ul class="yrpast">' +
    hist.map(function (x) { return '<li><b>' + esc(x.year) + '</b><span>' + esc(yearLine(x)) + '</span></li>'; }).join('') + '</ul></section>';
  return h + '</div>';
}

/* ---- officers ---- */
SUBMIT_EXT.yrAdd = function (f) {
  var em = String(f.email.value || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return toast('Enter their email address.', true);
  call('setRole', {email: em, role: 'admin'}).then(function (r) {
    if (!(r && r.ok)) return toast((r && r.error) || 'Not added. Try again.', true);
    toast(em + ' is an officer.'); YR.roles = null; yrLoadRoles();
  });
};
ACT_EXT.yrDrop = function (el, d) {
  confirmSheet('Remove ' + d.email + '?', 'They keep their member account but can no longer change anything.', 'Remove access', function () {
    call('removeRole', {email: d.email}).then(function (r) {
      if (!(r && r.ok)) return toast((r && r.error) || 'Not removed. Try again.', true);
      toast('Removed.'); YR.roles = null; yrLoadRoles();
    });
  });
};
ACT_EXT.yrFocusAdd = function (el, d, e) { if (e) e.preventDefault(); var i = $('yremail'); if (i) { i.scrollIntoView({block: 'center'}); i.focus(); } };

SUBMIT_EXT.yrSheets = function (f) {
  var out = {}, bad = [];
  YEAR_SLOTS.forEach(function (sl) {
    var v = String(f[sl[0]].value || '').trim(); if (!v) return;
    var m = v.match(/\/d\/([A-Za-z0-9_-]{20,80})/) || v.match(/^([A-Za-z0-9_-]{20,80})$/);
    if (m) out[sl[0]] = m[1]; else bad.push(sl[1]);
  });
  if (bad.length) return toast(bad.join(', ') + ': paste the sheet’s link from the address bar.', true);
  saveCfg({yearSheets: out}, 'Sheets saved.').then(function (ok) { if (ok && typeof loadLinked === 'function') loadLinked(); });
};

/* ---- a full copy of everything this page loaded, as a file ---- */
function yearBackup() {
  var data = {club: M.club, aff: M.aff || '', year: clubYear(), savedAt: new Date().toISOString(), config: M.cfg, data: RAW.all || null, roster: RAW.roster || null};
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], {type: 'application/json'}));
  a.download = (flat(M.club) || 'club') + '-' + clubYear().replace('–', '-') + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000);
}
ACT_EXT.yrBackup = function () { yearBackup(); toast('Downloaded a copy of ' + clubYear() + '.'); };

/* ---- starting the next year ---- */
var YR_CLEAR = [
  ['orgs', 'Orgs, Org Cup, points and attendance', ['cups', 'orgEbod', 'recognitions'], true],
  ['work', 'Homework', ['work'], true],
  ['board', 'Notices', ['board'], true],
  ['sf', 'SFBLC: dates, schedule, checklist, coaching, teams, rooms, carpools', ['sfSchedule', 'sfCoaching', 'sfCoachOff', 'sfChecklist', 'sfRules', 'sfLinks', 'sfInfo', 'sfRadius', 'sfSeason', 'flcEvents', 'rooms', 'roomCap', 'selfTeams', 'rideForm'], true],
  ['sb', 'SBLC: dates, schedule, checklist, coaching, teams, rooms', ['sbSchedule', 'sbCoaching', 'sbCoachOff', 'sbChecklist', 'sbRules', 'sbLinks', 'sbInfo', 'sbTeams', 'sbRooms', 'sbGoing'], true],
  ['clients', 'Client teams and clients', ['clients', 'consultStage'], true],
  ['tags', 'Officer tags and standing notes', ['memberTags', 'standingLog'], true],
  ['ebod', 'The board list (the new board enters itself)', ['ebod'], true],
  ['form', 'The sign-up form connection', ['formUrl', 'formId', 'formEditUrl', 'sheetUrl', 'sheetId'], false]
];
ACT_EXT.yrStart = function () {
  var next = nextYear();
  openSheet('<form class="form" data-act="yrGo"><header class="sh"><p class="tag">' + esc(clubYear()) + ' → ' + esc(next) + '</p><h3>Start ' + esc(next) + '</h3></header>' +
    '<p class="mb">A copy of this year downloads first, and a summary stays under Past years.</p><fieldset class="yrpick"><legend class="fl">Clear for the new year</legend>' +
    YR_CLEAR.map(function (c) { return '<label class="tick"><input type="checkbox" name="' + c[0] + '"' + (c[3] ? ' checked' : '') + '> ' + esc(c[1]) + '</label>'; }).join('') +
    '</fieldset><p class="hint">Stays: accounts, officers, setup, positions, links, page text, the calendar connection, past events still ahead, and messages.</p>' +
    '<label class="fld"><span>Type <b class="num">' + esc(next) + '</b> to confirm</span><input name="yrtyped" autocomplete="off" spellcheck="false"></label>' +
    '<div class="sheetacts"><button class="btn">Start ' + esc(next) + '</button><button type="button" class="btn ghost" data-act="closeSheet">Cancel</button></div></form>');
};
SUBMIT_EXT.yrGo = function (f) {
  var cur = clubYear(), next = nextYear(cur), norm = function (s) { return String(s || '').replace(/[–—]/g, '-').replace(/\s/g, ''); };
  if (norm(f.yrtyped.value) !== norm(next)) return toast('Type ' + next + ' to confirm.', true);
  var pick = {}; YR_CLEAR.forEach(function (c) { pick[c[0]] = f[c[0]] && f[c[0]].checked; });
  closeSheet();
  yearBackup();
  var hist = (M.cfg.history || []).filter(function (x) { return x.year !== cur; }).concat([yearStats()]).slice(-12);
  YR_CLEAR.forEach(function (c) { if (pick[c[0]]) c[2].forEach(function (k) { delete M.cfg[k]; }); });
  /* Teams on the club record: SFBLC teams and client teams go with their groups. */
  if (M.cfg.teams) M.cfg.teams = M.cfg.teams.filter(function (t) { return t.kind === 'flc' ? !pick.sf : !pick.clients; });
  /* Events added here that are over; anything already dated in the new year stays. */
  var start = yearFirst(next) + '-07-01';
  if (M.cfg.events) M.cfg.events = M.cfg.events.filter(function (e) { return e && e.date >= start; });
  delete M.cfg.seasonOff;
  delete M.cfg.yearSheets;
  /* Last year's linked sheets switch off unless someone turns them on again. */
  if (M.cfg.tagSources && typeof SOURCES !== 'undefined') SOURCES.forEach(function (s) { if (s.year) delete M.cfg.tagSources[s.id]; });
  saveCfg({year: next, history: hist}).then(function (ok) {
    if (!ok) return;
    var after = function () { toast('Welcome to ' + next + '. Work through “Ready for the next board”.'); location.hash = '#club/year'; };
    if (!pick.orgs) return after();
    var code = M.aff || 'default';
    call('purgeClub', {code: code, confirm: code}).then(function (r) {
      if (!(r && r.ok)) toast('The year started, but points and attendance were not cleared: ' + ((r && r.error) || 'no answer') + '. Clear them from Roster.', true);
      if (typeof reloadClub === 'function') reloadClub();
      after();
    });
  });
};
