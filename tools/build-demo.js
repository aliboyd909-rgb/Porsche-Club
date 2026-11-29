// Builds demo/index.html: the whole site in one file, for previewing and sending round.
// It needs no server: sample events are built in, changes are saved in the viewer's
// own browser, and the board signs in with the demo PIN 1234.
//
// Run: node tools/build-demo.js
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

function rep(s, old, neu) {
  if (!s.includes(old)) throw new Error('Not found: ' + old.slice(0, 80));
  return s.replace(old, neu);
}

// The server's own rules (lib/logic.js, lib/events.js), run in the browser.
const modules = `
const __mods = {};
const require = (name) => __mods[name.replace(/^.*\\//, '').replace(/\\.js$/, '')];
${['logic', 'events'].map((m) => `{ const module = { exports: {} }; ${read(`lib/${m}.js`)}\n__mods['${m}'] = module.exports; }`).join('\n')}
`;

const demo = `
// ---------- demo backend (this browser only) ----------
const DEMO_KEY = 'porsche-club-demo-v1';
const DEMO_PIN = '1234';
const { publicEvent, applyFields } = require('events');
const L = require('logic');
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');

function demoSeed() {
  const at = (days, hour, min = 0) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, min, 0, 0); return d.toISOString(); };
  const sun = ((7 - new Date().getDay()) % 7 || 7) + 7; // the Sunday after next
  const people = (list) => list.map(([name, car], i) => ({ id: newId(), name, car, token: newId(), joinedAt: at(-3, 9 + i) }));
  return { events: [
    { id: newId(), title: 'Sunday Breakfast Run', start: at(sun, 8), end: at(sun, 13), meetingPoint: 'Goodwood Motor Circuit, Chichester',
      stops: ['Midhurst', 'Petworth'], destination: 'Brooklands Museum, Weybridge', routeLink: '', capacity: 20, postedBy: 'Sam Turner',
      description: 'Meet from 7:30 for coffee in the paddock car park. Briefing at 7:50, wheels rolling at 8.\\n\\nA relaxed pace through the South Downs on the A286 and A283. We regroup in Midhurst and Petworth, so nobody gets left behind at lights.\\n\\nBreakfast is booked at Brooklands for 10:30. Museum entry is half price for club members.',
      attendees: people([['Ann Price', '911 Carrera S · Guards Red'], ['Ben Hall', 'Cayman GT4'], ['Cal Ross', '356 Speedster'], ['Dee Moss', 'Taycan 4S'], ['Ed Lowe', '911 Targa 4 · Chalk']]) },
    { id: newId(), title: 'Silverstone Track Evening', start: at(19, 17), end: at(19, 21), meetingPoint: '', stops: [], destination: 'Silverstone Circuit, Towcester',
      routeLink: '', capacity: 8, postedBy: 'Sam Turner',
      description: 'Open pit lane on the National circuit. Helmets required, noise limit 102 dB.\\n\\nPlaces are capped by the circuit, so join the waiting list if it is full.',
      attendees: people([['Ann Price', '911 GT3 RS'], ['Ben Hall', 'Cayman GT4'], ['Finn Shaw', '911 GT3 Touring'], ['Gus Kerr', '718 Spyder'], ['Hal Webb', '911 Turbo S'], ['Ivy Ford', 'Cayman GTS 4.0'], ['Jo Lamb', '944 Turbo'], ['Kit Rowe', '911 Carrera T'], ['Lou Park', 'Boxster S'], ['Max Hope', '911 GT3']]) },
    { id: newId(), title: 'Christmas Dinner', start: at(26, 19, 30), end: null, meetingPoint: '', stops: [], destination: 'The Bell, Ticehurst',
      routeLink: '', capacity: 40, postedBy: 'Priya Shah',
      description: 'Three courses, a quiz and the awards for car of the year. Partners welcome.\\n\\nRooms are held at The Bell until the 1st if you want to stay over.',
      attendees: people([['Priya Shah', 'Macan GTS'], ['Sam Turner', '911 Carrera 4S'], ['Dee Moss', 'Taycan 4S']]) },
    { id: newId(), title: 'Autumn Colours Drive', start: at(-21, 9), end: at(-21, 15), meetingPoint: 'Box Hill, Dorking', stops: ['Leith Hill'],
      destination: 'The Hurtwood Inn, Peaslake', routeLink: '', capacity: 0, postedBy: 'Priya Shah', description: 'Lanes through the Surrey Hills, then lunch.',
      attendees: people([['Ann Price', '911 Carrera S'], ['Cal Ross', '356 Speedster'], ['Jo Lamb', '944 Turbo']]) },
  ] };
}

let demoData;
try { demoData = JSON.parse(localStorage.getItem(DEMO_KEY)); } catch {}
if (!demoData || !Array.isArray(demoData.events)) demoData = demoSeed();
const demoSave = () => { try { localStorage.setItem(DEMO_KEY, JSON.stringify(demoData)); } catch {} };
demoSave();

function demoApi(pathname, method, headers, body) {
  const board = String(headers['X-Board-Pin'] || '') === DEMO_PIN;
  const parts = pathname.split('/').filter(Boolean);
  const events = demoData.events;
  if (parts[1] === 'board' && parts[2] === 'check') return board ? [200, { ok: true }] : [401, { error: 'Wrong PIN' }];
  if (parts[1] !== 'events') return [404, { error: 'Not found' }];
  if (parts.length === 2 && method === 'GET') return [200, events.slice().sort((a, b) => new Date(a.start) - new Date(b.start)).map((e) => publicEvent(e))];
  if (parts.length === 2 && method === 'POST') {
    if (!board) return [401, { error: 'Board PIN required' }];
    const e = { id: newId(), attendees: [], createdAt: new Date().toISOString() };
    const err = applyFields(e, body, true);
    if (err) return [400, { error: err }];
    events.push(e); demoSave();
    return [201, publicEvent(e)];
  }
  const e = events.find((x) => x.id === parts[2]);
  if (!e) return [404, { error: 'Event not found' }];
  const action = parts[3];
  if (!action && method === 'GET') return [200, publicEvent(e)];
  if (!action && method === 'PATCH') {
    if (!board) return [401, { error: 'Board PIN required' }];
    const draft = { ...e };
    const err = applyFields(draft, body, false);
    if (err) return [400, { error: err }];
    Object.assign(e, draft); demoSave();
    return [200, publicEvent(e)];
  }
  if (!action && method === 'DELETE') {
    if (!board) return [401, { error: 'Board PIN required' }];
    demoData.events = events.filter((x) => x.id !== e.id); demoSave();
    return [200, { ok: true }];
  }
  if (action === 'rsvp') {
    if (L.isClosed(e)) return [409, { error: 'This event has started. RSVPs are closed.' }];
    const name = L.cleanName(body.name);
    if (!name) return [400, { error: 'Please enter your name' }];
    if (e.attendees.some((a) => a.name.toLowerCase() === name.toLowerCase())) return [409, { error: '"' + name + '" is already going' }];
    const a = { id: newId(), name, car: L.cleanCar(body.car), token: newId(), joinedAt: new Date().toISOString() };
    e.attendees.push(a); demoSave();
    const pos = e.attendees.length;
    return [201, { attendeeId: a.id, token: a.token, status: !e.capacity || pos <= e.capacity ? 'going' : 'waiting', event: publicEvent(e) }];
  }
  if (action === 'cancel') {
    const a = e.attendees.find((x) => x.id === body.attendeeId);
    if (!a) return [404, { error: 'Not on the list' }];
    if (!board && a.token !== body.token) return [403, { error: 'You can only remove yourself' }];
    e.attendees = e.attendees.filter((x) => x.id !== a.id); demoSave();
    return [200, publicEvent(e)];
  }
  return [404, { error: 'Not found' }];
}

window.fetch = async (url, init = {}) => {
  let body = {};
  try { body = init.body ? JSON.parse(init.body) : {}; } catch {}
  const [status, out] = demoApi(String(url), init.method || 'GET', init.headers || {}, body);
  return new Response(JSON.stringify(out), { status, headers: { 'Content-Type': 'application/json' } });
};
`;

