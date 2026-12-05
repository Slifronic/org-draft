/* Training: the EBOD's training videos and docs, read from one Google Drive
   folder (Club settings keeps it as cfg.trainFolder; members never get it).
   Each subfolder is a module and each file a lesson, in the order of a number
   at the front of its name ("01 Welcome"). Videos play here through Drive's
   preview player; Docs and Slides open in Google. Each officer ticks what they
   have watched (Code.gs trainList / trainMark). Officers only. */
'use strict';

var TR = {data: null, loading: false, err: '', busy: {}};
(function () {
  var at = 0;
  NAV.forEach(function (n, i) { if (n.id === 'board') at = i + 1; });
  NAV.splice(at, 0, {id: 'training', label: 'Training', short: 'Training', group: 'Chapter', officer: 1});
  ICONS.training = '<rect x="3.5" y="5" width="17" height="12" rx="2"/><path d="M10.5 8.8v4.4l3.8-2.2z"/><path d="M8 20.5h8"/>';
  SUBNAV.officer.training = [['lessons', 'Lessons'], ['progress', 'Board progress'], ['setup', 'Folder']];
})();

var TR_KIND = {video: 'Video', doc: 'Doc', slides: 'Slides', sheet: 'Sheet', form: 'Form', pdf: 'PDF', image: 'Image', file: 'File'};
function trMeKey() { return String((RAW && RAW.all && RAW.all.email) || '').toLowerCase(); }
function trSeen(key) { var s = (TR.data && TR.data.seen) || {}; return ((s[key || trMeKey()] || {}).ids) || {}; }
/* Every lesson, modules first and in order, then the loose files at the top of the folder. */
function trLessons() {
  var d = TR.data || {}, out = [];
  (d.modules || []).forEach(function (m, i) { (m.lessons || []).forEach(function (l) { out.push(Object.assign({mod: m.title, mi: i}, l)); }); });
  (d.loose || []).forEach(function (l) { out.push(Object.assign({mod: '', mi: -1}, l)); });
  return out;
}
function trFind(id) { return trLessons().filter(function (l) { return l.id === id; })[0] || null; }
function trNext(id) {
  var all = trLessons(), seen = trSeen(), i = -1;
  all.forEach(function (l, k) { if (l.id === id) i = k; });
  for (var k = i + 1; k < all.length; k++) if (!seen[all[k].id]) return all[k];
  return all.filter(function (l) { return !seen[l.id] && l.id !== id; })[0] || null;
}

function trLoad(fresh) {
  if (TR.loading) return;
  TR.loading = true; TR.err = '';
  call('trainList', fresh ? {fresh: true} : null).then(function (r) {
    TR.loading = false;
    if (r && r.ok) TR.data = r;
    else {
      TR.err = r && /unknown action/i.test(r.error || '') ? 'Training needs the backend update (Code.gs) to be deployed.' : (r && r.error) || 'The backend did not answer. Try again.';
      if (r && r.seen) TR.data = Object.assign({configured: r.configured}, {seen: r.seen, modules: [], loose: []});
    }
    if (ROUTE.view === 'training') render();
    if (fresh && r && r.ok) toast('Read the folder again.');
  });
}

