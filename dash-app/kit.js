/* The component kit: small pieces that make the dashboard easier to read and
   nicer to use, all plain JS on top of the existing render. Every piece is a
   port from Bryant's library (asset-library/gallery), named where it is used.
   Rules they all keep (UI-PLAYBOOK): transform/opacity only, 100-300 ms,
   ease-out, nothing replayed on an ordinary redraw, nothing under reduced
   motion (reduced(), app.js). kitAfter(fresh) runs after every render. */

var KIT = {rings: {}, slides: {}, tickId: null, last: null};

/* ---------- 1. progress ring (skiper:skiper89, vengeance:progress) ----------
   Drawn at its true value; kitAfter only animates from the value it had a
   moment ago, as snippets/ticker.md says for numbers. */
function ring(pct, tone, key) {
  var p = Math.max(0, Math.min(100, Math.round(pct || 0)));
  return '<svg class="ring' + (tone ? ' ' + tone : '') + '" viewBox="0 0 36 36" aria-hidden="true" data-ring="' + esc(key || '') + '" data-p="' + p + '">' +
    '<circle class="rt" cx="18" cy="18" r="15.5" pathLength="100"/>' +
    '<circle class="rf" cx="18" cy="18" r="15.5" pathLength="100" style="stroke-dashoffset:' + (100 - p) + '"/>' +
    '<text x="18" y="18" dy=".35em">' + p + '</text></svg>';
}
function tickRings() {
  document.querySelectorAll('svg.ring[data-ring]').forEach(function (s) {
    var key = ROUTE.view + '|' + s.getAttribute('data-ring'), to = +s.getAttribute('data-p'), from = KIT.rings[key];
    KIT.rings[key] = to;
    if (from == null || from === to || reduced()) return;
    var f = s.querySelector('.rf');
    f.style.transition = 'none'; f.style.strokeDashoffset = 100 - from;
    f.getBoundingClientRect();
    f.style.transition = ''; f.style.strokeDashoffset = 100 - to;
  });
}

/* ---------- 2. sliding indicator (vengeance:tabs, vengeance:highlight-grid) ----------
   One bar under sub-tabs, one pill inside segmented controls, gliding from
   where the choice was to where it is (object constancy). */
function slideBars() {
  var n = 0;
  document.querySelectorAll('#view .subtabs, #view .seg, #drawer .seg').forEach(function (c) {
    var on = c.querySelector(':scope > .on'); n++;
    if (!on) return;
    var bar = c.querySelector(':scope > i.slider');
    if (!bar) { bar = document.createElement('i'); bar.className = 'slider'; bar.setAttribute('aria-hidden', 'true'); c.insertBefore(bar, c.firstChild); }
    c.classList.add('slid');
    var key = ROUTE.view + '|' + (c.closest('#drawer') ? 'd' : 'v') + n, x = on.offsetLeft, w = on.offsetWidth, was = KIT.slides[key];
    KIT.slides[key] = [x, w];
    if (c.classList.contains('seg')) bar.style.borderRadius = getComputedStyle(on).borderRadius;
    var put = function (px, pw) { bar.style.transform = 'translateX(' + px + 'px)'; bar.style.width = pw + 'px'; };
    if (was && (was[0] !== x || was[1] !== w) && !reduced()) {
      bar.style.transition = 'none'; put(was[0], was[1]); bar.getBoundingClientRect(); bar.style.transition = '';
    }
    put(x, w);
  });
}

/* ---------- 3. pointer spotlight (snippet:spotlight) ----------
   Two custom properties per card; no redraw per mouse move. Desktop only. */
(function spotlight() {
  if (!window.matchMedia || !window.matchMedia('(hover: hover)').matches) return;
  var SEL = '.kpi, .navcard, .orgcard';
  document.addEventListener('pointermove', function (e) {
    var el = e.target.closest && e.target.closest(SEL); if (!el) return;
    var r = el.getBoundingClientRect();
    el.style.setProperty('--mx', (e.clientX - r.left) + 'px'); el.style.setProperty('--my', (e.clientY - r.top) + 'px');
  }, {passive: true});
  document.addEventListener('pointerout', function (e) {
    var el = e.target.closest && e.target.closest(SEL);
    if (el && !el.contains(e.relatedTarget)) el.style.setProperty('--mx', '-999px');
  });
})();

/* ---------- 4. skeleton first load (vengeance:skeleton, ux:exp-0) ----------
   The shape of Home while the first answer comes back, hidden for 300 ms so a
   quick answer shows nothing at all (ux:spinner-delay). */
