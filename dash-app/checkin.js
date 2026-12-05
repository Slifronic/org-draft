/* QR check-in. An officer opens check-in for a meeting (Attendance → QR
   check-in) and puts the code on the screen. The code changes every 30
   seconds and each one is signed by the backend, so a photo of it sent to
   someone at home stops working within about two minutes. A member scans it,
   lands on #checkin, and taps Check me in; the phone's location (if they
   allow it) is compared with the meeting's place. Check-ins land on the
   meeting's attendance as Present, or Unexcused Late after the cut-off.
   One from outside the area, or with no location, is kept and flagged for an
   officer to keep or remove (Code.gs ciStart … ciCheckIn). */
'use strict';

/* De Anza places, from OpenStreetMap building outlines (see pbl-open-rooms campus.json).
   Each radius covers its building with some room to spare (MLC is 100 x 39 m, the
   Campus Center 63 x 63 m) but stops short of the Library, 138 m from the MLC point.
   The server forgives up to 50 m more of the phone's own error. */
var CI_PLACES = [
  {id: 'mlc', name: 'MLC (Media & Learning Center)', lat: 37.320813, lng: -122.048091, r: 75},
  {id: 'bautista', name: 'Don Bautista Room (Campus Center)', lat: 37.3208, lng: -122.04549, r: 70}
];
var CI_STASH = 'orgsystem.ci';
var CI = {session: null, sessions: null, log: [], viewId: '', tokens: [], skew: 0, win: 30000, timer: null, poll: 0, err: '',
          loading: false, filter: 'all', form: null, here: null, locating: false,
          me: {state: 'ready', res: null, err: '', t: ''}};

