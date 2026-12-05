/* Fewer places to look. Two screens fold into the one they belong with (Org
   Cup into Orgs, Org chart into EBOD) as sub-tabs, and the competition
   screens only show while there is a competition to prepare for. Their old
   addresses (#cup, #orgchart, links in emails) still open them. Loaded after
   every screen file, before app.js. */
'use strict';
var FOLD = {cup: ['orgs', 'cup', 'Org Cup'], orgchart: ['board', 'chart', 'Org chart']};
NAV.forEach(function (n) { if (FOLD[n.id]) n.fold = FOLD[n.id][0]; });
SUBNAV.officer.orgs.push(['cup', 'Org Cup']);
SUBNAV.officer.board = SUBNAV.member.board = [['board', 'EBOD'], ['chart', 'Org chart']];
SUBNAV.member.orgs = [['orgs', 'Orgs'], ['cup', 'Org Cup']];

/* Every list of sub-tabs for Orgs and EBOD gets the folded screen's tab. */
var navFoldBase = subtabs;
subtabs = function (cur, list, base) {
  Object.keys(FOLD).forEach(function (k) {
    var f = FOLD[k];
    if (base === f[0] && !list.some(function (x) { return x[0] === f[1]; })) list = list.concat([[f[1], f[2]]]);
  });
  return navFoldBase(cur, list, base);
};
/* Put the sub-tabs right under a screen's own head (or at the top). */
function navUnderHead(h, tabs) {
  var m = /^<section class="vhead[^]*?<\/section>/.exec(h);
  return m ? m[0] + tabs + h.slice(m[0].length) : tabs + h;
}
function navFolded(view, sub, first, inner) {
  var own = VIEWS[view];
  VIEWS[view] = function (s) {
    if (s === sub) { ROUTE.foldTitle = FOLD[Object.keys(FOLD).filter(function (k) { return FOLD[k][0] === view; })[0]][2]; var body = inner(); ROUTE.foldTitle = ''; }
    if (s === sub) return navUnderHead(body, subtabs(sub, (M.officer ? SUBNAV.officer : SUBNAV.member)[view] || [[first, NAV.filter(function (n) { return n.id === view; })[0].label]], view));
    var h = own(s);
    /* Screens that draw no sub-tabs of their own get a pair. */
    return h.indexOf('class="subtabs"') > -1 ? h : navUnderHead(h, subtabs(s || first, [[first, NAV.filter(function (n) { return n.id === view; })[0].label]], view));
  };
}
navFolded('orgs', 'cup', 'orgs', function () { return VIEWS.cup(''); });
navFolded('board', 'chart', 'board', function () { return VIEWS.orgchart(''); });

/* The competition is in view: dates set, and not more than two weeks past. */
function sfNear() { var i = sfInfo(), d = daysTo(i.end || i.start); return sfSet() && d !== null && d >= -14; }
function navShown(n) {
  if (n.fold) return false;
  /* The EBOD section is gone from the menu (Bryant, 2026-12-05); old links open Overview. */
  if (n.id === 'board') return false;
  if (n.id === 'sfblc' || n.id === 'teams') return M.officer ? sfSet() : sfNear();
  if (n.id === 'consulting' && !M.officer) return M.teams.some(function (t) { return t.kind !== 'flc'; });
  return true;
}
