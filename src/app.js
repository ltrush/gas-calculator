import { metersToMiles, tripCost, formatMoney, formatDuration } from './calc.js';
import { suggest } from './geocode.js';
import { drivingRoute, NoRouteError } from './route.js';
import { areaFor, fetchLatestPrices, blendPrice } from './prices.js';
import { EIA_API_KEY } from './config.js';

// Every tool on luketrusheim.com shares one localStorage, so the key starts with the repo name.
const STORAGE_KEY = 'gas-calculator:state';
const OLD_STORAGE_KEY = 'gas-trip-cost.v1';
const DEFAULT_MPG = 46;                          // EPA combined, 2026 Camry XSE FWD
const CALIFORNIA_CENTER = { lat: 36.8, lon: -119.4 };
const SEED_PRICE = { price: 5.83, period: '2026-09-14' }; // EIA California average; used until a key is added
const PRICE_TTL_MS = 24 * 60 * 60 * 1000;         // EIA publishes weekly, on Mondays
const REQUEST_TIMEOUT_MS = 10_000;
const DEBOUNCE_MS = 300;
const MIN_QUERY_LENGTH = 3;

// ---------- state ----------
function loadSaved() {
  try {
    const old = localStorage.getItem(OLD_STORAGE_KEY);
    if (old !== null) {
      if (localStorage.getItem(STORAGE_KEY) === null) localStorage.setItem(STORAGE_KEY, old);
      localStorage.removeItem(OLD_STORAGE_KEY);
    }
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {};
  } catch { return {}; }
}
const saved = loadSaved();
const state = {
  mpg: saved.mpg > 0 ? saved.mpg : DEFAULT_MPG,
  roundTrip: Boolean(saved.roundTrip),
  priceMode: saved.priceMode === 'manual' ? 'manual' : 'auto',
  manualPrice: saved.manualPrice > 0 ? saved.manualPrice : null,
  apiKey: (typeof saved.apiKey === 'string' && saved.apiKey) || EIA_API_KEY,  // Settings overrides the built-in key
  priceCache: saved.priceCache && typeof saved.priceCache === 'object' ? saved.priceCache : {}, // code → { price, period, fetchedAt }
  from: saved.from ?? null,   // Place selected or resolved; null while the text is unresolved
  to: saved.to ?? null,
  route: null,                // { meters, seconds, geometry }
  bias: CALIFORNIA_CENTER,
  priceWarning: null,
};
function persist() {
  const { mpg, roundTrip, priceMode, manualPrice, apiKey, priceCache, from, to } = state;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ mpg, roundTrip, priceMode, manualPrice, apiKey, priceCache, from, to })); } catch { /* private mode etc. */ }
}

// ---------- DOM ----------
const $ = (id) => document.getElementById(id);
const el = {
  form: $('tripForm'), from: $('from'), to: $('to'), fromList: $('fromList'), toList: $('toList'),
  swap: $('swap'), roundTrip: $('roundTrip'), mpg: $('mpg'), calculate: $('calculate'), error: $('error'),
  result: $('result'), resultCost: $('resultCost'), resultTrip: $('resultTrip'), resultPrice: $('resultPrice'),
  notice: $('notice'), map: $('map'),
  openSettings: $('openSettings'), settings: $('settings'), apiKey: $('apiKey'),
};

// ---------- errors ----------
class PlaceNotFoundError extends Error {
  constructor(query) { super(`I couldn’t find “${query}”. Try adding a city or state.`); this.name = 'PlaceNotFoundError'; }
}
function describe(error) {
  if (error instanceof NoRouteError || error instanceof PlaceNotFoundError) return error.message;
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return "The routing service didn’t answer. Try again in a moment.";
  return error.message || 'Something went wrong. Try again.';
}
function showError(message) {
  el.error.textContent = message ?? '';
  el.error.hidden = !message;
}
function showNotice(message) {
  el.notice.textContent = message ?? '';
  el.notice.hidden = !message;
}

