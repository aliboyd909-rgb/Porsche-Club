// Porsche club events: members browse drives and RSVP; board members post and edit them.
const $app = document.getElementById('app');
const $nav = document.getElementById('nav');
const CLUB = window.CLUB_NAME || 'Porsche Club';

// ---------- small helpers ----------

function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

// Puts nodes on the page, skipping empty slots (null/false) at any depth.
const show = (...nodes) => $app.replaceChildren(...nodes.flat(Infinity).filter((n) => n != null && n !== false));

// Saved on this device. Falls back to memory where the browser refuses storage.
const memory = {};
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return memory[k] ?? null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { memory[k] = v; } },
  del(k) { try { localStorage.removeItem(k); } catch { delete memory[k]; } },
};

const pin = () => ls.get('boardPin') || '';
const isBoard = () => Boolean(pin());

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(isBoard() ? { 'X-Board-Pin': pin() } : {}) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && isBoard()) { ls.del('boardPin'); }
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 3000);
}

const fmt = (iso, opts) => new Date(iso).toLocaleString('en-GB', opts);
const fmtDate = (iso) => fmt(iso, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtTime = (iso) => fmt(iso, { hour: '2-digit', minute: '2-digit' });

function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// My RSVPs, remembered on this device so I can cancel my own.
const mine = () => JSON.parse(ls.get('rsvps') || '{}');
function remember(eventId, rsvp) {
  const all = mine();
  if (rsvp) all[eventId] = rsvp; else delete all[eventId];
  ls.set('rsvps', JSON.stringify(all));
}

// ---------- maps ----------

const points = (e) => [e.meetingPoint, ...e.stops, e.destination].filter(Boolean);

function mapEmbed(e) {
  const p = points(e);
  if (p.length === 1) return `https://maps.google.com/maps?q=${encodeURIComponent(p[0])}&z=13&output=embed`;
  const [from, ...rest] = p;
  return `https://maps.google.com/maps?saddr=${encodeURIComponent(from)}&daddr=${rest.map(encodeURIComponent).join('+to:')}&output=embed`;
}

// Google Maps directions with every stop filled in: /maps/dir/Start/Stop/Stop/Finish.
// This form keeps the stops in the Google Maps app too, not just in the browser.
// A single place gets directions to it from wherever you are.
function directionsUrl(e) {
  const p = points(e);
  const parts = p.length === 1 ? ['', p[0]] : p;
  return 'https://www.google.com/maps/dir/' + parts.map(encodeURIComponent).join('/');
}

function isGoogleLink(s) {
  try { const host = new URL(s).hostname; return /(^|\.)google\.[a-z.]+$/.test(host) || /(^|\.)goo\.gl$/.test(host); } catch { return false; }
}

const miles = (m) => (m / 1609.344 < 10 ? (m / 1609.344).toFixed(1) : Math.round(m / 1609.344)) + ' mi';
function driveTime(s) {
  const mins = Math.max(1, Math.round(s / 60));
  return mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, '0')}`;
}

// The real route (worked out by the server when the event was saved), on a plain grey map.
// Falls back to Google's map if there's no saved route or the map library didn't load.
function mapView(e) {
  if (!e.route || !window.L) {
    return h('div', { class: 'map' }, h('iframe', { src: mapEmbed(e), loading: 'lazy', referrerpolicy: 'no-referrer-when-downgrade', title: 'Route map' }));
  }
  const box = h('div', { class: 'map', role: 'img', 'aria-label': 'Route map' });
  requestAnimationFrame(() => {
    if (!box.isConnected) return;
    const map = L.map(box, { scrollWheelZoom: false, zoomControl: true, attributionControl: true });
    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      maxZoom: 19, subdomains: 'abcd',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    }).addTo(map);
    const { points: pts, line } = e.route;
    if (line.length) {
      L.polyline(line, { color: '#fff', weight: 9, opacity: 0.9 }).addTo(map);
      L.polyline(line, { color: '#0e0e12', weight: 4 }).addTo(map);
    }
    pts.forEach((pt, i) => {
      const finish = i === pts.length - 1 && e.destination;
      const start = i === 0 && e.meetingPoint && pts.length > 1;
      L.circleMarker([pt.lat, pt.lon], {
        radius: start || finish ? 8 : 6, weight: 3, opacity: 1, fillOpacity: 1,
        color: finish ? '#d5001c' : '#0e0e12', fillColor: finish ? '#d5001c' : start ? '#0e0e12' : '#fff',
      }).bindTooltip(pt.name).addTo(map);
    });
    if (line.length) map.fitBounds(L.latLngBounds(line), { padding: [28, 28] });
    else map.setView([pts[0].lat, pts[0].lon], 13);
  });
  return box;
}

// ---------- sharing & calendar ----------

const eventUrl = (e) => `${location.origin}/e/${e.id}`;

function shareText(e) {
  const route = points(e).join(' → ');
  return `${e.title}\n${fmtDate(e.start)}, ${fmtTime(e.start)}\n${route}\n\nRSVP: ${eventUrl(e)}`;
}

function downloadIcs(e) {
  const stamp = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const esc = (s) => String(s).replace(/[\\,;]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
  const end = e.end || new Date(new Date(e.start).getTime() + 3 * 3600e3).toISOString();
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${esc(CLUB)}//Events//EN`, 'BEGIN:VEVENT',
    `UID:${e.id}@${location.host}`, `DTSTAMP:${stamp(new Date().toISOString())}`,
    `DTSTART:${stamp(e.start)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(e.title)}`, `LOCATION:${esc(e.meetingPoint || e.destination)}`,
    `DESCRIPTION:${esc(`${points(e).join(' → ')}\n\n${e.description}\n\n${eventUrl(e)}`)}`,
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  const a = h('a', { href: URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })), download: `${e.title}.ics` });
  a.click();
}

