const test = require('node:test');
const assert = require('node:assert');
const { parseMapsLink, toFields, resolveMapsLink } = require('../lib/gmaps');

test('reads places from a browser directions link', () => {
  const r = parseMapsLink('https://www.google.com/maps/dir/Goodwood+Motor+Circuit,+Chichester+PO18+0PH/Midhurst/Petworth,+UK/Brooklands+Museum,+Weybridge/@51.1,-0.6,10z/data=!3m1!4b1!4m26');
  assert.deepEqual(r.places, ['Goodwood Motor Circuit, Chichester PO18 0PH', 'Midhurst', 'Petworth, UK', 'Brooklands Museum, Weybridge']);
});

test('reads api=1 links, old saddr/daddr links and single places', () => {
  assert.deepEqual(parseMapsLink('https://www.google.com/maps/dir/?api=1&origin=Box%20Hill&destination=Peaslake&waypoints=Leith%20Hill%7CShere').places, ['Box Hill', 'Leith Hill', 'Shere', 'Peaslake']);
  assert.deepEqual(parseMapsLink('https://maps.google.com/maps?saddr=Goodwood&daddr=Midhurst+to:Brooklands').places, ['Goodwood', 'Midhurst', 'Brooklands']);
  assert.deepEqual(parseMapsLink('https://www.google.co.uk/maps/place/Silverstone+Circuit/@52.07,-1.01,15z').places, ['Silverstone Circuit']);
});

test('copes with Share text, dropped pins and "My location"', () => {
  assert.deepEqual(parseMapsLink('Check out this route https://www.google.com/maps/dir/My+Location/50.85914,-0.75331/Midhurst').places, ['50.85914,-0.75331', 'Midhurst']);
  assert.ok(parseMapsLink('https://maps.app.goo.gl/AbC123').short);
  // The iPhone Share link (taken from a real one), read without opening it
  const share = 'https://maps.app.goo.gl/?utm_campaign=ml-le&apn=com.google.android.apps.maps&link=https%3A%2F%2Fwww.google.com%2Fmaps%2Fdir%2F105%2BCalderbraes%2BAve%2C%2BUddingston%2C%2BGlasgow%2BG71%2B6ES%2FNorth%2BBerwick%2FGalashiels%2FDumfries%2FGlasgow%2F%4055.56%2C-3.48%2C6z%2Fdata%3D!4m17&isi=585027354';
  assert.deepEqual(parseMapsLink(share).places, ['105 Calderbraes Ave, Uddingston, Glasgow G71 6ES', 'North Berwick', 'Galashiels', 'Dumfries', 'Glasgow']);
});

test('refuses links that are not Google Maps', () => {
  assert.match(parseMapsLink('https://calimoto.com/route/123').error, /Only Google Maps/);
  assert.match(parseMapsLink('not a link').error, /link/);
  assert.match(parseMapsLink('https://www.google.com/maps/@51.1,-0.6,10z').error, /No places/);
});

test('splits places into the form fields', () => {
  assert.deepEqual(toFields(['A']), { meetingPoint: '', stops: [], destination: 'A', dropped: 0 });
  assert.deepEqual(toFields(['A', 'B', 'C']), { meetingPoint: 'A', stops: ['B'], destination: 'C', dropped: 0 });
  assert.equal(toFields(['S', ...'123456789X'.split(''), 'F']).dropped, 2);
});

const redirects = (map) => (url) => Promise.resolve({ headers: { get: () => map[url] || null } });

test('follows a Share link to the full link, via the consent page', async () => {
  const full = 'https://www.google.com/maps/dir/Goodwood/Midhurst/@50.9,-0.7,11z';
  const got = await resolveMapsLink('https://maps.app.goo.gl/AbC123', { fetchImpl: redirects({
    'https://maps.app.goo.gl/AbC123': 'https://consent.google.com/ml?continue=' + encodeURIComponent(full),
  }) });
  assert.equal(got, full);
});

test('never follows a short link away from Google', async () => {
  await assert.rejects(resolveMapsLink('https://goo.gl/x', { fetchImpl: redirects({ 'https://goo.gl/x': 'https://evil.example/maps' }) }), /Couldn’t open/);
});

test("a short link that can't be reached gives a helpful message", async () => {
  await assert.rejects(resolveMapsLink('https://maps.app.goo.gl/x', { fetchImpl: () => Promise.reject(new Error('fetch failed')) }), /paste the long link/);
});
