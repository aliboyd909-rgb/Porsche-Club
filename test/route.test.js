const test = require('node:test');
const assert = require('node:assert');
const { planRoute, thin } = require('../lib/route');

// A stand-in for the map services, so the test needs no network.
const places = { goodwood: [50.86, -0.76], midhurst: [50.98, -0.74], brooklands: [51.35, -0.47], 'silverstone circuit': [52.07, -1.02], peaslake: [51.19, -0.44] };
function fakeFetch(url) {
  const u = new URL(url);
  let body;
  if (u.pathname === '/search') {
    const hit = places[u.searchParams.get('q').toLowerCase()];
    body = hit ? [{ lat: String(hit[0]), lon: String(hit[1]) }] : [];
  } else {
    const pts = u.pathname.split('/').pop().split(';').map((p) => p.split(',').map(Number));
    body = { routes: [{ distance: 61575.4, duration: 3242.6, geometry: { coordinates: pts } }] };
  }
  return Promise.resolve({ ok: true, json: async () => body });
}

test('plans a route through every place, in order', async () => {
  const { route, warning } = await planRoute(['Goodwood', 'Midhurst', 'Brooklands'], { fetchImpl: fakeFetch });
  assert.equal(warning, '');
  assert.deepEqual(route.points.map((p) => p.name), ['Goodwood', 'Midhurst', 'Brooklands']);
  assert.deepEqual(route.line[0], [50.86, -0.76]);
  assert.equal(route.distance, 61575);
  assert.equal(route.duration, 3243);
});

test('says which place could not be found', async () => {
  const { route, warning } = await planRoute(['Goodwood', 'Nowhereville'], { fetchImpl: fakeFetch });
  assert.equal(route, null);
  assert.match(warning, /Nowhereville/);
});

test('one place is just a pin; unreachable service falls back quietly', async () => {
  const { route } = await planRoute(['Goodwood'], { fetchImpl: fakeFetch });
  assert.equal(route.points.length, 1);
  const down = await planRoute(['Somewhere new'], { fetchImpl: () => Promise.reject(new Error('offline')) });
  assert.equal(down.route, null);
  assert.match(down.warning, /could not be reached/);
});

test('falls back to the name before the comma, then the town', async () => {
  const { route, warning } = await planRoute(['Silverstone Circuit, Towcester', 'Hurtwood Inn, Peaslake'], { fetchImpl: fakeFetch });
  assert.deepEqual(route.points.map((p) => [p.name, p.lat]), [['Silverstone Circuit, Towcester', 52.07], ['Hurtwood Inn, Peaslake', 51.19]]);
  assert.match(warning, /"Hurtwood Inn, Peaslake" is shown at Peaslake/);
  assert.doesNotMatch(warning, /Silverstone/);
});

test('thin keeps the ends and caps the length', () => {
  const line = Array.from({ length: 1000 }, (_, i) => [i, i]);
  const t = thin(line, 100);
  assert.equal(t.length, 100);
  assert.deepEqual(t[0], [0, 0]);
  assert.deepEqual(t[99], [999, 999]);
});
