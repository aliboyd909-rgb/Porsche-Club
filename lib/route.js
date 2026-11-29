// Works out the real driving route for an event, using free OpenStreetMap services:
// - Nominatim finds each place (meeting point, stops, destination) on the map
// - OSRM plans the driving route through them, in order
// The result is saved with the event, so each lookup happens once, when the board saves it.
// Both services are free for light use like a club site. To use your own servers, set
// GEOCODER_URL and ROUTER_URL. ROUTING=off turns lookups off (the site then shows a Google map).

const GEOCODER_URL = process.env.GEOCODER_URL || 'https://nominatim.openstreetmap.org';
const ROUTER_URL = process.env.ROUTER_URL || 'https://router.project-osrm.org';
const COUNTRY = process.env.MAP_COUNTRY ?? 'gb'; // limits place search to this country ('' = anywhere)
const USER_AGENT = 'porsche-club-events/1.0';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round = (n) => Math.round(n * 1e5) / 1e5;

async function getJson(url, fetchImpl) {
  const res = await fetchImpl(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`Map service replied ${res.status}`);
  return res.json();
}

// Nominatim asks for at most one request a second, and results are cached.
const cache = new Map();
let lastLookup = 0;
async function lookup(place, fetchImpl) {
  const key = place.toLowerCase();
  if (cache.has(key)) return cache.get(key);
  const wait = lastLookup + 1100 - Date.now();
  if (wait > 0) await sleep(wait);
  lastLookup = Date.now();
  const u = new URL('/search', GEOCODER_URL);
  u.searchParams.set('q', place);
  u.searchParams.set('format', 'jsonv2');
  u.searchParams.set('limit', '1');
  if (COUNTRY) u.searchParams.set('countrycodes', COUNTRY);
  const [hit] = await getJson(u, fetchImpl);
  const result = hit ? { lat: round(Number(hit.lat)), lon: round(Number(hit.lon)) } : null;
  cache.set(key, result);
  return result;
}

// Tries the name as typed, then the part before the first comma ("Silverstone Circuit"),
// then the rest ("Peaslake"). A match on the rest is only roughly right, so it's marked approx.
async function geocode(place, fetchImpl) {
  // Dropped pins come through as "lat,lon": no lookup needed.
  const ll = place.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
  if (ll && Math.abs(ll[1]) <= 90 && Math.abs(ll[2]) <= 180) return { lat: round(Number(ll[1])), lon: round(Number(ll[2])), approx: false, near: '' };
  const parts = place.split(',').map((s) => s.trim()).filter(Boolean);
  const tries = [[place, false]];
  if (parts.length > 1) tries.push([parts[0], false], [parts.slice(1).join(', '), true]);
  for (const [q, approx] of tries) {
    const at = await lookup(q, fetchImpl);
    if (at) return { ...at, approx, near: approx ? q : '' };
  }
  return null;
}

// Thins the road line to at most `max` points: plenty for a map, small to store.
function thin(line, max = 400) {
  if (line.length <= max) return line;
  const step = (line.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => line[Math.round(i * step)]);
}

// places: names in order. Returns { route, warning }. route is null if nothing could be found.
async function planRoute(places, { fetchImpl = fetch } = {}) {
  if (process.env.ROUTING === 'off' || !places.length) return { route: null, warning: '' };
  const points = [];
  const missing = [];
  const rough = [];
  try {
    for (const name of places) {
      const at = await geocode(name, fetchImpl);
      if (at) points.push({ name, lat: at.lat, lon: at.lon });
      else missing.push(name);
      if (at && at.approx) rough.push(`"${name}" is shown at ${at.near}`);
    }
  } catch {
    return { route: null, warning: 'The map service could not be reached, so the route will show as a Google map.' };
  }
  const warning = missing.length
    ? `Couldn't find ${missing.map((m) => `"${m}"`).join(', ')} on the map. Try adding a town or postcode.`
    : rough.length ? `${rough.join('; ')}. Add a postcode for the exact spot.` : '';
  if (missing.length || !points.length) return { route: null, warning };
  if (points.length === 1) return { route: { points, line: [], distance: 0, duration: 0 }, warning };

  try {
    const coords = points.map((p) => `${p.lon},${p.lat}`).join(';');
    const data = await getJson(`${ROUTER_URL}/route/v1/driving/${coords}?overview=full&geometries=geojson`, fetchImpl);
    const r = data.routes && data.routes[0];
    if (!r) throw new Error('No route');
    return {
      route: {
        points,
        line: thin(r.geometry.coordinates.map(([lon, lat]) => [round(lat), round(lon)])),
        distance: Math.round(r.distance), // metres
        duration: Math.round(r.duration), // seconds
      },
      warning,
    };
  } catch {
    return { route: null, warning: 'No driving route was found between these places, so the route will show as a Google map.' };
  }
}

module.exports = { planRoute, thin };
