/* Carpools for any trip: everyone says whether they drive (and how many seats),
   need a ride, or get there on their own, and where the car starts or picks
   them up. Riders join a car with an open seat and officers fill the gaps.
   Entries live in their own backend row (rideList, rideSave, rideAssign in
   Code.gs) because a member cannot write the club record; a phone number and
   a home address only reach officers and your own car. Officers can also make
   a Google Form with a QR code; its sheet syncs with these rides both ways. */
'use strict';

var RIDES = {list: [], ready: null, err: '', trip: 'sfblc'};
var RIDE_FROM = {deanza: 'De Anza College', addr: 'An address', hotel: 'Meet at the hotel'};
var DEANZA_Q = 'De Anza College, 21250 Stevens Creek Blvd, Cupertino, CA';

/* ---------- trips ----------
   Carpooling has its own page for any trip: SFBLC (its list is the one the
   carpool Form and sheet sync with), SBLC once its hub has dates, and any
   trip an officer adds (a social, an Org outing), kept in M.cfg.trips.
   Each trip's carpools are their own list on the backend (rideKey_ in Code.gs). */
ICONS.carpool = '<path d="M5 16.5V12l1.8-4.6A2 2 0 0 1 8.7 6h6.6a2 2 0 0 1 1.9 1.4L19 12v4.5"/><path d="M4 12h16v4.5H4z"/><circle cx="7.5" cy="16.5" r="1.8"/><circle cx="16.5" cy="16.5" r="1.8"/>';
function rideTrips() {
  var out = [], i = sfInfo();
  if (i.start && (i.end || i.start) >= today()) out.push({id: 'sfblc', name: i.name || 'SFBLC', start: i.start, end: i.end || i.start, dest: i.venue || '', destQ: i.venue ? i.venue + (i.city ? ', ' + i.city : '') : '',
    going: function (p) { return !!p.going; }, goingLabel: 'going to ' + (i.name || 'SFBLC'), form: true, built: true});
  if (typeof CONFS !== 'undefined' && CONFS.sblc) {
    var b = confInfo(CONFS.sblc);
    if (b.start) out.push({id: 'sblc', name: b.name || 'SBLC', start: b.start, end: b.end || b.start, dest: b.venue || '', destQ: b.venue ? b.venue + (b.city ? ', ' + b.city : '') : '',
      going: function (p) { return !!p.sbGoing; }, goingLabel: 'going to ' + (b.name || 'SBLC'), built: true});
  }
  (M.cfg.trips || []).forEach(function (t) {
    if (t && t.id && t.name && t.date) out.push({id: t.id, name: t.name, start: t.date, end: t.end || t.date, dest: t.place || '', destQ: t.addr || t.place || '', note: t.note || ''});
  });
  return out.sort(function (a, b) { return String(a.start).localeCompare(String(b.start)); });
}
/* The trip on screen: the one named in the address, else the next one coming up. */
function rideTrip() {
  var ts = rideTrips(), want = ROUTE.view === 'sfblc' ? 'sfblc' : ROUTE.sub, t0 = today();
  return ts.filter(function (t) { return t.id === want; })[0] || ts.filter(function (t) { return t.end >= t0; })[0] || ts[ts.length - 1] || null;
}
function tripDay(day) { var d = parseDay(day); return d ? d.toLocaleDateString(undefined, {weekday: 'long'}) : ''; }
function tripShort(day) { var d = parseDay(day); return d ? d.toLocaleDateString(undefined, {weekday: 'short'}) : ''; }
function tripMulti(t) { return !!(t && t.end && t.end !== t.start); }

function ridesLoad(pre, trip) {
  RIDES.at = Date.now();
  trip = trip || RIDES.trip || 'sfblc';
  return (pre && trip === 'sfblc' ? Promise.resolve(pre) : call('rideList', {trip: trip})).then(function (r) {
    if (trip !== RIDES.trip) return;
    var was = JSON.stringify(RIDES.list);
    /* A backend from before trips answers every trip with SFBLC's list and names no trip, so this page waits for the update. */
    if (r && r.ok && trip !== 'sfblc' && !r.trip) { RIDES.list = []; RIDES.ready = false; }
    else if (r && r.ok) { RIDES.list = r.rides || []; RIDES.ready = true; RIDES.err = ''; }
    else if (r && /unknown action/i.test(String(r.error || ''))) RIDES.ready = false;
    else RIDES.err = (r && r.error) || 'Carpools did not load.';
    /* Redraw only when something changed, and never under someone typing on the tab. */
    var typing = document.activeElement && $('view').contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (ridesOpen() && (!RIDES.shown || was !== JSON.stringify(RIDES.list)) && !typing) { RIDES.shown = true; render(); }
  });
}
function ridesOpen() { return ROUTE.view === 'carpool' || (ROUTE.view === 'sfblc' && ROUTE.sub === 'rides'); }
/* Opening another trip starts its list afresh. */
function rideUse(trip) {
  var id = trip ? trip.id : 'sfblc';
  if (RIDES.trip === id) return;
  RIDES.trip = id; RIDES.list = []; RIDES.ready = null; RIDES.err = ''; RIDES.shown = false;
  ridesLoad(null, id);
}
BOOT_EXT.push(function (raw) { ridesLoad(raw && raw.pre && raw.pre.rides); });
/* Sign-ups also arrive from the carpool Form and its sheet (Sync.gs, about a
   minute behind), so the tab reads the list again when opened and every 30
   seconds while it is on screen. */
window.addEventListener('hashchange', function () {
  setTimeout(function () { if (ridesOpen() && RIDES.ready !== null && Date.now() - (RIDES.at || 0) > 15000) ridesLoad(); }, 0);
});
setInterval(function () { if (ridesOpen() && RIDES.ready && !document.hidden) ridesLoad(); }, 30000);

function rideMe() { return RIDES.list.filter(function (x) { return x.who === M.me.key; })[0] || null; }
function rideCars() { return RIDES.list.filter(function (x) { return x.role === 'driver'; }); }
function rideRiders(car) { return RIDES.list.filter(function (x) { return x.role === 'rider' && x.car === car; }); }
function rideOpen(d) { return Math.max(0, (d.seats || 0) - rideRiders(d.who).length); }
function rideWaiting() { return RIDES.list.filter(function (x) { return x.role === 'rider' && !x.car; }); }
/* Going to SFBLC with no answer yet: the people officers chase. */
function rideMissing() {
  var has = {}, t = rideTrip();
  if (!t || !t.going) return [];
  RIDES.list.forEach(function (x) { has[x.who] = 1; });
  return M.people.filter(function (p) { return t.going(p) && !has[p.key]; });
}

/* ---------- places and maps ----------
   Plain Google Maps links (no key, nothing sent until someone taps one). */
function rideFrom(x) { var f = x && x.from === 'other' ? 'addr' : x && x.from; return RIDE_FROM[f] ? f : 'deanza'; }
function rideHotelQ() { var t = rideTrip(); return t ? t.destQ || t.dest : ''; }
function rideDestName() { var t = rideTrip(); return t && t.id === 'sfblc' ? 'the hotel' : t && t.dest ? t.dest : 'there'; }
function rideFromLabel(f) { return f === 'hotel' ? 'Meet at ' + rideDestName() : RIDE_FROM[f]; }
/* What Maps should look for, or '' when the address is not ours to see. */
function ridePlaceQ(x) {
  var f = rideFrom(x);
  return f === 'deanza' ? DEANZA_Q : f === 'hotel' ? rideHotelQ() : x.addr || '';
}
function rideMap(q) { return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q); }
function rideDir(origin, dest, stops) {
  return 'https://www.google.com/maps/dir/?api=1' + (origin ? '&origin=' + encodeURIComponent(origin) : '') + '&destination=' + encodeURIComponent(dest) +
    (stops && stops.length ? '&waypoints=' + encodeURIComponent(stops.join('|')) : '') + '&travelmode=driving';
}
function rideWhere(x) {
  var f = rideFrom(x), q = ridePlaceQ(x);
  var label = f === 'addr' ? (x.addr ? esc(x.addr) : 'An address' + (x.area ? ' near ' + esc(x.area) : '')) : esc(rideFromLabel(f));
  return icon('pin') + label + (x.fromNote ? ' (' + esc(x.fromNote) + ')' : '') + (x.area && (f !== 'addr' || x.addr) ? ' · ' + esc(x.area) : '') +
    (q ? ' · <a href="' + esc(rideMap(q)) + '" target="_blank" rel="noopener">Map</a>' : '');
}
function ridePhone(x) {
  return x.phone ? '<a href="tel:' + esc(String(x.phone).replace(/[^0-9+]/g, '')) + '">' + esc(x.phone) + '</a>' : '';
}
function rideLine(x, driver) {
  var bits = [rideWhere(x)];
  var t = rideTrip(), back = t && tripMulti(t) ? ' ' + tripDay(t.end) : '';
  if (driver && x.leave) bits.push('leaving ' + (t ? tripShort(t.start) + ' ' : '') + esc(fmtTime(x.leave)));
  if (x.back) bits.push(driver ? 'driving back' + back : 'needs a ride back' + back);
  if (x.phone) bits.push(ridePhone(x));
  return '<p class="meta">' + bits.join(' · ') + '</p>' + (x.note ? '<p class="mb sm">' + esc(x.note) + '</p>' : '');
}
/* A driver's riders in pickup order: the order they set, then the rest as they joined. */
function rideStops(d) {
  var rs = rideRiders(d.who), set = d.stops || [];
  return set.map(function (w) { return rs.filter(function (x) { return x.who === w; })[0]; }).filter(Boolean)
    .concat(rs.filter(function (x) { return set.indexOf(x.who) < 0; }));
}
/* Start, every pickup that is somewhere else, then the hotel. Riders meeting at the hotel are not stops. */
function rideRoute(d) {
  var start = ridePlaceQ(d), seen = {}, stops = [];
  if (!start || !rideHotelQ()) return '';
  seen[start] = 1;
  rideStops(d).forEach(function (x) { var q = ridePlaceQ(x); if (q && rideFrom(x) !== 'hotel' && !seen[q]) { seen[q] = 1; stops.push(q); } });
  return rideDir(start, rideHotelQ(), stops);
}

