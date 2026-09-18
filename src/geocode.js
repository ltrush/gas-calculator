import { stateAbbr, normalizeCounty } from './regions.js';

const PHOTON_ENDPOINT = 'https://photon.komoot.io/api/';
const RESULT_LIMIT = 5;
// How strongly proximity to the bias point outranks a place's prominence (0–1, Photon default 0.4).
// Tuned by hand: 0.6 keeps 'Los Angeles' the city above 'Los Angeles Street' in the next town,
// while a nearby Starbucks still beats one in another state.
const LOCATION_BIAS_SCALE = 0.6;

export function suggestUrl(query, bias) {
  const url = new URL(PHOTON_ENDPOINT);
  const q = url.searchParams;
  q.set('q', query);
  q.set('limit', String(RESULT_LIMIT));
  q.set('lang', 'en');
  q.set('countrycode', 'US');
  if (bias) {
    q.set('lat', String(bias.lat));
    q.set('lon', String(bias.lon));
    q.set('location_bias_scale', String(LOCATION_BIAS_SCALE));
  }
  return url.toString();
}

/** Flatten a Photon GeoJSON feature into { label, lat, lon, city, county, state }. */
export function toPlace(feature) {
  const p = feature.properties ?? {};
  const [lon, lat] = feature.geometry.coordinates;
  const state = stateAbbr(p.state) ?? p.state;
  const city = p.city ?? (p.type === 'city' ? p.name : undefined);
  const streetLine = p.street ? [p.housenumber, p.street].filter(Boolean).join(' ') : undefined;

  const parts = [];
  if (p.name) parts.push(p.name);
  if (streetLine && streetLine !== p.name) parts.push(streetLine);
  if (city && city !== p.name) parts.push(city);
  if (state) parts.push(state);

  return { label: parts.join(', '), lat, lon, city, county: normalizeCounty(p.county), state };
}

export async function suggest(query, { signal, bias } = {}) {
  const res = await fetch(suggestUrl(query, bias), { signal });
  if (!res.ok) throw new Error(`Place search failed (HTTP ${res.status})`);
  const json = await res.json();
  return (json.features ?? []).map(toPlace);
}