// ---------- autocomplete ----------
function attachAutocomplete(input, list, { onSelect, onEdit }) {
  let timer = null;
  let controller = null;
  let items = [];
  let active = -1;

  const close = () => {
    items = []; active = -1;
    list.innerHTML = ''; list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  };
  const setActive = (index) => {
    active = index;
    [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === index)));
    if (index >= 0) input.setAttribute('aria-activedescendant', list.children[index].id);
    else input.removeAttribute('aria-activedescendant');
  };
  const choose = (index) => {
    const place = items[index];
    if (!place) return;
    input.value = place.label;
    close();
    onSelect(place);
  };
  const render = () => {
    list.innerHTML = '';
    items.forEach((place, i) => {
      const li = document.createElement('li');
      li.id = `${input.id}-option-${i}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', 'false');
      li.textContent = place.label;
      li.addEventListener('mousedown', (event) => { event.preventDefault(); choose(i); });
      list.append(li);
    });
    list.hidden = items.length === 0;
    input.setAttribute('aria-expanded', String(items.length > 0));
  };

  input.addEventListener('input', () => {
    onEdit();
    clearTimeout(timer);
    controller?.abort();
    const query = input.value.trim();
    if (query.length < MIN_QUERY_LENGTH) { close(); return; }
    timer = setTimeout(async () => {
      controller = new AbortController();
      try {
        items = await suggest(query, { signal: controller.signal, bias: state.bias });
        active = -1;
        render();
      } catch (error) {
        if (error.name !== 'AbortError') close();
      }
    }, DEBOUNCE_MS);
  });
  input.addEventListener('keydown', (event) => {
    if (list.hidden) return;
    if (event.key === 'ArrowDown') { event.preventDefault(); setActive((active + 1) % items.length); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((active - 1 + items.length) % items.length); }
    else if (event.key === 'Enter' && active >= 0) { event.preventDefault(); choose(active); }
    else if (event.key === 'Escape') { close(); }
  });
  input.addEventListener('blur', () => setTimeout(close, 120));
  input.addEventListener('focus', requestLocationOnce);

  /** Drop any pending or in-flight suggestion request (used when the form is submitted). */
  return { cancel: () => { clearTimeout(timer); controller?.abort(); close(); } };
}

let locationRequested = false;
function requestLocationOnce() {
  if (locationRequested || !navigator.geolocation) return;
  locationRequested = true;
  navigator.geolocation.getCurrentPosition(
    (position) => { state.bias = { lat: position.coords.latitude, lon: position.coords.longitude }; },
    () => { /* declined: keep the California bias */ },
    { maximumAge: 10 * 60 * 1000, timeout: 5000 },
  );
}

// ---------- pricing ----------
function isFresh(entry) {
  return entry && typeof entry.price === 'number' && Date.now() - (entry.fetchedAt ?? 0) < PRICE_TTL_MS;
}

/** Make sure this week's prices for the given EIA areas are cached. Resolves silently without a key. */
async function ensurePrices(codes, signal) {
  if (!state.apiKey) return;
  const wanted = [...new Set(codes.filter(Boolean))];
  if (wanted.every((code) => isFresh(state.priceCache[code]))) return;
  const areas = await fetchLatestPrices(wanted, state.apiKey, { signal });
  const fetchedAt = Date.now();
  for (const [code, entry] of Object.entries(areas)) state.priceCache[code] = { ...entry, fetchedAt };
  persist();
  const missing = wanted.filter((code) => !areas[code]);
  if (missing.length === wanted.length) throw new Error('the EIA returned no prices for this trip');
}

function priceWarning(error) {
  const reason = error.name === 'TimeoutError' || error.name === 'AbortError' ? "the EIA didn’t answer" : error.message;
  const fallback = state.priceMode === 'manual' ? 'your price' : 'the last known price';
  return `I couldn’t get this week’s prices (${reason}), so this uses ${fallback}.`;
}

/** The price per gallon in effect and where it came from. */
function pricing() {
  if (state.priceMode === 'manual' && state.manualPrice > 0) {
    return { price: state.manualPrice, source: 'manual' };
  }
  const quotes = [state.from, state.to]
    .map((place) => (place ? areaFor(place) : null))
    .map((area) => (area && state.priceCache[area.code] ? { ...area, ...state.priceCache[area.code] } : null));
  const price = blendPrice(quotes[0]?.price, quotes[1]?.price);
  if (price != null) {
    const known = quotes.filter(Boolean);
    const period = known.map((q) => q.period).sort().at(-1);
    return { price, source: 'eia', quotes: known, period };
  }
  return { price: SEED_PRICE.price, source: 'seed', period: SEED_PRICE.period };
}

function weekLabel(period) {
  const [y, m, d] = String(period).split('-').map(Number);
  if (!y || !m || !d) return period;
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
const perGallon = (price) => `$${price.toFixed(2)} a gallon`;

function renderPriceLine(p) {
  const line = el.resultPrice;
  line.replaceChildren();
  const text = (s) => line.append(document.createTextNode(s));
  const link = (label, onClick) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'text-button'; b.textContent = label;
    b.addEventListener('click', onClick);
    line.append(b);
  };

  if (p.source === 'manual') {
    text('Using your price of $ ');
    const input = document.createElement('input');
    input.type = 'number'; input.step = '0.01'; input.min = '0.5'; input.max = '20';
    input.inputMode = 'decimal';
    input.setAttribute('aria-label', 'Price per gallon');
    input.value = p.price.toFixed(2);
    input.addEventListener('input', () => {
      const value = Number(input.value);
      if (value > 0) { state.manualPrice = value; persist(); renderNumbers(); }
    });
    line.append(input);
    text(' a gallon. ');
    link('Use the average price', () => { state.priceMode = 'auto'; persist(); render(); });
    return;
  }

  if (p.source === 'eia') {
    const [a, b] = p.quotes;
    text(b && a.code !== b.code
      ? `Regular is ${perGallon(p.price)}, averaged from ${a.label} ($${a.price.toFixed(2)}) and ${b.label} ($${b.price.toFixed(2)}) for the week of ${weekLabel(p.period)}. `
      : `Regular is ${perGallon(p.price)} (${a.label}, week of ${weekLabel(p.period)}). `);
  } else {
    text(`Regular is ${perGallon(p.price)} (California, week of ${weekLabel(p.period)}). `);
  }
  link('Change the price', () => {
    state.priceMode = 'manual'; state.manualPrice = p.price; persist(); render();
    el.resultPrice.querySelector('input')?.focus();
  });
}

// ---------- rendering ----------
function destinationName(place) {
  return place.city ?? place.label.split(',')[0];
}

/** The cost and trip details. Leaves the price line alone so typing a price keeps focus. */
function renderNumbers(p = pricing()) {
  const { from, to, route } = state;
  el.result.hidden = !(route && from && to);
  if (el.result.hidden) return;
  const miles = metersToMiles(route.meters);
  const r = tripCost({ miles, mpg: state.mpg, pricePerGallon: p.price, roundTrip: state.roundTrip });
  const gallons = `${r.gallons.toFixed(1)} gallons`;
  el.resultCost.textContent = `${formatMoney(r.cost)} to ${destinationName(to)}${state.roundTrip ? ' and back' : ''}`;
  el.resultTrip.textContent = state.roundTrip
    ? `${r.miles.toFixed(1)} miles in total, ${formatDuration(route.seconds)} each way, using ${gallons}.`
    : `${miles.toFixed(1)} miles, ${formatDuration(route.seconds)}, using ${gallons}.`;
}

function renderResult() {
  const p = pricing();
  renderNumbers(p);
  renderPriceLine(p);
}

function render() {
  el.mpg.value = state.mpg;
  el.roundTrip.checked = state.roundTrip;
  renderResult();
  showNotice(state.priceWarning);
}

let map = null;
let routeLayer = null;
function renderMap(route) {
  if (!window.L) return;
  el.map.hidden = false;
  if (!map) {
    map = L.map(el.map, { zoomControl: false, attributionControl: false, scrollWheelZoom: false });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(map);
  }
  routeLayer?.remove();
  const latlngs = route.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
  const ends = { radius: 6, color: '#F7F6F1', weight: 2, fillOpacity: 1 };
  routeLayer = L.layerGroup([
    L.polyline(latlngs, { color: '#F7F6F1', weight: 8, opacity: .9 }),
    L.polyline(latlngs, { color: '#006747', weight: 4 }),
    L.circleMarker(latlngs[0], { ...ends, fillColor: '#006747' }),
    L.circleMarker(latlngs.at(-1), { ...ends, fillColor: '#FFCD00' }),
  ]).addTo(map);
  map.invalidateSize();
  map.fitBounds(L.latLngBounds(latlngs), { padding: [28, 28] });
}

/** The route no longer matches the places, so stop showing it. */
function forgetRoute() {
  state.route = null;
  el.map.hidden = true;
  renderResult();
}

// ---------- calculate ----------
async function resolvePlace(text, signal) {
  const [best] = await suggest(text, { signal, bias: state.bias });
  if (!best) throw new PlaceNotFoundError(text);
  return best;
}

function setBusy(busy) {
  el.calculate.disabled = busy;
  el.calculate.textContent = busy ? 'Finding the route…' : 'Calculate gas cost';
}

async function calculate() {
  showError(null);
  fromAutocomplete.cancel();
  toAutocomplete.cancel();
  const fromText = el.from.value.trim();
  const toText = el.to.value.trim();
  if (!fromText || !toText) { showError('Enter both a start and a destination.'); return; }

  setBusy(true);
  const signal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  try {
    if (!state.from) { state.from = await resolvePlace(fromText, signal); el.from.value = state.from.label; }
    if (!state.to) { state.to = await resolvePlace(toText, signal); el.to.value = state.to.label; }
    persist();

    const areas = [state.from, state.to].map((place) => areaFor(place)?.code);
    state.priceWarning = null;
    const [route] = await Promise.all([
      drivingRoute(state.from, state.to, { signal }),
      ensurePrices(areas, signal).catch((error) => { state.priceWarning = priceWarning(error); }),
    ]);
    state.route = route;
    render();
    renderMap(route);
  } catch (error) {
    showError(describe(error));
  } finally {
    setBusy(false);
  }
}

// ---------- settings ----------
function openSettings() {
  el.apiKey.value = state.apiKey === EIA_API_KEY ? '' : state.apiKey;
  el.settings.showModal();
}
el.openSettings.addEventListener('click', openSettings);
el.settings.addEventListener('close', async () => {
  if (el.settings.returnValue !== 'save') return;
  const key = el.apiKey.value.trim() || EIA_API_KEY;
  if (key === state.apiKey) return;
  state.apiKey = key;
  state.priceCache = {};
  persist();
  render();
  if (state.route && key) {
    const areas = [state.from, state.to].map((place) => areaFor(place)?.code);
    try { await ensurePrices(areas, AbortSignal.timeout(REQUEST_TIMEOUT_MS)); state.priceWarning = null; }
    catch (error) { state.priceWarning = priceWarning(error); }
    render();
  }
});

// ---------- wiring ----------
const fromAutocomplete = attachAutocomplete(el.from, el.fromList, {
  onSelect: (place) => { state.from = place; persist(); forgetRoute(); },
  onEdit: () => { state.from = null; forgetRoute(); },
});
const toAutocomplete = attachAutocomplete(el.to, el.toList, {
  onSelect: (place) => { state.to = place; persist(); forgetRoute(); },
  onEdit: () => { state.to = null; forgetRoute(); },
});
el.swap.addEventListener('click', () => {
  [state.from, state.to] = [state.to, state.from];
  [el.from.value, el.to.value] = [el.to.value, el.from.value];
  persist();
  forgetRoute();
});
el.roundTrip.addEventListener('change', () => { state.roundTrip = el.roundTrip.checked; persist(); renderResult(); });
el.mpg.addEventListener('input', () => {
  const value = Number(el.mpg.value);
  if (value > 0) { state.mpg = value; persist(); renderResult(); }
});
el.form.addEventListener('submit', (event) => { event.preventDefault(); calculate(); });

// ---------- start ----------
el.from.value = state.from?.label ?? '';
el.to.value = state.to?.label ?? '';
render();
if (state.from && state.to) calculate();