function ridesView() {
  var trip = rideTrip();
  if (!trip) return empty('No trips yet', M.officer ? 'Add a trip and members can offer seats or ask for a ride.' : 'Carpools open here when officers add a trip.',
    M.officer ? '<button class="btn sm" data-act="tripNew">' + icon('plus') + 'Add a trip</button>' : '');
  rideUse(trip);
  if (RIDES.ready === false) return '<p class="note warn">' + icon('clock') + '<span>Carpools work once the backend update is deployed.</span></p>';
  if (RIDES.ready === null) return RIDES.err ? empty('Carpools did not load', RIDES.err, '<button class="btn sm" data-act="rideReload">Try again</button>')
    : '<div class="loading"><span></span><span></span><span></span></div>';
  return rideYouCard() + rideCarsCard() + (M.officer ? rideOfficerPanel(trip) : '');
}

/* ---------- you, first ----------
   One card that says where you stand and the one thing to do next. Before
   answering it is three big choices; the questions open in a sheet. */
function rideYouCard() {
  var me = rideMe(), trip = rideTrip(), open = rideCars().some(function (d) { return rideOpen(d) > 0; });
  var change = '<button class="qbtn" data-act="rideAsk" data-role="' + (me ? me.role : 'rider') + '">' + icon('edit') + '<span>Change my answers</span></button>';
  if (!me) {
    var pick = function (role, title, sub, ic) {
      return '<button class="choice" data-act="rideAsk" data-role="' + role + '">' + icon(ic) + '<b>' + esc(title) + '</b><span>' + esc(sub) + '</span></button>';
    };
    return '<section class="card youride"><header><h3>How are you getting to ' + esc(trip.name) + '?</h3><span class="badge gold">Not answered</span></header>' +
      '<div class="choose">' + pick('driver', 'I can drive', 'Offer seats in your car', 'carpool') +
      pick('rider', 'I need a ride', open ? 'Tap an open seat below, or we place you' : 'We place you once a car opens', 'members') +
      pick('own', 'I have my own way', 'Family, transit or already there', 'pin') + '</div></section>';
  }
  var h = '<section class="card youride"><header><h3>Your ride</h3>' + '<span class="badge ok">' + icon('check') + 'Answered ' + esc(ago(me.at)) + '</span></header>';
  if (me.role === 'own') return h + '<p class="mb">You’re getting there on your own.</p>' + (me.note ? '<p class="meta">' + esc(me.note) + '</p>' : '') + '<div class="rowacts">' + change + '</div></section>';
  if (me.role === 'driver') {
    var rs = rideStops(me), route = rideRoute(me);
    return h + '<p class="mb">You’re driving · <b>' + rs.length + ' of ' + (me.seats || 0) + '</b> seats taken</p>' +
      (rs.length ? '<p class="fl">Pickups, in order</p><ol class="inbox rides stops">' + rs.map(function (x, i) {
        return '<li><div class="mh"><p class="mt">' + esc(x.name) + '</p><span class="stopacts">' +
          (i ? '<button class="qbtn" data-act="rideStop" data-who="' + esc(x.who) + '" data-dir="-1" aria-label="Pick up ' + esc(x.name) + ' earlier">' + icon('back', 'up') + '</button>' : '') +
          (i < rs.length - 1 ? '<button class="qbtn" data-act="rideStop" data-who="' + esc(x.who) + '" data-dir="1" aria-label="Pick up ' + esc(x.name) + ' later">' + icon('back', 'down') + '</button>' : '') +
          '</span></div>' + rideLine(x, false) + '</li>';
      }).join('') + '</ol>' : '<p class="meta">No riders yet. Riders tap a seat in your car below.</p>') +
      '<div class="rowacts">' + (route ? '<a class="qbtn" href="' + esc(route) + '" target="_blank" rel="noopener">' + icon('arrow') + '<span>Route with every pickup</span></a>' : '') + change + '</div></section>';
  }
  var car = me.car && rideCars().filter(function (d) { return d.who === me.car; })[0];
  if (car) {
    var mates = rideRiders(car.who).filter(function (x) { return x.who !== me.who; });
    return h + '<p class="mb">You’re riding with <b>' + esc(car.name) + '</b></p>' + rideLine(car, true) +
      '<p class="meta">Your pickup: ' + rideWhere(me) + '</p>' +
      (mates.length ? '<p class="meta">Also in the car: ' + mates.map(function (x) { return esc(x.name) + (x.phone ? ' ' + ridePhone(x) : ''); }).join(', ') + '</p>' : '') +
      '<div class="rowacts">' + (rideFrom(me) === 'deanza' ? '<a class="qbtn" href="' + esc(rideDir('', DEANZA_Q)) + '" target="_blank" rel="noopener">' + icon('arrow') + '<span>Directions to De Anza</span></a>' : '') +
      '<button class="qbtn" data-act="rideJoin" data-car="">' + icon('close') + '<span>Leave this car</span></button>' + change + '</div></section>';
  }
  return h + '<p class="mb">You need a ride · <b>waiting for a car</b></p>' + rideLine(me, false) +
    '<div class="rowacts">' + (open ? '<button class="btn sm" data-act="rideAuto">' + icon('carpool') + 'Find me a seat</button>' : '<span class="meta">No car has a seat yet. Officers place you when one opens.</span>') + change + '</div></section>';
}

/* ---------- the cars ----------
   Three to a row, never fewer than two rows: real cars first, then open
   cars with no driver yet. A seat is a button: tap an open one to take it. */
