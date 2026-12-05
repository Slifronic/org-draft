/* The dashboard's shell: loading, routing, the side and bottom navigation,
   the sheet (drawer) and every click. */
'use strict';

var ROUTE = {view: 'overview', sub: '', q: {}};
var PREV_STATS = {};

/* ---------- loading ---------- */
/* Every request to the backend costs about two seconds before it does any
   work, and a batch runs its calls one after another: the old single batch
   of eleven took about 13 s before anything fresh could show. Measured on
   the live backend (12-05): getAll alone answers in about 2.3 s, so it goes
   first and on its own, and the page paints from it. The rest goes out as
   two batches at once, balanced to finish together (about 9 s). The sync
   status loads after that (loadSync), as only the Sources page needs it.
   Members send only what a member can read. Whether this account is an
   officer comes from the copy kept on this device; a first load that turns
   out to be an officer's asks for the officer reads once getAll says so. */
var BOOT_CALLS = ['getAll', 'clubRoster', 'listSubmissions', 'msgList', 'myInbox', 'myProfile', 'extList', 'rideList', 'ticketList', 'discordList'];
var BOOT_GROUPS = {
  first: ['getAll'],
  member: [['myInbox', 'myProfile', 'rideList']],
  officer: [['clubRoster', 'listSubmissions', 'extList', 'ticketList', 'discordList', 'myProfile'], ['msgList', 'myInbox', 'rideList']]
};
function bootGroups(list) {
  return Promise.all(list.map(function (g) { return callBatch(g.map(function (a) { return {action: a}; })); })).then(function (rs) {
    var o = {};
    rs.forEach(function (r, i) { list[i].forEach(function (a, j) { o[a] = r ? r[j] : undefined; }); });
    return o;
  });
}
function bootShape(got) {
  var all = got.getAll, officer = all && RANK[all.role] >= RANK.admin, ok = function (x) { return x && x.ok ? x : null; };
  if (!all || !all.ok || all.needsAff) return {err: all && all.error ? all.error : (creds() || DEMO ? 'The backend did not answer.' : 'signin')};
  return {all: all, roster: officer ? got.clubRoster : null, subs: officer ? got.listSubmissions : null, msgs: officer ? got.msgList : null, inbox: got.myInbox, profile: got.myProfile,
          pre: {ext: officer ? ok(got.extList) : null, rides: got.rideList, status: officer ? got.syncStatus : null, tickets: officer ? got.ticketList : null, profiles: officer ? got.discordList : null}};
}
/* onFirst(raw) gets a paintable load as soon as getAll is in, so a device
   with nothing saved shows the club instead of a skeleton for the whole wait. */
function loadAll(wasOfficer, onFirst) {
  var rest = wasOfficer ? BOOT_GROUPS.officer : BOOT_GROUPS.member;
  var head = bootGroups([BOOT_GROUPS.first]), tail = bootGroups(rest);
  return head.then(function (got) {
    if (got.getAll === undefined) return null;
    var all = got.getAll;
    if (onFirst && all && all.ok && !all.needsAff) try { onFirst(bootShape(got)); } catch (e) { console.error(e); }
    var officer = all && RANK[all.role] >= RANK.admin;
    /* Officer reads this device did not expect: fetch the ones still missing. */
    var more = officer && !wasOfficer ? bootGroups(BOOT_GROUPS.officer.map(function (g) { return g.filter(function (a) { return rest[0].indexOf(a) < 0; }); }).filter(function (g) { return g.length; })) : Promise.resolve({});
    return Promise.all([tail, more]).then(function (r) { return bootShape(Object.assign(got, r[0], r[1])); });
  }).then(function (raw) { return raw || loadOneByOne(); });
}
/* The old way, for a backend without batch (or an account still joining a club). */
function loadOneByOne() {
  return call('getAll').then(function (all) {
    if (!all || !all.ok || all.needsAff) return {err: all && all.error ? all.error : (creds() || DEMO ? 'The backend did not answer.' : 'signin')};
    var officer = RANK[all.role] >= RANK.admin;
    return Promise.all([
      officer ? call('clubRoster') : null, officer ? call('listSubmissions') : null,
      officer ? call('msgList') : null, call('myInbox'), call('myProfile')
    ]).then(function (r) { return {all: all, roster: r[0], subs: r[1], msgs: r[2], inbox: r[3], profile: r[4]}; });
  });
}
/* The last load is kept on this device for the same account, so the page
   paints at once from it and then quietly swaps in the fresh copy. */
function bootSaved() {
  if (DEMO) return null;
  try {
    var s = JSON.parse(lsGet(KEYS.boot) || 'null'), w = whoKey();
    if (s && w && s.who === w && Date.now() - s.at < 7 * 864e5 && s.raw && s.raw.all) return s;
  } catch (e) {}
  return null;
}
function bootSave(raw) {
  if (DEMO) return;
  var w = whoKey(); if (!w) return;
  try {
    var j = JSON.stringify({who: w, at: Date.now(), raw: {all: raw.all, roster: raw.roster, subs: raw.subs, msgs: raw.msgs, inbox: raw.inbox, profile: raw.profile, pre: raw.pre}});
    lsSet(KEYS.boot, j.length < 3e6 ? j : null);
  } catch (e) { lsSet(KEYS.boot, null); }
}
function boot() {
  applyTheme();
  var saved = bootSaved(), painted = !!saved;
  if (saved) { start(saved.raw, true); document.body.classList.add('stale'); }
  else $('view').innerHTML = skeleton();
  var wasOfficer = saved ? RANK[saved.raw.all.role] >= RANK.admin : lsGet(KEYS.wasOfficer) === '1';
  loadAll(wasOfficer, function (first) {
    if (first.err) return;
    /* The club itself is fresh now. With a saved copy, the rest of it (roster,
       inbox...) stays on screen until the fresh rest lands; with none, the
       page paints from the club alone and fills in. */
    if (saved) start(Object.assign({}, saved.raw, {all: first.all}), true, true);
    else start(first, true);
    painted = true; document.body.classList.add('stale');
  }).then(function (raw) {
    document.body.classList.remove('stale');
    if (raw.err) { lsSet(KEYS.boot, null); return signedOut(raw.err); }
    lsSet(KEYS.wasOfficer, RANK[raw.all.role] >= RANK.admin ? '1' : null);
    bootSave(raw);
    start(raw, false, painted);
  });
}
/* cached: paint only, no requests. swap: the page is already up, so keep the
   reader's place instead of jumping to the top. */
