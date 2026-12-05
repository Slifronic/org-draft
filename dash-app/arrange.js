/* Drag to rearrange, for officers while Edit page is on. Grab the dotted
   handle and slide: menu sections and the pages inside them (side bar), a
   section's sub-sections (in the side bar or the tabs across the top of a
   screen), and the cards on a screen. The arrow keys move a focused handle
   too. Everything is kept on the club record, so members see the new order:
   navOrder (menu), subOrder (tabs, shared with pageedit.js) and cardOrder. */
'use strict';

ICONS.grip = '<circle cx="9" cy="6" r="1.3"/><circle cx="15" cy="6" r="1.3"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/><circle cx="9" cy="18" r="1.3"/><circle cx="15" cy="18" r="1.3"/>';
function arrOn() { return !!(M && M.officer && typeof PE !== 'undefined' && PE.on); }
function arrHandle(name) {
  return '<button type="button" class="arrh" data-arr aria-label="Move ' + esc(name) + ' (drag, or use the arrow keys)" title="Drag to move">' + icon('grip') + '</button>';
}

/* ---------- one sortable list ----------
   box: the parent; sel: which children move; done(items) saves the order.
   While dragging, the item itself stays in the list as a faded slot that
   shows where it will land, and a copy follows the pointer. */
var ARR = null;
function arrBind(box, sel, done) {
  box.setAttribute('data-arrbox', '');
  box.__arr = {sel: sel, done: done};
}
/* The list a handle belongs to: the nearest one in which it sits inside a movable item
   (a menu section is itself a list of pages, and also one item of the menu). */
