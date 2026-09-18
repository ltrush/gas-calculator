const OSRM_ENDPOINT = 'https://router.project-osrm.org/route/v1/driving/';

export class NoRouteError extends Error {
  constructor(message = 'No drivable route between those places.') {
    super(message);
    this.name = 'NoRouteError';
  }
}

export function routeUrl(from, to) {
  const url = new URL(`${OSRM_ENDPOINT}${from.lon},${from.lat};${to.lon},${to.lat}`);
  url.searchParams.set('overview', 'full');
  url.searchParams.set('geometries', 'geojson');
  return url.toString();
}

/** First route of an OSRM response as { meters, seconds, geometry }. */
export function parseRoute(json) {
  if (json?.code === 'NoRoute') throw new NoRouteError();
  const route = json?.code === 'Ok' && Array.isArray(json.routes) ? json.routes[0] : undefined;
  if (!route) throw new Error(`Unexpected routing response${json?.code ? ` (${json.code})` : ''}`);
  return { meters: route.distance, seconds: route.duration, geometry: route.geometry };
}

export async function drivingRoute(from, to, { signal } = {}) {
  const res = await fetch(routeUrl(from, to), { signal });
  // OSRM answers NoRoute with HTTP 400 and a JSON body, so parse before checking status.
  const json = await res.json().catch(() => null);
  if (!json) throw new Error(`Routing service returned HTTP ${res.status}`);
  return parseRoute(json);
}
