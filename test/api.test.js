const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

process.env.DATA_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'club-')), 'db.json');
process.env.BOARD_PIN = '1234';
process.env.ROUTING = 'off'; // no network in tests; route planning has its own tests
const { server, ready, store } = require('../server');

let base;
test.before(async () => { await ready; await new Promise((r) => server.listen(0, () => { base = `http://localhost:${server.address().port}`; r(); })); });
test.after(async () => { server.close(); if (store.close) await store.close(); });

const call = async (p, method = 'GET', body, board) => {
  const res = await fetch(base + '/api' + p, {
    method, body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...(board ? { 'X-Board-Pin': '1234' } : {}) },
  });
  return { status: res.status, body: await res.json() };
};

const soon = () => new Date(Date.now() + 3 * 864e5).toISOString();

test('board creates an event with a route; members RSVP and cancel', async () => {
  const draft = { title: 'Sunday Run', start: soon(), meetingPoint: 'Goodwood', stops: 'Midhurst\n\n Petworth ', destination: 'Brooklands', description: 'Coffee first.\n\nThen B-roads.', capacity: 2, postedBy: 'Sam' };
  assert.equal((await call('/events', 'POST', draft)).status, 401, 'members cannot post');
  assert.equal((await call('/events', 'POST', { ...draft, title: '' }, true)).status, 400);
  assert.equal((await call('/events', 'POST', { ...draft, meetingPoint: '', destination: '' }, true)).status, 400);
  assert.equal((await call('/events', 'POST', { ...draft, routeLink: 'http://x.com' }, true)).status, 400);

  const { status, body: e } = await call('/events', 'POST', draft, true);
  assert.equal(status, 201);
  assert.deepEqual(e.stops, ['Midhurst', 'Petworth']);
  assert.equal(e.description, 'Coffee first.\n\nThen B-roads.');

  const r = [];
  for (const [name, car] of [['Ann', '911 GT3'], ['Ben', 'Cayman GT4'], ['Cal', '356']]) r.push((await call(`/events/${e.id}/rsvp`, 'POST', { name, car })).body);
  assert.equal(r[1].status, 'going');
  assert.equal(r[2].status, 'waiting');
  assert.equal((await call(`/events/${e.id}/rsvp`, 'POST', { name: 'ann' })).status, 409, 'duplicate names rejected');

  assert.equal((await call(`/events/${e.id}/cancel`, 'POST', { attendeeId: r[0].attendeeId, token: 'nope' })).status, 403);
  const after = (await call(`/events/${e.id}/cancel`, 'POST', { attendeeId: r[0].attendeeId, token: r[0].token })).body;
  assert.deepEqual(after.going.map((a) => a.name), ['Ben', 'Cal'], 'waiting list moves up');
  assert.equal(after.going[0].car, 'Cayman GT4');
  assert.ok(!JSON.stringify(after).includes(r[1].token), 'tokens never leak');

  const edited = (await call(`/events/${e.id}`, 'PATCH', { title: 'Sunday Breakfast Run', capacity: 0 }, true)).body;
  assert.equal(edited.title, 'Sunday Breakfast Run');
  assert.equal(edited.destination, 'Brooklands', 'untouched fields kept');
  assert.equal((await call(`/events/${e.id}`, 'PATCH', { routeLink: 'ftp://x' }, true)).status, 400);
  assert.equal((await call(`/events/${e.id}`)).body.title, 'Sunday Breakfast Run', 'bad edit changes nothing');

  const page = await (await fetch(`${base}/e/${e.id}`)).text();
  assert.ok(page.includes('og:title') && page.includes('Sunday Breakfast Run'), 'share link has a preview');

  assert.equal((await call(`/events/${e.id}`, 'DELETE')).status, 401);
  assert.equal((await call(`/events/${e.id}`, 'DELETE', null, true)).status, 200);
  assert.equal((await call(`/events/${e.id}`)).status, 404);
});

test('board can paste a Google Maps link to fill in the route', async () => {
  const url = 'https://www.google.com/maps/dir/Goodwood/Midhurst/Petworth/Brooklands/@51,-0.6,10z';
  assert.equal((await call('/route-link', 'POST', { url })).status, 401);
  const { body } = await call('/route-link', 'POST', { url }, true);
  assert.deepEqual([body.meetingPoint, body.stops, body.destination], ['Goodwood', ['Midhurst', 'Petworth'], 'Brooklands']);
  assert.match((await call('/route-link', 'POST', { url: 'https://example.com' }, true)).body.error, /Only Google Maps/);
});

test('a start time in the past is refused, and RSVPs close once the event starts', async () => {
  const past = new Date(Date.now() - 3600e3).toISOString();
  const refused = await call('/events', 'POST', { title: 'Track day', start: past, destination: 'Silverstone' }, true);
  assert.equal(refused.status, 400);
  assert.match(refused.body.error, /already passed/);
  // Posted as it starts (a few minutes' grace): allowed, and RSVPs are closed.
  const { body: e } = await call('/events', 'POST', { title: 'Track day', start: new Date(Date.now() - 60e3).toISOString(), destination: 'Silverstone' }, true);
  assert.equal(e.closed, true);
  assert.equal((await call(`/events/${e.id}/rsvp`, 'POST', { name: 'Late' })).status, 409);
  assert.equal((await call(`/events/${e.id}`, 'PATCH', { start: past }, true)).status, 400, 'moving a date into the past is refused');
  assert.equal((await call(`/events/${e.id}`, 'PATCH', { description: 'Helmets' }, true)).status, 200, 'other edits still save');
  const fixed = await call(`/events/${e.id}`, 'PATCH', { start: new Date(Date.now() + 864e5).toISOString() }, true);
  assert.equal(fixed.body.closed, false, 'fixing the date reopens RSVPs');
  assert.equal((await call(`/events/${e.id}/rsvp`, 'POST', { name: 'Late' })).status, 201);
});