function start(raw, cached, swap) {
  RAW = raw;
  document.body.classList.remove('out');
  BASE = JSON.parse(JSON.stringify(raw.all.config || {}));
  raw.all.config = JSON.parse(JSON.stringify(BASE));
  var pre = raw.pre || {};
  build(RAW);
  if (pre.ext) STAND.ext = pre.ext.ext || [];
  document.body.classList.toggle('officer', M.officer);
  if (swap) { ROUTE = parseHash(); softRender(); } else route();
  if (cached) return;
  loadLinked();
  loadSync(null, pre);
  if (M.officer && !pre.ext) call('extList').then(function (r) { if (r && r.ok) { STAND.ext = r.ext || []; render(); } });
  /* Feature files that need the loaded club (onboarding gates, Drive folders...) start here. */
  BOOT_EXT.forEach(function (fn) { try { fn(raw); } catch (e) { console.error(e); } });
}
/* Redraws, but never under someone typing: it waits for them to leave the field. */
function softRender() {
  var a = document.activeElement;
  if (a && $('view').contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) {
    a.addEventListener('blur', function () { setTimeout(render, 0); }, {once: true});
    return;
  }
  render();
}
function rebuild() { RAW.all.config = M.cfg; build(RAW); }
function signedOut(err) {
  document.body.classList.add('out');
  /* auth.js draws sign-in, sign-up and joining a club. */
  if (typeof authGate === 'function') return authGate(err);
  $('view').innerHTML = '<section class="signin card"><h2>Sign in to the Org System first</h2>' +
    '<p>Sign in to your Org System account, then come back to this page.</p>' +
    (err && err !== 'signin' ? '<p class="note warn">' + esc(err) + '</p>' : '') +
    '<div class="sheetacts"><a class="btn" href="/">Try again</a><a class="btn ghost" href="/?demo">Try the demo</a></div></section>';
}

/* ---------- routing ---------- */
/* The classic page's addresses (and links in old emails and notifications) open the matching screen. */
var OLD_PATHS = {intake: 'orgs/draft', roster: 'club/roster', draft: 'orgs/draft', orgs: 'orgs', teams: 'teams', attendance: 'attendance',
                 cup: 'cup', assistant: 'orgs/swaps', profile: 'profile', 'sign-up-form': 'club/form', access: 'admin/access',
                 calendar: 'calendar', homework: 'homework', 'home-screen': 'profile'};
function parseHash() {
  var oldPath = location.pathname.replace(/^\/|\/$/g, '');
  if (!location.hash && OLD_PATHS[oldPath]) history.replaceState(null, '', '/' + location.search + '#' + OLD_PATHS[oldPath]);
  var h = location.hash.replace(/^#/, ''), qi = h.indexOf('?'), q = {};
  if (qi > -1) { h.slice(qi + 1).split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); }); h = h.slice(0, qi); }
  var parts = h.split('/'), v = parts[0] || 'overview';
  if (v === 'inbox') v = 'messages';
  if (v === 'board' || v === 'orgchart') { v = 'overview'; parts = [v]; }
  /* Screens folded into another one (nav.js) open as its sub-tab. */
  if (typeof FOLD !== 'undefined' && FOLD[v]) { parts = [FOLD[v][0], FOLD[v][1]]; v = parts[0]; }
  if (!NAV.some(function (n) { return n.id === v && (!n.officer || !M || M.officer); })) v = 'overview';
  return {view: v, sub: parts[1] || '', q: q};
}
function route() {
  if (!M) return;
  ROUTE = parseHash();
  if (!ROUTE.sub) ROUTE.sub = pageFirstSub(ROUTE.view);
  if (!$('drawer').hidden) closeSheet();
  if (ROUTE.view === 'members' && ROUTE.q.tag) { MEM.tags = [ROUTE.q.tag]; MEM.open = false; }
  render(true);
}
function render(fresh) {
  if (!M) return;
  var v = ROUTE.view;
  var body = VIEWS[v] ? VIEWS[v](ROUTE.sub) : renderOverview();
  if (v === 'messages' && !M.officer) markSeen();
  var title = NAV.filter(function (n) { return n.id === v; })[0];
  $('vtitle').textContent = !M.officer && title.member ? title.member : title.label;
  $('veyebrow').textContent = title.group;
  document.title = (title.label === 'Overview' ? '' : title.label + ' · ') + 'Dashboard · ' + M.club;
  var view = $('view'), keep = keepFields(view);
  view.innerHTML = body;
  pageApply(view);
  keep();
  drawNav();
  tickStats();
  kitAfter(fresh);
  if (fresh) window.scrollTo(0, 0);
}
/* Fields edited in place (data-fk) keep what is being typed, and the focus, across a redraw. */
function keepFields(view) {
  var a = document.activeElement, focus = a && view.contains(a) ? a.getAttribute('data-fk') : null, dirty = [];
  var sel = focus && a.selectionStart != null ? [a.selectionStart, a.selectionEnd] : null;
  Array.prototype.forEach.call(view.querySelectorAll('[data-fk]'), function (el) {
    if (el.isContentEditable) { if (el.textContent.trim() !== el.getAttribute('data-was')) dirty.push([el.getAttribute('data-fk'), null, null, el.textContent]); }
    else if (el.type === 'checkbox' || el.type === 'radio') { if (el.checked !== el.defaultChecked) dirty.push([el.getAttribute('data-fk'), null, el.checked]); }
    else if (el.tagName !== 'SELECT' && el.value !== el.defaultValue) dirty.push([el.getAttribute('data-fk'), el.value]);
  });
  var find = function (fk) { return view.querySelector('[data-fk="' + (window.CSS && CSS.escape ? CSS.escape(fk) : fk) + '"]'); };
  return function () {
    dirty.forEach(function (d) { var el = find(d[0]); if (el) { if (d[3] != null) el.textContent = d[3]; else if (d[1] === null) el.checked = d[2]; else el.value = d[1]; } });
    var el = focus && find(focus);
    if (el) { el.focus({preventScroll: true}); if (sel) try { el.setSelectionRange(sel[0], sel[1]); } catch (e) {} }
  };
}
function drawNav() {
  var unread = unreadCount(), sched = M.officer ? M.msgs.filter(function (m) { return m.status === 'scheduled'; }).length : 0;
  var g = M.officer ? gaps().filter(function (x) { return x.sev === 'high'; }).length : 0;
  var badge = function (id) {
    if (id === 'messages' && unread) return '<b class="nb">' + unread + '</b>';
    if (id === 'overview' && g) return '<b class="nb bad">' + g + '</b>';
    if (id === 'messages' && sched) return '<b class="nb soft">' + sched + '</b>';
    return '';
  };
  var link = function (n, short) {
    return '<a href="#' + n.id + '" class="' + (ROUTE.view === n.id ? 'on' : '') + '"' + (ROUTE.view === n.id ? ' aria-current="page"' : '') + '>' + icon(n.id) +
      '<span>' + esc(short ? (!M.officer && n.memberShort ? n.memberShort : n.short) : (!M.officer && n.member ? n.member : n.label)) + '</span>' + badge(n.id) + '</a>';
  };
  var groups = [], side = '';
  navFor().forEach(function (n) { if (groups.indexOf(n.group) < 0) groups.push(n.group); });
  groups.forEach(function (g) {
    /* navsub.js adds each section's sub-sections under it. */
    side += '<div class="navgrp" data-g="' + esc(g) + '"><p class="navg">' + esc(g) + '</p>' + navFor().filter(function (n) { return n.group === g; }).map(function (n) {
      return typeof navItemHtml === 'function' ? navItemHtml(n, link(n, false)) : link(n, false);
    }).join('') + '</div>';
  });
  /* Redrawing keeps the sidebar where it was, then brings the current section into view. */
  var sn = $('sidenav'), top = sn.scrollTop;
  sn.innerHTML = side; sn.scrollTop = top;
  if (typeof arrNav === 'function') arrNav(sn);
  var on = sn.querySelectorAll('a.on'), last = on[on.length - 1];
  if (last && sn.scrollHeight > sn.clientHeight) {
    var r = last.getBoundingClientRect(), b = sn.getBoundingClientRect(), first = on[0].getBoundingClientRect();
    if (first.top < b.top) sn.scrollTop += first.top - b.top - 24;
    else if (r.bottom > b.bottom) sn.scrollTop += Math.min(r.bottom - b.bottom + 24, first.top - b.top - 24);
  }
  var tabs = navFor().filter(function (n) { return n.tab; }).sort(function (a, b) { return a.tab - b.tab; });
  var inMore = tabs.every(function (n) { return n.id !== ROUTE.view; });
  $('tabbar').innerHTML = tabs.map(function (n) { return link(n, true); }).join('') +
    '<button class="' + (inMore ? 'on' : '') + '" data-act="more">' + icon('more') + '<span>More</span></button>';
  $('club').textContent = M.club;
  $('who').innerHTML = avatar(M.me) + '<span><span class="pn">' + esc(M.me.name) + '</span><span class="pe">' + esc(M.officer ? (M.master ? 'Master' : 'Officer') : 'Member') + (M.demo ? ' · demo' : '') + '</span></span>';
  var db = $('demobar');
  db.hidden = !M.demo && !M.viewAs;
  if (M.viewAs && !M.demo) db.innerHTML = icon('eye') + '<span>Member view: this is what members see.</span><button class="link" data-act="viewAs">Back to officer view</button>';
  if (typeof vaButton === 'function') vaButton();
  if (M.demo) db.innerHTML = 'Demo club: nothing is saved or sent. <a href="/?demo&amp;as=officer' + location.hash + '"' + (Demo.as !== 'member' ? ' class="on"' : '') + '>Officer view</a>' +
    '<a href="/?demo&amp;as=member' + location.hash + '"' + (Demo.as === 'member' ? ' class="on"' : '') + '>Member view</a><button class="link" data-act="resetDemo">Reset</button>';
}
function unreadCount() {
  if (M.officer) return 0;
  var seen = lsGet(KEYS.seen) || '';
  return M.inbox.filter(function (m) { return String(m.at) > seen; }).length;
}
function markSeen() { if (M.inbox[0]) lsSet(KEYS.seen, String(M.inbox[0].at)); }