// ---------- views ----------

function dateBlock(iso) {
  return h('div', { class: 'date' }, h('b', {}, fmt(iso, { day: 'numeric' })), h('span', {}, fmt(iso, { month: 'short' })));
}

function eventRow(e, base) {
  const where = [e.meetingPoint, e.destination].filter(Boolean).join(' → ');
  const count = e.capacity ? [h('b', {}, e.going.length), ` / ${e.capacity}`] : [h('b', {}, e.going.length), ' going'];
  return h('a', { class: 'row', href: `${base}${e.id}` },
    dateBlock(e.start),
    h('div', {},
      h('p', { class: 'row-title' }, e.title),
      h('p', { class: 'row-meta' }, `${fmt(e.start, { weekday: 'short' })} ${fmtTime(e.start)}${where ? ' · ' + where : ''}`)),
    h('div', { class: 'count' }, ...count));
}

function eventList(events, base) {
  const upcoming = events.filter((e) => !e.past);
  const past = events.filter((e) => e.past).reverse();
  return [
    h('h2', {}, 'Upcoming'),
    upcoming.length ? h('div', { class: 'list' }, upcoming.map((e) => eventRow(e, base)))
      : h('p', { class: 'empty' }, 'No events planned yet. Check back soon.'),
    past.length ? [h('h2', {}, 'Past'), h('div', { class: 'list past' }, past.slice(0, 12).map((e) => eventRow(e, base)))] : null,
  ];
}

async function renderHome() {
  const events = await api('/events');
  show(eventList(events, '#event-'));
}

