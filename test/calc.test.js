import { test } from 'node:test';
import assert from 'node:assert/strict';
import { metersToMiles, tripCost, formatMoney, formatMiles, formatDuration } from '../src/calc.js';

test('metersToMiles converts using 1609.344 metres per mile', () => {
  assert.equal(metersToMiles(1609.344), 1);
  assert.ok(Math.abs(metersToMiles(614620) - 381.9) < 0.05);
});

test('tripCost computes gallons and cost for a one-way trip', () => {
  const r = tripCost({ miles: 460, mpg: 46, pricePerGallon: 5, roundTrip: false });
  assert.equal(r.miles, 460);
  assert.equal(r.gallons, 10);
  assert.equal(r.cost, 50);
});

test('tripCost doubles the distance for a round trip', () => {
  const r = tripCost({ miles: 230, mpg: 46, pricePerGallon: 5, roundTrip: true });
  assert.equal(r.miles, 460);
  assert.equal(r.cost, 50);
});

test('tripCost rejects a non-positive mpg', () => {
  assert.throws(() => tripCost({ miles: 10, mpg: 0, pricePerGallon: 5 }), /mpg/i);
});

test('tripCost rejects a non-positive price', () => {
  assert.throws(() => tripCost({ miles: 10, mpg: 46, pricePerGallon: -1 }), /price/i);
});

test('formatMoney renders dollars with two decimals and thousands separators', () => {
  assert.equal(formatMoney(48.512), '$48.51');
  assert.equal(formatMoney(1234.5), '$1,234.50');
});

test('formatMiles renders one decimal with the unit', () => {
  assert.equal(formatMiles(381.94), '381.9 mi');
});

test('formatDuration renders hours and minutes, omitting zero hours', () => {
  assert.equal(formatDuration(25660), '7 h 8 min');
  assert.equal(formatDuration(1500), '25 min');
});
