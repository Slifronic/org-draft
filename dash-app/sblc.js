/* SBLC 2027, the State Business Leadership Conference: its own section under
   Competitions, right after SFBLC. Schedule, coaching, checklist and About are
   the SFBLC screens (views.js), which read and write whichever conference is
   on screen (CONF() in core.js); this file adds the page itself, the dates
   state, the details form, and SBLC's own teams and rooms. Everything is
   kept in sb* keys on the club record (see core.js for why), never in
   SFBLC's keys or anything the master sheet syncs. Loaded after nav.js. */
'use strict';

ICONS.sblc = '<path d="M5.5 21V3.5"/><path d="M5.5 4.5h12l-2.5 4 2.5 4h-12"/>';
NAV.splice(NAV.map(function (n) { return n.id; }).indexOf('sfblc') + 1, 0, {id: 'sblc', label: 'SBLC', short: 'SBLC', group: 'Competitions'});
/* No carpools or season here: carpools have their own section, the season is on SFBLC. */
var SB_SECTIONS = [['schedule', 'Schedule'], ['events', 'Pick events'], ['resources', 'Resources'], ['coaching', 'Coaching'], ['checklist', 'Checklist'], ['teams', 'Teams'], ['rooms', 'Rooms'], ['about', 'About']];
SUBNAV.officer.sblc = SB_SECTIONS.slice();
SUBNAV.member.sblc = SB_SECTIONS.slice();

/* Officers always see SBLC (they set its dates); members until two weeks after it ends. */
var sbNavShown = navShown;
navShown = function (n) {
  if (n.id !== 'sblc') return sbNavShown(n);
  if (M.officer) return true;
  var i = confInfo(CONFS.sblc), d = daysTo(i.end || i.start);
  return d === null || d >= -14;
};

function renderSblc(sub) {
  var list = pageSubOrder('sblc', SB_SECTIONS), ids = SB_SECTIONS.map(function (x) { return x[0]; });
  sub = ids.indexOf(sub) > -1 ? sub : list[0][0];
  var going = M.people.filter(function (p) { return p.sbGoing; });
  var counts = {coaching: cf('sfCoaching').filter(function (c) { return c.date && (M.officer || isForMe(c)) && at(c.date, c.end || c.start || '23:59') >= new Date(); }).length || '',
                teams: M.officer ? going.filter(function (p) { return !p.sbTeams.length; }).length || '' : '',
                rooms: M.officer && (M.cfg.sbRooms || []).length ? going.filter(function (p) { return !p.sbRoom; }).length || '' : ''};
  var h = subtabs(sub, SB_SECTIONS.map(function (x) { return [x[0], x[1], counts[x[0]] || '']; }), 'sblc') + sbHead();
  if (sub === 'schedule') h += sfSchedule();
  else if (sub === 'coaching') h += sfCoachingView();
  else if (sub === 'checklist') h += M.officer ? sfChecklistOfficer() : checklistCard(false);
  else if (sub === 'teams') h += sbTeamsView();
  else if (sub === 'rooms') h += sbRoomsView();
  else if (sub === 'events') h += sbPickView();
  else if (sub === 'resources') h += sbResView();
  else h += sfAbout();
  return h;
}
VIEWS.sblc = renderSblc;

