// Builds demo/index.html: the whole site in one file, for previewing and sending round.
// It needs no server: sample events are built in, changes are saved in the viewer's
// own browser, and the board signs in with the demo PIN 1234.
//
// Run: node tools/build-demo.js
// The sample events' real routes are looked up once and kept in tools/demo-routes.json,
// so later builds need no connection. Delete that file to look them up again.
const fs = require('fs');
const path = require('path');
const { planRoute } = require('../lib/route');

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
${['logic', 'events', 'gmaps'].map((m) => `{ const module = { exports: {} }; ${read(`lib/${m}.js`)}\n__mods['${m}'] = module.exports; }`).join('\n')}
`;

const demo = `
// ---------- demo backend (this browser only) ----------
const DEMO_KEY = 'porsche-club-demo-v2';
const DEMO_ROUTES = __DEMO_ROUTES__;
const DEMO_PIN = '1234';
const { publicEvent, applyFields } = require('events');
const L = require('logic');
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');

function demoSeed() {
  const at = (days, hour, min = 0) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, min, 0, 0); return d.toISOString(); };
  const sun = ((7 - new Date().getDay()) % 7 || 7) + 7; // the Sunday after next
  const people = (list) => list.map(([name, car], i) => ({ id: newId(), name, car, token: newId(), joinedAt: at(-3, 9 + i) }));
  const withRoutes = (list) => list.map((e) => ({ ...e, route: DEMO_ROUTES[e.title] || null }));
  return { events: withRoutes([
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
  ]) };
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
  if (parts[1] === 'route-link') {
    if (!board) return [401, { error: 'Board PIN required' }];
    const G = require('gmaps');
    const r = G.parseMapsLink(body.url);
    if (r.short) return [200, { error: 'Short Share links are read on the live site. In the preview, open the link and paste the long one from the address bar.' }];
    if (r.error) return [200, { error: r.error }];
    return [200, { places: r.places, ...G.toFields(r.places), link: body.url }];
  }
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
// Map tiles can't load inside the preview, so draw the real route (saved with the event) on its own.
// Events posted in the preview have no saved route, so they get a simple sketch.
mapView = function (e) {
  const box = h('div', { class: 'map demo-map' });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const note = h('p', {}, e.route ? 'Real route. The live site shows it on a full map.' : 'Route sketch. The live site works out the real route when an event is saved.');
  box.append(svg, note);
  const pts = e.route ? e.route.points : points(e).map((name) => ({ name }));
  const proj = ([lat, lon]) => [lon, -Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180 / Math.PI];
  const draw = () => {
    const W = svg.clientWidth, H = svg.clientHeight;
    if (!W || !H) return;
    let xy, line = [];
    if (e.route && (e.route.line.length || pts.length === 1)) {
      const raw = e.route.line.length ? e.route.line.map(proj) : [proj([pts[0].lat, pts[0].lon])];
      const xs = raw.map((q) => q[0]), ys = raw.map((q) => q[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const pad = 48, k = Math.min((W - 2 * pad) / (x1 - x0 || 1), (H - 2 * pad) / (y1 - y0 || 1));
      const f = ([x, y]) => [W / 2 + (x - (x0 + x1) / 2) * k, H / 2 + (y - (y0 + y1) / 2) * k];
      line = raw.map(f);
      xy = pts.map((pt) => f(proj([pt.lat, pt.lon])));
    } else {
      const n = pts.length;
      xy = pts.map((_, i) => [n === 1 ? W / 2 : W * 0.08 + (i * W * 0.84) / (n - 1), n === 1 ? H / 2 : H * (i % 2 ? 0.3 : 0.7)]);
      line = xy;
    }
    const d = line.length > 1 ? 'M' + line.map((q) => q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('L') : '';
    const n = pts.length;
    const esc = (t) => String(t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
    const dots = xy.map(([x, y], i) => {
      const last = i === n - 1 && e.destination, first = i === 0 && e.meetingPoint && n > 1;
      const label = esc(pts[i].name.split(',')[0]);
      // Label on the side away from the nearest other point, so neighbours don't collide.
      let near = null, best = Infinity;
      xy.forEach(([ox, oy], j) => { const dd = (ox - x) ** 2 + (oy - y) ** 2; if (j !== i && dd < best) { best = dd; near = ox; } });
      let right = near === null || best > 140 ** 2 ? x < W * 0.62 : near <= x;
      // Keep labels inside the map: flip to the other side if they'd run off the edge.
      const w = label.length * 7.4 + 13;
      if (right && x + w > W - 6) right = false;
      else if (!right && x - w < 6) right = true;
      return '<circle cx="' + x + '" cy="' + y + '" r="' + (first || last ? 7 : 5.5) + '" fill="' + (last ? '#d5001c' : first ? '#0e0e12' : '#fff') + '" stroke="' + (last ? '#d5001c' : '#0e0e12') + '" stroke-width="2.5"/>'
        + (W > 420 || first || last ? '<text x="' + (x + (right ? 13 : -13)) + '" y="' + (y + 4.5) + '" text-anchor="' + (right ? 'start' : 'end') + '">' + label + '</text>' : '');
    }).join('');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.innerHTML = (d ? '<path d="' + d + '" fill="none" stroke="#fff" stroke-width="9" stroke-linejoin="round" stroke-linecap="round"/><path d="' + d + '" fill="none" stroke="#0e0e12" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>' : '') + dots;
  };
  const ro = new ResizeObserver(draw);
  ro.observe(svg);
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
.demo-map text { font: 600 13px var(--font); fill: var(--black); paint-order: stroke; stroke: var(--grey-1); stroke-width: 4px; stroke-linejoin: round; }
.demo-map p { position: absolute; left: 16px; right: 16px; bottom: 10px; margin: 0; font-size: 13px; color: var(--grey-4); }
`;

// The app, with its final route() moved after the demo overrides.
let app = read('public/app.js');
app = rep(app, "window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });\nroute();",
  "window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });");

let html = read('public/index.html').replace(/  <(link|script)[^>]*leaflet[^>]*>(<\/script>)?\n/g, '');
if (html.includes('leaflet')) throw new Error('Leaflet tags not removed');
html = rep(html, '<!--PREVIEW-->\n', '');
html = html.replaceAll('{{CLUB_NAME}}', 'Porsche Club');
html = rep(html, '<title>Porsche Club</title>', '<title>Porsche Club preview</title>');
html = rep(html, '<link rel="stylesheet" href="/styles.css" />', `<style>\n${css}</style>`);
html = rep(html, '<script src="/app.js"></script>', `<script>\n${modules}\n${demo}\n${app}\n${overrides}</script>`);

// Real routes for the sample events (looked up once, then kept).
const DEMO_TRIPS = {
  'Sunday Breakfast Run': ['Goodwood Motor Circuit, Chichester', 'Midhurst', 'Petworth', 'Brooklands Museum, Weybridge'],
  'Silverstone Track Evening': ['Silverstone Circuit, Towcester'],
  'Christmas Dinner': ['The Bell, Ticehurst'],
  'Autumn Colours Drive': ['Box Hill, Dorking', 'Leith Hill', 'The Hurtwood Inn, Peaslake'],
};

async function demoRoutes() {
  const file = path.join(__dirname, 'demo-routes.json');
  const saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
  for (const [title, places] of Object.entries(DEMO_TRIPS)) {
    if (saved[title] && JSON.stringify(saved[title].points.map((p) => p.name)) === JSON.stringify(places)) continue;
    const { route, warning } = await planRoute(places);
    if (!route) throw new Error(`No route for "${title}": ${warning}`);
    if (warning) console.warn(`${title}: ${warning}`);
    saved[title] = route;
  }
  fs.writeFileSync(file, JSON.stringify(saved, null, 1) + '\n');
  return saved;
}

(async () => {
html = html.replace('__DEMO_ROUTES__', JSON.stringify(await demoRoutes()));
fs.mkdirSync(path.join(root, 'demo'), { recursive: true });
fs.writeFileSync(path.join(root, 'demo', 'index.html'), html);
console.log('Wrote demo/index.html (' + Math.round(html.length / 1024) + ' KB)');
})().catch((err) => { console.error(err.message); process.exit(1); });
