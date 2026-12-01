// Reads the places out of a Google Maps directions link, so the board can paste one
// link and have the meeting point, stops and destination filled in.
//
// Handles the forms Google Maps gives out:
//   https://www.google.com/maps/dir/Start/Stop/Finish/@51.1,-0.6,10z/data=...   (browser address bar)
//   https://www.google.com/maps/dir/?api=1&origin=..&destination=..&waypoints=a|b
//   https://maps.google.com/?saddr=Start&daddr=Stop+to:Finish                     (older links)
//   https://www.google.com/maps/place/Somewhere/...                               (a single place)
//   https://maps.app.goo.gl/abc123                                                (Share button: resolved first)

const isGoogleHost = (host) => /(^|\.)google\.[a-z.]+$/.test(host) || host === 'goo.gl' || host.endsWith('.goo.gl') || host === 'g.co';
const isShortLink = (u) => u.hostname === 'maps.app.goo.gl' || u.hostname === 'goo.gl' || u.hostname === 'g.co';

function toUrl(text) {
  const s = String(text ?? '').trim();
  const m = s.match(/https?:\/\/\S+/); // the Share button sometimes adds words before the link
  try { return m ? new URL(m[0]) : null; } catch { return null; }
}

const decode = (seg) => {
  try { return decodeURIComponent(seg.replace(/\+/g, ' ')).replace(/\s+/g, ' ').trim(); } catch { return seg.trim(); }
};

// "My location" and similar mean "wherever you are", which isn't a place for the club.
const isHere = (p) => /^(my|your) location$/i.test(p);

// Returns { places: [...] } or { error }.
function parseMapsLink(text) {
  const u = toUrl(text);
  if (!u) return { error: 'That doesn’t look like a link.' };
  if (!isGoogleHost(u.hostname)) return { error: 'Only Google Maps links can fill in the places. The link is kept as the route to follow.' };
  // The iPhone Share button can give maps.app.goo.gl/?link=<the full link>: read that directly.
  if (isShortLink(u) && u.searchParams.get('link')) return parseMapsLink(u.searchParams.get('link'));
  if (isShortLink(u)) return { short: true };

  let places = [];
  const q = u.searchParams;
  const path = u.pathname;
  const dir = path.match(/\/maps\/dir\/(.*)$/);
  if (q.get('origin') || q.get('destination')) {
    places = [q.get('origin'), ...(q.get('waypoints') || '').split('|'), q.get('destination')];
  } else if (q.get('saddr') || q.get('daddr')) {
    places = [q.get('saddr'), ...(q.get('daddr') || '').split(/\s*\+?to:\s*/)];
  } else if (dir) {
    for (const seg of dir[1].split('/')) {
      if (seg.startsWith('@') || seg.startsWith('data=') || seg.startsWith('am=')) break;
      places.push(decode(seg));
    }
  } else {
    const place = path.match(/\/maps\/place\/([^/]+)/);
    if (place) places = [decode(place[1])];
    else if (q.get('q')) places = [q.get('q')];
  }
  places = places.map((p) => String(p ?? '').replace(/\s+/g, ' ').trim()).filter((p) => p && !isHere(p));
  if (!places.length) return { error: 'No places found in that link. Open the route in Google Maps, tap Share and copy the link.' };
  return { places };
}

// Splits places into the form's fields. More than 10 places: the extra stops are dropped.
function toFields(places) {
  if (places.length === 1) return { meetingPoint: '', stops: [], destination: places[0], dropped: 0 };
  const middle = places.slice(1, -1);
  return { meetingPoint: places[0], stops: middle.slice(0, 8), destination: places[places.length - 1], dropped: Math.max(0, middle.length - 8) };
}

// Follows a short Share link (maps.app.goo.gl/...) to the full Google Maps link.
// Only ever follows redirects to Google's own sites.
async function resolveMapsLink(text, { fetchImpl = fetch } = {}) {
  try {
    return await follow(text, fetchImpl);
  } catch {
    throw new Error('Couldn’t open that short link. Open it in your browser and paste the long link from the address bar.');
  }
}

async function follow(text, fetchImpl) {
  let u = toUrl(text);
  for (let hop = 0; u && hop < 6; hop++) {
    if (u.hostname === 'consent.google.com' && u.searchParams.get('continue')) { u = toUrl(u.searchParams.get('continue')); continue; }
    if (!isShortLink(u)) return u.toString();
    const res = await fetchImpl(u.toString(), { redirect: 'manual', headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8000) });
    const next = res.headers.get('location');
    if (!next) break;
    u = new URL(next, u);
    if (!isGoogleHost(u.hostname)) break;
  }
  throw new Error('Couldn’t open that short link. Open it in your browser and paste the long link from the address bar.');
}

module.exports = { parseMapsLink, toFields, resolveMapsLink };
