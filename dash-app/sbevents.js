/* Every FBLA Collegiate competitive event for 2026-27, with its official
   guidelines PDF. Read from fbla.org/collegiate/competitive-events on
   2026-12-05 (each PDF checked); team sizes from the 26-27 At-A-Glance.
   The National Leadership Conference and California's SBLC use the same
   guidelines, so this one list serves both.
   [name, kind, most people on a team, PDF path under FB_PDF] */
var FB_PDF = 'https://connect.fbla.org/headquarters/files/Collegiate%20Competitive%20Events%20Resources/Individual%20Guidelines/';
var FB_PACKET = 'https://connect.fbla.org/headquarters/files/Collegiate%20Competitive%20Events%20Resources/26-27-Collegiate-Guidelines-All-in-One.pdf';
var FB_EVENTS = [
  ['Accounting Case Competition', 'case', 4, 'Case%20Competition%20Events/Accounting-Case-Competition.pdf'],
  ['Business Communication', 'prod', 1, 'Production%20Events/Business-Communication.pdf'],
  ['Business Ethics', 'pres', 3, 'Presentation%20Events/Business-Ethics.pdf'],
  ['Business Law', 'test', 1, 'Objective%20Tests/Business-Law.pdf'],
  ['Business Presentation', 'pres', 3, 'Presentation%20Events/Business-Presentation.pdf'],
  ['Community Service Project', 'chapter', 3, 'Chapter%20Events/Community-Service-Project.pdf'],
  ['Computer Applications', 'prod', 1, 'Production%20Events/Computer-Applications.pdf'],
  ['Customer Service', 'role', 1, 'Role%20Play%20Events/Customer-Service.pdf'],
  ['Cybersecurity', 'test', 1, 'Objective%20Tests/Cybersecurity.pdf'],
  ['Digital Design & Communications Case Competition', 'case', 4, 'Case%20Competition%20Events/Digital-Design-and-Communications-Case-Competition.pdf'],
  ['Emerging Business Issues', 'pres', 3, 'Presentation%20Events/Emerging-Business-Issues.pdf'],
  ['Entrepreneurship Pitch Competition', 'pres', 4, 'Presentation%20Events/Entrepreneurship-Pitch-Competition.pdf'],
  ['Finance Case Competition', 'case', 4, 'Case%20Competition%20Events/Finance-Case-Competition.pdf'],
  ['Foundations of Accounting', 'test', 1, 'Objective%20Tests/Foundations-of-Accounting.pdf'],
  ['Foundations of Communication', 'test', 1, 'Objective%20Tests/Foundations-of-Communication.pdf'],
  ['Foundations of Computer Science', 'test', 1, 'Objective%20Tests/Foundations-of-Computer-Science.pdf'],
  ['Foundations of Digital Design', 'test', 1, 'Objective%20Tests/Foundations-of-Digital-Design.pdf'],
  ['Foundations of Economics', 'test', 1, 'Objective%20Tests/Foundations-of-Economics.pdf'],
  ['Foundations of Entrepreneurship', 'test', 1, 'Objective%20Tests/Foundations-of-Entrepreneurship.pdf'],
  ['Foundations of Finance', 'test', 1, 'Objective%20Tests/Foundations-of-Finance.pdf'],
  ['Foundations of Hospitality Management', 'test', 1, 'Objective%20Tests/Foundations-of-Hospitality-Management.pdf'],
  ['Foundations of Management', 'test', 1, 'Objective%20Tests/Foundations-of-Management.pdf'],
  ['Foundations of Marketing', 'test', 1, 'Objective%20Tests/Foundations-of-Marketing.pdf'],
  ['Foundations of Selling', 'test', 1, 'Objective%20Tests/Foundations-of-Selling.pdf'],
  ['Foundations of Technology', 'test', 1, 'Objective%20Tests/Foundations-of-Technology.pdf'],
  ['Future Business Executive', 'pres', 1, 'Presentation%20Events/Future-Business-Executive.pdf'],
  ['Future Business Facilitator', 'pres', 1, 'Presentation%20Events/Future-Business-Facilitator.pdf'],
  ['Hospitality Management Case Competition', 'case', 4, 'Case%20Competition%20Events/Hospitality-Management-Case-Competition.pdf'],
  ['Impromptu Speaking', 'pres', 1, 'Presentation%20Events/Impromptu-Speaking.pdf'],
  ['International Business', 'test', 1, 'Objective%20Tests/International-Business.pdf'],
  ['Job Interview', 'pres', 1, 'Presentation%20Events/Job-Interview.pdf'],
  ['Management Case Competition', 'case', 4, 'Case%20Competition%20Events/Management-Case-Competition.pdf'],
  ['Marketing & Sales Case Competition', 'case', 4, 'Case%20Competition%20Events/Marketing-and-Sales-Case-Competition.pdf'],
  ['Organizational Behavior & Leadership', 'test', 1, 'Objective%20Tests/Organizational-Behavior-and-Leadership.pdf'],
  ['Parliamentary Procedure', 'test', 1, 'Objective%20Tests/Parliamentary-Procedure.pdf'],
  ['Project Management', 'test', 1, 'Objective%20Tests/Project-Management.pdf'],
  ['Public Speaking', 'pres', 1, 'Presentation%20Events/Public-Speaking.pdf'],
  ['Retail Management', 'test', 1, 'Objective%20Tests/Retail-Management.pdf'],
  ['Sports Management & Marketing', 'test', 1, 'Objective%20Tests/Sports-Management-and-Marketing.pdf'],
  ['State of Chapter Presentation', 'chapter', 3, 'Chapter%20Events/State-of-Chapter-Presentation.pdf'],
  ['Supply Chain Management', 'test', 1, 'Objective%20Tests/Supply-Chain-Management.pdf'],
  ['Technology & Computer Science Case Competition', 'case', 4, 'Case%20Competition%20Events/Technology-Computer-Science-Case-Competition.pdf']
];

