import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toPlace } from '../src/geocode.js';

const load = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

test('toPlace labels a city hit as "City, ST" and carries coordinates and region fields', () => {
  const p = toPlace(load('photon-santa-monica.json').features[0]);
  assert.equal(p.label, 'Santa Monica, CA');
  assert.equal(p.lat, 34.0194704);
  assert.equal(p.lon, -118.491227);
  assert.equal(p.city, 'Santa Monica');
  assert.equal(p.county, 'Los Angeles');
  assert.equal(p.state, 'CA');
});

test('toPlace labels a named address hit with name, street address, city and state', () => {
  const p = toPlace(load('photon-oakland-address.json').features[0]);
  assert.equal(p.label, 'Oakland City Hall, 1 Frank H. Ogawa Plaza, Oakland, CA');
  assert.equal(p.city, 'Oakland');
  assert.equal(p.county, 'Alameda');
  assert.equal(p.state, 'CA');
});

test('toPlace labels a street hit with the street and its city', () => {
  const p = toPlace(load('photon-santa-monica.json').features[1]);
  assert.equal(p.label, 'Santa Monica Avenue, Sanger, CA');
});

test('toPlace abbreviates any state and copes with a hit that has no city or county', () => {
  const p = toPlace(load('photon-reno.json').features[1]);
  assert.equal(p.label, 'Reno, KS');
  assert.equal(p.state, 'KS');
  assert.equal(p.county, undefined);
});

test('suggestUrl asks Photon for a few US results biased toward a point', async () => {
  const { suggestUrl } = await import('../src/geocode.js');
  const u = new URL(suggestUrl('santa mon', { lat: 36.8, lon: -119.4 }));
  assert.equal(u.origin + u.pathname, 'https://photon.komoot.io/api/');
  assert.equal(u.searchParams.get('q'), 'santa mon');
  assert.equal(u.searchParams.get('countrycode'), 'US');
  assert.equal(u.searchParams.get('limit'), '5');
  assert.equal(u.searchParams.get('lang'), 'en');
  assert.equal(u.searchParams.get('lat'), '36.8');
  assert.equal(u.searchParams.get('lon'), '-119.4');
  // 0.6 keeps well-known places (Los Angeles) above nearby streets that share the name,
  // while still ranking a nearby Starbucks above one in another state.
  assert.equal(u.searchParams.get('location_bias_scale'), '0.6');
});

test('suggestUrl omits the bias when none is given', async () => {
  const { suggestUrl } = await import('../src/geocode.js');
  const u = new URL(suggestUrl('reno'));
  assert.equal(u.searchParams.has('lat'), false);
  assert.equal(u.searchParams.has('lon'), false);
});
