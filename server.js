const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createStore } = require('./lib/store');
const logic = require('./lib/logic');

const PORT = Number(process.env.PORT) || 3000;
const BOARD_PIN = process.env.BOARD_PIN || 'changeme';
const CLUB_NAME = process.env.CLUB_NAME || 'Porsche Club';
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data', 'db.json');
const TZ = process.env.TZ || 'Europe/London';

if (!process.env.BOARD_PIN) {
  console.warn('WARNING: BOARD_PIN not set, using default "changeme". Set BOARD_PIN before sharing the site.');
}

const store = createStore({ databaseUrl: process.env.DATABASE_URL, file: DATA_FILE });
const ready = store.load();
const id = () => crypto.randomBytes(8).toString('hex');

// ---------- helpers ----------

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 30_000) reject(new Error('Body too large'));
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
  });
}

function isBoard(req) {
  const pin = String(req.headers['x-board-pin'] || '');
  const a = Buffer.from(pin);
  const b = Buffer.from(BOARD_PIN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// What the browser sees: never includes RSVP tokens.
function publicEvent(e, now = new Date()) {
  const strip = (a) => ({ id: a.id, name: a.name, car: a.car || '', joinedAt: a.joinedAt });
  return {
    id: e.id,
    title: e.title,
    start: e.start,
    end: e.end || null,
    meetingPoint: e.meetingPoint,
    destination: e.destination,
    stops: e.stops || [],
    routeLink: e.routeLink || '',
    description: e.description,
    capacity: e.capacity,
    postedBy: e.postedBy || '',
    past: logic.isPast(e, now),
    closed: logic.isClosed(e, now),
    going: logic.going(e).map(strip),
    waitingList: logic.waitingList(e).map(strip),
  };
}

function sortedEvents() {
  return store.events.slice().sort((a, b) => new Date(a.start) - new Date(b.start));
}

// Applies the editable fields from a request body. Returns an error message, or null.
function applyFields(e, body, creating) {
  const has = (k) => creating || body[k] !== undefined;
  if (has('title')) {
    const title = String(body.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!title) return 'Give the event a title';
    e.title = title;
  }
  if (has('start')) {
    const start = new Date(body.start);
    if (isNaN(start)) return 'Valid start date and time required';
    e.start = start.toISOString();
  }
  if (has('end')) {
    if (!body.end) e.end = null;
    else {
      const end = new Date(body.end);
      if (isNaN(end)) return 'Invalid finish time';
      e.end = end.toISOString();
    }
  }
  if (e.end && new Date(e.end) < new Date(e.start)) return 'Finish must be after the start';
  if (has('meetingPoint')) e.meetingPoint = String(body.meetingPoint ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (has('destination')) e.destination = String(body.destination ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (has('stops')) e.stops = logic.cleanStops(body.stops);
  if (has('routeLink')) {
    const link = logic.cleanLink(body.routeLink);
    if (link === null) return 'Route link must start with https://';
    e.routeLink = link;
  }
  if (has('description')) e.description = logic.cleanDescription(body.description);
  if (has('capacity')) e.capacity = logic.cleanCapacity(body.capacity);
  if (has('postedBy')) e.postedBy = logic.cleanName(body.postedBy);
  if (!e.meetingPoint && !e.destination) return 'Add a meeting point or a destination';
  return null;
}

// ---------- static files ----------

const STATIC = {
  '/app.js': ['app.js', 'application/javascript; charset=utf-8'],
  '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
};

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Preview card details for WhatsApp (and other apps) when an event link is shared.
function previewTags(event) {
  let title = CLUB_NAME;
  let desc = 'Club drives and events.';
  if (event) {
    const when = new Date(event.start).toLocaleString('en-GB', {
      weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: TZ,
    });
    title = `${event.title} · ${when}`;
    const where = [event.meetingPoint, event.destination].filter(Boolean).join(' → ');
    desc = where + (event.description ? ` · ${event.description.split('\n')[0]}` : '');
  }
  return [
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${escapeHtml(CLUB_NAME)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(desc.slice(0, 200))}" />`,
    `<meta name="description" content="${escapeHtml(desc.slice(0, 200))}" />`,
  ].join('\n  ');
}

function serveStatic(req, res) {
  const pathname = req.url.split('?')[0];
  // Main page, and shareable event links like /e/<id>
  const share = pathname.match(/^\/e\/([a-f0-9]+)$/);
  if (pathname === '/' || pathname === '/index.html' || share) {
    const event = share && store.findEvent(share[1]);
    const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8')
      .replace('<!--PREVIEW-->', previewTags(event))
      .replaceAll('{{CLUB_NAME}}', escapeHtml(CLUB_NAME));
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(html);
    return true;
  }
  const entry = STATIC[pathname];
  if (!entry) return false;
  const [file, type] = entry;
  res.writeHead(200, { 'Content-Type': type });
  fs.createReadStream(path.join(__dirname, 'public', file)).pipe(res);
  return true;
}

// ---------- API ----------

async function handleApi(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const parts = url.pathname.split('/').filter(Boolean); // ['api', ...]
  const method = req.method;
  const body = method === 'GET' || method === 'DELETE' ? {} : await readBody(req);

  // POST /api/board/check
  if (parts[1] === 'board' && parts[2] === 'check' && method === 'POST') {
    return isBoard(req) ? send(res, 200, { ok: true }) : send(res, 401, { error: 'Wrong PIN' });
  }

  if (parts[1] !== 'events') return send(res, 404, { error: 'Not found' });

  // GET /api/events
  if (parts.length === 2 && method === 'GET') {
    return send(res, 200, sortedEvents().map((e) => publicEvent(e)));
  }

  // POST /api/events (board) - create an event
  if (parts.length === 2 && method === 'POST') {
    if (!isBoard(req)) return send(res, 401, { error: 'Board PIN required' });
    const event = { id: id(), attendees: [], createdAt: new Date().toISOString() };
    const err = applyFields(event, body, true);
    if (err) return send(res, 400, { error: err });
    store.events.push(event);
    await store.save();
    return send(res, 201, publicEvent(event));
  }

  const event = store.findEvent(parts[2]);
  if (!event) return send(res, 404, { error: 'Event not found' });
  const action = parts[3];

  // GET /api/events/:id
  if (!action && method === 'GET') return send(res, 200, publicEvent(event));

  // PATCH /api/events/:id (board) - edit details
  if (!action && method === 'PATCH') {
    if (!isBoard(req)) return send(res, 401, { error: 'Board PIN required' });
    const draft = { ...event };
    const err = applyFields(draft, body, false);
    if (err) return send(res, 400, { error: err });
    Object.assign(event, draft);
    await store.save();
    return send(res, 200, publicEvent(event));
  }

  // DELETE /api/events/:id (board)
  if (!action && method === 'DELETE') {
    if (!isBoard(req)) return send(res, 401, { error: 'Board PIN required' });
    store.data.events = store.events.filter((e) => e.id !== event.id);
    await store.save();
    return send(res, 200, { ok: true });
  }

  // POST /api/events/:id/rsvp - I'm going
  if (action === 'rsvp' && method === 'POST') {
    if (logic.isClosed(event)) return send(res, 409, { error: 'This event has started. RSVPs are closed.' });
    const name = logic.cleanName(body.name);
    if (!name) return send(res, 400, { error: 'Please enter your name' });
    if (event.attendees.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
      return send(res, 409, { error: `"${name}" is already going` });
    }
    const attendee = { id: id(), name, car: logic.cleanCar(body.car), token: crypto.randomBytes(16).toString('hex'), joinedAt: new Date().toISOString() };
    event.attendees.push(attendee);
    await store.save();
    const position = event.attendees.length;
    return send(res, 201, {
      attendeeId: attendee.id,
      token: attendee.token,
      status: !event.capacity || position <= event.capacity ? 'going' : 'waiting',
      event: publicEvent(event),
    });
  }

  // POST /api/events/:id/cancel - can't make it (needs the token from the RSVP, or the board)
  if (action === 'cancel' && method === 'POST') {
    const attendee = event.attendees.find((a) => a.id === body.attendeeId);
    if (!attendee) return send(res, 404, { error: 'Not on the list' });
    const board = isBoard(req);
    if (!board && attendee.token !== body.token) return send(res, 403, { error: 'You can only remove yourself' });
    if (!board && logic.isClosed(event)) return send(res, 409, { error: 'This event has started.' });
    event.attendees = event.attendees.filter((a) => a.id !== attendee.id);
    await store.save();
    return send(res, 200, publicEvent(event));
  }

  return send(res, 404, { error: 'Not found' });
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.url.startsWith('/api/')) return await handleApi(req, res);
    if (req.method === 'GET' && serveStatic(req, res)) return;
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  } catch (err) {
    send(res, 400, { error: err.message || 'Bad request' });
  }
});

if (require.main === module) {
  ready
    .then(() => {
      console.log(`Storage: ${process.env.DATABASE_URL ? 'Postgres database' : DATA_FILE}`);
      server.listen(PORT, () => console.log(`${CLUB_NAME} running on http://localhost:${PORT}`));
    })
    .catch((err) => {
      console.error('Could not load saved data:', err.message);
      process.exit(1);
    });
}

module.exports = { server, store, ready };