/* When and where, or that CAPBL has not said yet. */
function sbHead() {
  var i = cfInfo(), d = daysTo(i.start);
  var edit = M.officer ? '<button class="btn sm' + (i.start ? ' ghost' : '') + '" data-act="sbInfoEdit">' + icon('edit') + (i.start ? 'Edit details' : 'Set dates') + '</button>' : '';
  if (!i.start) return '<section class="card sbhead"><div><p class="eyebrow">' + esc(i.name) + '</p><h3>Dates not announced yet</h3><p class="meta">' +
    esc([i.city, i.note].filter(Boolean).join(' · ')) + (i.note ? '' : (M.officer ? 'Add the dates, place and registration deadline once CAPBL announces them.' : 'CAPBL has not announced when and where. They show here once EBOD adds them.')) + '</p></div>' + edit + '</section>';
  var when = fmtDay(i.start, true) + (i.end && i.end !== i.start ? ' – ' + fmtDay(i.end, true) : '');
  var bits = [sfVenueQ(i) || 'Place not announced yet', d > 0 ? plural(d, 'day') + ' to go' : d === 0 ? 'Today' : confOver(CONFS.sblc) ? 'Over' : 'On now'];
  if (i.regDue) bits.push(daysTo(i.regDue) < 0 ? 'Registration closed' : 'Registration closes ' + dayWord(i.regDue));
  return '<section class="card sbhead"><div><p class="eyebrow">' + esc(i.name) + '</p><h3>' + esc(when) + '</h3><p class="meta">' + esc(bits.join(' · ')) + '</p></div>' + edit + '</section>';
}

/* ---------- details: name, dates, place, registration deadline ---------- */
function sbInfoSheet() {
  var i = cfInfo();
  var f = function (name, label, type, extra) {
    return '<label class="fld"><span>' + esc(label) + '</span><input name="' + name + '" type="' + (type || 'text') + '" value="' + esc(i[name] || '') + '"' + (extra || '') + '></label>';
  };
  return '<form class="form" data-act="sbInfoSave"><header class="sh"><h3>' + esc(i.name) + ' details</h3></header>' +
    f('name', 'Name', 'text', ' maxlength="60" required') + f('full', 'What', 'text', ' maxlength="120"') +
    '<div class="row3">' + f('start', 'First day', 'date') + f('end', 'Last day', 'date') + f('regDue', 'Registration closes', 'date') + '</div>' +
    f('venue', 'Venue', 'text', ' maxlength="120" placeholder="Hotel or campus"') + f('city', 'City', 'text', ' maxlength="60"') +
    f('site', 'Updates link', 'url', ' maxlength="400" placeholder="https://"') +
    '<label class="fld"><span>Note</span><textarea name="note" rows="2" maxlength="400">' + esc(i.note || '') + '</textarea></label>' +
    '<p class="meta">Leave the dates empty until CAPBL announces them.</p>' +
    '<div class="sheetacts"><button class="btn" type="submit">Save</button><button type="button" class="btn ghost" data-act="closeSheet">Cancel</button></div></form>';
}
ACT_EXT.sbInfoEdit = function () { openSheet(sbInfoSheet()); };
SUBMIT_EXT.sbInfoSave = function (f) {
  var o = JSON.parse(JSON.stringify(cfRaw('sfInfo') || {})), base = SBLC_2027.info, day = /^\d{4}-\d{2}-\d{2}$/;
  var v = {name: clean(f.name.value, 60).trim(), full: clean(f.full.value, 120).trim(), venue: clean(f.venue.value, 120).trim(), city: clean(f.city.value, 60).trim(),
           note: clean(f.note.value, 400).trim(), start: f.start.value, end: f.end.value, regDue: f.regDue.value, site: String(f.site.value || '').trim()};
  ['start', 'end', 'regDue'].forEach(function (k) { if (!day.test(v[k])) v[k] = ''; });
  if (v.end && !v.start) return toast('Add the first day too.', true);
  if (v.start && v.end && v.end < v.start) return toast('The last day is before the first.', true);
  if (v.site && !safeUrl(v.site)) return toast('A link starts with https://', true);
  /* The same as the built-in wording is not stored, so it follows any later change to it. */
  Object.keys(v).forEach(function (k) { if (v[k] === (base[k] || '')) delete o[k]; else o[k] = v[k]; });
  if (!v.name) delete o.name;
  closeSheet();
  cfSave({sfInfo: o}, 'Saved.');
};

/* ---------- teams ----------
   SBLC's own competition teams (cfg.sbTeams), one team per person, like
   SFBLC's. Going to SBLC means on a team, in a room, or added to the going
   list (cfg.sbGoing) for those who attend without competing. */
