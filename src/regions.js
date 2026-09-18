// Static lookup tables that turn a geocoded place into an EIA gasoline price area.
// EIA publishes weekly regular-gasoline prices for the areas below (plus others we don't need
// for California-centred trips). Codes are EIA "duoarea" facet values.

export const STATE_ABBR = {
  Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR', California: 'CA', Colorado: 'CO',
  Connecticut: 'CT', Delaware: 'DE', 'District of Columbia': 'DC', Florida: 'FL', Georgia: 'GA',
  Hawaii: 'HI', Idaho: 'ID', Illinois: 'IL', Indiana: 'IN', Iowa: 'IA', Kansas: 'KS', Kentucky: 'KY',
  Louisiana: 'LA', Maine: 'ME', Maryland: 'MD', Massachusetts: 'MA', Michigan: 'MI', Minnesota: 'MN',
  Mississippi: 'MS', Missouri: 'MO', Montana: 'MT', Nebraska: 'NE', Nevada: 'NV', 'New Hampshire': 'NH',
  'New Jersey': 'NJ', 'New Mexico': 'NM', 'New York': 'NY', 'North Carolina': 'NC', 'North Dakota': 'ND',
  Ohio: 'OH', Oklahoma: 'OK', Oregon: 'OR', Pennsylvania: 'PA', 'Rhode Island': 'RI', 'South Carolina': 'SC',
  'South Dakota': 'SD', Tennessee: 'TN', Texas: 'TX', Utah: 'UT', Vermont: 'VT', Virginia: 'VA',
  Washington: 'WA', 'West Virginia': 'WV', Wisconsin: 'WI', Wyoming: 'WY',
};

// EIA city areas, by county (source: eia.gov/petroleum/gasdiesel/gas_geographies.php).
// Riverside and San Bernardino are only partly inside EIA's Los Angeles area, so they fall
// through to the statewide figure (the difference is under 1%).
export const COUNTY_AREAS = {
  CA: {
    'Los Angeles': 'Y05LA', Orange: 'Y05LA', Ventura: 'Y05LA',
    Alameda: 'Y05SF', 'Contra Costa': 'Y05SF', Marin: 'Y05SF', 'San Francisco': 'Y05SF', 'San Mateo': 'Y05SF',
  },
  WA: { King: 'Y48SE', Pierce: 'Y48SE', Snohomish: 'Y48SE' },
};

// State-level areas. States without their own EIA series use the "West Coast less California"
// sub-region (PADD 5 minus CA) when they belong to it.
export const STATE_AREAS = {
  CA: 'SCA', WA: 'SWA',
  NV: 'R5XCA', OR: 'R5XCA', AZ: 'R5XCA', AK: 'R5XCA', HI: 'R5XCA',
};

export const NATIONAL_AREA = 'NUS';

export const AREA_LABELS = {
  Y05LA: 'Los Angeles', Y05SF: 'San Francisco', Y48SE: 'Seattle',
  SCA: 'California', SWA: 'Washington', R5XCA: 'West Coast outside CA', NUS: 'U.S. average',
};

/** "California" or "ca" → "CA"; unknown names → undefined. */
export function stateAbbr(name) {
  if (!name) return undefined;
  const s = String(name).trim();
  if (/^[A-Za-z]{2}$/.test(s)) return s.toUpperCase();
  return STATE_ABBR[s];
}

/** Photon sometimes says "Alameda County", sometimes "Alameda". */
export function normalizeCounty(county) {
  if (!county) return undefined;
  return String(county).replace(/\s+County$/i, '').trim();
}