async function renderEvent(id) {
  const e = await api(`/events/${id}`);
  document.title = `${e.title} · ${CLUB}`;
  const my = mine()[e.id];
  const meOnList = my && [...e.going, ...e.waitingList].some((a) => a.id === my.attendeeId);
  if (my && !meOnList) remember(e.id, null);

  const facts = h('div', { class: 'facts' },
    h('div', {}, h('span', {}, 'Date'), fmtDate(e.start)),
    h('div', {}, h('span', {}, 'Time'), fmtTime(e.start) + (e.end ? ` – ${fmtTime(e.end)}` : '')),
    e.capacity ? h('div', {}, h('span', {}, 'Places'), `${Math.max(e.capacity - e.going.length, 0)} of ${e.capacity} left`) : null,
    e.route && e.route.distance ? h('div', {}, h('span', {}, 'Distance'), miles(e.route.distance)) : null,
    e.route && e.route.duration ? h('div', {}, h('span', {}, 'Drive time'), driveTime(e.route.duration)) : null,
    e.postedBy ? h('div', {}, h('span', {}, 'Organised by'), e.postedBy) : null);

  const p = points(e);
  const labels = p.map((_, i) => (i === 0 && e.meetingPoint ? 'Meet' : i === p.length - 1 && e.destination ? 'Finish' : 'Stop'));
  const routeSection = [
    h('h2', {}, 'Route'),
    mapView(e),
    h('ol', { class: 'route' }, p.map((pt, i) => h('li', {}, h('span', {}, labels[i]), pt))),
    h('div', { class: 'actions' },
      // A pasted Google link opens the exact route the board planned; otherwise build one from the places.
      h('a', { class: 'btn', href: isGoogleLink(e.routeLink) ? e.routeLink : directionsUrl(e), target: '_blank', rel: 'noopener' }, 'Open in Google Maps'),
      e.routeLink && !isGoogleLink(e.routeLink) ? h('a', { class: 'btn ghost', href: e.routeLink, target: '_blank', rel: 'noopener' }, 'Full route') : null),
  ];

  const list = (people) => h('ul', { class: 'people' }, people.map((a) =>
    h('li', {},
      h('div', {}, a.name, my && a.id === my.attendeeId ? h('span', { class: 'you' }, 'You') : null),
      h('span', { class: 'car' }, a.car))));

  let rsvp;
  if (meOnList) {
    rsvp = h('div', { class: 'actions' },
      h('p', { class: 'muted', style: 'margin:0;align-self:center;flex:1' },
        e.waitingList.some((a) => a.id === my.attendeeId) ? "You're on the waiting list." : "You're going."),
      e.closed ? null : h('button', { class: 'btn ghost', onclick: async () => {
        try { await api(`/events/${e.id}/cancel`, { method: 'POST', body: my }); remember(e.id, null); toast('RSVP cancelled'); route(); }
        catch (err) { toast(err.message); }
      } }, "Can't make it"));
  } else if (e.closed) {
    rsvp = h('p', { class: 'closed-note' },
      e.past ? 'This event has finished, so RSVPs are closed.' : 'This event has started, so RSVPs are closed.',
      isBoard() ? ` Started ${fmtDate(e.start)}, ${fmtTime(e.start)}. If that's wrong, tap Edit below and change the start time.` : '');
  } else {
    const full = e.capacity && e.going.length >= e.capacity;
    rsvp = h('div', { class: 'panel' }, h('form', { onsubmit: async (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const body = { name: f.get('name'), car: f.get('car') };
      try {
        const res = await api(`/events/${e.id}/rsvp`, { method: 'POST', body });
        remember(e.id, { attendeeId: res.attendeeId, token: res.token });
        ls.set('me', JSON.stringify(body));
        toast(res.status === 'going' ? "You're going" : "You're on the waiting list");
        route();
      } catch (err) { toast(err.message); }
    } },
      h('div', { class: 'inline' },
        h('label', {}, 'Name', h('input', { name: 'name', required: true, maxlength: 40, autocomplete: 'name' })),
        h('label', {}, 'Car', h('input', { name: 'car', maxlength: 60, placeholder: 'e.g. 911 Carrera S, Guards Red' })),
        h('button', { class: 'btn red', type: 'submit' }, full ? 'Join waiting list' : "I'm going"))));
    const me = JSON.parse(ls.get('me') || '{}');
    rsvp.querySelector('[name=name]').value = me.name || '';
    rsvp.querySelector('[name=car]').value = me.car || '';
  }

  show(
    h('p', { class: 'eyebrow' }, e.past ? 'Past event' : e.closed ? 'Under way' : fmt(e.start, { weekday: 'long' })),
    h('h1', {}, e.title),
    facts,
    e.description ? h('p', { class: 'description' }, e.description) : null,
    ...routeSection,
    h('h2', {}, `Going · ${e.going.length}${e.capacity ? ' / ' + e.capacity : ''}`),
    rsvp,
    e.going.length ? list(e.going) : h('p', { class: 'muted' }, 'Nobody yet. Be the first.'),
    e.waitingList.length ? [h('h2', {}, `Waiting list · ${e.waitingList.length}`), list(e.waitingList)] : null,
    h('div', { class: 'actions', style: 'margin-top:40px' },
      h('a', { class: 'btn ghost', href: 'https://wa.me/?text=' + encodeURIComponent(shareText(e)), target: '_blank', rel: 'noopener' }, 'Share on WhatsApp'),
      h('button', { class: 'btn ghost', onclick: () => downloadIcs(e) }, 'Add to calendar'),
      isBoard() ? h('a', { class: 'btn ghost', href: `#edit-${e.id}` }, 'Edit') : null),
  );
}