function sbTeamsCopy() { return JSON.parse(JSON.stringify(M.sbTeams)); }
function sbOffTeams(list, name) { list.forEach(function (t) { t.members = (t.members || []).filter(function (m) { return flat(m) !== flat(name); }); }); }
function sbOpt(p, extra) { return '<option value="' + esc(p.key) + '">' + esc(p.name) + (extra ? ' · ' + esc(extra) : '') + '</option>'; }
function sbGroup(label, list, extra) { return list.length ? '<optgroup label="' + esc(label) + '">' + list.map(function (p) { return sbOpt(p, extra && extra(p)); }).join('') + '</optgroup>' : ''; }
function sbTeamsView() {
  var teams = M.sbTeams, evs = cfEvents(), going = M.people.filter(function (p) { return p.sbGoing; });
  var loose = going.filter(function (p) { return !p.sbTeams.length; });
  if (!M.officer) {
    var mine = M.me.sbTeams || [];
    return '<section class="card"><header><h3>Your team</h3></header>' + (mine.length ? mine.map(function (t) {
      return '<div class="myteam"><p class="eyebrow">' + esc(t.event) + '</p><p class="tn">' + esc(teamName(t)) + '</p><ul class="mates">' + (t.members || []).map(function (m) { return '<li>' + avatar({name: m}) + esc(m) + '</li>'; }).join('') + '</ul></div>';
    }).join('') : empty(M.me.sbGoing ? 'Not on a team yet' : 'No SBLC team yet', 'EBOD forms the SBLC teams. Yours shows here.')) + '</section>' +
      (teams.length ? '<section class="card"><header><h3>Every SBLC team</h3><span class="count">' + teams.length + '</span></header><div class="board ro">' + evs.map(function (e) {
        var ts = teams.filter(function (t) { return t.event === e; });
        return ts.length ? '<div class="evcol"><p class="evh">' + esc(e) + '</p>' + ts.map(function (t) { return '<div class="team"><p class="tn">' + esc(teamName(t)) + '</p><p class="meta">' + esc((t.members || []).join(', ')) + '</p></div>'; }).join('') + '</div>' : '';
      }).join('') + '</div></section>' : '');
  }
  var placed = going.length - loose.length, roomed = going.filter(function (p) { return p.sbRoom; }).length;
  var h = '<section class="kpis">' + kpi('Going to SBLC', going.length, 'on a team or on the going list', '#sblc/teams') +
    kpi('On a team', placed + ' of ' + going.length, loose.length ? '<b>' + loose.length + ' not on a team</b>' : going.length ? 'Everyone has a team' : 'No one yet', '#sblc/teams', loose.length ? 'warn' : '', going.length ? placed / going.length * 100 : 0) +
    kpi('Teams', teams.length, plural(evs.length, 'event'), '#sblc/teams') +
    kpi('In a room', roomed + ' of ' + going.length, 'Hotel rooms', '#sblc/rooms') + '</section>';
  h += '<section class="toolbar"><select class="mini" data-act="sbGoingAdd" aria-label="Add someone going without competing"><option value="">+ Going, not competing</option>' +
    M.people.filter(function (p) { return !p.sbGoing; }).map(function (p) { return sbOpt(p); }).join('') + '</select><span class="grow"></span>' +
    '<button class="btn sm" data-act="sbNewTeam">' + icon('plus') + 'New team</button></section>';
  var listed = {}; (M.cfg.sbGoing || []).forEach(function (n) { listed[flat(n)] = 1; });
  if (loose.length) h += '<section class="card unplaced"><header><h3>Going, not on a team</h3><span class="count">' + loose.length + '</span></header><ul class="ulist">' + loose.map(function (p) {
    return '<li><button class="who" data-act="profile" data-key="' + esc(p.key) + '">' + avatar(p) + '<span><span class="pn">' + esc(p.name) + '</span><span class="pe">' + esc(p.sbRoom ? p.sbRoom.name || 'In a room' : 'Not in a room') + '</span></span></button>' +
      (teams.length ? '<select class="mini" data-act="sbPlace" data-key="' + esc(p.key) + '" aria-label="Place ' + esc(p.name) + '"><option value="">Place on…</option>' + teams.map(function (t) {
        var n = (t.members || []).length, cap = cfCap(t.event).max;
        return '<option value="' + esc(t.id) + '"' + (n >= cap ? ' disabled' : '') + '>' + esc(t.event + ' · ' + teamName(t)) + ' (' + n + '/' + cap + ')</option>';
      }).join('') + '</select>' : '') +
      (listed[p.key] ? '<button class="ghost icon t2x" data-act="sbGoingRm" data-name="' + esc(p.name) + '" aria-label="Take ' + esc(p.name) + ' off the going list">' + icon('close') + '</button>' : '') + '</li>';
  }).join('') + '</ul></section>';
  h += '<div class="board">' + evs.map(function (e) {
    var ts = teams.filter(function (t) { return t.event === e; }), cap = cfCap(e);
    return '<section class="evcol"><header><p class="evh">' + esc(e) + '</p><p class="meta">' + plural(ts.length, 'team') + ' · up to ' + cap.max + ' each</p></header>' +
      ts.map(function (t) { return sbTeamCard(t, cap); }).join('') +
      '<button class="addteam" data-act="sbNewTeam" data-ev="' + esc(e) + '">' + icon('plus') + 'Add a ' + esc(e) + ' team</button></section>';
  }).join('') + '</div>';
  return h + '<p class="note">SBLC teams are separate from the SFBLC teams and the master sheet. Team sizes are set under About.</p>';
}
function sbTeamCard(t, cap) {
  var mem = (t.members || []).filter(Boolean), n = mem.length, on = function (p) { return mem.some(function (m) { return flat(m) === p.key; }); };
  var loose = M.people.filter(function (p) { return p.sbGoing && !p.sbTeams.length; });
  var moved = M.people.filter(function (p) { return p.sbTeams.length && !on(p); });
  var others = M.people.filter(function (p) { return !p.sbGoing; });
  return '<div class="team' + (n > cap.max ? ' over' : n === 0 ? ' emptyt' : '') + '"><div class="th"><button class="tn link" data-act="sbTeamEdit" data-id="' + esc(t.id) + '">' + esc(teamName(t)) + '</button>' +
    '<span class="cnt' + (n > cap.max ? ' bad' : n === cap.max ? ' full' : '') + '">' + n + '/' + cap.max + '</span></div>' +
    '<ul class="tm">' + mem.map(function (m) {
      return '<li><span class="mn">' + esc(m) + '</span><button class="ghost icon t2x" data-act="sbTeamOut" data-id="' + esc(t.id) + '" data-name="' + esc(m) + '" aria-label="Take ' + esc(m) + ' off this team">' + icon('close') + '</button></li>';
    }).join('') + '</ul>' +
    (n < cap.max ? '<select class="mini add" data-act="sbAddTo" data-team="' + esc(t.id) + '" aria-label="Add to ' + esc(teamName(t)) + '"><option value="">+ Add someone</option>' +
      sbGroup('Going, not on a team', loose) + sbGroup('On another team (moves them)', moved, function (p) { return teamName(p.sbTeams[0]); }) + sbGroup('Everyone else', others) + '</select>' : '') +
    (n === 0 ? '<button class="link danger" data-act="sbDropTeam" data-id="' + esc(t.id) + '">Delete empty team</button>' : '') + '</div>';
}
function sbJoin(key, teamId) {
  var p = M.byKey[key], list = sbTeamsCopy(), t = list.filter(function (x) { return x.id === teamId; })[0];
  if (!p || !t) return;
  if ((t.members || []).length >= cfCap(t.event).max) return toast('That team is full.', true);
  sbOffTeams(list, p.name);
  t.members = (t.members || []).concat([p.name]);
  saveCfg({sbTeams: list}, p.name + ' is on ' + teamName(t) + '.');
}
CHANGE_EXT.sbAddTo = function (el, d, v) { if (v) sbJoin(v, d.team); };
CHANGE_EXT.sbPlace = function (el, d, v) { if (v) sbJoin(d.key, v); };
/* Off the team, still going: they move to the going list. */
ACT_EXT.sbTeamOut = function (el, d) {
  var list = sbTeamsCopy(), t = list.filter(function (x) { return x.id === d.id; })[0]; if (!t) return;
  t.members = (t.members || []).filter(function (m) { return m !== d.name; });
  var go = (M.cfg.sbGoing || []).slice();
  if (!go.some(function (n) { return flat(n) === flat(d.name); })) go.push(d.name);
  saveUndo({sbTeams: list, sbGoing: go}, d.name + ' taken off ' + teamName(t) + '.');
};
ACT_EXT.sbDropTeam = function (el, d) {
  saveUndo({sbTeams: sbTeamsCopy().filter(function (t) { return t.id !== d.id; })}, 'Team deleted.');
};
CHANGE_EXT.sbGoingAdd = function (el, d, v) {
  var p = M.byKey[v]; if (!p) return;
  saveCfg({sbGoing: (M.cfg.sbGoing || []).concat([p.name])}, p.name + ' is going to ' + cfInfo().name + '.');
};
ACT_EXT.sbGoingRm = function (el, d) {
  saveUndo({sbGoing: (M.cfg.sbGoing || []).filter(function (n) { return flat(n) !== flat(d.name); })}, d.name + ' is off the going list.');
};
/* New team, or rename one: its event and name. */
function sbTeamSheet(t, ev) {
  var evs = cfEvents().concat(SFBLC_2026.events.filter(function (e) { return cfEvents().indexOf(e) < 0; }));
  return '<form class="form" data-act="sbTeamSave"' + (t ? ' data-id="' + esc(t.id) + '"' : '') + '><header class="sh"><h3>' + (t ? 'Edit ' + esc(teamName(t)) : 'New SBLC team') + '</h3></header>' +
    '<label class="fld"><span>Event</span><input name="ev" maxlength="60" required list="sbevlist" value="' + esc(t ? t.event : ev || '') + '" placeholder="Pick or type an event"></label>' +
    '<datalist id="sbevlist">' + evs.map(function (e) { return '<option value="' + esc(e) + '">'; }).join('') + '</datalist>' +
    '<label class="fld"><span>Team name</span><input name="nm" maxlength="40" value="' + esc(t ? t.name || '' : '') + '" placeholder="Leave empty for the event and a number"></label>' +
    '<div class="sheetacts"><button class="btn" type="submit">' + (t ? 'Save' : 'Create team') + '</button><button type="button" class="btn ghost" data-act="closeSheet">Cancel</button></div></form>';
}
ACT_EXT.sbNewTeam = function (el, d) { openSheet(sbTeamSheet(null, d.ev)); };
ACT_EXT.sbTeamEdit = function (el, d) { var t = M.sbTeams.filter(function (x) { return x.id === d.id; })[0]; if (t) openSheet(sbTeamSheet(t)); };
SUBMIT_EXT.sbTeamSave = function (f) {
  var id = f.getAttribute('data-id'), ev = clean(f.ev.value, 60).trim(), nm = clean(f.nm.value, 40).trim(), list = sbTeamsCopy();
  if (!ev) return toast('Pick an event.', true);
  var t = id ? list.filter(function (x) { return x.id === id; })[0] : null;
  if (!t) list.push(t = {id: uid('sbt'), kind: 'sblc', event: ev, name: '', members: []});
  t.event = ev;
  t.name = nm || (id && t.name) || ev + ' ' + list.filter(function (x) { return x.event === ev; }).length;
  closeSheet();
  saveCfg({sbTeams: list}, id ? 'Saved.' : 'Team created.');
};