/* SBLC: Pick events (members choose and rank) and Resources (every event's
   guidelines, what CAPBL has posted, the chapter's own files). Picks are
   kept by the backend (sbPicks in Code.gs): each member sees and changes
   only their own; officers see everyone's. Loaded after sblc.js. */
'use strict';

ICONS.kcase = '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v1.5M3.5 12.5h17"/>';
ICONS.kpres = '<rect x="4" y="4.5" width="16" height="10.5" rx="1.5"/><path d="M12 15v3.5M8.5 20.5l3.5-2 3.5 2M8 11.5l2.5-2.5 2 2L16 7.5"/>';
ICONS.krole = '<circle cx="8.5" cy="8.5" r="2.8"/><circle cx="16" cy="9.5" r="2.3"/><path d="M3.5 19c.6-3 2.6-4.6 5-4.6s4.4 1.6 5 4.6M14 14.6c2.6-.3 4.8 1.1 5.5 4.4"/>';
ICONS.ktest = '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M8.5 8.5l1.2 1.2 2.3-2.3M14 8.5h1.5M8.5 13.5l1.2 1.2 2.3-2.3M14 13.5h1.5M8.5 18h7"/>';
ICONS.kprod = '<rect x="4" y="5" width="16" height="10.5" rx="1.5"/><path d="M2.5 18.5h19M9.5 9l-2 1.8 2 1.8M14.5 9l2 1.8-2 1.8"/>';
ICONS.kchap = '<path d="M5.5 21V4"/><path d="M5.5 4.5h11l-2 3.5 2 3.5h-11"/><circle cx="17" cy="18" r="2.5"/>';
var FB_KINDS = {case: ['Case competition', 'kcase', 'perf'], pres: ['Presentation', 'kpres', 'perf'], role: ['Role play', 'krole', 'perf'],
                test: ['Objective test', 'ktest', 'tests'], prod: ['Production test', 'kprod', 'tests'], chapter: ['Chapter event', 'kchap', 'chapter']};