function trRow(l, seen) {
  var done = !!seen[l.id], vid = !!(l.embed || l.src);
  return '<li class="trl' + (done ? ' done' : '') + '">' +
    '<button type="button" class="trck" data-act="trMark" data-id="' + esc(l.id) + '" aria-pressed="' + done + '" aria-label="' + (done ? 'Watched: ' : 'Mark as watched: ') + esc(l.title) + '">' + icon('check') + '</button>' +
    '<span class="trt">' + (vid ? '<button type="button" class="link" data-act="trPlay" data-id="' + esc(l.id) + '">' + esc(l.title) + '</button>'
      : '<a href="' + esc(safeUrl(l.url)) + '" target="_blank" rel="noopener noreferrer">' + esc(l.title) + '</a>') +
    '<small>' + esc([TR_KIND[l.kind] || 'File', l.group].filter(Boolean).join(' · ')) + '</small></span>' +
    (vid ? '<button type="button" class="qbtn" data-act="trPlay" data-id="' + esc(l.id) + '">' + icon('training') + '<span>Play</span></button>'
      : '<a class="qbtn" href="' + esc(safeUrl(l.url)) + '" target="_blank" rel="noopener noreferrer">' + icon('arrow') + '<span>Open</span></a>') + '</li>';
}
function trModule(title, lessons, seen, n) {
  var got = lessons.filter(function (l) { return seen[l.id]; }).length;
  return '<section class="card trmod"><header>' + (n ? '<span class="trn">' + n + '</span>' : '') + '<h3>' + esc(title) + '</h3>' +
    '<span class="count">' + got + ' of ' + lessons.length + '</span></header>' +
    '<div class="trbar" aria-hidden="true"><i style="transform:scaleX(' + (lessons.length ? got / lessons.length : 0) + ')"></i></div>' +
    '<ol class="trlist">' + lessons.map(function (l) { return trRow(l, seen); }).join('') + '</ol></section>';
}
function trLessonsView() {
  var d = TR.data, seen = trSeen(), all = trLessons();
  if (!d.configured) return empty('No training folder yet', 'Paste the Drive folder that holds the board’s training videos and docs.', '<a class="btn" href="#training/setup">Set the folder</a>');
  if (!all.length) return empty('The folder has no lessons yet', 'Add a subfolder for each module, and videos or docs inside it. Start names with 01, 02… to set the order.', '<button class="btn ghost" data-act="trRefresh">Read the folder again</button>');
  var got = all.filter(function (l) { return seen[l.id]; }).length, next = trNext(null), pct = Math.round(100 * got / all.length);
  var h = '<section class="card trme">' + ring(pct, pct === 100 ? 'ok' : '', 'trme') +
    '<div><p class="tt">' + (got === all.length ? 'You’ve finished every lesson' : 'You’ve finished ' + got + ' of ' + plural(all.length, 'lesson')) + '</p>' +
    '<p class="meta">' + plural((d.modules || []).length, 'module') + ' from ' + esc(d.title || 'the training folder') + (d.readAt ? ' · read ' + esc(ago(d.readAt)) : '') + '</p></div>' +
    (next ? (next.embed || next.src ? '<button class="btn" data-act="trPlay" data-id="' + esc(next.id) + '">' + icon('training') + 'Up next: ' + esc(next.title) + '</button>'
      : '<a class="btn" href="' + esc(safeUrl(next.url)) + '" target="_blank" rel="noopener noreferrer">' + icon('arrow') + 'Up next: ' + esc(next.title) + '</a>') : '') + '</section>';
  (d.modules || []).forEach(function (m, i) { h += trModule(m.title, m.lessons || [], seen, m.n != null ? i + 1 : 0); });
  if ((d.loose || []).length) h += trModule('Also in the folder', d.loose, seen, 0);
  return h;
}
/* Who on the board has done what. Officers are the roster's officers plus anyone who has ticked a lesson. */
function trProgressView() {
  var d = TR.data, all = trLessons(), seen = d.seen || {}, rows = {};
  if (!all.length) return empty('Nothing to track yet', 'Once the folder has lessons, each officer’s progress shows here.');
  M.people.filter(function (p) { return p.role !== 'member' && p.email; }).forEach(function (p) { rows[p.email] = {name: p.name, ids: {}}; });
  Object.keys(seen).forEach(function (k) { rows[k] = {name: (rows[k] || {}).name || seen[k].name || k, ids: seen[k].ids || {}}; });
  var me = trMeKey();
  if (me && !rows[me]) rows[me] = {name: M.me.name, ids: {}};
  var mods = (d.modules || []).map(function (m) { return {title: m.title, ids: (m.lessons || []).map(function (l) { return l.id; })}; });
  if ((d.loose || []).length) mods.push({title: 'Also in the folder', ids: d.loose.map(function (l) { return l.id; })});
  var list = Object.keys(rows).map(function (k) {
    var r = rows[k], n = all.filter(function (l) { return r.ids[l.id]; }).length, last = Object.keys(r.ids).map(function (i) { return r.ids[i]; }).sort().pop();
    return {key: k, name: r.name, ids: r.ids, n: n, last: last};
  }).sort(function (a, b) { return b.n - a.n || String(a.name).localeCompare(String(b.name)); });
  var behind = list.filter(function (r) { return r.n < all.length; }).length;
  return '<section class="card"><header><h3>Board progress</h3><span class="count">' + (list.length - behind) + ' of ' + list.length + ' finished</span></header>' +
    '<div class="tablewrap"><table class="answers trtab"><thead><tr><th>Officer</th><th>All lessons</th>' + mods.map(function (m) { return '<th>' + esc(m.title) + '</th>'; }).join('') + '<th>Last watched</th></tr></thead><tbody>' +
    list.map(function (r) {
      return '<tr><td><b>' + esc(r.name) + '</b>' + (r.key === me ? ' <span class="meta">you</span>' : '') + '</td>' +
        '<td class="trpct">' + ring(Math.round(100 * r.n / all.length), r.n === all.length ? 'ok' : '', 'tp' + r.key) + '<span class="num">' + r.n + '/' + all.length + '</span></td>' +
        mods.map(function (m) { var g = m.ids.filter(function (i) { return r.ids[i]; }).length; return '<td class="num' + (g === m.ids.length ? ' ok' : g ? '' : ' none') + '">' + g + '/' + m.ids.length + '</td>'; }).join('') +
        '<td class="meta">' + (r.last ? esc(ago(r.last)) : 'Not started') + '</td></tr>';
    }).join('') + '</tbody></table></div>' +
    '<p class="meta">Each officer ticks a lesson when they finish it. Ticks are kept by account, so they follow an officer to any device.</p></section>';
}
function trSetupView() {
  var d = TR.data || {}, cur = M.cfg.trainFolder || '';
  return '<section class="card form"><header><h3>Training folder</h3></header>' +
    '<label class="fld"><span>Google Drive folder link</span><input id="trfolder" data-fk="trfolder" value="' + esc(cur) + '" placeholder="https://drive.google.com/drive/folders/…" autocomplete="off" spellcheck="false"></label>' +
    '<div class="rowacts"><button class="btn" data-act="trSave">' + icon('check') + 'Save</button>' +
    (cur ? '<button class="btn ghost" data-act="trRefresh">Read the folder again</button>' : '') +
    (d.configured && d.url ? '<a class="qbtn" href="' + esc(safeUrl(d.url)) + '" target="_blank" rel="noopener noreferrer">' + icon('arrow') + '<span>Open in Drive</span></a>' : '') + '</div>' +
    (d.readAt ? '<p class="meta">Last read ' + esc(ago(d.readAt)) + (d.cached ? ' (a saved copy; changes inside subfolders show within 30 minutes, or press Read the folder again)' : '') + '.</p>' : '') +
    '</section><section class="card"><header><h3>How the folder becomes lessons</h3></header><ul class="trhow">' +
    '<li>Each subfolder is a module. Files at the top of the folder go under “Also in the folder”.</li>' +
    '<li>Start every name with a number to set the order: <code>01 Welcome</code>, <code>02 Running a meeting</code>. The number and the file type come off the title.</li>' +
    '<li>Videos and PDFs play here. Docs, Slides and Sheets open in Google.</li>' +
    '<li>Share the folder with the club account as a Viewer, so the site can list it.</li>' +
    '<li>Officers watching need access too: share the folder with the board, or set it to anyone at the college with the link.</li></ul></section>';
}
VIEWS.training = function (sub) {
  sub = sub || 'lessons';
  var h = subtabs(sub, SUBNAV.officer.training, 'training');
  if (!TR.data && !TR.loading && !TR.err) setTimeout(function () { trLoad(false); }, 0);
  if (TR.err && !(TR.data && TR.data.configured === false) && sub !== 'setup') h += '<p class="note warn">' + esc(TR.err) + ' <button class="link" data-act="trRefresh">Try again</button></p>';
  if (sub === 'setup') return h + trSetupView();
  if (!TR.data) return h + (TR.err ? '' : '<div class="loading" aria-label="Reading the training folder"><span></span><span></span><span></span></div>');
  return h + (sub === 'progress' ? trProgressView() : trLessonsView());
};