/* ---------- rooms ----------
   SBLC's hotel rooms (cfg.sbRooms). Members see only their own room. */
function sbRoomsCopy() { return JSON.parse(JSON.stringify((M.cfg.sbRooms || []).filter(function (r) { return r && r.id; }))); }
function sbRoomCap() { var n = parseInt(cfInfo().roomCap, 10); return n >= 1 && n <= 8 ? n : 4; }
function sbRoomsView() {
  if (!M.officer) {
    var r = M.me.sbRoom;
    return '<section class="card"><header><h3>Your room</h3></header>' + (r ? '<p class="tn">' + esc(r.name || 'Room') + '</p><p class="meta">' + esc(r.no ? 'Room ' + r.no : 'Room number at check-in') + '</p>' +
      '<ul class="mates">' + (r.members || []).map(function (m) { return '<li>' + avatar({name: m}) + esc(m) + '</li>'; }).join('') + '</ul>'
      : empty('No room yet', M.me.sbGoing ? 'EBOD forms the rooms before SBLC. Yours shows here.' : 'Rooms are for members going to SBLC.')) + '</section>';
  }
  var rooms = sbRoomsCopy(), cap = sbRoomCap(), going = M.people.filter(function (p) { return p.sbGoing; });
  var waiting = going.filter(function (p) { return !p.sbRoom; }), beds = rooms.reduce(function (a, r) { return a + (r.members || []).length; }, 0);
  var h = '<section class="kpis">' + kpi('Going', going.length, 'Everyone going gets a bed', '#sblc/teams') +
    kpi('In a room', (going.length - waiting.length) + ' of ' + going.length, waiting.length ? '<b>' + waiting.length + ' still to place</b>' : going.length ? 'Everyone has a bed' : 'No one yet', '#sblc/rooms', waiting.length ? 'warn' : '', going.length ? (going.length - waiting.length) / going.length * 100 : 0) +
    kpi('Rooms', rooms.length, plural(beds, 'bed') + ' taken', '#sblc/rooms') +
    kpi('Per room', cap, 'Up to ' + cap + ' a room', '#sblc/rooms') + '</section>';
  h += '<section class="toolbar"><label class="cap">People per room <input type="number" min="1" max="8" value="' + cap + '" data-act="sbRoomCap" aria-label="People per room"></label><span class="grow"></span>' +
    '<button class="btn sm" data-act="sbRoomAdd">' + icon('plus') + 'Add a room</button></section>';
  if (!rooms.length) return h + '<section class="card">' + empty('No rooms yet', going.length ? 'Add a room and fill it from the people going.' : 'Rooms are formed once people are going.') + '</section>';
  return h + '<div class="t2grid">' + rooms.map(function (r) { return sbRoomCard(r, cap, waiting); }).join('') + '</div>' +
    '<p class="note">SBLC rooms are separate from the SFBLC rooms and the master sheet.</p>';
}
function sbRoomCard(r, cap, waiting) {
  var mem = (r.members || []).filter(Boolean), n = mem.length;
  var moved = M.people.filter(function (p) { return p.sbRoom && p.sbRoom.id !== r.id; }), others = M.people.filter(function (p) { return !p.sbGoing; });
  return '<section class="card t2room' + (n > cap ? ' over' : '') + '"><header><h3><button class="link" data-act="sbRoomEdit" data-id="' + esc(r.id) + '">' + esc(r.name || 'Room') + '</button></h3>' +
    '<span class="cnt' + (n > cap ? ' bad' : n === cap ? ' full' : '') + '">' + n + '/' + cap + '</span></header>' +
    '<p class="meta">' + esc(r.no ? 'Room ' + r.no : 'No room number yet') + '</p>' +
    (n ? '<ul class="tm">' + mem.map(function (m) {
      return '<li><span class="mn">' + esc(m) + '</span><button class="ghost icon t2x" data-act="sbRoomOut" data-id="' + esc(r.id) + '" data-name="' + esc(m) + '" aria-label="Take ' + esc(m) + ' out of this room">' + icon('close') + '</button></li>';
    }).join('') + '</ul>' : empty('Empty', '')) +
    (n < cap ? '<select class="mini t2add" data-act="sbRoomAddTo" data-id="' + esc(r.id) + '" aria-label="Add someone to ' + esc(r.name || 'this room') + '"><option value="">+ Add someone</option>' +
      sbGroup('Not in a room yet', waiting) + sbGroup('In another room (moves them)', moved, function (p) { return p.sbRoom.name || ''; }) + sbGroup('Not going yet', others) + '</select>' : '') +
    '</section>';
}
CHANGE_EXT.sbRoomCap = function (el, d, v) {
  var n = Math.max(1, Math.min(8, parseInt(v, 10) || 4));
  if (n !== sbRoomCap()) cfSave({sfInfo: Object.assign({}, cfRaw('sfInfo') || {}, {roomCap: n})}, 'Up to ' + n + ' a room.');
};
ACT_EXT.sbRoomAdd = function () {
  var list = sbRoomsCopy();
  list.push({id: uid('sbr'), name: 'Room ' + (list.length + 1), no: '', members: []});
  saveCfg({sbRooms: list}, 'Room added.');
};
CHANGE_EXT.sbRoomAddTo = function (el, d, v) {
  var p = M.byKey[v], list = sbRoomsCopy(), r = list.filter(function (x) { return x.id === d.id; })[0];
  if (!p || !r) return;
  if ((r.members || []).length >= sbRoomCap()) return toast('That room is full.', true);
  list.forEach(function (x) { x.members = (x.members || []).filter(function (m) { return flat(m) !== p.key; }); });
  r.members = (r.members || []).concat([p.name]);
  saveCfg({sbRooms: list}, p.name + ' is in ' + (r.name || 'the room') + '.');
};
ACT_EXT.sbRoomOut = function (el, d) {
  var list = sbRoomsCopy(), r = list.filter(function (x) { return x.id === d.id; })[0]; if (!r) return;
  r.members = (r.members || []).filter(function (m) { return m !== d.name; });
  saveUndo({sbRooms: list}, d.name + ' taken out of ' + (r.name || 'the room') + '.');
};
ACT_EXT.sbRoomEdit = function (el, d) {
  var r = sbRoomsCopy().filter(function (x) { return x.id === d.id; })[0]; if (!r) return;
  openSheet('<form class="form" data-act="sbRoomSave" data-id="' + esc(r.id) + '"><header class="sh"><h3>' + esc(r.name || 'Room') + '</h3></header>' +
    '<label class="fld"><span>Name</span><input name="nm" maxlength="40" required value="' + esc(r.name || '') + '"></label>' +
    '<label class="fld"><span>Hotel room number</span><input name="no" maxlength="12" value="' + esc(r.no || '') + '" placeholder="Given at check-in"></label>' +
    '<div class="sheetacts"><button class="btn">Save</button><button type="button" class="btn ghost danger" data-act="sbRoomDel" data-id="' + esc(r.id) + '">Delete room</button></div></form>');
};
SUBMIT_EXT.sbRoomSave = function (f) {
  var id = f.getAttribute('data-id'), list = sbRoomsCopy(), r = list.filter(function (x) { return x.id === id; })[0]; if (!r) return;
  r.name = clean(f.nm.value, 40).trim() || r.name;
  r.no = clean(f.no.value, 12).trim();
  closeSheet();
  saveCfg({sbRooms: list}, 'Saved.');
};
ACT_EXT.sbRoomDel = function (el, d) {
  var r = sbRoomsCopy().filter(function (x) { return x.id === d.id; })[0]; if (!r) return;
  confirmSheet('Delete ' + (r.name || 'this room') + '?', 'Whoever is in it goes back to the not-in-a-room list.', 'Delete room', function () {
    saveCfg({sbRooms: sbRoomsCopy().filter(function (x) { return x.id !== d.id; })}, 'Room deleted.');
  });
};