var FB_ORDER = ['case', 'pres', 'role', 'test', 'prod', 'chapter'];
/* California's limits (capbl.org/conferences/sblc): 2 presentation or case events and 3 tests each. */
var SBP_MAX = {perf: 3, tests: 3, chapter: 1};
function fbEv(name) { return FB_EVENTS.filter(function (e) { return e[0] === name; })[0]; }
function fbPdf(e) { return FB_PDF + e[3]; }
function fbSize(e) { return e[1] === 'chapter' ? 'Chapter, 1 to 3 people' : e[2] > 1 ? 'Alone or a team of up to ' + e[2] : 'Individual'; }

/* ---------- picks: loading and saving ---------- */
var SBP = {state: 'idle', mine: null, all: null, draft: null, kind: '', q: ''};
function sbpLoad(force) {
  if (SBP.state === 'loading' || (SBP.state === 'ok' && !force)) return;
  SBP.state = 'loading';
  call('sbPicks', {}).then(function (r) {
    if (!r || !r.ok) { SBP.state = 'err'; SBP.err = (r && r.error) || 'Could not load the picks.'; }
    else { SBP.state = 'ok'; SBP.mine = r.mine || null; SBP.all = r.all || null; SBP.draft = null; }
    if (ROUTE.view === 'sblc') render();
  });
}
function sbpDraft() {
  if (!SBP.draft) {
    var m = SBP.mine || {};
    SBP.draft = {going: m.going || '', perf: (m.perf || []).slice(), tests: (m.tests || []).slice(), chapter: m.chapter ? [m.chapter] : [], partners: m.partners || '', note: m.note || ''};
  }
  return SBP.draft;
}
function sbpDirty() {
  var d = sbpDraft(), m = SBP.mine || {};
  return d.going !== (m.going || '') || d.perf.join('|') !== (m.perf || []).join('|') || d.tests.join('|') !== (m.tests || []).join('|') ||
    (d.chapter[0] || '') !== (m.chapter || '') || d.partners !== (m.partners || '') || d.note !== (m.note || '');
}