(function () {
  /* The member's landing screen: in the router, never in the menus. */
  NAV.push({id: 'checkin', label: 'Check in', short: 'Check in', group: 'Chapter', hidden: 1});
  ICONS.checkin = '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2v2h-2zM18 18h2v2h-2zM14 18h2M18 14v2"/>';
  SUBNAV.officer.attendance = [['take', 'Take attendance'], ['checkin', 'QR check-in'], ['absent', 'Absences and tickets'], ['range', 'Over a date range']];
  /* The token from the code survives signing in (Google's redirect drops the address's #). */
  var m = location.hash.match(/^#checkin\?(?:[^#]*&)?t=([^&#]+)/);
  if (m) try { sessionStorage.setItem(CI_STASH, JSON.stringify({t: decodeURIComponent(m[1]), at: Date.now()})); } catch (e) {}
})();
var ciNavShown = navShown;
navShown = function (n) { return n.hidden ? false : ciNavShown(n); };

function ciStash() {
  try { var s = JSON.parse(sessionStorage.getItem(CI_STASH) || 'null'); if (s && s.t && Date.now() - s.at < 15 * 6e4) return s.t; } catch (e) {}
  return '';
}
function ciUnstash() {
  try { sessionStorage.removeItem(CI_STASH); } catch (e) {}
  if (/^#checkin\?/.test(location.hash)) history.replaceState(null, '', location.pathname + location.search + '#checkin');
}
BOOT_EXT.push(function () { if (ciStash() && ROUTE.view !== 'checkin') location.hash = '#checkin'; });

function ciNow() { return Date.now() + CI.skew; }
function ciLink(t) { return location.origin + '/' + (DEMO ? '?demo&as=member' : '') + '#checkin?t=' + encodeURIComponent(t); }
function ciTime(ms) { return new Date(ms).toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'}); }
function ciPlaces() { return CI_PLACES.concat((M.cfg.ciPlaces || []).filter(function (p) { return p && p.id && isFinite(p.lat) && isFinite(p.lng); })); }
var CI_FLAG = {outside: ['Outside the area', 'red'], noloc: ['No location', 'gold'], imprecise: ['Rough location', 'ink']};

/* ================= officers: Attendance → QR check-in ================= */
var ciAttBase = VIEWS.attendance;
VIEWS.attendance = function (sub) {
  sub = sub || 'take';
  var waiting = (SYNC.tickets || []).filter(ticketOpen).length;
  var oldTabs = subtabs(sub, [['take', 'Take attendance'], ['absent', 'Absences and tickets', waiting], ['range', 'Over a date range']], 'attendance');
  var full = [['take', 'Take attendance'], ['checkin', 'QR check-in'], ['absent', 'Absences and tickets', waiting], ['range', 'Over a date range']];
  if (sub === 'checkin') return head('People', 'Attendance') + subtabs(sub, full, 'attendance') + ciOfficerView();
  var h = ciAttBase(sub), tabs = subtabs(sub, full, 'attendance');
  return h.indexOf(oldTabs) > -1 ? h.replace(oldTabs, tabs) : h;
};

function ciLoad(id) {
  if (CI.loading) return Promise.resolve();
  CI.loading = true;
  return call('ciList', id ? {id: id} : null).then(function (r) {
    CI.loading = false;
    if (!(r && r.ok)) { CI.err = r && /unknown action/i.test(r.error || '') ? 'QR check-in needs the backend update (Code.gs) to be deployed.' : (r && r.error) || 'The backend did not answer.'; CI.sessions = CI.sessions || []; return; }
    CI.err = '';
    CI.skew = (r.now || Date.now()) - Date.now();
    CI.sessions = r.sessions || [];
    CI.viewId = r.id || '';
    CI.log = r.log || [];
    var open = CI.sessions.filter(function (s) { return s.open; })[0] || null;
    if (open && (!CI.session || CI.session.id !== open.id)) { CI.session = open; CI.tokens = []; ciTokens(); }
    if (!open) CI.session = null;
  });
}
function ciTokens() {
  if (!CI.session || CI.fetching) return;
  CI.fetching = true;
  call('ciTokens', {id: CI.session.id}).then(function (r) {
    CI.fetching = false;
    if (r && r.ok) { CI.tokens = r.tokens; CI.skew = r.now - Date.now(); CI.win = r.win || 30000; ciTick(true); }
    else if (r && r.closed) { CI.session = null; render(); }
  });
}
function ciCur() {
  var w = Math.floor(ciNow() / CI.win);
  return CI.tokens.filter(function (x) { return x.w === w; })[0] || null;
}
/* Once a second: swap the code when its window turns over, move the countdown,
   fetch more codes before they run out, and every 12 s ask who has checked in. */
function ciTick(force) {
  var here = ROUTE.view === 'attendance' && ROUTE.sub === 'checkin' && CI.session;
  if (!here) { clearInterval(CI.timer); CI.timer = null; return; }
  var cur = ciCur(), box = $('ciqr'), left = CI.tokens.filter(function (x) { return x.w >= Math.floor(ciNow() / CI.win); }).length;
  if (left < 5) ciTokens();
  if (box && cur && (force || box.getAttribute('data-t') !== cur.t)) {
    box.setAttribute('data-t', cur.t);
    box.innerHTML = QR.svg(ciLink(cur.t));
    if (!reduced() && box.animate) box.animate([{opacity: .35}, {opacity: 1}], {duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)'});
    var a = $('cilink'); if (a) a.href = ciLink(cur.t);
  }
  if (box && !cur) box.innerHTML = '<p class="meta">Getting a fresh code…</p>';
  var bar = $('cibar'), into = (ciNow() % CI.win) / CI.win;
  if (bar) bar.style.transform = 'scaleX(' + (1 - into).toFixed(3) + ')';
  var secs = $('cisecs'); if (secs) secs.textContent = Math.ceil((1 - into) * CI.win / 1000) + ' s';
  if (++CI.poll % 12 === 0 && !document.hidden) {
    var before = JSON.stringify(CI.log);
    ciLoad(CI.session.id).then(function () { if (JSON.stringify(CI.log) !== before) softRender(); });
  }
}
function ciStartTimer() {
  if (CI.timer || !CI.session) return;
  CI.timer = setInterval(ciTick, 1000);
  setTimeout(function () { ciTick(true); }, 0);
}

function ciForm() {
  if (CI.form) return CI.form;
  /* Today's meeting on the calendar sets the default start, if there is one. */
  var ev = (typeof calEvents === 'function' ? calEvents(false) : []).filter(function (e) { return e.date === today() && e.start; })[0];
  var d = new Date(), hm = pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  CI.form = {event: meetingLabel(), start: ev ? ev.start : hm, late: 10, place: 'mlc', r: CI_PLACES[0].r};
  return CI.form;
}
function ciLogRow(e) {
  var flags = (e.flags || []).filter(function (f) { return CI_FLAG[f]; }), st = e.kept ? attCodeOf(e.status) : e.s, s = attStOf(st) || ATT_ST[0];
  var p = M.byKey[e.who], review = flags.length && !e.review;
  var where = e.dist == null ? '' : e.dist < 1000 ? e.dist + ' m away' : (e.dist / 1000).toFixed(1) + ' km away';
  return '<li class="cirow' + (review ? ' rev' : '') + (e.review === 'removed' ? ' gone' : '') + '"><span class="cin">' +
    (p ? '<button class="link" data-act="profile" data-key="' + esc(p.key) + '">' + esc(e.name) + '</button>' : '<b>' + esc(e.name) + '</b>') +
    '<small>' + esc(ciTime(new Date(e.at).getTime())) + (where ? ' · ' + esc(where) : '') + (e.acc ? ' (±' + e.acc + ' m)' : '') + (e.kept ? ' · already marked' : '') + '</small></span>' +
    '<span class="chips"><span class="chip tone-' + s.tone + '">' + esc(e.review === 'removed' ? 'Removed' : s.label) + '</span>' +
    flags.map(function (f) { return '<span class="chip tone-' + CI_FLAG[f][1] + '">' + esc(CI_FLAG[f][0]) + '</span>'; }).join('') +
    (e.review === 'kept' ? '<span class="chip tone-ink">Kept' + (e.by ? ' by ' + esc(e.by.split(' ')[0]) : '') + '</span>' : '') + '</span>' +
    (review ? '<span class="ciacts"><button class="btn sm" data-act="ciReview" data-who="' + esc(e.who) + '" data-keep="1">' + icon('check') + 'Keep</button>' +
      '<button class="btn sm ghost" data-act="ciReview" data-who="' + esc(e.who) + '">' + icon('close') + 'Remove</button></span>' : '') + '</li>';
}
function ciLogCard(title, live) {
  var log = CI.log.slice().reverse(), rev = log.filter(function (e) { return (e.flags || []).length && !e.review; });
  var late = log.filter(function (e) { return e.s === 'UL' && e.review !== 'removed'; }), inN = log.filter(function (e) { return e.review !== 'removed'; }).length;
  var list = CI.filter === 'review' ? rev : CI.filter === 'late' ? late : log;
  return '<section class="card cilog"><header><h3>' + esc(title) + '</h3><span class="count">' + inN + '</span></header>' +
    '<div class="seg" role="group" aria-label="Show"><button class="' + (CI.filter === 'all' ? 'on' : '') + '" data-act="ciFilter" data-v="all">Everyone ' + inN + '</button>' +
    '<button class="' + (CI.filter === 'review' ? 'on' : '') + '" data-act="ciFilter" data-v="review">To review ' + rev.length + '</button>' +
    '<button class="' + (CI.filter === 'late' ? 'on' : '') + '" data-act="ciFilter" data-v="late">Late ' + late.length + '</button></div>' +
    (list.length ? '<ul class="cilist">' + list.map(ciLogRow).join('') + '</ul>'
      : empty(CI.filter === 'review' ? 'Nothing to review' : live ? 'Nobody yet' : 'No check-ins', live && CI.filter === 'all' ? 'Names show up here as people scan. This list refreshes on its own.' : '')) +
    '<p class="meta">Check-ins go on this meeting’s attendance as they come in. Flagged ones stay until you keep or remove them.</p></section>';
}
function ciOfficerView() {
  if (!CI.sessions && !CI.loading) setTimeout(function () { ciLoad().then(function () { if (ROUTE.sub === 'checkin') render(); }); }, 0);
  if (!CI.sessions) return '<div class="loading" aria-label="Loading check-in"><span></span><span></span><span></span></div>';
  var h = CI.err ? '<p class="note warn">' + esc(CI.err) + '</p>' : '';
  var s = CI.session;
  if (s) {
    ciStartTimer();
    var lateAt = s.start + s.late * 60000;
    return h + '<div class="cigrid"><section class="card ciscreen" id="ciscreen">' +
      '<div class="ciqr" id="ciqr" aria-live="off"><p class="meta">Getting a code…</p></div>' +
      '<div class="cicount" aria-hidden="true"><i id="cibar"></i></div>' +
      '<p class="cihead">Scan to check in</p>' +
      '<p class="cisub">' + esc(s.event) + ' · ' + esc(s.place.name) + '</p>' +
      '<p class="cimeta">Open your phone’s camera and point it at the code. A new code in <span id="cisecs" class="num">30 s</span>. On time until ' + esc(ciTime(lateAt)) + '.</p>' +
      '<div class="rowacts cibtns"><button class="qbtn" data-act="ciFull">' + icon('arrow') + '<span>Full screen</span></button>' +
      (DEMO ? '<a class="qbtn" id="cilink" href="#" target="_blank" rel="noopener">' + icon('link') + '<span>Open as a member (demo)</span></a>' : '') +
      '<button class="qbtn" data-act="ciEnd">' + icon('close') + '<span>End check-in</span></button></div></section>' +
      ciLogCard('Checked in', true) + '</div>';
  }
  var f = ciForm(), places = ciPlaces(), pick = places.filter(function (p) { return p.id === f.place; })[0] || (f.place === 'here' && CI.here) || places[0];
  h += '<section class="card form cisetup"><header><h3>Open check-in</h3></header>' +
    '<div class="row3"><label class="fld"><span>Meeting</span><input id="cievent" data-fk="cievent" value="' + esc(f.event) + '" maxlength="80"></label>' +
    '<label class="fld"><span>Starts at</span><input id="cistart" data-fk="cistart" type="time" value="' + esc(f.start) + '"></label>' +
    '<label class="fld"><span>Late after (minutes)</span><input id="cilate" data-fk="cilate" type="number" min="0" max="180" inputmode="numeric" value="' + esc(f.late) + '"></label></div>' +
    '<p class="meta">' + (/^Meeting \d{1,2}\/\d{1,2}$/.test(f.event) ? 'Check-ins go on the chapter’s attendance sheet too, in its ' + esc(f.event.slice(8)) + ' tab.' : 'Name it “' + esc(meetingLabel()) + '” to put check-ins on the chapter’s attendance sheet.') + '</p>' +
    '<div class="fld"><span>Where</span><div class="chips ciplaces" role="group" aria-label="Where">' + places.map(function (p) {
      return '<button type="button" class="chip tone-ink' + (f.place === p.id ? ' on' : '') + '" aria-pressed="' + (f.place === p.id) + '" data-act="ciPlace" data-v="' + esc(p.id) + '">' + esc(p.name.replace(/\s*\(.*\)$/, '')) + '</button>';
    }).join('') + '<button type="button" class="chip tone-ink' + (f.place === 'here' ? ' on' : '') + '" aria-pressed="' + (f.place === 'here') + '" data-act="ciHere">' + icon('pin') + (CI.locating ? 'Finding you…' : 'Where I am') + '</button></div></div>' +
    (pick ? '<p class="cipick">' + icon('pin') + esc(pick.name) + ' · ' + pick.lat.toFixed(5) + ', ' + pick.lng.toFixed(5) +
      ' · <a href="https://www.google.com/maps?q=' + pick.lat + ',' + pick.lng + '" target="_blank" rel="noopener noreferrer">Check on a map</a>' +
      (f.place === 'here' ? ' · <button class="link" data-act="ciSavePlace">Save this place</button>' : '') + '</p>' : '') +
    '<label class="fld cir"><span>Counts as in the room within</span><span class="cirr"><input id="cir" data-fk="cir" type="range" min="25" max="500" step="5" value="' + esc(f.r) + '"><b class="num" id="cirv">' + esc(f.r) + ' m</b></span></label>' +
    '<div class="rowacts"><button class="btn" data-act="ciStart">' + icon('checkin') + 'Show the code</button></div>' +
    '<p class="meta">Members sign in, scan, and allow their location once. Nobody is turned away: a check-in from outside the area or without a location is flagged for you to review.</p></section>';
  var past = (CI.sessions || []).filter(function (x) { return !x.open; });
  if (past.length) {
    var cur = past.filter(function (x) { return x.id === CI.viewId; })[0] || past[0];
    h += '<section class="toolbar"><select class="mini" data-act="ciPast" aria-label="Earlier check-ins">' + past.map(function (x) {
      return '<option value="' + esc(x.id) + '"' + (x.id === cur.id ? ' selected' : '') + '>' + esc(x.event) + ' · ' + esc(new Date(x.at).toLocaleDateString([], {month: 'short', day: 'numeric'})) + '</option>';
    }).join('') + '</select></section>' + (cur.id === CI.viewId ? ciLogCard('Checked in to ' + cur.event, false) : '');
  }
  return h;
};
function ciReadForm() {
  var f = ciForm();
  if ($('cievent')) f.event = clean($('cievent').value, 80).trim();
  if ($('cistart')) f.start = $('cistart').value;
  if ($('cilate')) f.late = Math.max(0, Math.min(180, parseInt($('cilate').value, 10) || 0));
  if ($('cir')) f.r = +$('cir').value || 75;
  return f;
}
document.addEventListener('input', function (e) {
  if (e.target.id === 'cir') { var v = $('cirv'); if (v) v.textContent = e.target.value + ' m'; CI.form && (CI.form.r = +e.target.value); }
});
ACT_EXT.ciPlace = function (el, d) {
  var f = ciReadForm(), p = ciPlaces().filter(function (x) { return x.id === d.v; })[0];
  f.place = d.v;
  if (p && p.r) f.r = p.r;
  render();
};
ACT_EXT.ciHere = function () {
  var f = ciReadForm();
  if (!navigator.geolocation) return toast('This browser can’t share its location.', true);
  CI.locating = true; render();
  navigator.geolocation.getCurrentPosition(function (p) {
    CI.locating = false;
    CI.here = {id: 'here', name: 'Where I was at ' + ciTime(Date.now()), lat: p.coords.latitude, lng: p.coords.longitude};
    f.place = 'here'; render();
    if (p.coords.accuracy > 100) toast('Your location is rough (±' + Math.round(p.coords.accuracy) + ' m). A preset may be closer.', true);
  }, function () { CI.locating = false; render(); toast('Location was not shared. Pick a place instead.', true); }, {enableHighAccuracy: true, timeout: 10000, maximumAge: 0});
};
ACT_EXT.ciSavePlace = function () {
  if (!CI.here) return;
  var name = clean(window.prompt('Name this place', 'Room') || '', 40).trim();
  if (!name) return;
  var p = {id: uid('pl'), name: name, lat: +CI.here.lat.toFixed(6), lng: +CI.here.lng.toFixed(6), r: ciReadForm().r};
  CI.form.place = p.id;
  saveCfg({ciPlaces: (M.cfg.ciPlaces || []).concat([p]).slice(-8)}, name + ' saved as a place.');
};
ACT_EXT.ciStart = function (el) {
  var f = ciReadForm(), place = ciPlaces().filter(function (p) { return p.id === f.place; })[0] || (f.place === 'here' ? CI.here : null);
  if (!f.event) return toast('Name the meeting first.', true);
  if (!place) return toast('Choose where the meeting is.', true);
  var st = /^\d{2}:\d{2}$/.test(f.start) ? at(today(), f.start).getTime() : Date.now();
  el.disabled = true;
  call('ciStart', {event: f.event, start: st, late: f.late, place: {name: place.name, lat: place.lat, lng: place.lng, r: f.r}}).then(function (r) {
    el.disabled = false;
    if (!(r && r.ok)) return toast(r && /unknown action/i.test(r.error || '') ? 'QR check-in needs the backend update (Code.gs) to be deployed.' : (r && r.error) || 'Not started. Try again.', true);
    CI.session = r.session; CI.tokens = r.tokens; CI.skew = r.now - Date.now(); CI.win = r.win || 30000;
    CI.log = []; CI.viewId = r.session.id; CI.filter = 'all'; CI.form = null;
    CI.sessions = [r.session].concat((CI.sessions || []).filter(function (x) { return x.id !== r.session.id; }));
    render();
  });
};
ACT_EXT.ciEnd = function () {
  var s = CI.session; if (!s) return;
  confirmSheet('End check-in for ' + s.event + '?', 'The code stops working. Everyone who checked in stays on the attendance, and you can still review flagged check-ins.', 'End check-in', function () {
    closeSheet();
    call('ciEnd', {id: s.id}).then(function (r) {
      if (!(r && r.ok)) return toast((r && r.error) || 'Not ended. Try again.', true);
      CI.session = null; clearInterval(CI.timer); CI.timer = null;
      if (document.fullscreenElement) document.exitFullscreen();
      ciLoad(s.id).then(function () { render(); reloadClub(); });
      toast('Check-in ended. ' + plural(CI.log.length, 'person', 'people') + ' checked in' + (r.synced ? ', and the attendance sheet has them.' : '.'));
    });
  });
};
ACT_EXT.ciFull = function () {
  var el = $('ciscreen');
  if (!el || !el.requestFullscreen) return toast('Full screen is not available in this browser.', true);
  if (document.fullscreenElement) document.exitFullscreen(); else el.requestFullscreen().catch(function () {});
};
ACT_EXT.ciFilter = function (el, d) { CI.filter = d.v; render(); };
CHANGE_EXT.ciPast = function (el) { ciLoad(el.value).then(render); };
ACT_EXT.ciReview = function (el, d) {
  var id = CI.viewId || (CI.session && CI.session.id), keep = !!d.keep;
  el.disabled = true;
  call('ciReview', {id: id, who: d.who, keep: keep}).then(function (r) {
    if (!(r && r.ok)) { el.disabled = false; return toast((r && r.error) || 'Not saved. Try again.', true); }
    CI.log.forEach(function (e) { if (e.who === d.who) Object.assign(e, r.entry); });
    render();
    toast(keep ? r.entry.name + ' kept.' : r.entry.name + ' taken off the attendance.');
    if (!keep) reloadClub();
  });
};

/* ================= members: #checkin ================= */
VIEWS.checkin = function () {
  var t = ROUTE.q.t || ciStash();
  /* A new code (the next meeting, or a rescan after one expired) starts over. */
  if (t && t !== CI.me.t) CI.me = {state: 'ready', res: null, err: '', t: t};
  var st = CI.me;
  var h = '<section class="card cime">';
  if (st.state === 'done') {
    var e = st.res.entry, late = e.s === 'UL' && !e.kept, flags = e.flags || [];
    h += '<span class="cidone" aria-hidden="true">' + icon('check') + '</span>' +
      '<h2>' + (st.res.already ? 'You’re already checked in' : 'You’re checked in') + '</h2>' +
      '<p class="cisub">' + esc(st.res.event) + ' · ' + esc(st.res.place) + '</p>' +
      (e.review === 'removed' ? '<p class="note warn">An officer took this check-in off. Talk to them if that’s a mistake.</p>'
        : '<p class="citime"><span class="chip tone-' + (e.kept ? 'green' : late ? 'red' : 'green') + '">' + esc(e.kept ? e.status : late ? 'Late' : 'Present') + '</span> at ' + esc(ciTime(new Date(e.at).getTime())) + '</p>') +
      (flags.indexOf('imprecise') > -1 ? '<p class="note">Your phone only shared a rough location, so an officer will confirm this check-in. ' +
          'To fix it for next time: on an iPhone, go to Settings → Privacy &amp; Security → Location Services → Safari Websites and turn on Precise Location. ' +
          'On Android, allow precise location when Chrome asks.</p>'
        : flags.indexOf('outside') > -1 ? '<p class="note">Your phone placed you outside the meeting area, so an officer will confirm this check-in.</p>'
        : flags.indexOf('noloc') > -1 ? '<p class="note">No location was shared, so an officer will confirm this check-in.</p>' : '') +
      (late && !e.review ? '<p class="meta">Running late for a reason? Open a ticket with the Discord bot and an officer can excuse it.</p>' : '') +
      '<div class="rowacts"><a class="btn ghost" href="#overview">Go to Home</a></div>';
  } else if (!t) {
    h += '<span class="cidone idle" aria-hidden="true">' + icon('checkin') + '</span><h2>Scan the code at the meeting</h2>' +
      '<p class="lede">When check-in opens, an officer puts a QR code on the screen. Point your phone’s camera at it and this page opens with the meeting filled in.</p>';
  } else {
    var busy = st.state === 'locating' || st.state === 'sending';
    h += '<span class="cidone idle" aria-hidden="true">' + icon('checkin') + '</span><h2>Check in to the meeting</h2>' +
      '<p class="lede">Your phone will ask to share its location once, so we can see you’re in the room. You can say no and still check in; an officer will confirm it.</p>' +
      (st.err ? '<p class="note warn">' + esc(st.err) + '</p>' : '') +
      '<div class="rowacts"><button class="btn cibig" data-act="ciGo"' + (busy || st.state === 'stop' ? ' disabled' : '') + '>' + icon('check') +
        (st.state === 'locating' ? 'Finding your location…' : st.state === 'sending' ? 'Checking you in…' : 'Check me in') + '</button></div>' +
      '<p class="meta">Checking in as ' + esc(M.me.name) + '.</p>';
  }
  return h + '</section>';
};
function ciSend(t, geo) {
  CI.me.state = 'sending'; render();
  call('ciCheckIn', Object.assign({t: t}, geo)).then(function (r) {
    if (r && r.ok) {
      CI.me = {state: 'done', res: r, err: '', t: t}; ciUnstash(); render();
      var mark = document.querySelector('.cidone:not(.idle)');
      if (mark && mark.animate && !reduced()) mark.animate([{transform: 'scale(.4)', opacity: 0}, {transform: 'scale(1.08)', opacity: 1, offset: .65}, {transform: 'scale(1)'}], {duration: 380, easing: 'cubic-bezier(.34,1.56,.64,1)'});
      return;
    }
    var stop = r && (r.expired || r.closed);
    CI.me = {state: stop ? 'stop' : 'ready', res: null, t: t, err: r ? (r.error || 'Not checked in. Try again.') : 'The backend did not answer. Try again.'};
    if (r && /unknown action/i.test(r.error || '')) CI.me.err = 'Check-in isn’t switched on yet. Tell an officer.';
    if (stop) ciUnstash();
    render();
  });
}
ACT_EXT.ciGo = function () {
  var t = ROUTE.q.t || ciStash();
  if (!t || CI.me.state === 'locating' || CI.me.state === 'sending') return;
  if (!window.isSecureContext || !navigator.geolocation) return ciSend(t, {geo: window.isSecureContext ? 'unavailable' : 'insecure'});
  CI.me.state = 'locating'; CI.me.err = ''; render();
  var done = false, finish = function (geo) { if (done) return; done = true; ciSend(t, geo); };
  /* Some browsers never answer when the prompt is ignored; 12 s is long enough to tap Allow. */
  setTimeout(function () { finish({geo: 'timeout'}); }, 12000);
  navigator.geolocation.getCurrentPosition(function (p) {
    finish({geo: 'ok', lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy || 0)});
  }, function (err) {
    finish({geo: err && err.code === 1 ? 'denied' : err && err.code === 3 ? 'timeout' : 'unavailable'});
  }, {enableHighAccuracy: true, timeout: 10000, maximumAge: 30000});
};

/* ================= demo ================= */
/* The demo signs nothing: a code is the session, its window and a made-up tag.
   While check-in is open, a few members "scan" each time the list refreshes. */
function ciDemoTag(sid, w) { var h = 7; String(sid + '|' + w).split('').forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) >>> 0; }); return ('demo' + h.toString(36) + 'xxxxxxxxxxxx').slice(0, 16); }
function ciDemoState(s) {
  if (s.ci) return s.ci;
  var past = {id: 'demo-past', event: 'Meeting ' + (new Date(Date.now() - 2 * 864e5).getMonth() + 1) + '/' + new Date(Date.now() - 2 * 864e5).getDate(),
              start: Date.now() - 2 * 864e5, late: 10, place: CI_PLACES[0], by: s.me, at: Date.now() - 2 * 864e5 - 6e5, until: Date.now() - 2 * 864e5 + 4 * 36e5, endedAt: Date.now() - 2 * 864e5 + 2 * 36e5};
  var log = s.people.slice(0, 31).map(function (p, i) {
    var flags = i === 7 ? ['outside'] : i === 19 ? ['noloc'] : i === 25 ? ['imprecise'] : [];
    return {who: flat(p.name), name: p.name, at: new Date(past.start + (i * 37 - 300) * 1000).toISOString(), s: i > 26 ? 'UL' : 'P', status: i > 26 ? 'Unexcused Late' : 'Present', kept: false,
            geo: i === 19 ? 'denied' : 'ok', dist: i === 7 ? 2400 : i === 19 ? null : 10 + (i * 7) % 90, acc: i === 19 ? null : i === 25 ? 380 : 12 + i % 30, flags: flags, review: i === 25 ? 'kept' : ''};
  });
  s.ci = {sessions: [past], logs: {'demo-past': log}};
  return s.ci;
}
function ciDemoPublic(x) { return Object.assign({}, x, {open: !x.endedAt && Date.now() < x.until}); }
function ciDemoTokens(sid) {
  var w0 = Math.floor(Date.now() / 30000), out = [];
  for (var i = 0; i < 20; i++) out.push({w: w0 + i, t: sid + '.' + (w0 + i).toString(36) + '.' + ciDemoTag(sid, w0 + i)});
  return out;
}
DEMO_EXT.ciList = function (pl, s, officer, me, store) {
  if (!officer) return {ok: false, error: 'Your account is member. That action needs admin.'};
  var c = ciDemoState(s), list = c.sessions.slice().reverse();
  var pick = pl.id ? list.filter(function (x) { return x.id === pl.id; })[0] : (list.filter(function (x) { return ciDemoPublic(x).open; })[0] || list[0]);
  /* Members arriving while it is open. */
  if (pick && ciDemoPublic(pick).open) {
    var log = c.logs[pick.id], hereKeys = {};
    log.forEach(function (e) { hereKeys[e.who] = 1; });
    var left = s.people.filter(function (p) { return !hereKeys[flat(p.name)]; }), n = Math.min(left.length, 1 + Math.floor(Math.random() * 3));
    for (var i = 0; i < n; i++) {
      var p = left[Math.floor(Math.random() * left.length)]; if (hereKeys[flat(p.name)]) continue;
      hereKeys[flat(p.name)] = 1;
      var r = Math.random(), late = Date.now() > pick.start + pick.late * 6e4;
      log.push({who: flat(p.name), name: p.name, at: new Date().toISOString(), s: late ? 'UL' : 'P', status: late ? 'Unexcused Late' : 'Present', kept: false,
                geo: r < .06 ? 'denied' : 'ok', dist: r < .06 ? null : r > .93 ? 1800 + Math.round(Math.random() * 3000) : Math.round(5 + Math.random() * 110),
                acc: r < .06 ? null : Math.round(8 + Math.random() * 40), flags: r < .06 ? ['noloc'] : r > .93 ? ['outside'] : [], review: ''});
      if (!s.attendance.some(function (a) { return a.EventLabel === pick.event && flat(a.MemberName) === flat(p.name); }))
        s.attendance.push({MemberName: p.name, EventLabel: pick.event, Timestamp: new Date().toISOString(), Status: late ? 'Unexcused Late' : 'Present', Note: ''});
    }
    store();
  }
  return {ok: true, now: Date.now(), sessions: list.slice(0, 12).map(ciDemoPublic), id: pick ? pick.id : '', log: pick ? JSON.parse(JSON.stringify(c.logs[pick.id] || [])) : []};
};
DEMO_EXT.ciStart = function (pl, s, officer, me, store) {
  if (!officer) return {ok: false, error: 'Your account is member. That action needs admin.'};
  var c = ciDemoState(s), now = Date.now(), ev = clean(pl.event, 80).trim();
  if (!ev) return {ok: false, error: 'Name the meeting first.'};
  c.sessions.forEach(function (x) { if (x.event === ev && !x.endedAt) x.endedAt = now; });
  var x = {id: 'd' + now.toString(36).slice(-6), event: ev, start: +pl.start || now, late: +pl.late || 0, place: pl.place, by: s.me, at: now, until: Math.max(+pl.start || now, now) + 4 * 36e5, endedAt: 0};
  c.sessions.push(x); c.logs[x.id] = []; store();
  return {ok: true, session: ciDemoPublic(x), tokens: ciDemoTokens(x.id), now: now, win: 30000};
};
DEMO_EXT.ciTokens = function (pl, s, officer) {
  if (!officer) return {ok: false};
  var x = ciDemoState(s).sessions.filter(function (y) { return y.id === pl.id; })[0];
  if (!x || !ciDemoPublic(x).open) return {ok: false, closed: true, error: 'Check-in has closed.'};
  return {ok: true, tokens: ciDemoTokens(x.id), now: Date.now(), win: 30000};
};
DEMO_EXT.ciEnd = function (pl, s, officer, me, store) {
  var x = ciDemoState(s).sessions.filter(function (y) { return y.id === pl.id; })[0];
  if (!officer || !x || x.endedAt) return {ok: false, error: 'That check-in is already closed.'};
  x.endedAt = Date.now(); store();
  return {ok: true, session: ciDemoPublic(x), synced: /^Meeting \d{1,2}\/\d{1,2}$/.test(x.event)};
};
DEMO_EXT.ciReview = function (pl, s, officer, me, store) {
  var c = ciDemoState(s), e = (c.logs[pl.id] || []).filter(function (y) { return y.who === pl.who; })[0];
  if (!officer || !e) return {ok: false, error: 'That check-in was not found.'};
  e.review = pl.keep ? 'kept' : 'removed'; e.by = s.me;
  if (!pl.keep) { var x = c.sessions.filter(function (y) { return y.id === pl.id; })[0]; s.attendance = s.attendance.filter(function (a) { return !(x && a.EventLabel === x.event && flat(a.MemberName) === e.who); }); }
  store();
  return {ok: true, entry: e};
};
DEMO_EXT.ciCheckIn = function (pl, s, officer, me, store) {
  var m = String(pl.t || '').match(/^([a-z0-9]{4,12})\.([a-z0-9]{1,10})\.([A-Za-z0-9_-]{16})$/);
  if (!m) return {ok: false, error: 'That is not a check-in code. Scan the code on the screen.'};
  var w = parseInt(m[2], 36), nowW = Math.floor(Date.now() / 30000);
  if (ciDemoTag(m[1], w) !== m[3]) return {ok: false, error: 'That code is not from this club’s check-in. Scan the code on the screen again.'};
  if (w > nowW + 1 || w < nowW - 3) return {ok: false, expired: true, error: 'That code has expired. Scan the code on the screen again.'};
  var c = ciDemoState(s), x = c.sessions.filter(function (y) { return y.id === m[1]; })[0];
  /* The member demo runs in its own tab, so it may not know the officer's session: it plays along. */
  var ev = x ? x.event : meetingLabel(), place = x ? x.place.name : CI_PLACES[0].name, start = x ? x.start : Date.now(), lateMin = x ? x.late : 10;
  var log = c.logs[m[1]] || (c.logs[m[1]] = []), had = log.filter(function (e) { return e.who === me; })[0];
  if (had) return {ok: true, already: true, event: ev, place: place, entry: had};
  var flags = [], dist = null;
  if (pl.geo !== 'ok') flags.push('noloc');
  else {
    var pc = x ? x.place : CI_PLACES[0], rad = Math.PI / 180, dLat = (pl.lat - pc.lat) * rad, dLng = (pl.lng - pc.lng) * rad;
    var hh = Math.pow(Math.sin(dLat / 2), 2) + Math.cos(pc.lat * rad) * Math.cos(pl.lat * rad) * Math.pow(Math.sin(dLng / 2), 2);
    dist = Math.round(12742000 * Math.asin(Math.min(1, Math.sqrt(hh))));
    if (dist > (pc.r || 150) + Math.min(pl.acc || 0, 50)) flags.push('outside');
    if (pl.acc > 250) flags.push('imprecise');
  }
  var late = Date.now() > start + lateMin * 6e4;
  var e = {who: me, name: s.me, at: new Date().toISOString(), s: late ? 'UL' : 'P', status: late ? 'Unexcused Late' : 'Present', kept: false, geo: pl.geo, dist: dist, acc: pl.acc || null, flags: flags, review: ''};
  log.push(e); store();
  return {ok: true, event: ev, place: place, entry: e};
};