/* ---------- watching ---------- */
function trSheet(id) {
  var l = trFind(id);
  if (!l) return '';
  var done = !!trSeen()[l.id], next = trNext(l.id);
  var player = l.src ? '<video class="trvid" data-id="' + esc(l.id) + '" controls playsinline preload="metadata"' + (l.poster ? ' poster="' + esc(l.poster) + '"' : '') + ' src="' + esc(l.src) + '"></video>'
    : '<iframe src="' + esc(l.embed) + '" title="' + esc(l.title) + '" allow="autoplay; fullscreen" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>';
  return '<header class="sh"><h3>' + esc(l.title) + '</h3></header>' +
    '<p class="meta">' + esc([l.mod, l.group, TR_KIND[l.kind]].filter(Boolean).join(' · ')) + '</p>' +
    '<div class="trplayer">' + player + '</div>' +
    (l.src ? '' : '<p class="meta">Plays from Google Drive. If it says you need access, ask for it with the account you use for Drive.</p>') +
    '<div class="sheetacts"><button class="btn' + (done ? ' ghost' : '') + '" data-act="trMark" data-id="' + esc(l.id) + '" aria-pressed="' + done + '">' + icon('check') + (done ? 'Watched' : 'Mark as watched') + '</button>' +
    (next ? '<button class="btn ghost" data-act="trPlay" data-id="' + esc(next.id) + '"' + (next.embed || next.src ? '' : ' data-open="1"') + '>Next: ' + esc(next.title) + '</button>' : '') +
    '<a class="qbtn" href="' + esc(safeUrl(l.url)) + '" target="_blank" rel="noopener noreferrer">' + icon('arrow') + '<span>Open in Drive</span></a></div>';
}
ACT_EXT.trPlay = function (el, d) {
  var l = trFind(d.id);
  if (!l) return;
  if (!(l.embed || l.src)) { window.open(l.url, '_blank', 'noopener'); return; }
  TR.open = l.id;
  openSheet(trSheet(l.id), function () { return trSheet(TR.open); });
  var sh = document.querySelector('#drawer .sheet'); if (sh) sh.classList.add('wide');
};
ACT_EXT.trMark = function (el, d) {
  var me = trMeKey(), id = d.id;
  if (!TR.data || !me || TR.busy[id]) return;
  var seen = TR.data.seen || (TR.data.seen = {}), mine = seen[me] || (seen[me] = {name: M.me.name, ids: {}}), on = !mine.ids[id];
  /* Ticked at once; put back if the save fails (optimistic update). */
  if (on) mine.ids[id] = new Date().toISOString(); else delete mine.ids[id];
  TR.busy[id] = 1;
  render(); refreshSheet();
  call('trainMark', {id: id, done: on}).then(function (r) {
    delete TR.busy[id];
    if (r && r.ok) { if (on && trLessons().every(function (l) { return mine.ids[l.id]; })) toast('Every lesson done. Nice work.'); return; }
    if (on) delete mine.ids[id]; else mine.ids[id] = new Date().toISOString();
    render(); refreshSheet();
    toast((r && r.error) || 'Not saved. Try again.', true);
  });
};
ACT_EXT.trRefresh = function () { trLoad(true); render(); };
ACT_EXT.trSave = function () {
  var v = String(($('trfolder') || {}).value || '').trim();
  if (v && !/\/folders\/[\w-]{20,}|^[\w-]{20,80}$|[?&]id=[\w-]{20,}/.test(v)) return toast('Paste a Google Drive folder link.', true);
  saveCfg({trainFolder: v}, v ? 'Folder saved. Reading it now.' : 'Folder cleared.').then(function (ok) {
    if (!ok) return;
    TR.data = null; TR.err = '';
    if (v) { trLoad(true); location.hash = '#training/lessons'; } else render();
  });
};
/* A demo clip that plays to the end counts as watched. */
document.addEventListener('ended', function (e) {
  var v = e.target;
  if (!v.classList || !v.classList.contains('trvid')) return;
  var id = v.getAttribute('data-id');
  if (id && !trSeen()[id]) ACT_EXT.trMark(v, {id: id});
}, true);