var RIDE_MIN_SLOTS = 6;
function rideCarsCard() {
  var cars = rideCars().slice().sort(function (a, b) { return (rideOpen(b) > 0) - (rideOpen(a) > 0) || (a.leave || '99').localeCompare(b.leave || '99') || a.name.localeCompare(b.name); });
  var me = rideMe(), open = 0, wait = rideWaiting().length;
  cars.forEach(function (d) { open += rideOpen(d); });
  var slots = Math.max(RIDE_MIN_SLOTS, Math.ceil((cars.length + 1) / 3) * 3), blanks = [];
  for (var i = cars.length; i < slots; i++) blanks.push(i);
  var canFind = open && (!me || (me.role === 'rider' && !me.car));
  var h = '<section class="carsect"><header class="carshd"><h3>Cars</h3><span class="count">' + cars.length + '</span><span class="hint">' + plural(open, 'open seat') + '</span>' +
    '<span class="carsacts">' + (canFind ? '<button class="btn sm ghost" data-act="rideAuto">' + icon('carpool') + 'Find me a seat</button>' : '') +
    (M.officer && wait && open ? '<button class="btn sm" data-act="rideFill">' + icon('members') + 'Place the ' + wait + ' waiting</button>' : '') + '</span></header>';
  /* Seats taken since the last draw pop in; the rest stay still on the 30-second refresh. */
  RIDES.was = RIDES.now && RIDES.nowTrip === RIDES.trip ? RIDES.now : null; RIDES.now = {}; RIDES.nowTrip = RIDES.trip;
  return h + '<ul class="cars grid3">' + cars.map(rideCarCard).join('') + blanks.map(function (n) { return rideEmptyCar(n - cars.length); }).join('') + '</ul></section>';
}
function rideEmptyCar(n) {
  var me = rideMe(), drive = !me || me.role !== 'driver';
  return '<li class="car card emptycar" style="--i:' + n + '"><span class="ecic" aria-hidden="true">' + icon('carpool') + '</span><p class="tt">Open car</p><p class="meta">No driver yet</p>' +
    (drive ? '<button class="btn sm ghost" data-act="rideAsk" data-role="driver">' + icon('plus') + 'Drive this car</button>' : '') + '</li>';
}
function rideCarCard(d) {
  var me = rideMe(), rs = rideStops(d), left = rideOpen(d), seats = d.seats || 0, route = M.officer ? rideRoute(d) : '';
  var mineDrive = me && me.role === 'driver' && me.who === d.who, mineRide = me && me.role === 'rider' && me.car === d.who;
  var canTake = !mineDrive && !mineRide && (!me || me.role === 'rider' || me.role === 'own');
  var seatsH = '';
  for (var i = 0; i < seats; i++) {
    var x = rs[i];
    if (x) {
      var b = String(x.name || '?').split(/\s+/);
      RIDES.now[d.who + '>' + x.who] = 1;
      seatsH += '<span class="seat on' + (me && x.who === me.who ? ' you' : '') + (RIDES.was && !RIDES.was[d.who + '>' + x.who] ? ' new' : '') + '" title="' + esc(x.name) + '">' + esc((b[0] || '?')[0] + ((b[1] || '')[0] || '')) +
        (M.officer ? '<button class="seatx" data-act="rideOut" data-who="' + esc(x.who) + '" aria-label="Take ' + esc(x.name) + ' out of this car">' + icon('close') + '</button>' : '') + '</span>';
    } else if (canTake) {
      seatsH += '<button class="seat open" data-act="rideJoin" data-car="' + esc(d.who) + '" aria-label="Take a seat in ' + esc(d.name) + '’s car">' + icon('plus') + '</button>';
    } else seatsH += '<span class="seat" aria-hidden="true"></span>';
  }
  return '<li class="car card' + (mineDrive || mineRide ? ' mine' : '') + (left ? '' : ' full') + '"><div class="carhd">' + avatar({name: d.name}) + '<div><p class="tt">' + esc(d.name) + '</p>' +
      '<p class="meta">' + (d.leave ? 'Leaves ' + esc(tripShort(rideTrip().start)) + ' ' + esc(fmtTime(d.leave)) : 'Leaving time to be set') + (d.back ? ' · round trip' : ' · one way') + '</p></div>' +
      '<span class="badge ' + (left ? 'ok' : '') + '">' + (mineDrive ? 'Your car' : mineRide ? 'Your seat' : left ? plural(left, 'seat') + ' open' : 'Full') + '</span></div>' +
    '<p class="meta">' + rideWhere(d) + '</p>' + (d.note ? '<p class="mb sm">' + esc(d.note) + '</p>' : '') +
    '<div class="seatgrid" role="group" aria-label="' + rs.length + ' of ' + seats + ' seats taken">' + seatsH + '</div>' +
    (rs.length ? '<p class="meta">' + rs.map(function (x) { return esc(x.name); }).join(', ') + '</p>' : '') +
    (route && rs.length ? '<div class="rowacts"><a class="qbtn" href="' + esc(route) + '" target="_blank" rel="noopener">' + icon('arrow') + '<span>Route</span></a></div>' : '') + '</li>';
}

/* ---------- officers, below the cars ---------- */
function rideOfficerPanel(trip) {
  var cars = rideCars(), open = 0, seats = 0, wait = rideWaiting(), miss = rideMissing(), here = '#carpool/' + trip.id;
  cars.forEach(function (d) { seats += d.seats || 0; open += rideOpen(d); });
  var going = trip.going ? M.people.filter(trip.going).length : 0;
  return '<section class="offsect"><header class="carshd"><h3>' + icon('admin') + 'For officers</h3></header><section class="kpis">' +
      kpi('Cars', cars.length, plural(seats, 'seat') + ' for riders', here) +
      kpi('Open seats', open, open ? 'Riders can still join' : cars.length ? 'Every car is full' : 'No drivers yet', here, open || !wait.length ? '' : 'warn') +
      kpi('Waiting for a car', wait.length, wait.length ? '<b>Place them</b>' : 'None', here, wait.length ? 'warn' : '') +
      (trip.going ? kpi('No answer yet', miss.length, 'of ' + going + ' ' + esc(trip.goingLabel), here, miss.length ? 'warn' : 'good', going ? (going - miss.length) / going * 100 : 0)
        : kpi('Signed up', RIDES.list.length, plural(RIDES.list.filter(function (x) { return x.role === 'rider'; }).length, 'rider'), here)) + '</section>' +
    '<div class="bento">' + rideWaitingCard() + rideSheetCard(trip) + (trip.going ? rideMissingCard() : '') + (trip.form ? rideFormCard() : '') + rideAllCard() + '</div></section>';
}

/* ---------- a Google Sheet per trip (officers) ----------
   The list is written to the sheet's "Org carpools" tab after every change
   (rideSheet and rideSheetWrite_ in Code.gs). Edits there do not come back. */
function rideSheetCard(trip) {
  var s = (M.cfg.tripSheets || {})[trip.id], h = '<section class="card"><header><h3>Google Sheet</h3>' + (s ? '<span class="badge ok">' + icon('check') + 'Linked</span>' : '') + '</header>';
  var priv = '<p class="meta">' + icon('lock') + '<span>It holds phone numbers and pickup addresses. Share it with officers only.</span></p>';
  if (!s) return h + '<p class="mb">Keep this trip’s carpools in a spreadsheet. The list is copied to an <b>Org carpools</b> tab after every change.</p>' + priv +
    '<div class="rowacts"><button class="qbtn" data-act="rideSheetMake">' + icon('plus') + '<span>Make a new sheet</span></button>' +
    '<button class="qbtn" data-act="rideSheetLink">' + icon('link') + '<span>Link a sheet I have</span></button></div></section>';
  return h + '<p class="mb">Every change here is copied to the <b>Org carpools</b> tab. Edits made in the sheet don’t come back.</p>' + priv +
    '<div class="rowacts">' + (safeUrl(s.sheetUrl) ? '<a class="qbtn" href="' + esc(safeUrl(s.sheetUrl)) + '" target="_blank" rel="noopener">' + icon('arrow') + '<span>Open the sheet</span></a>' : '') +
    '<button class="qbtn" data-act="rideSheetNow">' + icon('repeat') + '<span>Copy now</span></button>' +
    '<button class="qbtn" data-act="rideSheetLink">' + icon('link') + '<span>Use another sheet</span></button>' +
    '<button class="qbtn danger" data-act="rideSheetOff">' + icon('close') + '<span>Unlink</span></button></div></section>';
}
function rideSheetCall(p, ok) {
  p.trip = RIDES.trip;
  return call('rideSheet', p).then(function (r) {
    if (!(r && r.ok)) return toast((r && r.error) || 'Not saved. Try again.', true);
    M.cfg.tripSheets = r.tripSheets || {}; if (BASE) BASE.tripSheets = JSON.parse(JSON.stringify(M.cfg.tripSheets));
    closeSheet(); render();
    toast(r.wrote && r.wrote.ok === false ? 'Linked, but the list was not copied: ' + r.wrote.error : ok);
  });
}
ACT_EXT.rideSheetMake = function () {
  var t = rideTrip();
  confirmSheet('Make a sheet for ' + t.name + '?', 'A new spreadsheet is made in the club’s Google Drive and shared with you. The carpool list goes in its Org carpools tab.', 'Make the sheet', function () {
    rideSheetCall({make: true, name: t.name}, 'Sheet made and filled in.');
  });
};
ACT_EXT.rideSheetLink = function () {
  var own = M.cfg.ownerEmail ? '<b>' + esc(M.cfg.ownerEmail) + '</b>' : 'the club’s Google account';
  openSheet('<form class="form" data-act="rideSheetSave"><header class="sh"><h3>Link a Google Sheet</h3></header>' +
    '<p class="mb sm">First share the sheet with ' + own + ' as an editor. The Org System adds an <b>Org carpools</b> tab and leaves your other tabs alone.</p>' +
    '<label class="fld"><span>Sheet link</span><input name="url" type="url" required placeholder="https://docs.google.com/spreadsheets/d/…"></label>' +
    '<div class="sheetacts"><button class="btn">Link it</button></div></form>');
};
SUBMIT_EXT.rideSheetSave = function (f) { rideSheetCall({url: f.url.value.trim()}, 'Sheet linked and filled in.'); };
ACT_EXT.rideSheetNow = function () { var s = (M.cfg.tripSheets || {})[RIDES.trip]; if (s) rideSheetCall({url: s.sheetUrl}, 'Copied to the sheet.'); };
ACT_EXT.rideSheetOff = function () {
  confirmSheet('Unlink the sheet?', 'The sheet stays in Drive with what it has now; it just stops getting updates.', 'Unlink', function () { rideSheetCall({unlink: true}, 'Unlinked.'); });
};

