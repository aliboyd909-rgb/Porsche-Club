// Pure helpers for events: cleaning input, who's going, and building map links.

const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function cleanName(s) {
  return clean(s, 40);
}

function cleanCar(s) {
  return clean(s, 60);
}

// Description keeps line breaks (paragraphs), but trims each line.
function cleanDescription(s) {
  return String(s ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 4000);
}

// Stops along the route: an array or one per line. Up to 8.
function cleanStops(v) {
  const list = Array.isArray(v) ? v : String(v ?? '').split('\n');
  return list.map((s) => clean(s, 120)).filter(Boolean).slice(0, 8);
}

// Optional link to a route made elsewhere (Google Maps, Calimoto, Kurviger...). Must be https. '' clears it.
function cleanLink(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && u.toString().length <= 2000 ? u.toString() : null;
  } catch {
    return null;
  }
}

// 0 means no limit.
function cleanCapacity(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), 500) : 0;
}

const isPast = (event, now = new Date()) => new Date(event.end || event.start) < now;
// RSVPs close when the event starts.
const isClosed = (event, now = new Date()) => new Date(event.start) <= now;

function going(event) {
  return event.capacity ? event.attendees.slice(0, event.capacity) : event.attendees.slice();
}

function waitingList(event) {
  return event.capacity ? event.attendees.slice(event.capacity) : [];
}

// Every place on the route, in order: meeting point, stops, destination.
function routePoints(event) {
  return [event.meetingPoint, ...(event.stops || []), event.destination].filter(Boolean);
}

module.exports = {
  cleanName, cleanCar, cleanDescription, cleanStops, cleanLink, cleanCapacity,
  isPast, isClosed, going, waitingList, routePoints,
};
