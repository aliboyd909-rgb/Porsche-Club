const test = require('node:test');
const assert = require('node:assert');
const logic = require('../lib/logic');

test('cleanLink', () => {
  assert.equal(logic.cleanLink(''), '');
  assert.equal(logic.cleanLink('javascript:alert(1)'), null);
  assert.equal(logic.cleanLink('http://a.com'), null);
  assert.equal(logic.cleanLink('https://maps.app.goo.gl/abc'), 'https://maps.app.goo.gl/abc');
});

test('cleanStops and routePoints', () => {
  assert.deepEqual(logic.cleanStops('a\n\n b \n'), ['a', 'b']);
  assert.equal(logic.cleanStops(Array(20).fill('x')).length, 8);
  assert.deepEqual(logic.routePoints({ meetingPoint: 'A', stops: ['B'], destination: '' }), ['A', 'B']);
});

test('going and waiting list', () => {
  const e = { capacity: 2, attendees: [1, 2, 3] };
  assert.deepEqual(logic.going(e), [1, 2]);
  assert.deepEqual(logic.waitingList(e), [3]);
  assert.deepEqual(logic.going({ capacity: 0, attendees: [1, 2, 3] }), [1, 2, 3]);
});