/* ---------- motion: counted changes, and cards below the fold rising in ---------- */
function reduced() { return document.documentElement.getAttribute('data-motion') === 'calm' || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
function setComfort(k, v) {
  lsSet(k === 'size' ? KEYS.size : KEYS.motion, v);
  var d = document.documentElement;
  if (k === 'size') { if (v === 'm') d.removeAttribute('data-size'); else d.setAttribute('data-size', v); }
  else d.setAttribute('data-motion', v);
}
/* A figure is only ever animated from the value it truly had a moment ago
   to the value it has now, so the screen never shows a number that was not
   real (snippets/ticker.md). */
function tickStats() {
  document.querySelectorAll('.stat, .kpi').forEach(function (s) {
    var el = s.querySelector('.sv, .kv'), lab = s.querySelector('.sl, .kl');
    if (!el || !lab) return;
    var key = ROUTE.view + '|' + lab.textContent, to = parseFloat(el.getAttribute('data-to'));
    if (isNaN(to) || String(to) !== el.textContent.trim()) return;
    var from = PREV_STATS[key];
    PREV_STATS[key] = to;
    if (from == null || from === to || reduced()) return;
    var t0 = performance.now(), dur = 600;
    el.textContent = from;
    (function step(now) {
      var k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = k < 1 ? Math.round(from + (to - from) * e) : to;
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  });
}
/* Cards are on screen the moment a section opens: this is a tool people open
   many times a day, so nothing fades in on scroll (UI-PLAYBOOK: frequency of use). */

/* ---------- theme ---------- */
/* The dashboard keeps its own choice (the classic page's stays the classic
   page's). Unless someone picks otherwise it wears deanzapbl.com: Φ PBL. */
var THEMES = {phi: 'Φ PBL', 'phi-light': 'PBL light', dark: 'Org dark', light: 'Org light'};
function applyTheme() {
  var t = lsGet(KEYS.dtheme) || 'phi';
  if (!THEMES[t]) t = 'phi';
  document.documentElement.setAttribute('data-theme', t);
}
function setTheme(t) { lsSet(KEYS.dtheme, t); applyTheme(); }
function cycleTheme() {
  var order = Object.keys(THEMES), cur = document.documentElement.getAttribute('data-theme') || 'phi';
  var next = order[(order.indexOf(cur) + 1) % order.length];
  setTheme(next); toast('Theme: ' + THEMES[next]);
  if (ROUTE.view === 'profile') render();
}

/* ---------- the sheet ---------- */
var SHEET_RENDER = null;
function openSheet(html, rerender) {
  SHEET_RENDER = rerender || null;
  var d = $('drawer');
  /* A sheet opened right after another closed (a confirm leading on to a
     form) must not be hidden by the old sheet's closing timer. */
  clearTimeout(closeSheet.t);
  var a = document.activeElement;
  if (d.hidden && a && a !== document.body && !d.contains(a)) openSheet.from = a;
  $('sheetbody').innerHTML = html;
  var h = d.querySelector('#sheetbody h3, #sheetbody h2');
  d.querySelector('.sheet').setAttribute('aria-label', h ? h.textContent.trim().slice(0, 80) : 'Details');
  d.hidden = false;
  document.body.classList.add('sheeted');
  requestAnimationFrame(function () { d.classList.add('open'); var f = d.querySelector('input:not([type=checkbox]),select,textarea,button.btn'); if (f) f.focus({preventScroll: true}); });
}
function refreshSheet() { if (SHEET_RENDER && !$('drawer').hidden) $('sheetbody').innerHTML = SHEET_RENDER(); }
function closeSheet() {
  var d = $('drawer');
  if (d.hidden) { SHEET_RENDER = null; EDIT = null; return; }
  d.classList.remove('open'); document.body.classList.remove('sheeted');
  clearTimeout(closeSheet.t);
  closeSheet.t = setTimeout(function () { d.hidden = true; $('sheetbody').innerHTML = ''; d.querySelector('.sheet').style.transform = ''; }, reduced() ? 0 : 220);
  SHEET_RENDER = null; EDIT = null;
  /* Keyboard users land back on what opened the sheet. */
  var from = openSheet.from; openSheet.from = null;
  if (from && document.contains(from) && from.focus) from.focus({preventScroll: true});
}
/* Tab stays inside an open sheet. */
document.addEventListener('keydown', function (e) {
  var d = $('drawer');
  if (e.key !== 'Tab' || d.hidden) return;
  var f = Array.prototype.filter.call(d.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])'),
    function (x) { return x.offsetParent !== null; });
  if (!f.length) return;
  var first = f[0], last = f[f.length - 1];
  if (!d.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
  else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
/* On a phone the sheet follows a downward drag from its top and closes on a
   long enough pull or a quick flick (UI-PLAYBOOK: fling, swipe-to-dismiss). */
(function () {
  var sh = document.querySelector('#drawer .sheet'), y0 = 0, t0 = 0, dy = 0, on = false, lastY = 0, lastT = 0, v = 0;
  if (!sh) return;
  sh.addEventListener('touchstart', function (e) {
    if (window.innerWidth > 860 || sh.scrollTop > 0 || e.touches.length !== 1) return;
    if (e.target.closest('input,textarea,select,[contenteditable="true"]')) return;
    on = true; dy = 0; v = 0; y0 = lastY = e.touches[0].clientY; t0 = lastT = e.timeStamp;
  }, {passive: true});
  sh.addEventListener('touchmove', function (e) {
    if (!on) return;
    var y = e.touches[0].clientY;
    dy = Math.max(0, y - y0);
    if (e.timeStamp > lastT) { v = (y - lastY) / (e.timeStamp - lastT); lastY = y; lastT = e.timeStamp; }
    if (dy > 0 && sh.scrollTop <= 0) { sh.style.transition = 'none'; sh.style.transform = 'translateY(' + dy + 'px)'; }
  }, {passive: true});
  sh.addEventListener('touchend', function () {
    if (!on) return;
    on = false; sh.style.transition = '';
    if (dy > sh.offsetHeight * 0.3 || (dy > 24 && v > 0.5)) { sh.style.transform = 'translateY(100%)'; closeSheet(); }
    else sh.style.transform = '';
  });
})();
function confirmSheet(title, body, label, fn) {
  CONFIRM_FN = fn;
  openSheet('<header class="sh"><h3>' + esc(title) + '</h3></header><p>' + esc(body) + '</p><div class="sheetacts"><button class="btn" data-act="confirmYes">' + esc(label) + '</button><button class="btn ghost" data-act="closeSheet">Cancel</button></div>');
}
var CONFIRM_FN = null;
/* undo: a function shown as an Undo button for 6 s (do it, offer Undo,
   instead of asking "are you sure?"). A newer toast ends the older offer. */
function toast(msg, bad, undo) {
  var t = $('toast');
  if (toast.pending) { var p = toast.pending; toast.pending = null; p(); }
  t.textContent = msg; t.className = 'show' + (bad ? ' bad' : '') + (undo ? ' act' : '');
  /* Good news gets a check that pops (motion:pop-in, exaggerated feedback). */
  if (!bad && !undo) {
    var ok = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    ok.setAttribute('class', 'ic tok'); ok.setAttribute('viewBox', '0 0 24 24'); ok.setAttribute('aria-hidden', 'true'); ok.innerHTML = ICONS.check;
    t.insertBefore(ok, t.firstChild);
    if (ok.animate && !reduced()) ok.animate([{scale: '0'}, {scale: '1.15', offset: .6}, {scale: '1'}], {duration: 320, delay: 60, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards'});
  }
  if (undo) {
    var b = document.createElement('button');
    b.type = 'button'; b.textContent = 'Undo';
    b.addEventListener('click', function () { toast.pending = null; clearTimeout(toast.t); t.className = ''; undo(); });
    t.appendChild(b);
  }
  toast.left = undo ? 6000 : 3200; toast.run();
  if (bad) shakeSheet();
}
/* As Sonner does (vengeance:sonner): the clock stops while the toast is
   hovered or holds focus, so an Undo cannot run out under the pointer. */
toast.run = function () {
  clearTimeout(toast.t); toast.at = Date.now();
  toast.t = setTimeout(function () { $('toast').className = ''; if (toast.pending) { var p = toast.pending; toast.pending = null; p(); } }, toast.left);
};
toast.hold = function () { if (!/\bshow\b/.test($('toast').className)) return; clearTimeout(toast.t); toast.left = Math.max(1200, toast.left - (Date.now() - toast.at)); };
(function holdToast() {
  var t = $('toast'); if (!t) return document.addEventListener('DOMContentLoaded', holdToast);
  t.addEventListener('pointerenter', toast.hold); t.addEventListener('focusin', toast.hold);
  t.addEventListener('pointerleave', function () { if (/\bshow\b/.test(t.className) && !t.contains(document.activeElement)) toast.run(); });
  t.addEventListener('focusout', function (e) { if (/\bshow\b/.test(t.className) && !t.contains(e.relatedTarget)) toast.run(); });
})();
/* Press feedback on everything clickable. The press is vengeance:animated-button's
   (scale .955 down, cards .98, then a release that pops 4% past its size and settles), plus a ripple
   from the point pressed (UI-PLAYBOOK: water ripples, exaggerated feedback,
   press 100-150 ms). Uses the `scale` property and a ripple layer outside the
   element, so no element's own transform, overflow or layout changes. Keys
   get the pop without the ripple. Nothing under reduced motion. */
var PRESS_SEL = 'button, .btn, .chip, .kpi, .navcard, .orgcard, .sidenav a, .tabbar a, .morenav a, .qbtn, .searchbtn, .switch, a.card, .ocp';
function pressTarget(t) {
  var el = t && t.closest ? t.closest(PRESS_SEL) : null;
  return !el || el.disabled || el.closest('#toast') || el.getAttribute('aria-disabled') === 'true' ? null : el;
}
function pressDepth(el) { return el.offsetWidth > 200 && el.offsetHeight > 70 ? .98 : .955; }
function popBack(el, from) {
  var over = from < .97 ? '1.04' : '1.012';   // pops past its size, then settles
  el.animate([{scale: String(from)}, {scale: over, offset: .45}, {scale: '1'}], {duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)'});
}
function ripple(el, x, y) {
  var r = el.getBoundingClientRect();
  if (r.width < 40 || r.height < 28) return;
  var cs = getComputedStyle(el), box = document.createElement('span'), dot = document.createElement('i');
  var d = 2 * Math.hypot(Math.max(x - r.left, r.right - x), Math.max(y - r.top, r.bottom - y));
  box.className = 'ripplebox';
  box.style.cssText = 'left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px;border-radius:' + cs.borderRadius + ';color:' + cs.color;
  dot.style.cssText = 'left:' + (x - r.left - d / 2) + 'px;top:' + (y - r.top - d / 2) + 'px;width:' + d + 'px;height:' + d + 'px';
  box.appendChild(dot); document.body.appendChild(box);
  dot.animate([{transform: 'scale(0)', opacity: .26}, {transform: 'scale(1)', opacity: 0}],
    {duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)'}).onfinish = function () { box.remove(); };
}
document.addEventListener('pointerdown', function (e) {
  if (e.button > 0 || reduced()) return;
  var el = pressTarget(e.target); if (!el || !el.animate) return;
  var depth = pressDepth(el);
  var held = el.animate([{scale: '1'}, {scale: String(depth)}], {duration: 110, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards'});
  var up = function () {
    document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', up, true);
    held.cancel(); popBack(el, depth);
  };
  document.addEventListener('pointerup', up, true); document.addEventListener('pointercancel', up, true);
  ripple(el, e.clientX, e.clientY);
}, true);
document.addEventListener('click', function (e) {
  if (e.detail !== 0 || reduced()) return;   // keyboard (Enter/Space) activation
  var el = pressTarget(e.target); if (el && el.animate) popBack(el, pressDepth(el));
}, true);
/* motion:impact-shake: a refused save shakes the open sheet once, small and
   quick, so the eye goes back to the form. Off under reduced motion. Uses the
   `translate` property so it never fights the sheet's own transform. */
function shakeSheet() {
  var d = $('drawer'); if (!d || d.hidden || reduced()) return;
  var sh = d.querySelector('.sheet'); if (!sh || !sh.animate) return;
  sh.animate([{translate: '0'}, {translate: '-6px 0'}, {translate: '5px 0'}, {translate: '-3px 0'}, {translate: '2px 0'}, {translate: '0'}],
    {duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)'});
}
/* A removal saved at once, with Undo putting the old values back. after()
   runs once the offer has passed without Undo (work that cannot be taken back). */
function saveUndo(changes, okMsg, after) {
  var before = {};
  Object.keys(changes).forEach(function (k) { before[k] = M.cfg[k] === undefined ? null : JSON.parse(JSON.stringify(M.cfg[k])); });
  return saveCfg(changes).then(function (ok) {
    if (!ok) return false;
    toast(okMsg, false, function () { saveCfg(before, 'Put back.'); });
    if (after) toast.pending = after;
    return true;
  });
}

/* ---------- saving the club record ---------- */
function saveCfg(changes, okMsg) {
  if (!M.officer) return Promise.resolve(false);
  Object.keys(changes).forEach(function (k) { M.cfg[k] = changes[k]; });
  var patch = cfgPatch(M.cfg, BASE || {});
  rebuild(); render(); refreshSheet();
  if (!patch) return Promise.resolve(true);
  return call('setConfig', patch).then(function (r) {
    if (r && r.ok && r.cfg) {
      BASE = JSON.parse(JSON.stringify(r.cfg));
      M.cfg = JSON.parse(JSON.stringify(r.cfg));
      rebuild(); render(); refreshSheet();
      if (okMsg) toast(okMsg);
      return true;
    }
    toast((r && r.error) || 'Not saved: the backend did not answer. Try again.', true);
    M.cfg = JSON.parse(JSON.stringify(BASE)); rebuild(); render();
    return false;
  });
}
function reloadMsgs() {
  return Promise.all([M.officer ? call('msgList') : null, call('myInbox')]).then(function (r) {
    if (r[0]) RAW.msgs = r[0];
    if (r[1]) RAW.inbox = r[1];
    rebuild(); render();
  });
}
function cloneTeams() { return JSON.parse(JSON.stringify(M.cfg.teams || [])); }
function findTeam(list, id) { return list.filter(function (t) { return t.id === id; })[0]; }
function offFlc(list, name) {
  list.forEach(function (t) { if (t.kind === 'flc') t.members = (t.members || []).filter(function (m) { return flat(m) !== flat(name); }); });
}

/* ---------- compose helpers ---------- */
function syncCompose() {
  var f = $('cmp'); if (!f) return;
  CMP.title = f.title.value; CMP.body = f.body.value; CMP.url = f.url.value; CMP.email = f.email.checked;
  if (f.at) CMP.at = f.at.value;
}
function compose(o) {
  CMP = Object.assign({title: '', body: '', url: '/#inbox', target: {tags: [], names: [], every: false}, email: false, when: 'now', at: ''}, o || {});
  if (location.hash === '#messages/compose') render(true); else location.hash = '#messages/compose';
}
function syncEdit() {
  var f = document.querySelector('#sheetbody form[data-act="saveItem"]'); if (!f || !EDIT) return;
  ['title', 'topic', 'label', 'date', 'start', 'end', 'where', 'who', 'note', 'coach', 'link', 'due', 'detail', 'kind', 'event'].forEach(function (k) { if (f[k]) EDIT.item[k] = f[k].value; });
  ['tentative', 'remind', 'board'].forEach(function (k) { if (f[k]) EDIT.item[k] = f[k].checked; });
}
function openEditor(kind, item, isNew) {
  EDIT = {kind: kind, item: JSON.parse(JSON.stringify(item)), isNew: isNew};
  if (!EDIT.item['for']) EDIT.item['for'] = {tags: [CONF().tag], names: []};
  openSheet(editorSheet(), editorSheet);
}
function targetOf(act) { return act.indexOf('cmp') === 0 ? CMP.target : EDIT.item['for']; }
function afterTarget(act) {
  if (act.indexOf('cmp') === 0) render(); else refreshSheet();
}

/* ---------- actions ---------- */
var RUN = {
  /* The starter for the conference on screen (SFBLC anywhere but #sblc). */
  starter: function () {
    var c = CONF(), st = c.base().starter(), ch = {};
    Object.keys(st).forEach(function (k) {
      var cur = M.cfg[c.key(k)];
      if (Array.isArray(st[k]) ? !(cur && cur.length) : !cur) ch[k] = st[k];
    });
    if (!Object.keys(ch).length) return toast('The ' + c.label + ' schedule and checklist are already set up.');
    cfSave(ch, cfInfo().name + ' starter loaded. Add times as CAPBL sends them.');
  },
  fixEvents: function () {
    var off = M.events.filter(function (e) { return SFBLC.events.indexOf(e) < 0; });
    confirmSheet('Use the ' + sfInfo().name + ' event list?', 'Events become ' + SFBLC.events.join(', ') + '. ' +
      (off.length ? off.join(' and ') + ' go away; members who ranked ' + (off.length === 1 ? 'it' : 'them') + ' keep their other choices.' : ''), 'Update the events', function () {
      saveCfg({flcEvents: SFBLC.events.slice()}, 'Events updated for ' + sfInfo().name + '.');
    });
  },
  composeReg: function () { var t = TEMPLATES[0]; compose({title: t[1], body: t[2], target: JSON.parse(JSON.stringify(t[3])), url: t[4], email: true}); },
  importTeams: function () { IMPORT.teams().catch(function (e) { toast(e.message, true); }); },
  importRooms: function () { IMPORT.rooms().catch(function (e) { toast(e.message, true); }); },
  composePush: function () {
    var ppl = M.people.filter(function (p) { return p.going && p.reach === false; });
    compose({title: 'Turn on phone notifications for SFBLC', body: 'Schedule changes and reminders go out as notifications. Open the Org System from its home-screen icon, then Profile → Phone notifications → Turn on.',
             target: {tags: [], names: ppl.map(function (p) { return p.name; }), every: false}, email: true, url: '/#profile'});
  }
};
function act(el, ev) {
  var a = el.getAttribute('data-act'), d = el.dataset;
  switch (a) {
    case 'run':
      if (d.run.indexOf('addCoaching:') === 0) { var e = d.run.slice(12); return openEditor('sfCoaching', {id: uid('k'), event: e, topic: e + ' coaching', date: today(), start: '18:00', end: '19:00', 'for': {tags: ['ev:' + e], names: []}}, true); }
      return RUN[d.run] && RUN[d.run]();
    case 'closeSheet': return closeSheet();
    case 'more':
      return openSheet('<header class="sh"><h3>Everything</h3></header><div class="morenav">' + navFor().map(function (n, i) {
        return '<div class="mcell' + (ROUTE.view === n.id ? ' on' : '') + '"><a href="#' + n.id + '" data-close class="' + (ROUTE.view === n.id ? 'on' : '') + '"><span class="nn">' + String(i + 1).padStart(2, '0') + '</span>' + icon(n.id) +
          '<span class="nl">' + esc(!M.officer && n.member ? n.member : n.label) + '</span></a>' + (typeof navMoreSubs === 'function' ? navMoreSubs(n) : '') + '</div>';
      }).join('') + '</div>');
    case 'confirmYes': { var fn = CONFIRM_FN; CONFIRM_FN = null; closeSheet(); return fn && fn(); }
    case 'theme': return cycleTheme();
    case 'resetDemo': Demo.reset(); location.reload(); return;

    /* members */
    case 'toggleFilters': MEM.open = !MEM.open; return render();
    case 'untag': MEM.tags = MEM.tags.filter(function (g) { return g !== d.tag; }); return render();
    case 'clearTags': MEM.tags = []; return render();
    case 'every': MEM.every = !MEM.every; return render();
    case 'sel': MEM.sel[d.key] = el.checked; return render();
    case 'profile': { var p = M.byKey[d.key]; if (p) openSheet(profileSheet(p), function () { return profileSheet(M.byKey[d.key]); }); return; }
    case 'messageList': {
      var keys = Object.keys(MEM.sel).filter(function (k) { return MEM.sel[k]; });
      var list = keys.length ? keys.map(function (k) { return M.byKey[k]; }).filter(Boolean) : filteredPeople();
      var all = list.length === M.people.length;
      var tgt = all ? {tags: ['all'], names: []} : !keys.length && MEM.tags.length && !MEM.q ? {tags: MEM.tags.slice(), names: [], every: MEM.every} : {tags: [], names: list.map(function (p) { return p.name; })};
      return compose({target: tgt});
    }
    case 'messageOne': { var p1 = M.byKey[d.key]; closeSheet(); return compose({target: {tags: [], names: [p1.name]}}); }
    case 'tagSel':
      return openSheet('<form class="form" data-act="tagSelSave"><header class="sh"><h3>Tag ' + plural(Object.keys(MEM.sel).filter(function (k) { return MEM.sel[k]; }).length, 'person', 'people') + '</h3></header>' +
        '<label class="fld"><span>Tag</span><input name="t" maxlength="30" required list="taglist2" placeholder="e.g. Needs a ride, Captain, Registered"></label><datalist id="taglist2">' +
        Object.keys(allCustom()).map(function (k) { return '<option value="' + esc(k) + '">'; }).join('') + '</datalist>' +
        '<p class="meta">Officer tags are only shown to officers. Messages can be sent to everyone with a tag.</p><div class="sheetacts"><button class="btn">Add tag</button></div></form>');
    case 'rmTag': {
      var mt = JSON.parse(JSON.stringify(M.cfg.memberTags || {}));
      mt[d.key] = (mt[d.key] || []).filter(function (t) { return t !== d.tag; });
      if (!mt[d.key].length) delete mt[d.key];
      return saveUndo({memberTags: mt}, 'Tag removed.');
    }
    case 'csv': {
      var rows = [['Name', 'Email', 'Year', 'Track', 'Org', 'SFBLC events', 'Tags']].concat(filteredPeople().map(function (p) {
        return [p.name, p.email, p.year ? p.year + '' : '', p.track, p.org, p.events.join('; '), (p.tags || []).map(function (t) { return t.label; }).join('; ')];
      }));
      var csv = rows.map(function (r) { return r.map(function (c) { c = String(c == null ? '' : c); if (/^[=+\-@]/.test(c)) c = "'" + c; return /[",\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(','); }).join('\n');
      var a2 = document.createElement('a');
      a2.href = URL.createObjectURL(new Blob([csv], {type: 'text/csv'})); a2.download = 'members' + (MEM.tags.length ? '-' + MEM.tags.map(tagLabel).join('-').replace(/[^A-Za-z0-9-]+/g, '') : '') + '.csv';
      document.body.appendChild(a2); a2.click(); a2.remove();
      return;
    }

    /* SFBLC */
    case 'mine': SFV.mine = d.v === '1'; return render();
    case 'new': {
      var base = {sfSchedule: {date: cfInfo().start, start: '', end: '', title: '', where: '', kind: 'general'}, sfCoaching: {date: today(), start: '18:00', end: '19:00', topic: '', coach: ''}, sfChecklist: {label: '', due: '', detail: ''}}[d.kind];
      return openEditor(d.kind, Object.assign({id: uid(d.kind === 'sfCoaching' ? 'k' : d.kind === 'sfChecklist' ? 'c' : 's')}, base), true);
    }
    case 'edit': { var it = cf(d.kind).filter(function (x) { return x.id === d.id; })[0]; if (it) openEditor(d.kind, it, false); return; }
    case 'delItem':
      return confirmSheet('Delete this?', 'It disappears for everyone, and no reminders go out for it.', 'Delete', (function (k, id) {
        return function () { cfSave(Object.fromEntries([[k, cf(k).filter(function (x) { return x.id !== id; })]]), 'Deleted.'); };
      })(EDIT.kind, EDIT.item.id));
    case 'tick': {
      var on = el.checked, id2 = d.id;
      M.myDone[id2] = on; if (!on) delete M.myDone[id2];
      if (RAW.inbox) RAW.inbox.done = M.myDone;
      return call('sfCheck', {id: id2, done: on}).then(function (r) {
        if (!(r && r.ok)) { toast('Not saved. Try again.', true); delete M.myDone[id2]; rebuild(); render(); }
        else { render(); if (on) toast('Ticked off.'); }
      });
    }
    case 'nudge': {
      var c = cf('sfChecklist').filter(function (x) { return x.id === d.id; })[0], done = {};
      (M.done[c.id] || []).forEach(function (k) { done[k] = 1; });
      var left = resolve(c['for']).filter(function (p) { return !done[p.key]; });
      return compose({title: 'Reminder: ' + c.label, body: (c.due ? 'Due ' + fmtDay(c.due) + '. ' : '') + (c.detail || '') + ' Tick it off on your dashboard once it is done.',
                      target: {tags: [], names: left.map(function (p) { return p.name; })}, url: '/#' + CONF().id + '/checklist'});
    }

    /* teams */
    case 'newTeam': {
      var evs = boardEvents();
      return openSheet('<form class="form" data-act="newTeamSave"><header class="sh"><h3>New SFBLC team</h3></header>' +
        '<label class="fld"><span>Event</span><select name="ev">' + evs.map(function (x) { return '<option' + (x === d.ev ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select></label>' +
        '<label class="fld"><span>Team name</span><input name="nm" maxlength="40" placeholder="Leave empty for “' + esc((d.ev || evs[0]) + ' ' + (M.teams.filter(function (t) { return t.kind === 'flc' && t.event === (d.ev || evs[0]); }).length + 1)) + '”"></label>' +
        '<div class="sheetacts"><button class="btn">Create team</button></div></form>');
    }
    case 'renameTeam': {
      var t0 = findTeam(M.teams, d.id);
      return openSheet('<form class="form" data-act="renameSave" data-id="' + esc(d.id) + '"><header class="sh"><h3>Rename team</h3></header>' +
        '<label class="fld"><span>Name</span><input name="nm" maxlength="40" value="' + esc(t0.name || '') + '" required></label><div class="sheetacts"><button class="btn">Save</button></div></form>');
    }
    case 'dropTeam': {
      var tl = cloneTeams().filter(function (t) { return t.id !== d.id; });
      /* As on the classic page, a team that came from a request takes the request with it. */
      return saveUndo({teams: tl}, teamName(findTeam(M.teams, d.id) || {name: 'Team'}) + ' deleted.', function () { call('deleteTeamRequest', {teamId: d.id}); });
    }
    case 'autofill': {
      var tl2 = cloneTeams(), placed = 0;
      var count = function (e) { return tl2.filter(function (t) { return t.kind === 'flc' && t.event === e; }); };
      M.people.filter(function (p) { return p.going && !p.events.length; }).forEach(function (p) {
        var choices = (p.prefs.flc || []).filter(function (e) { return boardEvents().indexOf(e) > -1; });
        for (var i = 0; i < choices.length; i++) {
          var e = choices[i], cap = capFor(M.cfg, e).max, ts = count(e);
          var t = ts.filter(function (x) { return (x.members || []).length < cap; })[0];
          if (!t && ts.length < 3) { t = {id: uid('flc'), kind: 'flc', event: e, name: e + ' ' + (ts.length + 1), members: [], track: 'k', client: '', pms: [], initiatives: [], assign: {}}; tl2.push(t); }
          if (t) { t.members.push(p.name); placed++; return; }
        }
      });
      if (!placed) return toast('No one could be placed: their ranked events are full.', true);
      return saveCfg({teams: tl2}, plural(placed, 'member') + ' placed by their highest choice with room.');
    }
    case 'cancelMsg':
      return call('msgCancel', {id: d.id}).then(function (r) { toast(r && r.ok ? 'Cancelled.' : (r && r.error) || 'Not cancelled.', !(r && r.ok)); reloadMsgs(); });
    case 'when': syncCompose(); CMP.when = d.v; return render();
    case 'tpl': {
      var tp = TEMPLATES[+d.i];
      syncCompose();
      CMP.title = tp[1]; CMP.body = tp[2]; CMP.url = tp[4];
      if (!CMP.target.tags.length && !CMP.target.names.length) CMP.target = JSON.parse(JSON.stringify(tp[3]));
      return render();
    }
  }
  if (ACT_EXT[a]) return ACT_EXT[a](el, d, ev);
  /* audience pickers: cmp* for the composer, ed* for the item editor */
  var m = /^(cmp|ed)(Rm|RmName)$/.exec(a);
  if (m) {
    if (m[1] === 'cmp') syncCompose(); else syncEdit();
    var tg = targetOf(a);
    if (m[2] === 'Rm') tg.tags = tg.tags.filter(function (g) { return g !== d.tag; });
    else tg.names = (tg.names || []).filter(function (n) { return n !== d.name; });
    return afterTarget(a);
  }
}
function change(el) {
  var a = el.getAttribute('data-act'), d = el.dataset, v = el.value;
  var m = /^(cmp|ed)(Add|Name|Every)$/.exec(a || '');
  if (m) {
    if (m[1] === 'cmp') syncCompose(); else syncEdit();
    var tg = targetOf(a);
    tg.tags = tg.tags || []; tg.names = tg.names || [];
    if (m[2] === 'Add' && v) {
      if (v === 'all') tg.tags = ['all'];
      else {
        /* Picking something narrower than "Everyone" or "Going to SFBLC" replaces it; the union would still be everyone. */
        var broad = tg.tags.length === 1 && (tg.tags[0] === 'all' || (tg.tags[0] === 'sfblc' && v !== 'sfblc') || (tg.tags[0] === 'sblc' && v !== 'sblc'));
        tg.tags = broad ? [] : tg.tags.filter(function (g) { return g !== 'all'; });
        if (tg.tags.indexOf(v) < 0) tg.tags.push(v);
      }
    }
    if (m[2] === 'Name') { var p = M.byKey[flat(v)]; if (!p) return; if (tg.names.indexOf(p.name) < 0) tg.names.push(p.name); }
    if (m[2] === 'Every') tg.every = el.checked;
    return afterTarget(a);
  }
  if (CHANGE_EXT[a]) return CHANGE_EXT[a](el, d, v);
  switch (a) {
    case 'move': {
      if (!v) return;
      var tl = cloneTeams(), from = findTeam(tl, d.team);
      from.members = from.members.filter(function (x) { return x !== d.name; });
      if (v !== '-') { offFlc(tl, d.name); findTeam(tl, v).members.push(d.name); }
      return saveUndo({teams: tl}, v === '-' ? d.name + ' taken off ' + teamName(from) + '.' : d.name + ' moved to ' + teamName(findTeam(tl, v)) + '.');
    }
    case 'addTo': case 'place': {
      if (!v) return;
      var key = a === 'place' ? d.key : v, tid = a === 'place' ? v : d.team, p2 = M.byKey[key];
      var tl3 = cloneTeams(); offFlc(tl3, p2.name);
      var t = findTeam(tl3, tid); t.members = (t.members || []).concat([p2.name]);
      return saveCfg({teams: tl3}, p2.name + ' is on ' + teamName(t) + '.');
    }
    case 'cap': {
      var info = JSON.parse(JSON.stringify(cfRaw('sfInfo') || {})), caps = info.caps || JSON.parse(JSON.stringify(CONF().base().caps));
      caps[d.ev] = [1, Math.max(1, Math.min(6, +v || 1))]; info.caps = caps;
      return cfSave({sfInfo: info}, d.ev + ': up to ' + caps[d.ev][1] + ' per team.');
    }
    case 'auto': {
      var au = sfAuto(); au[d.k] = el.checked;
      return saveCfg({sfAuto: au}, d.k === 'on' ? (el.checked ? 'Automatic messages on.' : 'Automatic messages off.') : 'Saved.');
    }
  }
}
function submit(form, e) {
  e.preventDefault();
  var a = form.getAttribute('data-act');
  if (a === 'send') {
    syncCompose();
    var who = resolve(CMP.target);
    if (!CMP.title.trim() || !who.length) return toast('Add a title and at least one person.', true);
    var later = CMP.when === 'later' && CMP.at;
    if (later && new Date(CMP.at).getTime() < Date.now() + 60000) return toast('Pick a time in the future.', true);
    var btn = form.querySelector('button[type=submit]'); btn.disabled = true;
    return call('msgSend', {title: CMP.title.trim(), body: CMP.body.trim(), url: CMP.url, target: wireTarget(CMP.target), email: CMP.email,
                            at: later ? new Date(CMP.at).toISOString() : null}).then(function (r) {
      if (!(r && r.ok)) { btn.disabled = false; return toast((r && r.error) || 'Not sent: the backend did not answer.', true); }
      toast(later ? 'Scheduled for ' + new Date(CMP.at).toLocaleString(undefined, {weekday: 'short', hour: 'numeric', minute: '2-digit'}) + '.' : 'Sending to ' + plural(who.length, 'person', 'people') + '.');
      CMP = {title: '', body: '', url: '/#inbox', target: {tags: [], names: [], every: false}, email: false, when: 'now', at: ''};
      location.hash = '#messages/log';
      reloadMsgs();
    });
  }
  if (a === 'saveItem') {
    syncEdit();
    var it = EDIT.item, k = EDIT.kind;
    ['title', 'topic', 'label', 'where', 'who', 'note', 'coach', 'detail'].forEach(function (f) { if (it[f] != null) it[f] = clean(it[f], f === 'detail' || f === 'note' ? 240 : 80); });
    if (it.link) it.link = safeUrl(it.link);
    var list = cf(k).slice(), i = list.map(function (x) { return x.id; }).indexOf(it.id);
    if (i > -1) list[i] = it; else list.push(it);
    var ch = {}; ch[k] = list;
    closeSheet();
    return cfSave(ch, 'Saved.' + (CONF().id === 'sfblc' && k !== 'sfChecklist' && it.start && it.remind !== false && sfAuto().on ? ' Reminders will go out.' : ''));
  }
  if (a === 'addTag' || a === 'tagSelSave') {
    var t = clean(form.t.value, 30).trim(); if (!t) return;
    var keys = a === 'addTag' ? [form.getAttribute('data-key')] : Object.keys(MEM.sel).filter(function (x) { return MEM.sel[x]; });
    var mt = JSON.parse(JSON.stringify(M.cfg.memberTags || {}));
    keys.forEach(function (kk) { mt[kk] = mt[kk] || []; if (mt[kk].indexOf(t) < 0) mt[kk].push(t); });
    if (a === 'tagSelSave') { closeSheet(); MEM.sel = {}; }
    return saveCfg({memberTags: mt}, '“' + t + '” added to ' + plural(keys.length, 'person', 'people') + '.');
  }
  if (a === 'newTeamSave') {
    var ev = form.ev.value, tl = cloneTeams(), n = tl.filter(function (x) { return x.kind === 'flc' && x.event === ev; }).length;
    tl.push({id: uid('flc'), kind: 'flc', event: ev, name: clean(form.nm.value, 40).trim() || ev + ' ' + (n + 1), members: [], track: 'k', client: '', pms: [], initiatives: [], assign: {}});
    closeSheet();
    return saveCfg({teams: tl}, 'Team created.');
  }
  if (SUBMIT_EXT[a]) return SUBMIT_EXT[a](form);
  if (a === 'renameSave') {
    var tl4 = cloneTeams(), tt = findTeam(tl4, form.getAttribute('data-id'));
    tt.name = clean(form.nm.value, 40).trim() || tt.name;
    closeSheet();
    return saveCfg({teams: tl4}, 'Renamed.');
  }
}

/* ---------- wiring ---------- */
document.addEventListener('click', function (e) {
  var el = e.target.closest('[data-act]');
  if (el && el.tagName !== 'SELECT' && el.tagName !== 'FORM' && !(el.tagName === 'INPUT' && el.type !== 'checkbox')) {
    if (el.tagName === 'INPUT' && el.type === 'checkbox') { if (el.getAttribute('data-act') === 'sel' || el.getAttribute('data-act') === 'tick') return act(el, e); return; }
    e.preventDefault(); return act(el, e);
  }
  /* A tag anywhere filters the members list by it. */
  var c = e.target.closest('.chip[data-tag]');
  if (c && !c.closest('.aud') && !c.closest('#sheetbody .tpls')) {
    var id = c.getAttribute('data-tag');
    if (c.closest('.filters')) { MEM.tags = MEM.tags.indexOf(id) > -1 ? MEM.tags.filter(function (g) { return g !== id; }) : MEM.tags.concat([id]); return render(); }
    MEM.tags = [id]; MEM.q = ''; closeSheet(); location.hash = '#members';
    if (ROUTE.view === 'members') render();
    return;
  }
  if (e.target.closest('.scrim') || e.target.closest('[data-close]')) closeSheet();
});
document.addEventListener('change', function (e) {
  var el = e.target;
  if (el.matches('select[data-act], input[type=number][data-act], input[data-act="auto"], input[data-act$="Every"]')) return change(el);
  if (el.matches('input[data-act$="Name"]')) return change(el);
  /* Switches and ticks whose screen registered a change handler (the linked-sheet switches, for one). */
  if (el.matches('input[type=checkbox][data-act]') && CHANGE_EXT[el.dataset.act]) return change(el);
});
document.addEventListener('submit', function (e) { var f = e.target.closest('form[data-act]'); if (f) submit(f, e); });
document.addEventListener('input', function (e) {
  var el = e.target;
  if (el.id === 'mq') {
    MEM.q = el.value;
    clearTimeout(document.mqT);
    document.mqT = setTimeout(function () {
      render();
      var i = $('mq'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
    }, 160);
  }
  var f = el.closest('#cmp');
  if (f && (el.name === 'title' || el.name === 'body')) {
    syncCompose();
    var n = document.querySelector('.notif');
    if (n) { n.querySelector('b').textContent = CMP.title || 'Title'; n.querySelector('span:last-child').textContent = (CMP.body || 'Message').slice(0, 240); }
    var cc = f.querySelector('.cc'); if (cc) cc.textContent = CMP.body.length + '/600 · notifications show the first 240';
  }
});
document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('drawer').hidden) closeSheet(); });
window.addEventListener('hashchange', route);
/* Leaving with an Undo still on offer finishes what was waiting on it. */
window.addEventListener('pagehide', function () { if (toast.pending) { var p = toast.pending; toast.pending = null; p(); } });
$('themebtn').addEventListener('click', cycleTheme);
boot();

/* ---------- no empty columns ----------
   In a card grid the last card of a row stretches over the columns left
   empty when the grid ends or a full-width card comes next, so no row ends
   in a hole (UI-PLAYBOOK: common region, proximity). It re-measures after
   every redraw and resize, since the column count changes with the width. */
function gridFill() {
  Array.prototype.forEach.call(document.querySelectorAll('#view .bento, #view .hwlist'), function (g) {
    var kids = [].filter.call(g.children, function (k) { k.style.gridColumn = ''; return k.offsetParent !== null && getComputedStyle(k).position !== 'absolute'; });
    var n = getComputedStyle(g).gridTemplateColumns.split(' ').filter(Boolean).length;
    if (n < 2) return;
    var col = 0, last = null, lastSpan = 1;
    var fill = function () { if (last && col && col < n) last.style.gridColumn = 'span ' + (lastSpan + n - col); col = 0; last = null; };
    kids.forEach(function (k) {
      var cs = getComputedStyle(k), m = /span (\d+)/.exec(cs.gridColumnStart + ' ' + cs.gridColumnEnd);
      var s = cs.gridColumnEnd === '-1' ? n : Math.min(m ? +m[1] : 1, n);
      if (col + s > n) fill();
      col += s; last = k; lastSpan = s;
      if (col >= n) { col = 0; last = null; }
    });
    fill();
  });
}
(function () {
  var t = 0, soon = function () { cancelAnimationFrame(t); t = requestAnimationFrame(gridFill); };
  var attach = function () {
    var v = document.getElementById('view');
    if (!v) return document.addEventListener('DOMContentLoaded', attach, {once: true});
    if (window.MutationObserver) new MutationObserver(soon).observe(v, {childList: true, subtree: true});
    soon();
  };
  attach();
  window.addEventListener('resize', soon);
})();