/* ---------- taking a seat ---------- */
ACT_EXT.rideAsk = function (el, d) {
  rqzStart(d.role, !!(el && el.classList && el.classList.contains('qbtn')));
  /* No re-render on refresh: it would wipe a half-typed answer. */
  openSheet(rqzHtml());
  RQZ.dir = '';
};
ACT_EXT.rideAuto = function () {
  var fresh = !rideMe();
  call('rideSave', {role: 'rider', car: 'auto', trip: RIDES.trip}).then(function (r) {
    if (!(r && r.ok)) return toast((r && r.error) || 'No seat found. Try again.', true);
    RIDES.list = r.rides || []; RIDES.ready = true; render();
    var me = rideMe(), d = me && me.car && rideCars().filter(function (x) { return x.who === me.car; })[0];
    toast(d ? 'You’re in ' + d.name + '’s car.' : 'Saved.');
    if (fresh) ACT_EXT.rideAsk(null, {role: 'rider'});
  });
};
ACT_EXT.rideFill = function () {
  call('rideAssign', {auto: true, trip: RIDES.trip}).then(function (r) {
    if (!(r && r.ok)) return toast((r && r.error) || 'Not saved. Try again.', true);
    RIDES.list = r.rides || []; render();
    toast('Placed ' + plural(r.placed || 0, 'rider') + (r.left ? '. ' + r.left + ' still waiting: no seat left.' : '.'), !!r.left);
  });
};

/* ---------- your answers, as a tap-through quiz ----------
   One question at a time, answered with big bubbles: a tap saves the answer
   and slides to the next one (One question at a time, Hick's law, Fitts's
   law). The bar starts with the first choice already counted (endowed
   progress), and the last screen shows every answer, each one tappable to
   change, before anything is sent. Only questions that fit the answers so
   far are asked: drivers get seats and a time, an address only when the
   pickup is an address. Same questions as the carpool Google Form. */
var RQZ = null;
function rqzStart(role, review) {
  var me = rideMe(), x = me || {}, from = rideFrom(x);
  role = role || (me ? me.role : 'rider');
  if (role === 'driver' && from === 'hotel') from = 'deanza';
  RQZ = {role: role, from: from, addr: x.addr || '', area: x.area || '', seats: x.seats || 0, leave: x.leave || '', back: me ? !!x.back : null,
    phone: x.phone || '', note: x.note || '', step: '', dir: 'fwd', back2: ''};
  /* Answered before and the same role: straight to the summary. */
  RQZ.step = review && me && me.role === role ? 'done' : rqzSteps()[0];
}
function rqzSteps() {
  var z = RQZ, s = [];
  if (z.role === 'own') return ['note', 'done'];
  if (z.role === 'driver') s.push('seats');
  s.push('from');
  if (z.from === 'addr') s.push('addr');
  s.push('area');
  if (z.role === 'driver') s.push('leave');
  s.push('back', 'phone', 'note', 'done');
  return s;
}
function rqzNext() {
  var s = rqzSteps(), i = s.indexOf(RQZ.step);
  /* Changing one answer from the summary goes back to the summary. */
  /* Changing one answer from the summary goes back to the summary, unless
     the new answer needs one more (a pickup at an address). */
  if (RQZ.back2 && !(RQZ.step === 'from' && RQZ.from === 'addr')) RQZ.step = 'done';
  else RQZ.step = s[Math.min(i + 1, s.length - 1)];
  if (RQZ.step === 'done') RQZ.back2 = '';
  RQZ.dir = 'fwd'; rqzPaint();
}
function rqzPaint() {
  var b = $('sheetbody'); if (!b || !RQZ) return;
  b.innerHTML = rqzHtml(); RQZ.dir = '';
  var f = b.querySelector('.rqzq input, .rqzq textarea, .bub.on, .bub, .rqzgo .btn');
  if (f) f.focus({preventScroll: true});
}
/* A bubble: big, one tap, the current answer marked. */
function rqzBub(k, v, title, sub, on, ic) {
  return '<button type="button" class="bub' + (on ? ' on' : '') + '" data-act="rqzPick" data-k="' + k + '" data-v="' + esc(String(v)) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' +
    (ic ? icon(ic) : '') + '<b>' + esc(title) + '</b>' + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</button>';
}
/* Areas people already gave, most common first, then nearby defaults; the
   counts are real (social proof, never made up). */
