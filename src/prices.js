import { COUNTY_AREAS, STATE_AREAS, NATIONAL_AREA, AREA_LABELS, stateAbbr, normalizeCounty } from './regions.js';

const EIA_ENDPOINT = 'https://api.eia.gov/v2/petroleum/pri/gnd/data/';
const REGULAR_GASOLINE = 'EPMR';

/** The most specific EIA price area covering a place: county → state → national. */
export function areaFor(place) {
  const state = stateAbbr(place?.state);
  if (!state) return null;
  // San Francisco is both a city and a county, so Photon gives its places no county.
  const county = normalizeCounty(place.county) ?? (place.city === 'San Francisco' ? 'San Francisco' : undefined);
  const code = COUNTY_AREAS[state]?.[county] ?? STATE_AREAS[state] ?? NATIONAL_AREA;
  return { code, label: AREA_LABELS[code] };
}

export function pricesUrl(codes, apiKey) {
  const unique = [...new Set(codes)];
  const url = new URL(EIA_ENDPOINT);
  const q = url.searchParams;
  q.set('api_key', apiKey);
  q.set('frequency', 'weekly');
  q.set('data[0]', 'value');
  q.set('facets[product][]', REGULAR_GASOLINE);
  for (const code of unique) q.append('facets[duoarea][]', code);
  q.set('sort[0][column]', 'period');
  q.set('sort[0][direction]', 'desc');
  q.set('length', String(unique.length * 4));
  return url.toString();
}

/** Newest numeric price per area from EIA rows ({ period, duoarea, value }). */
export function pickLatest(rows) {
  const latest = {};
  for (const row of rows ?? []) {
    if (row.value == null || row.value === '') continue;
    const price = Number(row.value);
    if (!Number.isFinite(price)) continue;
    const current = latest[row.duoarea];
    if (!current || row.period > current.period) latest[row.duoarea] = { price, period: row.period };
  }
  return latest;
}

/** Mean of the known prices; null when neither is known. */
export function blendPrice(origin, destination) {
  const known = [origin, destination].filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (known.length === 0) return null;
  return known.reduce((sum, v) => sum + v, 0) / known.length;
}

export async function fetchLatestPrices(codes, apiKey, { signal } = {}) {
  const res = await fetch(pricesUrl(codes, apiKey), { signal });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = json?.error?.message ?? json?.error ?? `HTTP ${res.status}`;
    throw new Error(String(detail));
  }
  return pickLatest(json?.response?.data);
}
