// Event rules shared by the server and the demo page:
// what the browser sees, and how edits from the board are checked.
const logic = require('./logic');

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
    route: e.route || null,
    past: logic.isPast(e, now),
    closed: logic.isClosed(e, now),
    going: logic.going(e).map(strip),
    waitingList: logic.waitingList(e).map(strip),
  };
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

module.exports = { publicEvent, applyFields };