// ---------- board ----------

function renderLogin() {
  show(
    h('p', { class: 'eyebrow' }, 'Board'),
    h('h1', {}, 'Sign in'),
    h('p', { class: 'muted' }, 'Board members can post and edit events.'),
    h('form', { style: 'max-width:360px;margin-top:24px', onsubmit: async (ev) => {
      ev.preventDefault();
      const value = new FormData(ev.target).get('pin');
      const res = await fetch('/api/board/check', { method: 'POST', headers: { 'X-Board-Pin': value } });
      if (!res.ok) return toast('Wrong PIN');
      ls.set('boardPin', value);
      route();
    } },
      h('label', {}, 'Board PIN', h('input', { name: 'pin', type: 'password', required: true, autocomplete: 'current-password' })),
      h('button', { class: 'btn', type: 'submit' }, 'Sign in')));
}

async function renderBoard() {
  const events = await api('/events');
  show(
    h('p', { class: 'eyebrow' }, 'Board'),
    h('h1', {}, 'Events'),
    h('div', { class: 'actions' }, h('a', { class: 'btn red', href: '#new-event' }, 'New event')),
    eventList(events, '#event-'));
}

function renderForm(e) {
  const creating = !e;
  e = e || { title: '', start: '', end: '', meetingPoint: '', destination: '', stops: [], routeLink: '', description: '', capacity: 0, postedBy: ls.get('boardName') || '' };
  const field = (label, input, hint) => h('label', {}, label, hint ? h('small', {}, hint) : null, input);
  const input = (name, attrs = {}) => {
    const el = h('input', { name, ...attrs });
    el.value = attrs.type === 'datetime-local' ? toLocalInput(e[name]) : e[name] ?? '';
    return el;
  };
  const stops = h('textarea', { name: 'stops', rows: 3, style: 'min-height:84px' });
  stops.value = e.stops.join('\n');
  const desc = h('textarea', { name: 'description', rows: 8 });
  desc.value = e.description;

  // Paste a Google Maps link: the meeting point, stops and destination fill in from it.
  const link = input('routeLink', { inputmode: 'url', autocomplete: 'off', placeholder: 'https://maps.app.goo.gl/…' });
  const linkStatus = h('p', { class: 'link-status', 'aria-live': 'polite' });
  let lastLink = link.value.trim();
  let timer;
  const readLink = async () => {
    const value = link.value.trim();
    if (value === lastLink) return;
    lastLink = value;
    linkStatus.className = 'link-status';
    if (!value) { linkStatus.textContent = ''; return; }
    const url = (value.match(/https?:\/\/\S+/) || [])[0];
    if (!url) { linkStatus.textContent = 'Paste the whole link, starting https://'; return; }
    if (url !== value) { link.value = url; lastLink = url; } // Share sometimes adds text before the link
    linkStatus.textContent = 'Reading the link…';
    try {
      const r = await api('/route-link', { method: 'POST', body: { url } });
      if (link.value.trim() !== url) return; // changed while we were reading
      if (r.error) { linkStatus.textContent = r.error; linkStatus.classList.add('warn'); return; }
      const form = link.form;
      form.meetingPoint.value = r.meetingPoint;
      form.destination.value = r.destination;
      form.stops.value = r.stops.join('\n');
      for (const el of [form.meetingPoint, form.destination, form.stops]) {
        el.classList.remove('filled'); void el.offsetWidth; el.classList.add('filled');
      }
      const n = r.places.length;
      linkStatus.textContent = `Filled in ${n} place${n === 1 ? '' : 's'} from the link: ${r.places.map((p) => p.split(',')[0]).join(' → ')}.`
        + (r.dropped ? ` ${r.dropped} extra stop${r.dropped === 1 ? ' was' : 's were'} left out (8 at most).` : '');
      linkStatus.classList.add('ok');
    } catch (err) {
      linkStatus.textContent = err.message; linkStatus.classList.add('warn');
    }
  };
  link.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(readLink, 250); });
  link.addEventListener('change', readLink);

  show(
    h('p', { class: 'eyebrow' }, 'Board'),
    h('h1', {}, creating ? 'New event' : 'Edit event'),
    h('form', { style: 'margin-top:28px', onsubmit: async (ev) => {
      ev.preventDefault();
      const f = Object.fromEntries(new FormData(ev.target));
      const body = {
        ...f,
        start: f.start ? new Date(f.start).toISOString() : '',
        end: f.end ? new Date(f.end).toISOString() : '',
        stops: f.stops.split('\n'),
      };
      const btn = ev.target.querySelector('button[type=submit]');
      const label = btn.textContent;
      btn.disabled = true;
      btn.textContent = 'Finding route…';
      try {
        const saved = await api(creating ? '/events' : `/events/${e.id}`, { method: creating ? 'POST' : 'PATCH', body });
        ls.set('boardName', f.postedBy || '');
        toast(saved.routeWarning || (creating ? 'Event posted' : 'Saved'));
        location.hash = `#event-${saved.id}`;
      } catch (err) { toast(err.message); btn.disabled = false; btn.textContent = label; }
    } },
      field('Title', input('title', { required: true, maxlength: 80, placeholder: 'e.g. Sunday Breakfast Run' })),
      h('div', { class: 'grid2' },
        field('Start', input('start', { type: 'datetime-local', required: true, min: creating ? toLocalInput(new Date().toISOString()) : null })),
        field('Finish · optional', input('end', { type: 'datetime-local' }))),
      h('div', { class: 'route-box' },
        field('Google Maps link', link, 'Plan the drive in Google Maps, tap Share and paste the link here. The places below fill themselves in.'),
        linkStatus),
      h('div', { class: 'grid2' },
        field('Meeting point', input('meetingPoint', { maxlength: 120, placeholder: 'Place name, address or postcode' })),
        field('Destination', input('destination', { maxlength: 120, placeholder: 'Where the drive ends' }))),
      field('Stops along the way', stops, 'One per line, in order. Up to 8.'),
      field('Description', desc, 'Plan for the day, pace, food stops, dress code...'),
      h('div', { class: 'grid2' },
        field('Places', input('capacity', { type: 'number', min: 0, max: 500 }), '0 = no limit'),
        field('Organised by', input('postedBy', { maxlength: 40 }), 'Your name')),
      h('div', { class: 'actions' },
        h('button', { class: 'btn red', type: 'submit' }, creating ? 'Post event' : 'Save'),
        h('a', { class: 'btn ghost', href: creating ? '#board' : `#event-${e.id}` }, 'Cancel'),
        creating ? null : h('button', { class: 'btn link', type: 'button', style: 'margin-left:auto', onclick: async (ev) => {
          const b = ev.currentTarget;
          if (!b.dataset.armed) { b.dataset.armed = '1'; b.textContent = 'Tap again to delete'; b.style.color = 'var(--red)'; return; }
          try { await api(`/events/${e.id}`, { method: 'DELETE' }); toast('Deleted'); location.hash = '#board'; }
          catch (err) { toast(err.message); }
        } }, 'Delete event'))));
}