/* ---------- demo ---------- */
DEMO_EXT.trainList = function (pl, s, officer) {
  if (!officer) return {ok: false, error: 'Your account is member. That action needs admin.'};
  if (!s.train) {
    var v = function (id, n, title, clip) { return {id: 'demo-' + id, n: n, title: title, kind: 'video', url: '/media/demos/' + clip + '.mp4', src: '/media/demos/' + clip + '.mp4?v=' + WATCH_V, poster: '/media/demos/' + clip + '.jpg?v=' + WATCH_V, embed: '', group: ''}; };
    var doc = function (id, n, title, kind) { return {id: 'demo-' + id, n: n, title: title, kind: kind, url: 'https://docs.google.com/', embed: '', group: ''}; };
    s.train = {seen: {'deanzacapbl@gmail.com': {name: s.me, ids: {'demo-w1': '2026-11-28T18:00:00Z', 'demo-w2': '2026-11-28T18:20:00Z'}},
                      'priya.shah@demo.example': {name: 'Priya Shah', ids: {'demo-w1': '2026-11-20T18:00:00Z', 'demo-w2': '2026-11-20T18:10:00Z', 'demo-w3': '2026-11-21T02:00:00Z', 'demo-m1': '2026-11-22T02:00:00Z'}},
                      'marcus.lee@demo.example': {name: 'Marcus Lee', ids: {'demo-w1': '2026-12-01T03:00:00Z'}}}};
    s.train.modules = [
      {id: 'dm1', n: 1, title: 'Welcome to EBOD', lessons: [v('w1', 1, 'How the chapter runs', 'overview'), v('w2', 2, 'Who does what on the board', 'orgchart'), doc('w3', 3, 'Officer handbook', 'doc')]},
      {id: 'dm2', n: 2, title: 'Running a general meeting', lessons: [v('m1', 1, 'The calendar and room bookings', 'calendar'), v('m2', 2, 'Messages and reminders', 'inbox'), doc('m3', 3, 'Meeting run-of-show template', 'slides')]},
      {id: 'dm3', n: 3, title: 'Orgs and homework', lessons: [v('o1', 1, 'Orgs and the Org Cup', 'orgs'), v('o2', 2, 'Setting and reviewing homework', 'homework')]},
      {id: 'dm4', n: 4, title: 'Competitions and consulting', lessons: [v('c1', 1, 'SFBLC from sign-up to awards', 'sfblc'), v('c2', 2, 'Client teams and PMs', 'consulting'), doc('c3', 3, 'Consulting playbook', 'doc')]}
    ];
    s.train.loose = [doc('x1', null, 'Bylaws (2026)', 'pdf')];
    s.train.loose[0].embed = ''; s.train.loose[0].kind = 'doc';
  }
  return {ok: true, configured: true, title: 'EBOD Training (demo)', url: 'https://drive.google.com/', folderId: 'demo', readAt: new Date(Date.now() - 6 * 6e4).toISOString(),
          modules: JSON.parse(JSON.stringify(s.train.modules)), loose: JSON.parse(JSON.stringify(s.train.loose)), seen: JSON.parse(JSON.stringify(s.train.seen))};
};
DEMO_EXT.trainMark = function (pl, s, officer, me, store) {
  if (!officer) return {ok: false, error: 'Your account is member. That action needs admin.'};
  DEMO_EXT.trainList(pl, s, officer);
  var k = 'deanzacapbl@gmail.com', mine = s.train.seen[k] || (s.train.seen[k] = {name: s.me, ids: {}});
  if (pl.done) mine.ids[pl.id] = new Date().toISOString(); else delete mine.ids[pl.id];
  store();
  return {ok: true, id: pl.id, done: !!pl.done};
};