/* ---------- Pick events ---------- */
function sbpTile(e, group, list) {
  var i = list.indexOf(e[0]), k = FB_KINDS[e[1]];
  return '<div class="sbev k-' + e[1] + (i > -1 ? ' on' : '') + '"><button type="button" class="sbevb" data-act="sbpTog" data-g="' + group + '" data-n="' + esc(e[0]) + '" aria-pressed="' + (i > -1) + '">' +
    '<span class="sbevi">' + (i > -1 && group !== 'chapter' ? '<b>' + (i + 1) + '</b>' : icon(k[1])) + '</span><span class="sbevt"><b>' + esc(e[0]) + '</b><span>' + esc(k[0]) + ' · ' + esc(fbSize(e)) + '</span></span></button>' +
    '<a class="sbevpdf" href="' + esc(fbPdf(e)) + '" target="_blank" rel="noopener noreferrer" aria-label="Guidelines for ' + esc(e[0]) + ' (PDF)">' + icon('lkdoc') + '</a></div>';
}
function sbpGroup(group, title, hint, kinds) {
  var d = sbpDraft(), list = d[group], max = SBP_MAX[group];
  var evs = FB_EVENTS.filter(function (e) { return kinds.indexOf(e[1]) > -1; });
  return '<div class="sbpg"><div class="sbpgh"><h4>' + esc(title) + '</h4><span class="sbpn' + (list.length >= max ? ' full' : '') + '">' + list.length + ' of ' + max + '</span></div><p class="meta">' + esc(hint) + '</p>' +
    (list.length && group !== 'chapter' ? '<ol class="sbprank">' + list.map(function (n, i) {
      return '<li><span>' + (i + 1) + '</span>' + esc(n) + (group === 'perf' && i === 2 ? ' <i>backup</i>' : '') +
        (i ? '<button type="button" class="qbtn" data-act="sbpUp" data-g="' + group + '" data-n="' + esc(n) + '" aria-label="Rank ' + esc(n) + ' higher">' + icon('back', 'up') + '</button>' : '') + '</li>';
    }).join('') + '</ol>' : '') +
    '<div class="sbevs">' + evs.map(function (e) { return sbpTile(e, group, list); }).join('') + '</div></div>';
}
function sbpForm(own) {
  var d = sbpDraft(), m = SBP.mine;
  var going = function (v, t, s, ic) { return '<button type="button" class="bub' + (d.going === v ? ' on' : '') + '" data-act="sbpGo" data-v="' + v + '" aria-pressed="' + (d.going === v) + '">' + icon(ic) + '<b>' + esc(t) + '</b><span>' + esc(s) + '</span></button>'; };
  var h = '<section class="card sbpick">' + (own ? '' : '<header><h3>Your SBLC events</h3>' + (m && m.at ? '<span class="badge ok">Saved ' + esc(ago(m.at)) + '</span>' : '<span class="badge">Not sent yet</span>') + '</header>') +
    '<div class="sbpg"><div class="sbpgh"><h4>Are you going?</h4></div><div class="bubs">' +
    going('yes', 'Yes, I’m going', 'Count me in', 'check') + going('maybe', 'Maybe', 'Still deciding', 'clock') + going('no', 'Not this year', 'Skip SBLC', 'close') + '</div></div>';
  if (d.going !== 'no') {
    h += sbpGroup('perf', 'Presentation, case and role-play events', 'Tap in order of preference. You compete in up to 2; a 3rd is your backup.', ['case', 'pres', 'role']) +
      sbpGroup('tests', 'Tests', 'Up to 3 objective or production tests, taken online before the conference.', ['test', 'prod']) +
      sbpGroup('chapter', 'Chapter event (optional)', 'A team represents the whole chapter in these.', ['chapter']) +
      '<div class="sbpg two"><label class="fld"><span>Who you’d like to team with</span><input data-sbp="partners" maxlength="200" value="' + esc(d.partners) + '" placeholder="Names, if you have a team in mind"></label>' +
      '<label class="fld"><span>Anything EBOD should know</span><input data-sbp="note" maxlength="300" value="' + esc(d.note) + '" placeholder="Optional"></label></div>';
  }
  var dirty = sbpDirty();
  h += '<div class="sbpsave"><p class="meta">' + (dirty ? 'You have changes that are not sent yet.' : m && m.at ? 'EBOD sees these picks. Change them any time before teams are set.' : 'EBOD forms teams from these picks.') + '</p>' +
    (m ? '<button type="button" class="btn ghost sm" data-act="sbpClear">Clear my picks</button>' : '') +
    '<button type="button" class="btn" data-act="sbpSave"' + (dirty && d.going ? '' : ' disabled') + '>' + icon('send') + (m ? 'Update my picks' : 'Send my picks') + '</button></div></section>';
  return h;
}
function sbpOfficer() {
  var all = SBP.all || [], by = {}, go = {yes: 0, maybe: 0, no: 0};
  all.forEach(function (p) {
    go[p.going] = (go[p.going] || 0) + 1;
    if (p.going === 'no') return;
    (p.perf || []).forEach(function (n, i) { var o = by[n] = by[n] || {first: 0, any: 0, who: []}; o.any++; if (!i) o.first++; o.who.push(p.name + (i ? ' (' + (i + 1) + ')' : '')); });
    (p.tests || []).concat(p.chapter ? [p.chapter] : []).forEach(function (n) { var o = by[n] = by[n] || {first: 0, any: 0, who: []}; o.any++; o.who.push(p.name); });
  });
  var picked = {}; all.forEach(function (p) { picked[flat(p.name)] = 1; });
  var missing = M.people.filter(function (p) { return p.role === 'member' && !picked[p.key]; });
  var rows = Object.keys(by).sort(function (a, b) { return by[b].first - by[a].first || by[b].any - by[a].any || a.localeCompare(b); });
  var h = '<section class="stats">' + stat('Sent picks', all.length, plural(missing.length, 'member', 'members') + ' not yet') + stat('Going', go.yes, go.maybe + ' maybe') +
    stat('Not going', go.no, '') + stat('Events wanted', rows.length, 'of ' + FB_EVENTS.length) + '</section>';
  h += '<section class="card"><header><h3>Who wants which event</h3><span class="count">' + rows.length + '</span>' + (all.length ? '<button class="qbtn" data-act="sbpCsv">' + icon('download') + '<span>CSV</span></button>' : '') + '</header>' +
    (rows.length ? '<div class="tablewrap"><table class="sbptab"><thead><tr><th>Event</th><th>1st choice</th><th>Picked</th><th>Who</th></tr></thead><tbody>' + rows.map(function (n) {
      var e = fbEv(n), o = by[n];
      return '<tr><td><div class="sbtd k-' + (e ? e[1] : 'case') + '"><span class="sbk">' + icon(e ? FB_KINDS[e[1]][1] : 'kcase') + '</span>' + esc(n) + '</div></td><td class="num">' + (o.first || '') + '</td><td class="num">' + o.any + '</td><td class="meta">' + esc(o.who.join(', ')) + '</td></tr>';
    }).join('') + '</tbody></table></div>' : empty('No picks yet', 'Members pick their events under SBLC → Pick events. Counts show here as they come in.')) + '</section>';
  if (missing.length) h += '<section class="card"><header><h3>Haven’t picked yet</h3><span class="count">' + missing.length + '</span>' +
    '<a class="qbtn" href="#messages/compose">' + icon('send') + '<span>Remind them</span></a></header><ul class="wholist">' + missing.map(function (p) { return '<li>' + esc(p.name) + '</li>'; }).join('') + '</ul></section>';
  return h;
}
function sbPickView() {
  sbpLoad();
  if (SBP.state === 'idle' || SBP.state === 'loading') return '<section class="card"><p class="meta">Loading picks…</p></section>';
  if (SBP.state === 'err') return '<section class="card">' + empty('Picks didn’t load', SBP.err, '<button class="btn sm" data-act="sbpRetry">Try again</button>') + '</section>';
  if (!M.officer) return sbpForm(false);
  return sbpOfficer() + '<details class="card sbpown"' + (SBP.mine ? '' : ' open') + '><summary><h3>Your own picks</h3>' + (SBP.mine ? '<span class="badge ok">Sent</span>' : '') + '</summary>' + sbpForm(true) + '</details>';
}
ACT_EXT.sbpRetry = function () { SBP.state = 'idle'; render(); };
ACT_EXT.sbpGo = function (el, d) { sbpDraft().going = d.v; render(); };
ACT_EXT.sbpTog = function (el, d) {
  var dr = sbpDraft(), list = dr[d.g], i = list.indexOf(d.n), max = SBP_MAX[d.g];
  if (i > -1) list.splice(i, 1);
  else if (d.g === 'chapter') dr.chapter = [d.n];
  else if (list.length >= max) return toast('That’s ' + max + ' already. Tap one to take it off first.', true);
  else list.push(d.n);
  if (!dr.going) dr.going = 'yes';
  render();
};
ACT_EXT.sbpUp = function (el, d) {
  var list = sbpDraft()[d.g], i = list.indexOf(d.n);
  if (i > 0) { list.splice(i, 1); list.splice(i - 1, 0, d.n); render(); }
};
document.addEventListener('input', function (e) {
  var k = e.target.getAttribute && e.target.getAttribute('data-sbp');
  if (!k) return;
  sbpDraft()[k] = e.target.value;
  var b = document.querySelector('[data-act="sbpSave"]'); if (b && sbpDraft().going) b.disabled = false;
});
function sbpSend(payload, msg) {
  return call('sbPicks', payload).then(function (r) {
    if (!r || !r.ok) return toast((r && r.error) || 'Could not save. Try again.', true);
    SBP.mine = r.mine || null; SBP.all = r.all || SBP.all; SBP.draft = null;
    render(); toast(msg);
  });
}
ACT_EXT.sbpSave = function () {
  var d = sbpDraft();
  if (!d.going) return toast('Say whether you’re going first.', true);
  sbpSend({save: true, going: d.going, perf: d.going === 'no' ? [] : d.perf, tests: d.going === 'no' ? [] : d.tests, chapter: d.going === 'no' ? '' : d.chapter[0] || '',
           partners: clean(d.partners, 200), note: clean(d.note, 300)}, d.going === 'no' ? 'Got it: not this year.' : 'Picks sent to EBOD.');
};
ACT_EXT.sbpClear = function () {
  confirmSheet('Clear your SBLC picks?', 'EBOD will no longer see them. You can pick again any time.', 'Clear picks', function () { sbpSend({save: true, clear: true}, 'Picks cleared.'); });
};
ACT_EXT.sbpCsv = function () {
  var q = function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
  var rows = [['Name', 'Going', '1st', '2nd', 'Backup', 'Tests', 'Chapter event', 'Team with', 'Note', 'Sent']].concat((SBP.all || []).map(function (p) {
    var f = p.perf || [];
    return [p.name, p.going, f[0], f[1], f[2], (p.tests || []).join('; '), p.chapter, p.partners, p.note, p.at];
  }));
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([rows.map(function (r) { return r.map(q).join(','); }).join('\n')], {type: 'text/csv'}));
  a.download = 'sblc-picks.csv'; a.click();
};

