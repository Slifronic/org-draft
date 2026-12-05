/* Icons beside card titles and figure labels, so a page can be scanned by
   shape before it is read (recognition over recall). Titles are matched by
   what they are about; a title that already has an icon, or matches nothing,
   is left as it is. It runs on whatever a render puts on the page, so new
   cards get one without each view having to ask. */
'use strict';

ICONS.alert = ICONS.alert || '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.5v.5"/>';
ICONS.star = ICONS.star || '<path d="M12 4l2.4 5 5.4.7-4 3.8 1 5.4L12 16.3 7.2 18.9l1-5.4-4-3.8 5.4-.7z"/>';
ICONS.lock = ICONS.lock || '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>';
var AUTO_ICONS = [
  [/most used|favou?rite|pinned/i, 'star'],
  [/start here/i, 'welcome'],
  [/need a fix|removal review/i, 'alert'],
  [/extension/i, 'clock'],
  [/trophy/i, 'cup'],
  [/look and comfort|theme|appearance/i, 'sun'],
  [/^account$/i, 'lock'],
  [/community/i, 'members'],
  [/directors|divisions/i, 'board'],
  [/carpool|\bcars?\b|\bride|waiting for a car|trip/i, 'carpool'],
  [/needs attention|gaps?\b|to follow up|overdue|follow up|warning/i, 'alert'],
  [/check-?in|attendance|absen|ticket/i, 'attendance'],
  [/homework|assignment|hand-?in|on time|due\b/i, 'homework'],
  [/org cup|\bcups?\b|award/i, 'cup'],
  [/\borgs?\b|big.?little|family/i, 'orgs'],
  [/coaching|consult|client/i, 'consulting'],
  [/sfblc|sblc|nlc|conference|competition|event/i, 'sfblc'],
  [/team/i, 'teams'],
  [/week|calendar|schedule|coming up|today|month|meeting|dates?\b/i, 'calendar'],
  [/inbox|message|notice|announce|reminder|notification|memo/i, 'messages'],
  [/standing|contract|commitment|points/i, 'standing'],
  [/checklist|to-?do|done/i, 'check'],
  [/member|people|roster|who\b|good standing|everyone/i, 'members'],
  [/link|sheet|drive|folder|resource|file/i, 'link'],
  [/password|sign.?in|access|private|security|who can see|what others/i, 'lock'],
  [/profile|your details|you\b|position|recognition|role/i, 'profile'],
  [/form|sign-?up|onboard|welcome/i, 'welcome'],
  [/training|lesson|video|tour/i, 'training'],
  [/setting|setup|year|tools|sync|admin|club/i, 'tools'],
  [/ebod|board|officer/i, 'board'],
  [/spotlight|member of the month|highlight/i, 'star']
];
function autoIconFor(text) {
  for (var i = 0; i < AUTO_ICONS.length; i++) if (AUTO_ICONS[i][0].test(text)) return ICONS[AUTO_ICONS[i][1]] ? AUTO_ICONS[i][1] : '';
  return '';
}
function autoIcons(root) {
  if (!root || !root.querySelectorAll) return;
  var els = root.querySelectorAll('.card > header > h3:not([data-ai]), .kpi .kl:not([data-ai])');
  for (var i = 0; i < els.length; i++) {
    var el = els[i]; el.setAttribute('data-ai', '1');
    if (el.querySelector('svg')) continue;
    var n = autoIconFor(el.textContent || '');
    if (n) el.insertAdjacentHTML('afterbegin', icon(n, 'aic'));
  }
}
(function () {
  if (!window.MutationObserver) return;
  var queued = false, run = function () { queued = false; autoIcons($('view')); autoIcons($('sheetbody')); };
  var mo = new MutationObserver(function () { if (!queued) { queued = true; (window.requestAnimationFrame || setTimeout)(run); } });
  document.addEventListener('DOMContentLoaded', function () {
    ['view', 'sheetbody'].forEach(function (id) { var el = $(id); if (el) mo.observe(el, {childList: true, subtree: true}); });
  });
  ['view', 'sheetbody'].forEach(function (id) { var el = $(id); if (el) mo.observe(el, {childList: true, subtree: true}); });
})();