function skeleton() {
  var b = function (cls) { return '<span class="sk ' + cls + '"></span>'; };
  return '<div class="skel" aria-busy="true" aria-label="Loading">' +
    '<div class="skhead">' + b('w30 h12') + b('w50 h28') + '</div>' +
    '<div class="kpis">' + [1, 2, 3, 4].map(function () { return '<div class="kpi">' + b('w40 h12') + b('w60 h28') + b('w80 h10') + '</div>'; }).join('') + '</div>' +
    '<div class="bento"><div class="card span2">' + b('w30 h16') + b('w100 h12') + b('w90 h12') + b('w70 h12') + '</div>' +
    '<div class="card">' + b('w40 h16') + b('w80 h12') + b('w60 h12') + '</div></div></div>';
}

/* ---------- 5. empty states (vengeance:empty, motion:pop-in) ----------
   An icon picked from what the message is about; good news gets a check. */
function emptyIcon(title) {
  var t = String(title || '').toLowerCase();
  if (/handed in|caught up|all done|everyone|nice|no gaps|nothing to/.test(t)) return ['check', 'ok'];
  if (/message|inbox|sent/.test(t)) return ['messages', ''];
  if (/team/.test(t)) return ['teams', ''];
  if (/homework|assignment|hand-in/.test(t)) return ['homework', ''];
  if (/org\b|orgs/.test(t)) return ['orgs', ''];
  if (/week|calendar|event|meeting|quiet/.test(t)) return ['calendar', ''];
  if (/member|people|roster|signed/.test(t)) return ['members', ''];
  if (/link/.test(t)) return ['link', ''];
  if (/checklist/.test(t)) return ['check', ''];
  return ['board', ''];
}

/* ---------- 6. avatar stacks (vengeance:elastic-stack, shared-tooltip-avatars) ----------
   Overlapping initials, each with its own colour from the name, lifting on
   hover with the name in the shared tooltip (8). */
function nameHue(s) { var h = 0; s = String(s || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return h; }
function avatarStack(names, max) {
  names = (names || []).filter(Boolean); max = max || 6;
  if (!names.length) return '';
  var shown = names.slice(0, max), more = names.length - shown.length;
  return '<span class="avstack" role="list">' + shown.map(function (n) {
    var b = String(n).split(/\s+/);
    return '<span class="av tint" role="listitem" style="--h:' + nameHue(n) + '" data-tip="' + esc(n) + '" aria-label="' + esc(n) + '">' + esc((b[0] || '?')[0] + ((b[1] || '')[0] || '')) + '</span>';
  }).join('') + (more > 0 ? '<span class="av more" role="listitem" data-tip="' + esc(names.slice(max).join(', ')) + '">+' + more + '</span>' : '') + '</span>';
}

/* ---------- 7. next up, with a live countdown ----------
   The next thing on the calendar under the greeting. The text updates every
   30 s in place; within the hour (or while it is on) a dot pulses. */
function evStart(e) {
  var m = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i.exec(e.time || '');
  if (!m) return null;
  var h = +m[1] % 12 + (/pm/i.test(m[3]) ? 12 : 0), d = new Date(e.date + 'T00:00:00');
  d.setHours(h, +(m[2] || 0), 0, 0);
  return d;
}
function nextUp(mineOnly) {
  if (typeof calEvents !== 'function') return '';
  var now = Date.now(), t0 = today(), best = null;
  calEvents(mineOnly).forEach(function (e) {
    if (e.hidden || e.src === 'due' || e.date < t0) return;
    var s = evStart(e);
    if (!s) return;
    var t = s.getTime();
    if (t < now - 90 * 60000) return;            // started over 90 min ago: treat as past
    if (!best || t < best.t) best = {e: e, t: t};
  });
  if (!best) return '';
  return '<a class="nextup" href="#calendar" data-at="' + best.t + '"><span class="nd" aria-hidden="true"></span><span class="nl">Next</span>' +
    '<span class="nt">' + esc(best.e.title) + '</span><span class="nw">' + esc(untilWords(best.t)) + '</span>' +
    (best.e.where ? '<span class="nwh">' + icon('pin') + esc(best.e.where) + '</span>' : '') + '</a>';
}
function untilWords(t) {
  var m = Math.round((t - Date.now()) / 60000);
  if (m <= 0) return 'Now';
  if (m < 60) return 'in ' + m + ' min';
  var h = Math.floor(m / 60), r = m % 60;
  if (h < 24) return 'in ' + h + 'h' + (r ? ' ' + r + 'm' : '');
  var d = Math.round(m / 1440);
  return d === 1 ? 'tomorrow' : 'in ' + d + ' days';
}
function tickNextUp() {
  document.querySelectorAll('.nextup[data-at]').forEach(function (a) {
    var t = +a.getAttribute('data-at'), m = (t - Date.now()) / 60000;
    a.querySelector('.nw').textContent = untilWords(t);
    a.classList.toggle('soon', m <= 60);
  });
}

/* ---------- 8. tooltips (vengeance:tooltip, ux:hover-delay) ----------
   For icon-only controls and avatars. The first waits 450 ms; while one was
   showing in the last second, the next appears at once. */
(function tooltips() {
  var tip = null, timer = null, lastHide = 0, cur = null;
  function label(el) {
    var t = el.getAttribute('data-tip');
    if (t) return t;
    var a = el.getAttribute('aria-label');
    return a && !el.textContent.trim() ? a : '';
  }
  function show(el) {
    var t = label(el); if (!t) return;
    if (!tip) { tip = document.createElement('div'); tip.id = 'tip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip); }
    tip.textContent = t; tip.className = 'show';
    var r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    var x = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)), y = r.top - h - 8;
    if (y < 8) { y = r.bottom + 8; tip.className = 'show below'; }
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
    cur = el;
  }
  function hide() { clearTimeout(timer); if (tip && cur) { tip.className = ''; lastHide = Date.now(); } cur = null; }
  var SEL = '[data-tip], button[aria-label], a[aria-label], .qbtn[aria-label]';
  document.addEventListener('pointerover', function (e) {
    if (e.pointerType === 'touch') return;
    var el = e.target.closest && e.target.closest(SEL);
    if (!el || el === cur || !label(el)) return;
    clearTimeout(timer);
    var warm = Date.now() - lastHide < 1000 || (cur && tip && tip.className);
    timer = setTimeout(function () { show(el); }, warm ? 0 : 450);
  });
  document.addEventListener('pointerout', function (e) {
    var el = e.target.closest && e.target.closest(SEL);
    if (el && !el.contains(e.relatedTarget)) hide();
  });
  document.addEventListener('focusin', function (e) { var el = e.target.closest && e.target.closest(SEL); if (el && el.matches(':focus-visible') && label(el)) show(el); });
  document.addEventListener('focusout', hide);
  document.addEventListener('pointerdown', hide, true);
  window.addEventListener('scroll', hide, true);
})();

