/* Links: every link the chapter's members use, in one place. Officers keep
   the list (cfg.links for members, cfg.officerLinks for officers only, which
   the backend never sends to members); links the Org System already knows
   (the sign-up form, orientation, the calendar, the linked and synced sheets)
   are added on their own and edited where they live. */
'use strict';

var LINK_GROUPS = ['Start here', 'Meetings & calendar', 'Todo & resources', 'Competitions', 'Consulting',
                   'Community', 'Forms & applications', 'Officers only'];
/* Sections renamed on 2026-12-05; links saved under the old names land in the new ones. */
var LINK_GROUP_OLD = {'Meetings & attendance': 'Meetings & calendar', 'Homework & resources': 'Todo & resources', 'SFBLC & competitions': 'Competitions', 'Dues & forms': 'Forms & applications'};
var LINK_GROUP_ICON = {'Start here': 'star', 'Meetings & calendar': 'calendar', 'Todo & resources': 'homework', 'Competitions': 'cup',
                       'Consulting': 'consulting', 'Community': 'messages', 'Forms & applications': 'lkform', 'Officers only': 'lock'};
function lkGroup(l) { var g = LINK_GROUP_OLD[l.group] || l.group; return LINK_GROUPS.indexOf(g) > -1 ? g : 'Start here'; }
var LK = {q: '', edit: null, kind: ''};
/* Each kind of link has its own colour and icon, so a list reads at a glance. */
ICONS.lkform = ICONS.lkform || '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4v2h6V4M8.5 11h7M8.5 14.5h7M8.5 18h4"/>';
ICONS.lksheet = '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 9.5h16M4 15h16M9.5 9.5V20"/>';
ICONS.lkdoc = '<path d="M6 3.5h8l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20z"/><path d="M14 3.5V8h4M9 12h6M9 15.5h6"/>';
ICONS.lkslides = '<rect x="3.5" y="5" width="17" height="11" rx="1.5"/><path d="M12 16v4M8.5 20h7"/>';
ICONS.lkdrive = '<path d="M9 4h6l6 10.5-3 5.5H6l-3-5.5z"/><path d="M9 4l6 10.5H3M15 4l-6 10.5 3 5.5"/>';
ICONS.lkchat = '<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-7l-4.5 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><circle cx="9" cy="10.5" r=".6"/><circle cx="15" cy="10.5" r=".6"/>';
ICONS.lkcam = '<rect x="4" y="4" width="16" height="16" rx="4.5"/><circle cx="12" cy="12" r="3.6"/><circle cx="16.6" cy="7.4" r=".5"/>';
ICONS.lkglobe = '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.4 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.4-3.5-8.5s1-5.9 3.5-8.5z"/>';
ICONS.lkapp = '<rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/>';
ICONS.lkvideo = '<rect x="3.5" y="6" width="12" height="12" rx="2"/><path d="M15.5 10.5l5-3v9l-5-3"/>';
var LK_KINDS = {
  App: ['lkapp', 'app', 'In the Org System'], Form: ['lkform', 'form', 'Google Form'], Sheet: ['lksheet', 'sheet', 'Google Sheet'],
  Doc: ['lkdoc', 'doc', 'Google Doc'], Slides: ['lkslides', 'slides', 'Slides'], Drive: ['lkdrive', 'drive', 'Drive folder'],
  Calendar: ['calendar', 'cal', 'Calendar'], Discord: ['lkchat', 'discord', 'Discord'], GroupMe: ['lkchat', 'groupme', 'GroupMe'],
  Instagram: ['lkcam', 'insta', 'Instagram'], Linktree: ['link', 'link', 'Linktree'], FBLA: ['cup', 'fbla', 'FBLA'], Zoom: ['lkvideo', 'zoom', 'Zoom'], Link: ['lkglobe', 'link', 'Website']
};
(function () {
  var at = 0;
  NAV.forEach(function (n, i) { if (n.id === 'calendar') at = i + 1; });
  NAV.splice(at, 0, {id: 'links', label: 'Links', short: 'Links', group: 'Chapter'});
  /* The sidebar draws icon(n.id): without this the Links row had none. */
  if (!ICONS.links) ICONS.links = ICONS.link;
})();