function rqzAreas() {
  var n = {}, drivers = {};
  RIDES.list.forEach(function (x) { var a = (x.area || '').trim(); if (!a) return; n[a] = (n[a] || 0) + 1; if (x.role === 'driver') drivers[a] = (drivers[a] || 0) + 1; });
  var list = Object.keys(n).sort(function (a, b) { return n[b] - n[a]; });
  ['Cupertino', 'San Jose', 'Sunnyvale', 'Santa Clara', 'Mountain View', 'Fremont'].forEach(function (a) { if (list.indexOf(a) < 0) list.push(a); });
  if (RQZ.area && list.indexOf(RQZ.area) < 0) list.unshift(RQZ.area);
  return list.slice(0, 8).map(function (a) { return {v: a, sub: drivers[a] ? plural(drivers[a], 'car') : ''}; });
}
function rqzTimes() {
  var n = {};
  rideCars().forEach(function (d) { if (d.leave && d.who !== M.me.email) n[d.leave] = (n[d.leave] || 0) + 1; });
  var list = Object.keys(n).sort();
  ['07:00', '07:30', '08:00', '08:30'].forEach(function (t) { if (list.indexOf(t) < 0) list.push(t); });
  if (RQZ.leave && list.indexOf(RQZ.leave) < 0) list.push(RQZ.leave);
  return list.sort().slice(0, 6).map(function (t) { return {v: t, sub: n[t] ? plural(n[t], 'car') + ' then' : ''}; });
}
var RQZ_ROLE = {driver: 'I can drive', rider: 'I need a ride', own: 'My own way there'};
function rqzQ(title, help, body, cls) {
  return '<div class="rqzq' + (cls ? ' ' + cls : '') + '"><h3>' + esc(title) + '</h3>' + (help ? '<p class="meta">' + esc(help) + '</p>' : '') + body + '</div>';
}
/* A typed answer: one field, Enter or Next to go on. */
function rqzField(k, input, opt) {
  return '<form class="rqzin" data-act="rqzText" data-k="' + k + '">' + input +
    '<div class="rqzgo">' + (opt ? '<button type="button" class="btn ghost" data-act="rqzPick" data-k="' + k + '" data-v="">Skip</button>' : '') +
    '<button class="btn">Next' + icon('back', 'fwd') + '</button></div></form>';
}
function rqzHtml() {
  var z = RQZ, trip = rideTrip(), s = rqzSteps(), i = Math.max(0, s.indexOf(z.step)), total = s.length;
  var head = '<header class="rqzh"><div class="rqzbar" role="progressbar" aria-valuemin="0" aria-valuemax="' + total + '" aria-valuenow="' + (i + 1) + '"><i style="width:' +
    Math.round((i + 1.5) / (total + 0.5) * 100) + '%"></i></div>' +
    '<div class="rqznav">' + (i > 0 || z.back2 ? '<button type="button" class="qbtn" data-act="rqzBack">' + icon('back') + '<span>Back</span></button>' : '<span></span>') +
    '<span class="meta">' + (z.step === 'done' ? 'Last step' : plural(total - 1 - i, 'question') + ' left') + '</span></div></header>';
  var q = '', step = z.step;
  if (step === 'role') q = rqzQ('How are you getting to ' + trip.name + '?', 'The questions after this one change with it.', '<div class="bubs">' +
    rqzBub('role', 'driver', 'I can drive', 'Offer seats in your car', z.role === 'driver', 'carpool') +
    rqzBub('role', 'rider', 'I need a ride', 'We find you a seat', z.role === 'rider', 'members') +
    rqzBub('role', 'own', 'My own way', 'Family, transit or already there', z.role === 'own', 'pin') + '</div>');
  else if (step === 'seats') q = rqzQ('How many riders can you take?', 'Not counting yourself.', '<div class="bubs n">' +
    [1, 2, 3, 4, 5, 6, 7].map(function (n) { return rqzBub('seats', n, String(n), '', +z.seats === n); }).join('') + '</div>');
  else if (step === 'from') q = rqzQ(z.role === 'driver' ? 'Where does your car start?' : 'Where should a car pick you up?', trip.dest ? 'Going to ' + trip.dest + '.' : '',
    '<div class="bubs">' + rqzBub('from', 'deanza', 'De Anza College', 'Stevens Creek Blvd', z.from === 'deanza', 'pin') +
    rqzBub('from', 'addr', 'At my address', 'Only officers and your car see it', z.from === 'addr', 'overview') +
    (z.role === 'rider' ? rqzBub('from', 'hotel', rideFromLabel('hotel'), 'Already there', z.from === 'hotel', 'cup') : '') + '</div>');
  else if (step === 'addr') q = rqzQ('What’s the address?', 'Street and city, or the nearest cross streets.',
    rqzField('addr', '<input name="v" maxlength="140" required autocomplete="street-address" value="' + esc(z.addr) + '" placeholder="Stevens Creek Blvd and De Anza Blvd">'));
  else if (step === 'area') q = rqzQ('Which area are you in?', 'Riders see this, so they can find a car near them.',
    '<div class="bubs">' + rqzAreas().map(function (a) { return rqzBub('area', a.v, a.v, a.sub, z.area === a.v); }).join('') + '</div>' +
    rqzField('area', '<input name="v" maxlength="40" autocomplete="address-level2" placeholder="Somewhere else" aria-label="Another area" value="">'), 'withfield');
  else if (step === 'leave') q = rqzQ('When do you leave' + (tripDay(trip.start) ? ' on ' + tripDay(trip.start) : '') + '?', trip.id === 'sfblc' ? 'Hotel check-in starts at 4 PM.' : '',
    '<div class="bubs n3">' + rqzTimes().map(function (t) { return rqzBub('leave', t.v, fmtTime(t.v), t.sub, z.leave === t.v); }).join('') + '</div>' +
    rqzField('leave', '<input name="v" type="time" aria-label="Another time">'), 'withfield');
  else if (step === 'back') q = rqzQ(tripMulti(trip) ? 'Coming back ' + tripDay(trip.end) + ' too?' : 'A ride back too?', '',
    '<div class="bubs two">' + rqzBub('back', '1', 'Yes', z.role === 'driver' ? 'I drive back too' : 'I need one back', z.back === true) +
    rqzBub('back', '0', 'No', 'One way only', z.back === false) + '</div>');
  else if (step === 'phone') q = rqzQ('Your phone number?', z.role === 'driver' ? 'So your riders can reach you on the day.' : 'So your driver can reach you on the day.',
    rqzField('phone', '<input name="v" type="tel" inputmode="tel" maxlength="30" required autocomplete="tel" value="' + esc(z.phone) + '" placeholder="(408) 555-0123">'));
  else if (step === 'note') q = rqzQ('Anything else?', z.role === 'own' ? 'Optional. How you’re getting there, if you want to say.' : 'Optional.',
    rqzField('note', '<textarea name="v" rows="2" maxlength="200" placeholder="' + (z.role === 'own' ? 'My parents are driving me' : 'Room for one suitcase each') + '">' + esc(z.note) + '</textarea>', true));
  else q = rqzDone();
  return '<div class="rqz">' + head + '<div class="rqzstep' + (z.dir ? ' ' + z.dir : '') + '">' + q + '</div></div>';
}
/* The summary: every answer, each one a tap away from changing. */
function rqzDone() {
  var z = RQZ, me = rideMe(), rf = rideTrip().form ? M.cfg.rideForm || {} : {}, rows = [['role', 'Getting there', RQZ_ROLE[z.role]]];
  if (z.role === 'driver') rows.push(['seats', 'Seats for riders', String(z.seats)]);
  if (z.role !== 'own') {
    rows.push(['from', z.role === 'driver' ? 'Starts from' : 'Pickup', z.from === 'addr' ? z.addr || 'An address' : rideFromLabel(z.from)]);
    rows.push(['area', 'Area', z.area || 'Not given']);
    if (z.role === 'driver') rows.push(['leave', 'Leaves', z.leave ? fmtTime(z.leave) : 'Not given']);
    rows.push(['back', 'Ride back', z.back ? 'Yes' : 'No'], ['phone', 'Phone', z.phone]);
  }
  rows.push(['note', 'Note', z.note || 'None']);
  return '<div class="rqzq"><h3>' + (me ? 'Your answers' : 'Look right?') + '</h3><p class="meta">Tap any answer to change it.</p>' +
    '<ul class="rqzsum">' + rows.map(function (r) {
      return '<li><button type="button" data-act="rqzGo" data-step="' + r[0] + '"><span>' + esc(r[1]) + '</span><b>' + esc(r[2]) + '</b>' + icon('edit') + '</button></li>';
    }).join('') + '</ul>' +
    '<div class="rqzgo end">' + (me ? '<button type="button" class="btn ghost" data-act="rideDrop">Remove me</button>' : '') +
    '<button type="button" class="btn" data-act="rqzSend">' + icon('check') + (me ? 'Save' : 'Send') + '</button></div>' +
    (safeUrl(rf.formUrl) ? '<p class="meta sm">Same as the carpool <a href="' + esc(safeUrl(rf.formUrl)) + '" target="_blank" rel="noopener">Google Form</a>; either one updates the other.</p>' : '') + '</div>';
}
ACT_EXT.rqzPick = function (el, d) {
  var z = RQZ; if (!z) return;
  var v = d.v;
  if (d.k === 'seats') z.seats = +v; else if (d.k === 'back') z.back = v === '1'; else z[d.k] = v;
  if (d.k === 'role') { if (z.role === 'driver' && z.from === 'hotel') z.from = 'deanza'; z.back2 = ''; z.step = rqzSteps()[0]; z.dir = 'fwd'; return rqzPaint(); }
  /* The tapped bubble pops before the next question slides in. */
  if (el && el.classList) {
    [].forEach.call(el.parentNode.querySelectorAll('.bub'), function (b) { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
    el.classList.add('on', 'pop'); el.setAttribute('aria-pressed', 'true');
  }
  if (reduced() || !el || !el.classList || !el.classList.contains('bub')) return rqzNext();
  clearTimeout(RQZ_T); RQZ_T = setTimeout(rqzNext, 200);
};
var RQZ_T = 0;
SUBMIT_EXT.rqzText = function (f) {
  var k = f.getAttribute('data-k'), v = f.v.value.trim();
  if (!v && (k === 'area' || k === 'leave')) return f.v.focus();
  ACT_EXT.rqzPick(null, {k: k, v: v});
};
ACT_EXT.rqzBack = function () {
  var z = RQZ, s = rqzSteps(), i = s.indexOf(z.step);
  if (z.back2) { z.back2 = ''; z.step = 'done'; } else z.step = s[Math.max(0, i - 1)];
  z.dir = 'back'; rqzPaint();
};
ACT_EXT.rqzGo = function (el, d) { RQZ.back2 = d.step; RQZ.step = d.step; RQZ.dir = 'fwd'; rqzPaint(); };
ACT_EXT.rqzSend = function () {
  var z = RQZ, p = {role: z.role, note: z.note};
  if (z.role !== 'own') {
    if (!z.phone) { z.step = 'phone'; z.back2 = 'phone'; return rqzPaint(); }
    if (z.from === 'addr' && !z.addr) { z.step = 'addr'; z.back2 = 'addr'; return rqzPaint(); }
    p.from = z.from; p.addr = z.from === 'addr' ? z.addr : ''; p.area = z.area; p.phone = z.phone; p.back = !!z.back;
  }
  if (z.role === 'driver') { p.seats = z.seats || 3; p.leave = z.leave; }
  var me = rideMe(); if (z.role === 'rider' && me && me.role === 'rider') p.car = me.car || '';
  rideSend(p, z.role === 'driver' ? 'Saved. Your car is in the list; riders can take its seats now.' : z.role === 'rider' ? (p.car ? 'Saved.' : 'Saved. Tap an open seat, or Find me a seat.') : 'Saved. Have a safe trip.')
    .then(function () { if (rideMe()) RQZ = null; });
};
/* Number keys pick a bubble; typed phone numbers come out tidy (Postel's law). */
document.addEventListener('keydown', function (e) {
  if (!RQZ || $('drawer').hidden || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName || '')) return;
  var n = +e.key; if (!(n >= 1 && n <= 9)) return;
  var b = $('sheetbody').querySelectorAll('.rqzstep .bub')[n - 1]; if (b) { e.preventDefault(); b.click(); }
});
document.addEventListener('input', function (e) {
  var f = e.target.closest && e.target.closest('form.rqzin[data-k=phone]'); if (!f) return;
  var d = e.target.value.replace(/\D/g, '');
  if (d.length === 10 && !/[()]/.test(e.target.value)) e.target.value = '(' + d.slice(0, 3) + ') ' + d.slice(3, 6) + '-' + d.slice(6);
});

/* Every answer as the sheet's Carpools tab lays it out, for officers. */
function rideAllCard() {
  var list = RIDES.list.slice().sort(function (a, b) { return a.role.localeCompare(b.role) || a.name.localeCompare(b.name); }), rf = M.cfg.rideForm || {};
  var carOf = function (x) { var d = x.car && rideCars().filter(function (c) { return c.who === x.car; })[0]; return d ? d.name : ''; };
  var h = '<section class="card span3"><header><h3>Everyone’s answers</h3><span class="count">' + list.length + '</span>' +
    (safeUrl(rf.sheetUrl) ? '<a href="' + esc(safeUrl(rf.sheetUrl)) + '" target="_blank" rel="noopener">Open the sheet</a>' : '') + '</header>';
  if (!list.length) return h + empty('No answers yet', '') + '</section>';
  return h + '<div class="tablewrap"><table class="answers"><thead><tr><th>Name</th><th>Role</th><th>Seats</th><th>Pickup</th><th>Area</th><th>Leaves</th><th>Back too</th><th>Phone</th><th>Car</th><th>Note</th></tr></thead><tbody>' +
    list.map(function (x) {
      return '<tr><td><b>' + esc(x.name) + '</b></td><td>' + esc({driver: 'Driving', rider: 'Riding', own: 'Own way'}[x.role] || x.role) + '</td><td>' + esc(x.role === 'driver' ? x.seats || '' : '') + '</td>' +
        '<td>' + esc(x.role === 'own' ? '' : rideFrom(x) === 'addr' ? x.addr || 'An address' : rideFromLabel(rideFrom(x))) + '</td><td>' + esc(x.area || '') + '</td><td>' + esc(x.leave ? fmtTime(x.leave) : '') + '</td>' +
        '<td>' + (x.role === 'own' ? '' : x.back ? 'Yes' : 'No') + '</td><td>' + ridePhone(x) + '</td><td>' + esc(x.role === 'rider' ? carOf(x) || 'Waiting' : '') + '</td><td>' + esc(x.note || '') + '</td></tr>';
    }).join('') +
    '</tbody></table></div>' + (rideTrip().form ? '<p class="meta">Edits on the sheet’s Carpools tab show here after the next sync.</p>' : '') + '</section>';
}

function rideWaitingCard() {
  var wait = rideWaiting(), cars = rideCars().filter(function (d) { return rideOpen(d) > 0; });
  var h = '<section class="card"><header><h3>Waiting for a car</h3><span class="count">' + wait.length + '</span></header>';
  if (!wait.length) return h + empty('Everyone who needs a ride has one', '') + '</section>';
  return h + '<ul class="inbox rides">' + wait.map(function (x) {
    return '<li><div class="mh"><p class="mt">' + esc(x.name) + '</p></div>' + rideLine(x, false) +
      (cars.length ? '<label class="fld"><span>Put in a car</span><select data-act="rideAssign" data-who="' + esc(x.who) + '"><option value="">Choose a driver</option>' +
        cars.map(function (d) { return '<option value="' + esc(d.who) + '">' + esc(d.name) + (d.area ? ' · ' + esc(d.area) : '') + ' · ' + plural(rideOpen(d), 'seat') + ' open</option>'; }).join('') + '</select></label>'
        : '<p class="meta bad">No car has an open seat.</p>') + '</li>';
  }).join('') + '</ul></section>';
}

function rideMissingCard() {
  var miss = rideMissing();
  var h = '<section class="card"><header><h3>No answer yet</h3><span class="count">' + miss.length + '</span></header>';
  if (!miss.length) return h + empty('Everyone going has answered', '') + '</section>';
  return h + '<p class="meta">' + esc(miss.slice(0, 30).map(function (p) { return p.name; }).join(', ')) + (miss.length > 30 ? ' and ' + (miss.length - 30) + ' more' : '') + '</p>' +
    '<div class="rowacts"><button class="qbtn" data-act="rideNudge">' + icon('bell') + '<span>Remind the ' + miss.length + '</span></button></div></section>';
}

/* ---------- the QR code and its form (officers) ---------- */
function rideFormCard() {
  var rf = M.cfg.rideForm, h = '<section class="card"><header><h3>Sign-up form and QR code</h3></header>';
  if (!rf || !rf.formUrl) return h + '<p class="mb">A Google Form for anyone who would rather scan than sign in. Answers become carpools here.</p>' +
    '<div class="rowacts"><button class="qbtn" data-act="rideFormMake">' + icon('plus') + '<span>Make the form</span></button></div></section>';
  var qr = '';
  try { qr = QR.svg(rf.formUrl, 176); } catch (e) { qr = '<p class="meta bad">' + esc(e.message) + '</p>'; }
  return h + '<div class="qrbox">' + qr + '</div><p class="meta qrurl"><a href="' + esc(safeUrl(rf.formUrl)) + '" target="_blank" rel="noopener">' + esc(rf.formUrl) + '</a></p>' +
    '<div class="rowacts"><button class="qbtn" data-act="ridePrint">' + icon('upload') + '<span>Print</span></button>' +
    '<button class="qbtn" data-act="rideCopy">' + icon('link') + '<span>Copy link</span></button>' +
    (safeUrl(rf.sheetUrl) ? '<a class="qbtn" href="' + esc(safeUrl(rf.sheetUrl)) + '" target="_blank" rel="noopener">' + icon('arrow') + '<span>Sheet</span></a>' : '') +
    (safeUrl(rf.formEditUrl) ? '<a class="qbtn" href="' + esc(safeUrl(rf.formEditUrl)) + '" target="_blank" rel="noopener">' + icon('edit') + '<span>Edit questions</span></a>' : '') +
    '<button class="qbtn" data-act="rideSync">' + icon('clock') + '<span>Sync now</span></button></div>' +
    '<p class="meta">Edits on the sheet’s Carpools tab come back here within a minute or so; the latest edit wins.</p></section>';
}
ACT_EXT.rideFormMake = function () {
  confirmSheet('Make the carpool form?', 'A Google Form and a spreadsheet are made in the club’s Drive and shared with you. Anyone with the link or the QR code can answer it.', 'Make the form', function () {
    call('rideFormSetup').then(function (r) {
      if (!(r && r.ok)) return toast((r && r.error) || 'The form was not made.', true);
      M.cfg.rideForm = r.rideForm; if (BASE) BASE.rideForm = JSON.parse(JSON.stringify(r.rideForm));
      ridesLoad(); render(); toast('Form made. Print the QR code or share the link.');
    });
  });
};
ACT_EXT.rideCopy = function () {
  var u = (M.cfg.rideForm || {}).formUrl || '';
  (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(function () { copiedMark(); toast('Link copied.'); }, function () { toast(u); });
};
/* Prints a page with only the code on it (#qrprint; see the print rules in app.css). */
ACT_EXT.ridePrint = function () {
  var rf = M.cfg.rideForm || {}, box = $('qrprint');
  if (!box) { box = document.createElement('div'); box.id = 'qrprint'; document.body.appendChild(box); }
  box.innerHTML = '<h1>' + esc(rideTrip().name) + ' carpools</h1><p>Scan to say whether you are driving, need a ride, or have your own way there.</p>' +
    QR.svg(rf.formUrl, 420) + '<p class="u">' + esc(rf.formUrl) + '</p>';
  document.body.classList.add('qrprinting');
  window.print();
};
window.addEventListener('afterprint', function () { document.body.classList.remove('qrprinting'); });
ACT_EXT.rideSync = function () {
  call('syncNow').then(function (r) {
    toast(r && r.ok ? 'Synced with the sheet.' : (r && r.error) || 'The sync did not run.', !(r && r.ok));
    ridesLoad();
  });
};

function rideSend(payload, ok) {
  payload.trip = RIDES.trip;
  return call('rideSave', payload).then(function (r) {
    if (!(r && r.ok)) return toast((r && r.error) || 'Not saved. Try again.', true);
    RIDES.list = r.rides || []; RIDES.ready = true;
    closeSheet(); render(); toast(ok);
  });
}
ACT_EXT.rideDrop = function () {
  var me = rideMe(), n = me && me.role === 'driver' ? rideRiders(me.who).length : 0;
  confirmSheet('Remove your carpool entry?', n ? 'Your ' + plural(n, 'rider') + ' go back to waiting for a car.' : 'You can add it again any time.', 'Remove', function () {
    rideSend({role: 'none'}, 'Removed.');
  });
};
ACT_EXT.rideJoin = function (el, d) {
  var car = d.car ? rideCars().filter(function (x) { return x.who === d.car; })[0] : null, me = rideMe(), fresh = !me || !me.phone;
  var go = function () {
    rideSend({role: 'rider', car: d.car || ''}, car ? 'You’re in ' + car.name + '’s car.' : 'You left the car.').then(function () {
      /* A first seat: ask for the pickup and phone the driver needs. */
      if (car && fresh && rideMe()) ACT_EXT.rideAsk(null, {role: 'rider'});
    });
  };
  if (me && me.role === 'own' && car) return confirmSheet('Take a seat instead?', 'You said you have your own way there. Taking this seat changes that.', 'Take the seat', go);
  go();
};
ACT_EXT.rideStop = function (el, d) {
  var me = rideMe(); if (!me) return;
  var order = rideStops(me).map(function (x) { return x.who; }), i = order.indexOf(d.who), j = i + (+d.dir);
  if (i < 0 || j < 0 || j >= order.length) return;
  order.splice(j, 0, order.splice(i, 1)[0]);
  rideSend({role: 'driver', stops: order}, 'Pickup order saved.');
};
function rideAssign(who, car) {
  return call('rideAssign', {who: who, car: car, trip: RIDES.trip}).then(function (r) {
    if (!(r && r.ok)) { toast((r && r.error) || 'Not saved. Try again.', true); return render(); }
    RIDES.list = r.rides || []; render();
    var d = car && rideCars().filter(function (x) { return x.who === car; })[0];
    toast(d ? 'Put in ' + d.name + '’s car.' : 'Taken out of the car.');
  });
}
CHANGE_EXT.rideAssign = function (el, d, v) { if (v) rideAssign(d.who, v); };
ACT_EXT.rideOut = function (el, d) { rideAssign(d.who, ''); };
ACT_EXT.rideReload = function () { RIDES.err = ''; render(); ridesLoad(); };
ACT_EXT.rideNudge = function () {
  var t = rideTrip();
  compose({title: 'Carpool to ' + t.name, body: 'Driving, need a ride, or going on your own? Tell us on the Carpooling page. It takes a minute.',
           target: {tags: [], names: rideMissing().map(function (p) { return p.name; })}, url: '/#carpool/' + t.id});
};

/* ---------- demo ----------
   The same rules as Code.gs, in memory, with a few cars from the demo's SFBLC list.
   Addresses are made up. */
function rideDemoList(s) {
  if (!s.rides) {
    var g = s.people.filter(function (p) { return p.prefs && p.prefs.attend; }), at = new Date().toISOString();
    var e = function (i, role, o) { var p = g[i]; return p ? Object.assign({who: flat(p.name), name: p.name, role: role, from: 'deanza', addr: '', area: '', fromNote: '', leave: '', back: true, phone: '(408) 555-01' + ('0' + i).slice(-2), note: '', at: at}, o) : null; };
    var w0 = flat((g[0] || {}).name), w5 = flat((g[5] || {}).name);
    s.rides = [e(0, 'driver', {seats: 3, leave: '13:30', fromNote: 'Parking Lot B', area: 'Cupertino', note: 'Honda Pilot', stops: []}),
      e(1, 'rider', {car: w0, from: 'addr', addr: '100 Example Way, Cupertino', area: 'Cupertino'}), e(2, 'rider', {car: w0}),
      e(5, 'driver', {seats: 2, leave: '14:00', from: 'addr', addr: '200 Sample Ave, Sunnyvale', area: 'Sunnyvale'}), e(6, 'rider', {car: w5, back: false, area: 'Sunnyvale'}),
      e(9, 'driver', {seats: 4, leave: '12:45', back: false, area: 'San Jose'}), e(3, 'own', {note: 'Parents dropping me off', phone: ''}),
      e(7, 'rider', {from: 'addr', addr: '300 Demo Ct, Santa Clara', area: 'Santa Clara'}), e(8, 'rider', {from: 'hotel'})].filter(Boolean);
  }
  return s.rides;
}
function rideDemoView(list, me, officer) {
  if (officer) return JSON.parse(JSON.stringify(list));
  var mine = list.filter(function (x) { return x.who === me; })[0];
  var car = mine ? (mine.role === 'driver' ? me : mine.role === 'rider' ? mine.car || '' : '') : '';
  return list.map(function (x) {
    var c = Object.assign({}, x);
    if (!(x.who === me || (car && (x.who === car || (x.role === 'rider' && x.car === car))))) { delete c.phone; delete c.addr; if (rideFrom(x) === 'addr') delete c.fromNote; }
    return c;
  });
}
function rideDemoJoin(list, car, who) {
  var d = list.filter(function (x) { return x.who === car && x.role === 'driver'; })[0];
  if (!d) return 'That car is no longer offered.';
  return list.filter(function (x) { return x.role === 'rider' && x.car === car && x.who !== who; }).length >= d.seats ? 'That car is full.' : '';
}
function rideDemoAuto(list, who, area) {
  var a = String(area || '').toLowerCase().trim(), best = '', score = -1;
  list.forEach(function (d) {
    if (d.role !== 'driver' || d.who === who) return;
    var open = (d.seats || 0) - list.filter(function (x) { return x.role === 'rider' && x.car === d.who && x.who !== who; }).length;
    if (open < 1) return;
    var sc = (a && String(d.area || '').toLowerCase().trim() === a ? 100 : 0) + open;
    if (sc > score) { score = sc; best = d.who; }
  });
  return best;
}
DEMO_EXT.rideSheet = function (pl, s, officer, me, store) {
  if (!officer) return {ok: false, error: 'Your account is member. That action needs admin.'};
  var t = String(pl.trip || 'sfblc'), all = s.cfg.tripSheets = s.cfg.tripSheets || {};
  if (pl.unlink) delete all[t];
  else if (!pl.make && !/\/spreadsheets\/d\/[A-Za-z0-9_-]{20,}/.test(String(pl.url || ''))) return {ok: false, error: 'Paste the link to a Google Sheet.'};
  else all[t] = {sheetId: 'demo', sheetUrl: pl.make ? 'https://docs.google.com/spreadsheets/d/demo-carpools' : String(pl.url), at: new Date().toISOString()};
  store();
  return {ok: true, tripSheets: JSON.parse(JSON.stringify(all)), wrote: pl.unlink ? null : {ok: true}};
};
function rideDemoFree(list, car) { list.forEach(function (x) { if (x.role === 'rider' && x.car === car) x.car = ''; }); }
DEMO_EXT.rideList = function (pl, s, officer, me) { return {ok: true, rides: rideDemoView(rideDemoList(s), me, officer)}; };
DEMO_EXT.rideSave = function (pl, s, officer, me, store) {
  var list = rideDemoList(s), old = list.filter(function (x) { return x.who === me; })[0];
  var person = s.people.filter(function (p) { return flat(p.name) === me; })[0];
  if (pl.role === 'none') { s.rides = list = list.filter(function (x) { return x.who !== me; }); rideDemoFree(list, me); store(); return {ok: true, rides: rideDemoView(list, me, officer)}; }
  if (['driver', 'rider', 'own'].indexOf(pl.role) < 0) return {ok: false, error: 'Choose driving, riding or your own way.'};
  var get = function (k, n) { return clean(k in pl ? pl[k] : (old || {})[k], n); };
  var from = rideFrom({from: get('from', 10)});
  var e = {who: me, name: person ? person.name : String(s.me), role: pl.role, from: from, addr: from === 'addr' ? get('addr', 140) : '', area: get('area', 40),
           fromNote: get('fromNote', 80), leave: get('leave', 5), back: 'back' in pl ? !!pl.back : !!(old && old.back), phone: get('phone', 30), note: get('note', 200), at: new Date().toISOString()};
  if (from === 'addr' && !e.addr) return {ok: false, error: 'Add the pickup address or cross streets.'};
  if (pl.role === 'own') { e.from = 'deanza'; e.addr = ''; }
  if (pl.role === 'driver') {
    var seats = Math.floor(+('seats' in pl ? pl.seats : (old || {}).seats)) || 0, mine = list.filter(function (x) { return x.role === 'rider' && x.car === me; }).map(function (x) { return x.who; });
    if (seats < 1 || seats > 7) return {ok: false, error: 'Seats for riders go from 1 to 7.'};
    if (seats < mine.length) return {ok: false, error: 'You have ' + mine.length + ' riders. Ask an officer to move someone before cutting seats.'};
    if (from === 'hotel') return {ok: false, error: 'Drivers start from De Anza or an address.'};
    e.seats = seats;
    e.stops = (Array.isArray(pl.stops) ? pl.stops : (old && old.stops) || []).filter(function (w, i, a) { return mine.indexOf(w) > -1 && a.indexOf(w) === i; });
  } else { e.leave = ''; rideDemoFree(list, me); }
  if (pl.role === 'rider') {
    var car = 'car' in pl ? clean(pl.car, 80) : String((old && old.role === 'rider' && old.car) || '');
    if (car === 'auto') { car = rideDemoAuto(list, me, e.area); if (!car) return {ok: false, error: 'No car has an open seat yet. You stay on the waiting list.'}; }
    var no = car ? rideDemoJoin(list, car, me) : '';
    if (no) return {ok: false, error: no};
    e.car = car;
  }
  s.rides = list = list.filter(function (x) { return x.who !== me; }).concat([e]);
  store();
  return {ok: true, rides: rideDemoView(list, me, officer)};
};
DEMO_EXT.rideAssign = function (pl, s, officer, me, store) {
  if (!officer) return {ok: false, error: 'Your account is member. That action needs admin.'};
  var list = rideDemoList(s);
  if (pl.auto) {
    var put = 0;
    list.filter(function (x) { return x.role === 'rider' && !x.car; }).forEach(function (x) { var c = rideDemoAuto(list, x.who, x.area); if (c) { x.car = c; put++; } });
    store();
    return {ok: true, rides: JSON.parse(JSON.stringify(list)), placed: put, left: list.filter(function (x) { return x.role === 'rider' && !x.car; }).length};
  }
  var e = list.filter(function (x) { return x.who === pl.who; })[0];
  if (!e) return {ok: false, error: 'That person has no carpool entry.'};
  if (pl.remove) { s.rides = list = list.filter(function (x) { return x.who !== pl.who; }); rideDemoFree(list, pl.who); }
  else {
    if (e.role !== 'rider') return {ok: false, error: 'Only riders can be put in a car.'};
    var no = pl.car ? rideDemoJoin(list, pl.car, pl.who) : '';
    if (no) return {ok: false, error: no};
    e.car = clean(pl.car, 80);
  }
  store();
  return {ok: true, rides: JSON.parse(JSON.stringify(list))};
};
/* The demo's form is a stand-in: its link and sheet go nowhere real. */
DEMO_EXT.rideFormSetup = function (pl, s, officer, me, store) {
  if (!officer) return {ok: false, error: 'Your account is member. That action needs admin.'};
  s.cfg.rideForm = s.cfg.rideForm || {formId: 'demo', formUrl: 'https://forms.gle/demo-carpool', formEditUrl: 'https://docs.google.com/forms/d/demo/edit',
                                      sheetId: 'demo', sheetUrl: 'https://docs.google.com/spreadsheets/d/demo'};
  store();
  return {ok: true, rideForm: JSON.parse(JSON.stringify(s.cfg.rideForm))};
};

/* The demo keeps each trip's carpools apart, as Code.gs does (rideKey_). */
['rideList', 'rideSave', 'rideAssign'].forEach(function (a) {
  var f = DEMO_EXT[a];
  DEMO_EXT[a] = function (pl, s) {
    var t = String((pl && pl.trip) || 'sfblc'), r;
    if (t === 'sfblc') { r = f.apply(this, arguments); if (r) r.trip = 'sfblc'; return r; }
    s.tripRides = s.tripRides || {};
    var keep = s.rides; s.rides = s.tripRides[t] || [];
    try { r = f.apply(this, arguments); } finally { s.tripRides[t] = s.rides; s.rides = keep; }
    if (r) r.trip = t;
    return r;
  };
});

/* ---------- the Carpooling page ----------
   One tab per trip, the next one first. Officers add a trip (a social, an
   Org outing) with where it goes; SFBLC and SBLC come from their hubs. */
(function () {
  var at = NAV.map(function (n) { return n.id; }).indexOf('calendar');
  NAV.splice(at + 1, 0, {id: 'carpool', label: 'Carpooling', short: 'Carpools', group: 'Chapter'});
})();
VIEWS.carpool = function (sub) {
  var ts = rideTrips(), trip = rideTrip(), t0 = today();
  var h = head('Chapter', 'Carpooling', M.officer ? '<button class="btn sm" data-act="tripNew">' + icon('plus') + 'Trip</button>' : '');
  if (!trip) return h + ridesView();
  var shown = ts.filter(function (t) { return t.end >= t0 || t.id === trip.id; });
  h += '<nav class="subtabs triptabs" aria-label="Trips">' + shown.map(function (t) {
    return '<a href="#carpool/' + esc(t.id) + '"' + (t.id === trip.id ? ' class="on" aria-current="page"' : '') + '>' + esc(t.name) + '<span class="tripwhen">' + esc(fmtDay(t.start)) + '</span></a>';
  }).join('') + '</nav>';
  h += '<p class="tripline">' + icon('calendar') + '<span>' + esc(fmtDay(trip.start)) + (tripMulti(trip) ? ' to ' + esc(fmtDay(trip.end)) : '') + '</span>' +
    (trip.dest ? icon('pin') + '<span>' + esc(trip.dest) + '</span>' + (trip.destQ ? '<a href="' + esc(rideMap(trip.destQ)) + '" target="_blank" rel="noopener">Map</a>' : '') : '') +
    (M.officer && !trip.built ? '<button class="link" data-act="tripEdit" data-id="' + esc(trip.id) + '">' + icon('edit') + 'Edit trip</button>' : '') + '</p>' +
    (trip.note ? '<p class="mb sm">' + esc(trip.note) + '</p>' : '');
  return h + ridesView();
};
function tripForm(t) {
  t = t || {};
  return '<form class="form" data-act="tripSave" data-id="' + esc(t.id || '') + '"><header class="sh"><h3>' + (t.id ? 'Edit trip' : 'Add a trip') + '</h3></header>' +
    '<label class="fld"><span>Name</span><input name="name" maxlength="60" required value="' + esc(t.name || '') + '" placeholder="Org outing: Santa Cruz"></label>' +
    '<div class="row3"><label class="fld"><span>Leaves</span><input name="date" type="date" required value="' + esc(t.date || today()) + '"></label>' +
    '<label class="fld"><span>Back (if overnight)</span><input name="end" type="date" value="' + esc(t.end || '') + '"></label></div>' +
    '<label class="fld"><span>Going to</span><input name="place" maxlength="80" value="' + esc(t.place || '') + '" placeholder="Santa Cruz Beach Boardwalk"></label>' +
    '<label class="fld"><span>Address for Maps (optional)</span><input name="addr" maxlength="140" value="' + esc(t.addr || '') + '"></label>' +
    '<label class="fld"><span>Note for everyone (optional)</span><input name="note" maxlength="160" value="' + esc(t.note || '') + '"></label>' +
    '<div class="sheetacts"><button class="btn">' + (t.id ? 'Save' : 'Add trip') + '</button>' + (t.id ? '<button type="button" class="btn ghost danger" data-act="tripDel" data-id="' + esc(t.id) + '">Delete</button>' : '') + '</div></form>';
}
ACT_EXT.tripNew = function () { openSheet(tripForm()); };
ACT_EXT.tripEdit = function (el, d) { openSheet(tripForm((M.cfg.trips || []).filter(function (t) { return t.id === d.id; })[0])); };
ACT_EXT.tripDel = function (el, d) {
  confirmSheet('Delete this trip?', 'Its carpool sign-ups stay saved but no longer show.', 'Delete', function () {
    saveCfg({trips: (M.cfg.trips || []).filter(function (t) { return t.id !== d.id; })}, 'Trip deleted.');
    location.hash = '#carpool';
  });
};
SUBMIT_EXT.tripSave = function (f) {
  var id = f.getAttribute('data-id'), t = {id: id || 't' + Date.now().toString(36), name: clean(f.name.value, 60).trim(), date: f.date.value, end: f.end.value && f.end.value > f.date.value ? f.end.value : '',
    place: clean(f.place.value, 80).trim(), addr: clean(f.addr.value, 140).trim(), note: clean(f.note.value, 160).trim()};
  if (!t.name || !t.date) return toast('A trip needs a name and a date.', true);
  var list = (M.cfg.trips || []).filter(function (x) { return x.id !== t.id; }).concat([t]);
  closeSheet();
  saveCfg({trips: list}, id ? 'Saved.' : 'Trip added. Share the Carpooling page so people can sign up.').then(function () { location.hash = '#carpool/' + t.id; });
};
/* Members see Carpooling while a trip is coming up (or ended under a week ago); officers always. */
/* nav.js loads after this file, so its navShown is wrapped once the page starts. */
BOOT_EXT.push(function () {
  if (navShown.carpool) return;
  var prev = navShown;
  navShown = function (n) {
    if (n.id === 'carpool') return M.officer || rideTrips().some(function (t) { var d = daysTo(t.end); return d !== null && d >= -7; });
    return prev(n);
  };
  navShown.carpool = true;
  render();
});
/* The SFBLC hub's Carpools tab is now the Carpooling page. */
window.addEventListener('hashchange', function () { if (/^#sfblc\/rides\b/.test(location.hash)) location.replace('#carpool/sfblc'); });
if (/^#sfblc\/rides\b/.test(location.hash)) history.replaceState(null, '', '#carpool/sfblc');
