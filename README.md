# Gas calculator

Live at <https://luketrusheim.com/gas-calculator/>.

One question, answered: **how much will gas cost to drive from A to B in a 2026 Camry XSE?**

Type two places, press **Calculate gas cost**, and you get the cost, distance,
drive time, and gallons, priced with this week's regular-gasoline average
for where you're driving.

## How it works

Everything runs in the browser. There is no backend and no build step.

| Step | Service | Notes |
|------|---------|-------|
| Place search | [Photon](https://photon.komoot.io) (OpenStreetMap data) | Suggestions as you type, biased toward your location (or California if you decline). US results only. No key. |
| Driving distance | [OSRM](https://project-osrm.org) public router | Real road route, drawn on the map. No key. |
| Gas price | [U.S. EIA](https://www.eia.gov/petroleum/gasdiesel/) weekly retail prices | Uses the free API key in `src/config.js`; visitors can paste their own. |

The price is chosen from the most specific EIA area covering each end of the trip, then the two are averaged:

- **Los Angeles** (Los Angeles, Orange, Ventura counties) and **San Francisco** (Alameda, Contra Costa, Marin, San Francisco, San Mateo counties)
- **California** statewide for everywhere else in the state
- **West Coast outside California** for Nevada, Oregon, Arizona, Alaska and Hawaii; **Washington** and **Seattle** have their own series
- **U.S. average** for anything else

If the EIA can't be reached, the app falls back to a saved California average. Either way you can press **Change the price** and type your own price.

Fuel economy defaults to the EPA combined rating for the XSE FWD (47 city / 45 highway / 46 combined). The hybrid Camry does slightly worse on the highway than in town, so 45 is a better number for long freeway trips.

## Running it

Module scripts won't load from a `file://` URL, so serve the folder:

```bash
python3 -m http.server 8000
```

Then open <http://localhost:8000>. Any static host works the same way (GitHub Pages, for example).

Tests use Node's built-in runner and need no dependencies:

```bash
npm test
```

## The EIA key

A key is built in (`src/config.js`) so live prices work out of the box. EIA keys are free and only unlock public data, but anyone who can read the source can use it, so swap it or move it out of the repo before publishing this somewhere public. To use a different key without editing code, press **Use your own EIA key**, paste it, save; it's stored in your browser's `localStorage` and only ever sent to `api.eia.gov`. Prices are cached for 24 hours; the EIA publishes new figures on Mondays.

## Limits worth knowing

- Photon and OSRM are public demo servers: fair use, no uptime guarantee, roughly one request per second. Fine for a personal tool.
- Riverside and San Bernardino counties are only partly inside the EIA's Los Angeles area, so they use the statewide figure (the difference is under 1%).
- The two end-point prices are averaged evenly, not weighted by how much of the route lies in each area.

## Credits

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors · Routing by OSRM · Search by Photon · Fuel prices by the U.S. Energy Information Administration · Map rendering by [Leaflet](https://leafletjs.com).