function arrFind(h) {
  for (var box = h.closest('[data-arrbox]'); box; box = box.parentNode && box.parentNode.closest('[data-arrbox]')) {
    var item = h.closest(box.__arr.sel);
    while (item && item.parentNode !== box) item = item.parentNode.closest(box.__arr.sel);
    if (item && box.contains(item)) return {box: box, item: item};
  }
  return null;
}
function arrItems(box) { return Array.prototype.filter.call(box.children, function (c) { return c.matches(box.__arr.sel); }); }
function arrFlip(box, fn) {
  var items = arrItems(box), before = items.map(function (c) { return c.getBoundingClientRect(); });
  fn();
  if (typeof reduced === 'function' && reduced()) return;
  items.forEach(function (c, i) {
    if (c === (ARR && ARR.item) || !c.animate) return;
    var a = before[i], b = c.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
    if (dx || dy) c.animate([{transform: 'translate(' + dx + 'px,' + dy + 'px)'}, {transform: 'none'}], {duration: 180, easing: 'cubic-bezier(.2,.8,.2,1)'});
  });
}
document.addEventListener('pointerdown', function (e) {
  var h = e.target.closest && e.target.closest('[data-arr]');
  if (!h || e.button > 0) return;
  var f = arrFind(h);
  if (!f) return;
  var box = f.box, item = f.item;
  e.preventDefault();
  var r = item.getBoundingClientRect(), ghost = item.cloneNode(true);
  ghost.classList.add('arrfly');
  ghost.style.width = r.width + 'px'; ghost.style.height = r.height + 'px';
  ghost.style.left = r.left + 'px'; ghost.style.top = r.top + 'px';
  document.body.appendChild(ghost);
  item.classList.add('arrslot');
  document.body.classList.add('arrdrag');
  ARR = {box: box, item: item, ghost: ghost, dx: e.clientX - r.left, dy: e.clientY - r.top, start: arrItems(box).indexOf(item)};
  try { h.setPointerCapture(e.pointerId); } catch (x) {}
});
document.addEventListener('pointermove', function (e) {
  if (!ARR) return;
  ARR.ghost.style.left = (e.clientX - ARR.dx) + 'px';
  ARR.ghost.style.top = (e.clientY - ARR.dy) + 'px';
  /* The nearest other item to the pointer decides the slot. */
  var best = null, bd = Infinity;
  arrItems(ARR.box).forEach(function (c) {
    if (c === ARR.item) return;
    var r = c.getBoundingClientRect(), x = Math.max(r.left, Math.min(e.clientX, r.right)), y = Math.max(r.top, Math.min(e.clientY, r.bottom));
    var d = Math.hypot(e.clientX - x, e.clientY - y);
    if (d < bd) { bd = d; best = c; }
  });
  if (!best || bd > 60) return;
  var items = arrItems(ARR.box), i = items.indexOf(ARR.item), j = items.indexOf(best), r = best.getBoundingClientRect();
  var wide = r.width > r.height * 2.5 && ARR.box.__arr.axis !== 'x';
  var past = wide ? e.clientY > r.top + r.height / 2 : (ARR.box.__arr.axis === 'x' || r.height < 60 ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2);
  if ((j > i && !past) || (j < i && past)) return;
  arrFlip(ARR.box, function () { ARR.box.insertBefore(ARR.item, j > i ? best.nextSibling : best); });
});
function arrEnd(cancel) {
  if (!ARR) return;
  var a = ARR; ARR = null;
  a.ghost.remove();
  a.item.classList.remove('arrslot');
  document.body.classList.remove('arrdrag');
  var items = arrItems(a.box);
  if (cancel || items.indexOf(a.item) === a.start) return;
  a.box.__arr.done(items);
}
document.addEventListener('pointerup', function () { arrEnd(false); });
document.addEventListener('pointercancel', function () { arrEnd(true); });
document.addEventListener('keydown', function (e) {
  if (ARR && e.key === 'Escape') {
    var items = arrItems(ARR.box), it = ARR.item, to = items[ARR.start];
    ARR.box.insertBefore(it, items.indexOf(it) < ARR.start && to ? to.nextSibling : to);
    return arrEnd(true);
  }
  var h = e.target.closest && e.target.closest('[data-arr]');
  if (!h) return;
  var dir = {ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1}[e.key];
  if (!dir) return;
  var f = arrFind(h);
  if (!f) return;
  var box = f.box, item = f.item, items = arrItems(box), i = items.indexOf(item), j = i + dir;
  e.preventDefault();
  if (j < 0 || j >= items.length) return;
  box.insertBefore(item, dir > 0 ? items[j].nextSibling : items[j]);
  var key = h.getAttribute('aria-label');
  box.__arr.done(arrItems(box));
  setTimeout(function () { var b = document.querySelector('[data-arr][aria-label="' + key.replace(/"/g, '\\"') + '"]'); if (b) b.focus(); }, 60);
});
/* A click on a handle inside a link must not follow it. */
document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-arr]')) { e.preventDefault(); e.stopPropagation(); } }, true);

/* ---------- the side bar ---------- */
function arrNavId(el) {
  var a = el.matches('a') ? el : el.querySelector(':scope > a');
  return a ? (a.getAttribute('href') || '').replace(/^#/, '').split('/')[0] : '';
}
function arrSaveNav() {
  var sn = $('sidenav'), groups = [], items = [];
  Array.prototype.forEach.call(sn.querySelectorAll('.navgrp'), function (g) {
    groups.push(g.getAttribute('data-g'));
    arrItems(g).forEach(function (c) { var id = arrNavId(c); if (id) items.push(id); });
  });
  saveCfg({navOrder: {groups: groups, items: items}}, 'Menu order saved.');
}
function arrSaveSubs(view, ids) {
  var all = Object.assign({}, M.cfg.subOrder || {});
  all[view] = ids;
  var ch = {subOrder: all};
  if (view === 'sfblc' && M.cfg.sfOrder) ch.sfOrder = ids;
  saveCfg(ch, 'Order saved.');
}
function arrNav(sn) {
  sn.classList.toggle('arranging', arrOn());
  if (!arrOn()) return;
  arrBind(sn, '.navgrp', arrSaveNav);
  Array.prototype.forEach.call(sn.querySelectorAll('.navgrp'), function (g) {
    var head = g.querySelector('.navg');
    head.insertAdjacentHTML('afterbegin', arrHandle(g.getAttribute('data-g') + ' section'));
    arrBind(g, 'a, .navi', arrSaveNav);
    arrItems(g).forEach(function (c) {
      var a = c.matches('a') ? c : c.querySelector(':scope > a');
      if (a) a.insertAdjacentHTML('afterbegin', arrHandle(a.textContent.trim()));
    });
  });
  Array.prototype.forEach.call(sn.querySelectorAll('.navsubs'), function (box) {
    var view = arrNavId(box.parentNode);
    arrBind(box, 'a', function (items) { arrSaveSubs(view, items.map(function (a) { return a.getAttribute('href').split('/')[1]; })); });
    arrItems(box).forEach(function (a) { a.insertAdjacentHTML('afterbegin', arrHandle(a.textContent.trim())); });
  });
}

/* ---------- the screen: its tabs and its cards ---------- */
function arrView(view) {
  if (!arrOn()) return;
  var tabs = view.querySelector('.subtabs');
  if (tabs && tabs.querySelectorAll(':scope > a').length > 1) {
    var v = ROUTE.view;
    arrBind(tabs, 'a', function (items) { arrSaveSubs(v, items.map(function (a) { return (a.getAttribute('href') || '').split('/')[1]; })); });
    tabs.__arr.axis = 'x';
    tabs.classList.add('arranging');
    arrItems(tabs).forEach(function (a) { a.insertAdjacentHTML('afterbegin', arrHandle(a.textContent.trim() + ' tab')); });
  }
  /* Cards: the same groups the arrows in pageedit.js move. */
  var seen = [];
  Array.prototype.forEach.call(view.querySelectorAll('section.card, details.card'), function (c) {
    if (c.closest('.pe-bar') || !peCardKey(c) || seen.indexOf(c.parentNode) > -1) return;
    var p = c.parentNode, list = Array.prototype.filter.call(p.children, function (x) { return x.matches('section.card, details.card') && peCardKey(x); });
    seen.push(p);
    if (list.length < 2) return;
    arrBind(p, 'section.card, details.card', function () {
      var keys = Array.prototype.filter.call($('view').querySelectorAll('section.card, details.card'), function (x) { return !x.closest('.pe-bar'); }).map(peCardKey).filter(Boolean);
      var all = Object.assign({}, M.cfg.cardOrder || {}); all[peCardScope()] = keys;
      saveCfg({cardOrder: all}, 'Moved.');
    });
    list.forEach(function (x) {
      var hd = x.querySelector(':scope > header, :scope > summary');
      if (hd) hd.insertAdjacentHTML('afterbegin', arrHandle(peCardKey(x) + ' card'));
    });
  });
}
var arrPageApply = pageApply;
pageApply = function (view) { arrPageApply(view); arrView(view); };
/* Edit page turns the side bar's handles on and off too. */
var arrPageEdit = ACT_EXT.pageEdit;
ACT_EXT.pageEdit = function () { arrPageEdit.apply(this, arguments); drawNav(); };
ACT_EXT.arrNavReset = function () {
  confirmSheet('Put the menu back in its usual order?', 'Sections and pages go back to how the Org System lists them. Tab and card orders stay.', 'Reset the menu', function () {
    saveCfg({navOrder: null}, 'Menu order reset.');
  });
};