function lkSafe(u) { u = String(u || '').trim(); return /^https?:\/\/[^\s<>"]+$/i.test(u) || /^\/[^\s<>"]*$/.test(u) || /^#[a-z0-9\/-]+$/i.test(u) ? u : ''; }
function lkHost(u) {
  if (u.charAt(0) === '#') return 'Opens here';
  if (u.charAt(0) === '/') return location.host;
  var m = u.match(/^https?:\/\/([^/]+)/i); return m ? m[1].replace(/^www\./, '') : '';
}
/* What kind of thing a link opens, from its address. */
function lkKind(u) {
  var s = String(u);
  if (s.charAt(0) === '#' || s.charAt(0) === '/') return 'App';
  if (/docs\.google\.com\/forms|forms\.gle/.test(s)) return 'Form';
  if (/docs\.google\.com\/spreadsheets/.test(s)) return 'Sheet';
  if (/docs\.google\.com\/document/.test(s)) return 'Doc';
  if (/docs\.google\.com\/presentation/.test(s)) return 'Slides';
  if (/drive\.google\.com/.test(s)) return 'Drive';
  if (/calendar\.google\.com/.test(s)) return 'Calendar';
  if (/discord\.(gg|com)/.test(s)) return 'Discord';
  if (/instagram\.com/.test(s)) return 'Instagram';
  if (/groupme\.com/.test(s)) return 'GroupMe';
  if (/linktr\.ee/.test(s)) return 'Linktree';
  if (/fbla\.org|bluepanda/i.test(s)) return 'FBLA';
  if (/zoom\.us/.test(s)) return 'Zoom';
  return 'Link';
}
function lkSheet(id) { return 'https://docs.google.com/spreadsheets/d/' + id + '/edit'; }

/* Links the Org System already holds, so nobody has to type them twice:
   what the club's settings know, the chapter's standing links, and the
   screens of the Org System people look for most. */
var LK_CHAPTER = {
  'deanza-pbl': [
    {title: 'Discord server', url: 'https://discord.gg/qtmTRTcj9', group: 'Community', pin: true, note: 'Announcements live here. Verify with the PBL Verify bot when you join.'},
    {title: 'Instagram @deanzapbl', url: 'https://www.instagram.com/deanzapbl/', group: 'Community', pin: true, note: 'Event photos and recruitment posts.'},
    {title: 'FBLA Connect', url: 'https://connect.fbla.org/app/login', group: 'Competitions', note: 'Dues and conference sign-ups.'},
    {title: 'De Anza open rooms', url: 'https://pbl-open-rooms.vercel.app', group: 'Todo & resources', note: 'Find an empty classroom to meet or study in.'}
  ],
  /* The public demo shows the same shape with stand-in addresses. */
  demo: [
    {title: 'Discord server', url: 'https://discord.gg/example', group: 'Community', pin: true, note: 'Announcements live here. Verify with the PBL Verify bot when you join.'},
    {title: 'Instagram', url: 'https://www.instagram.com/example', group: 'Community', pin: true, note: 'Event photos and recruitment posts.'},
    {title: 'FBLA Connect', url: 'https://connect.fbla.org/app/login', group: 'Competitions', note: 'Dues and conference sign-ups.'}
  ]
};
function lkChapter() { return (M.demo ? LK_CHAPTER.demo : LK_CHAPTER[M.aff]) || []; }
function lkAuto() {
  var c = M.cfg || {}, out = [], seen = {};
  var add = function (o) { if (lkSafe(o.url) && !seen[o.url]) { seen[o.url] = 1; out.push(Object.assign({auto: true, id: 'auto:' + o.url}, o)); } };
  var sfOn = typeof sfNear === 'function' && sfNear();
  if (c.formUrl) add({title: 'Club sign-up form', url: c.formUrl, group: 'Start here', note: 'Everyone fills this in once when they join.'});
  add({title: 'Orientation', url: '/orientation', group: 'Start here', note: 'A 2½-minute tour of how the chapter and this site work.'});
  add({title: 'Your todo items', url: '#homework', group: 'Start here', note: 'Account setup and assignments, in one list.'});
  add({title: 'Your profile', url: '#profile', group: 'Start here', note: 'Photo, phone notifications and what others can see.'});
  lkChapter().forEach(function (l) { add(l); });
  /* The bare calendar address opens whoever is signed in's own calendar; only a shared one is worth listing. */
  if (c.calShare && /[?&](cid|src)=/.test(c.calShare)) add({title: 'Chapter calendar', url: c.calShare, group: 'Meetings & calendar', note: 'Add it to your own Google Calendar.'});
  add({title: 'Calendar in the Org System', url: '#calendar', group: 'Meetings & calendar'});
  add({title: 'Carpooling', url: '#carpool', group: 'Meetings & calendar', note: 'Offer seats or find a ride to a trip.'});
  if (c.rideForm && c.rideForm.formUrl) add({title: 'Carpool form', url: c.rideForm.formUrl, group: 'Meetings & calendar', note: 'For anyone who would rather not sign in.'});
  /* The SFBLC hub's links: the lasting ones always, the trip's own only around the conference. */
  (c.sfLinks || []).forEach(function (l) {
    var lasting = /intern|application/i.test(l.label) ? 'Forms & applications' : /office hours/i.test(l.label) ? 'Meetings & calendar' : '';
    if (lasting) add({title: l.label, url: l.url, group: lasting});
    else if (sfOn) add({title: 'SFBLC: ' + l.label, url: l.url, group: 'Competitions'});
  });
  (c.sbLinks || []).forEach(function (l) { add({title: 'SBLC: ' + l.label, url: l.url, group: 'Competitions'}); });
  if (sfOn) add({title: 'SFBLC hub', url: '#sfblc', group: 'Competitions', note: 'Schedule, checklist, coaching and rooms.'});
  add({title: 'SBLC hub', url: '#sblc', group: 'Competitions'});
  if (M.officer) {
    if (c.formEditUrl) add({title: 'Sign-up form (edit)', url: c.formEditUrl, group: 'Officers only', officer: true});
    if (c.sheetUrl) add({title: 'Sign-up responses', url: c.sheetUrl, group: 'Officers only', officer: true});
    if (c.rideForm && c.rideForm.formEditUrl) add({title: 'Carpool form (edit)', url: c.rideForm.formEditUrl, group: 'Officers only', officer: true});
    if (c.rideForm && c.rideForm.sheetUrl) add({title: 'Carpool responses', url: c.rideForm.sheetUrl, group: 'Officers only', officer: true});
    Object.keys(c.tripSheets || {}).forEach(function (t) {
      var ts = c.tripSheets[t], trip = (c.trips || []).filter(function (x) { return x.id === t; })[0];
      if (ts && ts.sheetUrl) add({title: 'Carpools sheet: ' + (trip ? trip.name : t === 'sfblc' ? 'SFBLC' : t === 'sblc' ? 'SBLC' : 'trip'), url: ts.sheetUrl, group: 'Officers only', officer: true});
    });
    (c.sfLinks || []).forEach(function (l) { if (!sfOn && !/intern|application|office hours/i.test(l.label)) add({title: 'SFBLC: ' + l.label, url: l.url, group: 'Officers only', officer: true, note: 'Past trip; members no longer see it.'}); });
    (typeof SOURCES !== 'undefined' ? SOURCES : []).forEach(function (s) {
      if (!s.sheet) return;
      add({title: s.label.replace(/\s*·.*$/, ''), url: lkSheet(s.sheet), group: 'Officers only', officer: true, note: 'Linked sheet: ' + (s.about || '')});
    });
    add({title: 'Hand-ins to check', url: '#homework/review', group: 'Officers only', officer: true});
    add({title: 'Club settings', url: '#club', group: 'Officers only', officer: true});
    add({title: 'Officer tools', url: '#tools', group: 'Officers only', officer: true});
  }
  return out;
}
function lkStored(officer) { return ((officer ? M.cfg.officerLinks : M.cfg.links) || []).filter(function (l) { return l && l.id && lkSafe(l.url); }); }
function lkAll() {
  var list = lkStored(false).concat(M.officer ? lkStored(true).map(function (l) { return Object.assign({officer: true}, l); }) : []);
  if (!list.length && M.demo) list = LK_DEMO;
  list = list.map(function (l) { return Object.assign({}, l, {group: lkGroup(l)}); });
  var urls = {}; list.forEach(function (l) { urls[l.url] = 1; });
  return list.concat(lkAuto().filter(function (l) { return !urls[l.url]; }));
}
function lkMatch(l, q) { return !q || (l.title + ' ' + (l.note || '') + ' ' + l.url + ' ' + l.group).toLowerCase().indexOf(q) > -1; }

function lkRow(l) {
  var ext = l.url.charAt(0) !== '/' && l.url.charAt(0) !== '#', k = lkKind(l.url), kk = LK_KINDS[k] || LK_KINDS.Link;
  return '<li class="lkrow"><span class="lkic lk-' + kk[1] + '" title="' + esc(kk[2]) + '">' + icon(kk[0]) + '</span>' +
    '<div class="lkmain"><a class="lkt" href="' + esc(l.url) + '"' + (ext ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + esc(l.title) + (ext ? icon('arrow', 'lkout') : '') + '</a>' +
    '<p class="lkmeta"><span class="lkk lk-' + kk[1] + '">' + esc(kk[2]) + '</span>' + (l.officer ? '<span class="lkwho">Officers</span>' : '') +
    (l.note ? '<span class="lknote">' + esc(l.note) + '</span>' : '') + '</p></div>' +
    '<div class="lkacts"><button class="qbtn" data-act="lkCopy" data-url="' + esc(l.url) + '" aria-label="Copy the link to ' + esc(l.title) + '">' + icon('link') + '</button>' +
    (M.officer && !l.auto ? '<button class="qbtn" data-act="lkEdit" data-id="' + esc(l.id) + '" aria-label="Edit ' + esc(l.title) + '">' + icon('edit') + '</button>' : '') +
    '</div></li>';
}
VIEWS.links = function () {
  var q = LK.q.trim().toLowerCase(), base = lkAll(), kinds = {};
  base.forEach(function (l) { var k = lkKind(l.url); kinds[k] = (kinds[k] || 0) + 1; });
  if (LK.kind && !kinds[LK.kind]) LK.kind = '';
  var all = base.filter(function (l) { return lkMatch(l, q) && (!LK.kind || lkKind(l.url) === LK.kind); });
  var h = head('Chapter', 'Links', M.officer ? '<button class="btn sm" data-act="lkNew">' + icon('plus') + 'Add a link</button>' : '');
  /* The colour key doubles as a filter: tap a kind to see only those. */
  h += '<section class="toolbar lkbar"><label class="search">' + icon('search') + '<input id="lkq" type="search" placeholder="Find a link" value="' + esc(LK.q) + '" aria-label="Find a link"></label>' +
    '<div class="lkkey" role="group" aria-label="Show one kind of link">' + Object.keys(LK_KINDS).filter(function (k) { return kinds[k]; }).map(function (k) {
      var kk = LK_KINDS[k];
      return '<button class="lkchip lk-' + kk[1] + (LK.kind === k ? ' on' : '') + '" data-act="lkKind" data-k="' + k + '" aria-pressed="' + (LK.kind === k) + '">' + icon(kk[0]) + '<span>' + esc(kk[2]) + '</span><b>' + kinds[k] + '</b></button>';
    }).join('') + '</div></section>';
  var pins = all.filter(function (l) { return l.pin && !l.officer; }), filtering = q || LK.kind, cards = '';
  if (pins.length && !filtering) cards += '<section class="card lkcard lkpins"><header><h3>' + icon('star') + 'Most used</h3></header><ul class="lklist lkpinlist">' + pins.map(lkRow).join('') + '</ul></section>';
  LINK_GROUPS.forEach(function (g) {
    var rows = all.filter(function (l) { return l.group === g && (filtering || !l.pin || l.officer); });
    if (!rows.length) return;
    cards += '<section class="card lkcard' + (g === 'Officers only' ? ' lkoff' : '') + '"><header><h3>' + icon(LINK_GROUP_ICON[g] || 'link') + esc(g) + '</h3><span class="count">' + rows.length + '</span></header>' +
      (g === 'Officers only' ? '<p class="meta lkhint">' + icon('lock') + '<span>Members never see this section.</span></p>' : '') + '<ul class="lklist">' + rows.map(lkRow).join('') + '</ul></section>';
  });
  if (!cards) return h + empty(filtering ? 'No link matches' : 'No links yet', filtering ? 'Try another word, or clear the filter.' : (M.officer ? 'Add the links members ask for most: forms, Discord, the calendar, SFBLC registration.' : 'Officers have not added any links yet.'));
  return h + '<div class="lkgrid">' + cards + '</div>';
};
ACT_EXT.lkKind = function (el, d) { LK.kind = LK.kind === d.k ? '' : d.k; render(); };
/* A few pinned links on everyone's Overview, so the usual ones are one tap away. */
var lkOverview = VIEWS.overview;
VIEWS.overview = function () {
  var base = lkOverview.apply(this, arguments), pins = lkAll().filter(function (l) { return l.pin && !l.officer; }).slice(0, 6);
  if (!pins.length) return base;
  return base + '<section class="card"><header><h3>Quick links</h3><a class="qbtn" href="#links">All links</a></header><ul class="lklist">' + pins.map(lkRow).join('') + '</ul></section>';
};

document.addEventListener('input', function (e) {
  if (e.target.id !== 'lkq') return;
  LK.q = e.target.value;
  clearTimeout(LK.t);
  LK.t = setTimeout(function () { render(); var i = $('lkq'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 160);
});
ACT_EXT.lkCopy = function (el, d) {
  var u = d.url.charAt(0) === '/' ? location.origin + d.url : d.url;
  (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { copiedMark(); toast('Link copied.'); }, function () { toast(u); });
};
function lkForm(l) {
  l = l || {group: 'Start here'};
  return '<form class="form" data-act="lkSave"' + (l.id ? ' data-id="' + esc(l.id) + '"' : '') + '><header class="sh"><h3>' + (l.id ? 'Edit link' : 'Add a link') + '</h3></header>' +
    '<label class="fld"><span>Name</span><input name="title" maxlength="80" required value="' + esc(l.title || '') + '" placeholder="Track interest form"></label>' +
    '<label class="fld"><span>Address</span><input name="url" type="url" maxlength="500" required value="' + esc(l.url || '') + '" placeholder="https://"></label>' +
    '<label class="fld"><span>Section</span><select name="group">' + LINK_GROUPS.map(function (g) { return '<option' + (g === lkGroup(l) ? ' selected' : '') + '>' + esc(g) + '</option>'; }).join('') + '</select></label>' +
    '<label class="fld"><span>Note (optional)</span><input name="note" maxlength="140" value="' + esc(l.note || '') + '" placeholder="Due Nov 6"></label>' +
    '<label class="tick"><input type="checkbox" name="pin"' + (l.pin ? ' checked' : '') + '><span>Show on everyone\'s Overview (Most used)</span></label>' +
    '<p class="meta">Links in "Officers only" are never sent to members.</p>' +
    '<div class="sheetacts"><button class="btn">Save</button>' + (l.id ? '<button type="button" class="btn ghost" data-act="lkDel" data-id="' + esc(l.id) + '">Delete</button>' : '') + '</div></form>';
}
function lkFind(id) {
  var a = lkStored(false).filter(function (l) { return l.id === id; })[0];
  if (a) return a;
  var b = lkStored(true).filter(function (l) { return l.id === id; })[0];
  return b ? Object.assign({officer: true}, b) : null;
}
ACT_EXT.lkNew = function () { openSheet(lkForm(null)); };
ACT_EXT.lkEdit = function (el, d) { var l = lkFind(d.id); if (l) openSheet(lkForm(l)); };
SUBMIT_EXT.lkSave = function (f) {
  var id = f.getAttribute('data-id'), url = lkSafe(f.url.value);
  if (!url) return toast('Use a full address starting with https://', true);
  var group = LINK_GROUPS.indexOf(f.group.value) > -1 ? f.group.value : 'Start here', officer = group === 'Officers only';
  var item = {id: id || 'lk' + Date.now().toString(36), title: clean(f.title.value, 80), url: url, group: group, note: clean(f.note.value, 140), pin: !!f.pin.checked && !officer};
  var mem = lkStored(false).filter(function (l) { return l.id !== item.id; }), off = lkStored(true).filter(function (l) { return l.id !== item.id; });
  var put = function (list) {
    var at = -1; (id ? (officer ? lkStored(true) : lkStored(false)) : []).forEach(function (l, i) { if (l.id === id) at = i; });
    if (at > -1) list.splice(at, 0, item); else list.push(item);
  };
  put(officer ? off : mem);
  closeSheet();
  saveCfg({links: mem, officerLinks: off}, id ? 'Link saved.' : 'Link added.');
};
ACT_EXT.lkDel = function (el, d) {
  var l = lkFind(d.id); if (!l) return;
  confirmSheet('Delete "' + l.title + '"?', 'It goes from the Links page for everyone.', 'Delete', function () {
    saveCfg({links: lkStored(false).filter(function (x) { return x.id !== d.id; }), officerLinks: lkStored(true).filter(function (x) { return x.id !== d.id; })}, 'Link deleted.');
  });
};
if (typeof TOOLS !== 'undefined') TOOLS.push(['Links', 'Every link members use, in one place: add, pin and sort them', '#links']);

/* The demo club's links (shown only in the demo, never saved). */
var LK_DEMO = [
  {id: 'd1', title: 'Discord server', url: 'https://discord.gg/example', group: 'Community', pin: true, note: 'Verify with the PBL Verify bot when you join.'},
  {id: 'd2', title: 'Attendance ticket (late or absent)', url: 'https://discord.com/channels/example', group: 'Meetings & calendar', pin: true, note: 'Open it before the meeting starts.'},
  {id: 'd3', title: 'Track interest form', url: 'https://forms.gle/example-track', group: 'Forms & applications', note: 'Rank consulting clients and case tracks.'},
  {id: 'd4', title: 'FBLA Connect (dues and SFBLC sign-up)', url: 'https://connect.fbla.org/app/login', group: 'Competitions', pin: true},
  {id: 'd5', title: 'Resources folder', url: 'https://drive.google.com/drive/folders/example', group: 'Todo & resources'}
];