const overrides = `
// ---------- demo-only views ----------
// Google's map can't load inside the preview, so draw the route as a simple line.
mapView = function (e) {
  const p = points(e);
  const W = 800, H = 300, n = p.length;
  const xy = p.map((_, i) => [n === 1 ? W / 2 : 90 + (i * (W - 180)) / (n - 1), n === 1 ? H / 2 : (i % 2 ? 95 : 205)]);
  let d = 'M' + xy[0].join(' ');
  for (let i = 1; i < n; i++) { const [x0, y0] = xy[i - 1], [x1, y1] = xy[i], mx = (x0 + x1) / 2; d += ' C' + mx + ' ' + y0 + ' ' + mx + ' ' + y1 + ' ' + x1 + ' ' + y1; }
  const dots = xy.map(([x, y], i) => {
    const last = i === n - 1 && e.destination, first = i === 0 && e.meetingPoint && n > 1;
    return '<circle cx="' + x + '" cy="' + y + '" r="' + (first || last ? 11 : 8) + '" fill="' + (last ? '#d5001c' : first ? '#0e0e12' : '#fff') + '" stroke="' + (last ? '#d5001c' : '#0e0e12') + '" stroke-width="3"/>';
  }).join('');
  const box = h('div', { class: 'map demo-map' });
  box.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid meet" aria-label="Route sketch">'
    + '<path d="' + d + '" fill="none" stroke="#c9cacc" stroke-width="18" stroke-linecap="round"/>'
    + '<path d="' + d + '" fill="none" stroke="#0e0e12" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 0"/>' + dots + '</svg>'
    + '<p>Route sketch for the preview. The live site shows the Google map here.</p>';
  return box;
};
downloadIcs = function () { toast('Calendar files download on the live site.'); };

const bar = h('div', { class: 'demo-bar' },
  h('span', {}, 'Preview with sample events. Changes stay in your browser. Board PIN: ', h('b', {}, DEMO_PIN)),
  h('button', { type: 'button', onclick: () => {
    demoData = demoSeed(); demoSave();
    ['boardPin', 'rsvps', 'me', 'boardName'].forEach((k) => ls.del(k));
    location.hash = '#'; route(); toast('Preview reset');
  } }, 'Reset'));
document.querySelector('header').after(bar);
route();
`;