function signOut() {
  ls.del('boardPin');
  toast('Signed out');
  location.hash = '#';
  route();
}

// ---------- router ----------

async function route() {
  // Shared links arrive as /e/<id>; show them through the normal router.
  const share = location.pathname.match(/^\/e\/(\w+)$/);
  if (share) { history.replaceState(null, '', `/#event-${share[1]}`); }
  const hash = location.hash || '#';
  const board = /^#(board|new-event|edit-)/.test(hash);
  document.title = CLUB;
  $nav.replaceChildren(isBoard()
    ? h('div', { style: 'display:flex;gap:20px' }, h('a', { href: '#board' }, 'Board'), h('button', { onclick: signOut }, 'Sign out'))
    : h('a', { href: '#board' }, 'Board'));
  try {
    let m;
    if ((m = hash.match(/^#event-(\w+)/))) await renderEvent(m[1]);
    else if (board && !isBoard()) renderLogin();
    else if (hash === '#new-event') renderForm(null);
    else if ((m = hash.match(/^#edit-(\w+)/))) renderForm(await api(`/events/${m[1]}`));
    else if (board) await renderBoard();
    else await renderHome();
  } catch (err) {
    show(h('p', { class: 'empty' }, err.message), h('a', { class: 'btn ghost', href: '#' }, 'All events'));
  }
}

window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });
route();