/* ---------- Resources ---------- */
/* What capbl.org/conferences/sblc said on 2026-12-05. */
var SB_FACTS = [
  ['calendar', 'When', 'CAPBL’s page lists both April 2–4 and March 26–28, 2027. Ask stateteam@capbl.org which is right.'],
  ['pin', 'Where', 'San Diego, CA. The hotel isn’t named yet.'],
  ['lkform', 'Registration', 'Opens Feb 12, closes Feb 19; late until Feb 25 (+$25). Done on Blue Panda; payment isn’t.'],
  ['ktest', 'Online testing', 'Logins arrive March 7. Tests run March 8–12, and pre-judged materials are due March 12.'],
  ['kcase', 'Limits', 'Each member: up to 2 presentation or case events and 3 tests. Each chapter: up to 3 teams per event.'],
  ['alert', 'Roster changes', 'Events are locked in late February; after that each change costs $25.'],
  ['cup', 'Then Nationals', 'The 2027 FBLA National Leadership Conference is June 23–26 in Columbus, Ohio. Each state sends up to 4 entries per event.']
];
var SB_LINKS = [
  ['CAPBL: SBLC page', 'https://www.capbl.org/conferences/sblc', 'Dates, deadlines and costs as CAPBL posts them'],
  ['All 2026-27 event guidelines in one PDF', FB_PACKET, 'Every event’s rules and rating sheets'],
  ['FBLA Collegiate competitive events', 'https://www.fbla.org/collegiate/competitive-events/', 'The official list'],
  ['SBLC 2026 results', 'https://docs.google.com/spreadsheets/d/1fCV4JFS-T78YMOAL3BhA3m1uchkTCwviMLM46sGK-x0/edit?usp=sharing', 'Who placed last year, from CAPBL'],
  ['FBLA National Leadership Conference', 'https://www.fbla.org/fbla-national-leadership-conference/', 'Columbus, June 23–26, 2027'],
  ['FBLA Connect', 'https://connect.fbla.org/app/login', 'National dues (due March 1 to compete at Nationals)']
];
/* The chapter's own SBLC files (club Drive); officers see these. */
var SB_FILES = [
  ['SBLC folder', 'https://drive.google.com/drive/folders/1aBZu7w1i37ZucyeJfH1lmz0UfYMMiiAM', 'Budget, rooming, forms, coaching schedule'],
  ['SBLC Cases: case breakdowns', 'https://drive.google.com/drive/folders/1xvlmsfFp5oj8pltc4slf3u-Mz359NCa6', 'Breakdowns for each case, the objective test master doc, speaking'],
  ['SBLC 2026 Master Sheet', 'https://docs.google.com/spreadsheets/d/1vLKEWBz_6svW3EerTI0eCn9sau_2CfRH1Epixououz8/edit', 'Teams, rooming, itinerary and coaching from 2026'],
  ['SBLC 2026 Budget', 'https://docs.google.com/spreadsheets/d/1FCDmmtifl8ucyP7oPuqCCRpb_E3q5UMyOkeRN0dOY4A/edit', '73 competed; about $184 a person after sponsorships'],
  ['CAPBL SBLC interest form', 'https://forms.gle/afyJcsJCegfjWcxc9', 'CAPBL asked chapters to fill it out ASAP (Nov 18 email)'],
  ['Blue Panda', 'https://app.gobluepanda.com/', 'Where the chapter registers, rooms and enters events']
];
function sbResView() {
  var q = SBP.q.trim().toLowerCase(), mine = SBP.mine || {}, picked = (mine.perf || []).concat(mine.tests || [], mine.chapter ? [mine.chapter] : []);
  var h = '<section class="card sbfacts"><header><h3>SBLC 2027 at a glance</h3><a class="qbtn" href="https://www.capbl.org/conferences/sblc" target="_blank" rel="noopener noreferrer">' + icon('link') + '<span>capbl.org</span></a></header>' +
    '<ul class="sbfl">' + SB_FACTS.map(function (f) { return '<li><span class="stic">' + icon(f[0]) + '</span><div><p class="stt">' + esc(f[1]) + '</p><p class="stwhy">' + esc(f[2]) + '</p></div></li>'; }).join('') + '</ul></section>';
  var counts = {}; FB_EVENTS.forEach(function (e) { counts[e[1]] = (counts[e[1]] || 0) + 1; });
  var list = FB_EVENTS.filter(function (e) { return (!SBP.kind || e[1] === SBP.kind) && (!q || e[0].toLowerCase().indexOf(q) > -1); });
  h += '<section class="card sbres"><header><h3>Every event’s guidelines</h3><span class="count">' + FB_EVENTS.length + '</span><a class="qbtn" href="' + esc(FB_PACKET) + '" target="_blank" rel="noopener noreferrer">' + icon('download') + '<span>All in one PDF</span></a></header>' +
    '<p class="meta">Nationals and States use the same guidelines, so these are the ones for SBLC too. Tap an event to open its PDF.</p>' +
    '<div class="lkbar"><label class="search">' + icon('search') + '<input id="sbrq" type="search" placeholder="Find an event" value="' + esc(SBP.q) + '" aria-label="Find an event"></label><div class="lkkey">' +
    FB_ORDER.map(function (k) { return '<button class="lkchip k-' + k + (SBP.kind === k ? ' on' : '') + '" data-act="sbrKind" data-k="' + k + '" aria-pressed="' + (SBP.kind === k) + '">' + icon(FB_KINDS[k][1]) + '<span>' + esc(FB_KINDS[k][0]) + '</span><b>' + counts[k] + '</b></button>'; }).join('') + '</div></div>';
  h += list.length ? '<ul class="sbrlist">' + list.map(function (e) {
    var on = picked.indexOf(e[0]) > -1;
    return '<li><a href="' + esc(fbPdf(e)) + '" target="_blank" rel="noopener noreferrer" class="k-' + e[1] + '"><span class="sbk">' + icon(FB_KINDS[e[1]][1]) + '</span><span class="sbrt"><b>' + esc(e[0]) + '</b><span>' + esc(FB_KINDS[e[1]][0]) + ' · ' + esc(fbSize(e)) + '</span></span>' +
      (on ? '<span class="badge ok">Your pick</span>' : '') + '<span class="sbrpdf">PDF' + icon('arrow', 'lkout') + '</span></a></li>';
  }).join('') + '</ul>' : empty('No event matches', 'Try another word, or clear the filter.');
  h += '</section><section class="card"><header><h3>From CAPBL and FBLA</h3></header><ul class="lklist">' + SB_LINKS.map(sbResRow).join('') + '</ul></section>';
  if (M.officer) h += '<section class="card lkoff"><header><h3>' + icon('lock') + 'Chapter files</h3></header><p class="meta lkhint">' + icon('lock') + '<span>Officers only. Share a file before you send it to members.</span></p><ul class="lklist">' + SB_FILES.map(sbResRow).join('') + '</ul></section>';
  return h;
}
function sbResRow(l) {
  var k = LK_KINDS[lkKind(l[1])] || LK_KINDS.Link;
  return '<li class="lkrow"><span class="lkic lk-' + k[1] + '">' + icon(k[0]) + '</span><div class="lkmain"><a class="lkt" href="' + esc(l[1]) + '" target="_blank" rel="noopener noreferrer">' + esc(l[0]) + icon('arrow', 'lkout') + '</a>' +
    '<p class="lkmeta"><span class="lkk lk-' + k[1] + '">' + esc(k[2]) + '</span><span class="lknote">' + esc(l[2]) + '</span></p></div></li>';
}
ACT_EXT.sbrKind = function (el, d) { SBP.kind = SBP.kind === d.k ? '' : d.k; render(); };
document.addEventListener('input', function (e) {
  if (e.target.id !== 'sbrq') return;
  SBP.q = e.target.value; var at = e.target.selectionStart;
  render();
  var i = $('sbrq'); if (i) { i.focus(); try { i.setSelectionRange(at, at); } catch (x) {} }
});