/* ---------- 10. the box just ticked pops (motion:pop-in) ---------- */
document.addEventListener('change', function (e) {
  var t = e.target;
  if (t && t.type === 'checkbox' && t.checked && t.getAttribute('data-id')) KIT.ticked = t.getAttribute('data-id');
}, true);
function popTicked() {
  if (!KIT.ticked) return;
  var id = KIT.ticked; KIT.ticked = null;
  if (reduced()) return;
  var el = document.querySelector('input[type=checkbox][data-id="' + (window.CSS && CSS.escape ? CSS.escape(id) : id) + '"]');
  if (el && el.animate) el.animate([{scale: '.6'}, {scale: '1.2', offset: .55}, {scale: '1'}], {duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)'});
}

/* ---------- 11. a short staggered entrance on a new section (primitive:animated-group) ----------
   Only when a section opens, never on a redraw: this is a tool opened many
   times a day (UI-PLAYBOOK: frequency of use). */
function enterView() {
  if (reduced()) return;
  var kids = [].slice.call($('view').children, 0, 8);
  kids.forEach(function (k, i) {
    if (k.animate) k.animate([{opacity: 0, transform: 'translateY(6px)'}, {opacity: 1, transform: 'none'}],
      {duration: 200, delay: i * 25, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards'});
  });
}

/* ---------- 13. copy buttons flip to a check (vengeance:copy-button) ---------- */
document.addEventListener('pointerdown', function (e) { KIT.last = e.target.closest ? e.target.closest('button, a') : null; }, true);
document.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') KIT.last = document.activeElement; }, true);
function copiedMark() {
  var b = KIT.last;
  if (!b || !document.body.contains(b) || b.classList.contains('copied')) return;
  b.classList.add('copied');
  var ic = b.querySelector('svg.ic');
  var keep = ic ? ic.innerHTML : null;
  if (ic) ic.innerHTML = ICONS.check;
  if (ic && ic.animate && !reduced()) ic.animate([{scale: '.4'}, {scale: '1.15', offset: .6}, {scale: '1'}], {duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)'});
  setTimeout(function () { b.classList.remove('copied'); if (ic && keep != null) ic.innerHTML = keep; }, 1600);
}

/* ---------- after every render ---------- */
function kitAfter(fresh) {
  tickRings();
  slideBars();
  tickNextUp();
  popTicked();
  if (fresh) {
    enterView();
    if (!reduced()) document.querySelectorAll('#view .empty .ei').forEach(function (e) { e.classList.add('pop'); });
  }
  if (!KIT.tickId) KIT.tickId = setInterval(tickNextUp, 30000);
}
window.addEventListener('resize', function () { if (typeof ROUTE !== 'undefined' && M) slideBars(); });
