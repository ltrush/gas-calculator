const METERS_PER_MILE = 1609.344;

export function metersToMiles(meters) {
  return meters / METERS_PER_MILE;
}

/** Fuel needed and its cost for a trip. Miles are doubled for a round trip. */
export function tripCost({ miles, mpg, pricePerGallon, roundTrip = false }) {
  if (!(mpg > 0)) throw new RangeError('mpg must be greater than zero');
  if (!(pricePerGallon > 0)) throw new RangeError('price per gallon must be greater than zero');
  const total = roundTrip ? miles * 2 : miles;
  const gallons = total / mpg;
  return { miles: total, gallons, cost: gallons * pricePerGallon };
}

const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });

export function formatMoney(amount) {
  return usd.format(amount);
}

export function formatMiles(miles) {
  return `${miles.toFixed(1)} mi`;
}

export function formatDuration(seconds) {
  const totalMinutes = Math.round(seconds / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours ? `${hours} h ${minutes} min` : `${minutes} min`;
}