const css = read('public/styles.css') + `
/* demo only */
.demo-bar { display: flex; flex-wrap: wrap; gap: 4px 16px; justify-content: space-between; align-items: center;
  margin-top: 3px; padding: 10px max(20px, calc((100vw - 880px) / 2)); background: var(--grey-1); font-size: 13px; color: var(--grey-4); }
.demo-bar b { color: var(--black); }
.demo-bar button { background: none; border: 0; padding: 6px 0; font: inherit; font-size: 13px; color: var(--black); text-decoration: underline; cursor: pointer; }
.demo-bar button:hover { color: var(--red); }
.demo-map svg { position: absolute; inset: 0 0 34px; width: 100%; height: calc(100% - 34px); }
.demo-map p { position: absolute; left: 16px; right: 16px; bottom: 10px; margin: 0; font-size: 13px; color: var(--grey-4); }
`;

// The app, with its final route() moved after the demo overrides.
let app = read('public/app.js');
app = rep(app, "window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });\nroute();",
  "window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });");

let html = read('public/index.html');
html = rep(html, '<!--PREVIEW-->\n', '');
html = html.replaceAll('{{CLUB_NAME}}', 'Porsche Club');
html = rep(html, '<title>Porsche Club</title>', '<title>Porsche Club preview</title>');
html = rep(html, '<link rel="stylesheet" href="/styles.css" />', `<style>\n${css}</style>`);
html = rep(html, '<script src="/app.js"></script>', `<script>\n${modules}\n${demo}\n${app}\n${overrides}</script>`);

fs.mkdirSync(path.join(root, 'demo'), { recursive: true });
fs.writeFileSync(path.join(root, 'demo', 'index.html'), html);
console.log('Wrote demo/index.html (' + Math.round(html.length / 1024) + ' KB)');
