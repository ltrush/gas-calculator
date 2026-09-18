import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseRoute, NoRouteError } from '../src/route.js';

const load = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url)));

test('parseRoute returns metres, seconds and the GeoJSON geometry of the first route', () => {
  const r = parseRoute(load('osrm-la-sf.json'));
  assert.equal(r.meters, 614620);
  assert.equal(r.seconds, 25660.1);
  assert.equal(r.geometry.type, 'LineString');
  assert.ok(r.geometry.coordinates.length > 1);
});

test('parseRoute throws NoRouteError when OSRM cannot connect the points', () => {
  assert.throws(() => parseRoute(load('osrm-la-honolulu.json')), NoRouteError);
});

test('parseRoute throws a plain Error on a malformed response', () => {
  assert.throws(() => parseRoute({ code: 'Ok', routes: [] }), (e) => !(e instanceof NoRouteError) && /unexpected/i.test(e.message));
});

test('routeUrl orders coordinates lon,lat and asks for full GeoJSON geometry', async () => {
  const { routeUrl } = await import('../src/route.js');
  const u = new URL(routeUrl({ lat: 34.0522, lon: -118.2437 }, { lat: 37.7749, lon: -122.4194 }));
  assert.equal(u.origin + u.pathname, 'https://router.project-osrm.org/route/v1/driving/-118.2437,34.0522;-122.4194,37.7749');
  assert.equal(u.searchParams.get('overview'), 'full');
  assert.equal(u.searchParams.get('geometries'), 'geojson');
});
