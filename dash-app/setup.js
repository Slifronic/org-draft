/* ---------- Todo items: setting up your account ----------
   The first card on the Todo page, for members and officers alike. It is built
   from what the Org System already knows (sign-up form sent, home-screen icon,
   phone notifications, the tour, an Org), plus a few steps only the person can
   tick (Discord, Instagram, the calendar). It can't be deleted or hidden:
   once everything is done it folds down to one line. Ticks are kept in this
   browser only. */
ICONS.homeicon = '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>';
ICONS.tour = '<path d="M4 6.5l5-2 6 2 5-2v13l-5 2-6-2-5 2z"/><path d="M9 4.5v13M15 6.5v13"/>';

function stKey(id) { return 'orgsys-setup:' + (M.aff || '') + ':' + obWho() + ':' + id; }
function stTicked(id) {
  if (M.demo) { try { return sessionStorage.getItem(stKey(id)) === '1'; } catch (e) { return false; } }
  return lsGet(stKey(id)) === '1';
}
function stTick(id, on) {
  if (M.demo) { try { on ? sessionStorage.setItem(stKey(id), '1') : sessionStorage.removeItem(stKey(id)); } catch (e) {} return; }
  lsSet(stKey(id), on ? '1' : null);
}
function stChapterUrl(re) {
  var l = (typeof lkChapter === 'function' ? lkChapter() : []).filter(function (x) { return re.test(x.url); })[0];
  return l ? l.url : '';
}
function stFormDone() {
  if (M.demo) return !obDemoNew() || !!obDemoState().form;
  if (lsGet(obFormKey()) === '1') return true;
  var me = (RAW.all && RAW.all.me) || {}, a = RAW.profile && RAW.profile.answers;
  return !!(me.formSent || (a && (a.at || a.year || a.track || a.mbti)));
}
function stDiscordDone() {
  var mine = (M.me.tags || []).some(function (t) { return /discord (verified|linked)/i.test(t.label || ''); });
  return mine || !!(typeof SYNC !== 'undefined' && SYNC.linked && SYNC.linked[M.me.key]);
}
/* Each step: id, icon, title, why, done, and how to do it (a link or an action). */
function stSteps() {
  var c = M.cfg || {}, out = [];
  var add = function (s) { s.done = !!s.done || (s.manual && stTicked(s.id)); out.push(s); };
  add({id: 'signin', ic: 'check', t: 'Sign in with your school Google account', why: 'Done: you are in.', done: true});
  if (c.formUrl || M.demo) add({id: 'form', ic: 'welcome', t: 'Fill in the club sign-up form', why: 'It puts you on the roster and in an Org. Once is enough.', done: stFormDone(),
    href: c.formUrl || '', go: 'Open the form'});
  add({id: 'home', ic: 'homeicon', t: 'Add the Org System to your home screen', why: 'It opens like an app and keeps you signed in. iPhones need it for notifications.',
    done: obLaunchedFromHome() || lsGet(obHomeKey()) === '1' || (M.demo && obDemoState().home), act: 'obHomeSheet', go: 'Show me how', manual: true});
  add({id: 'push', ic: 'bell', t: 'Turn on phone notifications', why: 'Assignments, reminders and messages from EBOD reach you right away.',
    done: PUSH.state === 'on' || M.me.reach === true, href: '#profile', go: 'Open my profile'});
  add({id: 'tour', ic: 'tour', t: 'Take the 2-minute tour', why: 'A quick look at each page and what it is for.', done: obTourSeen(), act: 'obTourAgain', go: 'Start the tour',
    alt: '/orientation', altGo: 'Orientation'});
  if (M.orgs.length && !M.officer) add({id: 'org', ic: 'orgs', t: 'Meet your Org', why: M.me.org ? 'You are in ' + M.me.org + '.' : 'Officers place you in an Org after the sign-up form. It shows here when they do.',
    done: !!M.me.org, href: '#orgs', go: 'See the Orgs'});
  var dc = stChapterUrl(/discord\./i);
  if (dc) add({id: 'discord', ic: 'lkchat', t: 'Join the Discord and verify', why: 'Announcements live there. Verify with the PBL Verify bot so officers can match you.',
    done: stDiscordDone(), href: dc, go: 'Join the server', manual: true});
  var ig = stChapterUrl(/instagram\.com/i);
  if (ig) add({id: 'insta', ic: 'lkcam', t: 'Follow the chapter on Instagram', why: 'Event photos, recruitment and reminders.', href: ig, go: 'Open Instagram', manual: true});
  add({id: 'cal', ic: 'calendar', t: 'Add the chapter calendar to yours', why: 'Meetings and events show up in your own calendar.',
    href: c.calShare && /[?&](cid|src)=/.test(c.calShare) ? c.calShare : '#calendar', go: 'Open the calendar', manual: true});
  return out;
}
function stRow(s) {
  var ext = s.href && /^https?:/.test(s.href);
  var go = s.done ? '' : s.act ? '<button class="btn sm ghost" data-act="' + s.act + '">' + esc(s.go) + '</button>' :
    s.href ? '<a class="btn sm ghost" href="' + esc(s.href) + '"' + (ext ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + esc(s.go) + (ext ? icon('arrow', 'lkout') : '') + '</a>' : '';
  if (!s.done && s.alt) go += '<a class="qbtn sm" href="' + esc(s.alt) + '">' + esc(s.altGo) + '</a>';
  /* Steps the Org System can't see are ticked by hand; the ones it can see tick themselves. */
  var box = s.manual && !(s.done && !stTicked(s.id)) ?
    '<button class="stbox" data-act="stTick" data-id="' + s.id + '" aria-pressed="' + !!s.done + '" aria-label="' + (s.done ? 'Mark not done: ' : 'Mark done: ') + esc(s.t) + '">' + icon('check') + '</button>' :
    '<span class="stbox auto" title="' + (s.done ? 'Done' : 'Ticks itself when it is done') + '">' + icon('check') + '</span>';
  return '<li class="strow' + (s.done ? ' done' : '') + '">' + box + '<span class="stic">' + icon(s.ic) + '</span>' +
    '<div class="stmain"><p class="stt">' + esc(s.t) + '</p><p class="stwhy">' + esc(s.why) + '</p></div><div class="stgo">' + go + '</div></li>';
}
function stCard() {
  var steps = stSteps(), done = steps.filter(function (s) { return s.done; }).length, all = done === steps.length;
  var list = steps.filter(function (s) { return !s.done; }).concat(steps.filter(function (s) { return s.done; }));
  var pct = Math.round(done / steps.length * 100);
  var head = '<header><div><p class="tag">' + icon('lock') + 'Always on your list</p><h3>' + (all ? 'Your account is set up' : 'Set up your account') + '</h3></div>' +
    '<div class="stprog" role="img" aria-label="' + done + ' of ' + steps.length + ' done"><span class="stbar"><i style="width:' + pct + '%"></i></span><b>' + done + '/' + steps.length + '</b></div></header>';
  var body = '<ul class="stlist">' + list.map(stRow).join('') + '</ul>';
  if (all) return '<section class="card stcard all"><details><summary>' + head + '</summary>' + body + '</details></section>';
  return '<section class="card stcard">' + head + body + '</section>';
}
function stOpen() { return stSteps().filter(function (s) { return !s.done; }).length; }
ACT_EXT.stTick = function (el, d) {
  var on = !stTicked(d.id);
  stTick(d.id, on);
  if (d.id === 'home' && on && !M.demo) lsSet(obHomeKey(), '1');
  render();
  if (on) toast(stOpen() ? 'Ticked off.' : 'All set. Your account is ready.');
};

/* The card goes first on the Todo page; officers see it above Assignments. */
var stHwBase = VIEWS.homework;
VIEWS.homework = function (sub) {
  var h = stHwBase(sub);
  if (M.officer && sub && sub !== 'list') return h;
  var at = h.indexOf('<section class="vhead') === 0 ? h.indexOf('</section>') + 10 : 0;
  if (at > 9 && h.indexOf('<div class="subtabs"', at) === at) at = h.indexOf('</div>', at) + 6;
  return h.slice(0, at) + stCard() + h.slice(at);
};
