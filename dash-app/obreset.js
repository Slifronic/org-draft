/* Club settings → Sign-up form: ask every member to go through onboarding
   again (the sign-up form, the home-screen step and the tour). It saves one
   number on the club record (cfg.obRound, the time it was asked); members
   keep their accounts, points, attendance and Orgs, and turning it off puts
   everyone back as they were. See obFormOwed in onboard.js. */
'use strict';

function obResetCard() {
  if (!M.officer) return '';
  var round = obRound(), form = !!M.cfg.formUrl;
  var h = '<section class="card obreset"><header><h3>' + icon('welcome') + 'Redo onboarding</h3>' + (round ? '<span class="badge gold">On since ' + esc(fmtDay(isoDay(new Date(round)))) + '</span>' : '') + '</header>';
  if (round) return h + '<p class="mb">Every member is asked to send the sign-up form again, then add the home-screen icon and see the tour. Officers are never held.</p>' +
    '<div class="rowacts"><button class="btn sm ghost" data-act="obResetOff">' + icon('close') + 'Stop asking</button></div></section>';
  return h + '<p class="mb">Members fill in the sign-up form again the next time they open the Org System. Their account, points, attendance and Org stay as they are.</p>' +
    (form ? '' : '<p class="note warn">' + icon('clock') + '<span>Link a sign-up form above first: with no form, nobody is asked.</span></p>') +
    '<div class="rowacts"><button class="btn sm" data-act="obResetOn"' + (form ? '' : ' disabled') + '>' + icon('welcome') + 'Ask everyone again</button></div></section>';
}
ACT_EXT.obResetOn = function () {
  var n = M.people.filter(function (p) { return p.role === 'member'; }).length;
  confirmSheet('Ask all ' + plural(n, 'member') + ' to redo onboarding?',
    'Each member sees the sign-up form before anything else, the next time they open the Org System. Nothing is deleted, and “Stop asking” undoes it.',
    'Ask everyone again', function () { saveCfg({obRound: Date.now()}, 'Done. Members are asked the next time they open the Org System.'); });
};
ACT_EXT.obResetOff = function () { saveCfg({obRound: 0}, 'Stopped. Nobody is asked to redo onboarding.'); };
var obFormTabBase = formTab;
formTab = function () { return obFormTabBase() + obResetCard(); };