/* ---------- the demo answers sbPicks as Code.gs does ---------- */
DEMO_EXT.sbPicks = function (pl, s, officer, me, store) {
  if (!s.sbPicks) {
    var perf = ['Management Case Competition', 'Finance Case Competition', 'Marketing & Sales Case Competition', 'Entrepreneurship Pitch Competition', 'Business Ethics', 'Impromptu Speaking', 'Job Interview'];
    var tests = ['Foundations of Finance', 'Business Law', 'Foundations of Marketing', 'Foundations of Management', 'Cybersecurity', 'International Business'];
    s.sbPicks = s.people.filter(function (p, i) { return i % 3 !== 2 && flat(p.name) !== me; }).slice(0, 24).map(function (p, i) {
      return {who: flat(p.name), name: p.name, going: i % 7 === 6 ? 'maybe' : i % 11 === 10 ? 'no' : 'yes',
              perf: [perf[i % perf.length], perf[(i * 3 + 1) % perf.length]].filter(function (x, j, a) { return a.indexOf(x) === j; }),
              tests: [tests[i % tests.length]].concat(i % 2 ? [tests[(i + 2) % tests.length]] : []), chapter: i % 5 === 0 ? 'Community Service Project' : '',
              partners: '', note: '', at: new Date(Date.now() - i * 36e5).toISOString()};
    });
  }
  var list = s.sbPicks;
  if (pl.save) {
    var person = s.people.filter(function (p) { return flat(p.name) === me; })[0];
    s.sbPicks = list = list.filter(function (x) { return x.who !== me; });
    if (!pl.clear) list.push({who: me, name: person ? person.name : String(s.me), going: pl.going, perf: (pl.perf || []).slice(0, 3), tests: (pl.tests || []).slice(0, 3), chapter: pl.chapter || '',
                              partners: pl.partners || '', note: pl.note || '', at: new Date().toISOString()});
    store();
  }
  return {ok: true, mine: list.filter(function (x) { return x.who === me; })[0] || null, all: officer ? list : null};
};
