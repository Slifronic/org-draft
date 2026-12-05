/* "View as member": an officer sees the dashboard the way a member does,
   without signing out. Only this page changes: the backend still answers as
   the officer, so a few officer-only details (notes, hidden events in the
   data) can still be in memory, but nothing officer-only is drawn. The choice
   lasts for this tab only. */
'use strict';

var VA_KEY = 'orgsystem.dash.viewas';
ICONS.eye = ICONS.eye || '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>';
function vaOn() { try { return sessionStorage.getItem(VA_KEY) === 'member'; } catch (e) { return false; } }
var vaBuild = build;
build = function (raw) {
  vaBuild(raw);
  M.realOfficer = M.officer;
  M.viewAs = !!(M.officer && !M.demo && vaOn());
  if (M.viewAs) { M.officer = false; M.master = false; }
};
function vaButton() {
  var b = $('asbtn'); if (!b || !M) return;
  b.hidden = !M.realOfficer || !!M.demo;
  b.setAttribute('aria-pressed', String(!!M.viewAs));
  b.querySelector('span').textContent = M.viewAs ? 'Back to officer' : 'View as member';
}
ACT_EXT.viewAs = function () {
  if (!M || !M.realOfficer) return;
  try { if (M.viewAs) sessionStorage.removeItem(VA_KEY); else sessionStorage.setItem(VA_KEY, 'member'); } catch (e) {}
  rebuild();
  document.body.classList.toggle('officer', M.officer);
  document.body.classList.toggle('viewas', M.viewAs);
  if (typeof obApply === 'function') obApply();
  var nav = NAV.filter(function (n) { return n.id === ROUTE.view; })[0];
  if (M.viewAs && nav && nav.officer) location.hash = '#overview'; else render();
  toast(M.viewAs ? 'You are seeing the member view.' : 'Back to the officer view.');
};
BOOT_EXT.push(function () { document.body.classList.toggle('viewas', !!M.viewAs); vaButton(); });
