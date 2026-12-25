import { test } from 'node:test';
import assert from 'node:assert/strict';
import { areaFor, pickLatest, blendPrice } from '../src/prices.js';

const place = (city, county, state) => ({ city, county, state });

test('areaFor maps Los Angeles County to the EIA Los Angeles city area', () => {
  assert.deepEqual(areaFor(place('Santa Monica', 'Los Angeles', 'CA')), { code: 'Y05LA', label: 'Los Angeles' });
});

test('areaFor tolerates a trailing "County" in the county name', () => {
  assert.equal(areaFor(place('Oakland', 'Alameda County', 'CA')).code, 'Y05SF');
});

test('areaFor uses the San Francisco area for the city, which Photon returns without a county', () => {
  assert.deepEqual(areaFor(place('San Francisco', undefined, 'CA')), { code: 'Y05SF', label: 'San Francisco' });
});

test('areaFor falls back to California statewide outside the EIA city areas', () => {
  assert.deepEqual(areaFor(place('Palo Alto', 'Santa Clara', 'CA')), { code: 'SCA', label: 'California' });
  assert.equal(areaFor(place('Fresno', 'Fresno', 'CA')).code, 'SCA');
});

test('areaFor maps neighboring West Coast states to the West Coast less California area', () => {
  assert.deepEqual(areaFor(place('Reno', 'Washoe', 'NV')), { code: 'R5XCA', label: 'West Coast outside CA' });
  assert.equal(areaFor(place('Portland', 'Multnomah', 'OR')).code, 'R5XCA');
  assert.equal(areaFor(place('Phoenix', 'Maricopa', 'AZ')).code, 'R5XCA');
});

test('areaFor maps Seattle-area counties to the EIA Seattle city area', () => {
  assert.equal(areaFor(place('Seattle', 'King', 'WA')).code, 'Y48SE');
  assert.equal(areaFor(place('Spokane', 'Spokane', 'WA')).code, 'SWA');
});

test('areaFor accepts full state names', () => {
  assert.equal(areaFor(place('Reno', 'Washoe', 'Nevada')).code, 'R5XCA');
  assert.equal(areaFor(place('Fresno', 'Fresno', 'California')).code, 'SCA');
});

test('areaFor uses the U.S. average for any other state', () => {
  assert.deepEqual(areaFor(place('Boise', 'Ada', 'ID')), { code: 'NUS', label: 'U.S. average' });
});

test('areaFor returns null when the place has no state', () => {
  assert.equal(areaFor({ city: 'Nowhere' }), null);
});

test('pickLatest keeps the newest row per area and parses the value', () => {
  const rows = [
    { period: '2026-09-14', duoarea: 'SCA', value: '5.827' },
    { period: '2026-09-07', duoarea: 'SCA', value: '5.9' },
    { period: '2026-09-07', duoarea: 'Y05LA', value: '5.7' },
    { period: '2026-09-14', duoarea: 'Y05LA', value: '5.805' },
  ];
  assert.deepEqual(pickLatest(rows), {
    SCA: { price: 5.827, period: '2026-09-14' },
    Y05LA: { price: 5.805, period: '2026-09-14' },
  });
});

test('pickLatest ignores rows without a numeric value', () => {
  const rows = [
    { period: '2026-09-14', duoarea: 'SCA', value: null },
    { period: '2026-09-07', duoarea: 'SCA', value: '5.9' },
  ];
  assert.deepEqual(pickLatest(rows), { SCA: { price: 5.9, period: '2026-09-07' } });
});

test('blendPrice averages two area prices', () => {
  assert.ok(Math.abs(blendPrice(5.8, 5.9) - 5.85) < 1e-9);
});

test('blendPrice uses whichever price is known when one is missing', () => {
  assert.equal(blendPrice(5.8, null), 5.8);
  assert.equal(blendPrice(undefined, 5.0), 5.0);
});

test('blendPrice returns null when neither price is known', () => {
  assert.equal(blendPrice(null, null), null);
});

test('pricesUrl asks the EIA for weekly regular gasoline in the given areas, newest first', async () => {
  const { pricesUrl } = await import('../src/prices.js');
  const u = new URL(pricesUrl(['SCA', 'Y05LA', 'SCA'], 'KEY123'));
  assert.equal(u.origin + u.pathname, 'https://api.eia.gov/v2/petroleum/pri/gnd/data/');
  assert.equal(u.searchParams.get('api_key'), 'KEY123');
  assert.equal(u.searchParams.get('frequency'), 'weekly');
  assert.equal(u.searchParams.get('data[0]'), 'value');
  assert.equal(u.searchParams.get('facets[product][]'), 'EPMR');
  assert.deepEqual(u.searchParams.getAll('facets[duoarea][]'), ['SCA', 'Y05LA']);
  assert.equal(u.searchParams.get('sort[0][column]'), 'period');
  assert.equal(u.searchParams.get('sort[0][direction]'), 'desc');
  assert.equal(u.searchParams.get('length'), '8');
});

test('pickLatest reads a real EIA weekly response and keeps only the newest week per area', async () => {
  const { readFileSync } = await import('node:fs');
  const json = JSON.parse(readFileSync(new URL('./fixtures/eia-weekly.json', import.meta.url)));
  const latest = pickLatest(json.response.data);
  assert.deepEqual(latest.SCA, { price: 5.827, period: '2026-09-14' });
  assert.deepEqual(latest.Y05LA, { price: 5.805, period: '2026-09-14' });
  assert.deepEqual(latest.Y05SF, { price: 5.93, period: '2026-09-14' });
  assert.deepEqual(latest.NUS, { price: 4.319, period: '2026-09-14' });
  assert.equal(Object.keys(latest).length, 7);
});
