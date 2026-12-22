// Véhicules M réso en direct, fournis par Bus Tracker (https://bus-tracker.fr),
// projet libre de Kevin Biojout sous licence GPL-3.0 :
// https://github.com/kevinbioj/bus-tracker-2
// L'API n'accepte pas les appels d'un autre site, d'où ce relais. Son cache limite
// le nombre de requêtes envoyées à Bus Tracker.

const API_URL = 'https://bus-tracker.fr/api';
const HEADERS = { 'User-Agent': 'GreLines (vehicules en direct)' };

// « M réso » dans Bus Tracker
const NETWORK_ID = 47;
const BOUNDS = { swLat: 44.7, swLon: 5.1, neLat: 45.7, neLon: 6.4 };

const VEHICLES_TTL_MS = 8000;
const JOURNEY_TTL_MS = 8000;
const TIMEOUT_MS = 8000;
const MAX_JOURNEYS = 200;

let vehicles = null;
let vehiclesInflight = null;
const journeys = new Map();

async function fetchJson(path) {
  const response = await fetch(`${API_URL}${path}`, { headers: HEADERS, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) {
    const error = new Error(`HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

// « TAG:SEM:ServiceJourney:… » et la ligne « C8 » donnent « SEM:C8 », l'identifiant de GreLines
export function toVehicle(marker) {
  const operator = String(marker.id).split(':')[1];
  if (!operator || !marker.lineNumber || !marker.position) return null;
  const { latitude, longitude, bearing, type } = marker.position;
  return {
    id: marker.id,
    line: `${operator}:${marker.lineNumber}`.toUpperCase(),
    lat: latitude,
    lon: longitude,
    bearing: typeof bearing === 'number' ? Math.round(bearing) : null,
    gps: type === 'GPS',
    number: marker.vehicleNumber ?? null,
  };
}

// Un bus suivi par GPS est aussi publié à sa position théorique : on garde le GPS
export function withoutGhosts(list) {
  const located = new Set(list.filter(vehicle => vehicle.gps).map(vehicle => vehicle.line));
  return list.filter(vehicle => vehicle.gps || !located.has(vehicle.line));
}

async function loadVehicles() {
  if (vehicles && Date.now() < vehicles.expires) return vehicles.value;
  vehiclesInflight ??= (async () => {
    try {
      const query = new URLSearchParams({ ...BOUNDS, networkId: NETWORK_ID });
      const data = await fetchJson(`/vehicle-journeys/markers?${query}`);
      const value = withoutGhosts((data.items ?? []).map(toVehicle).filter(Boolean));
      vehicles = { value, expires: Date.now() + VEHICLES_TTL_MS };
      return value;
    } finally {
      vehiclesInflight = null;
    }
  })();
  return vehiclesInflight;
}

async function loadJourney(id) {
  const known = journeys.get(id);
  if (known && Date.now() < known.expires) return known.value;
  const data = await fetchJson(`/vehicle-journeys/${encodeURIComponent(id)}`);
  const next = (data.calls ?? []).find(call => call.callStatus !== 'SKIPPED');
  const value = {
    destination: data.destination ?? null,
    nextStop: next ? { name: next.stopName, time: next.expectedTime ?? next.aimedTime ?? null } : null,
  };
  if (journeys.size >= MAX_JOURNEYS) journeys.clear();
  journeys.set(id, { value, expires: Date.now() + JOURNEY_TTL_MS });
  return value;
}

function sendJson(response, status, payload, headers = {}) {
  response.statusCode = status;
  response.setHeader('content-type', 'application/json; charset=utf-8');
  for (const [key, value] of Object.entries(headers)) response.setHeader(key, value);
  response.end(JSON.stringify(payload));
}

const CACHE = { 'Cache-Control': 'public, max-age=0, s-maxage=8, stale-while-revalidate=10' };

export default async function handler(request, response) {
  const params = new URL(request.url, 'http://localhost').searchParams;
  const resource = params.get('ressource');

  try {
    if (resource === 'vehicules') {
      const line = params.get('ligne')?.toUpperCase();
      const all = await loadVehicles();
      sendJson(response, 200, all.filter(vehicle => vehicle.line === line), CACHE);
      return;
    }
    if (resource === 'lignes') {
      const all = await loadVehicles();
      sendJson(response, 200, [...new Set(all.map(vehicle => vehicle.line))], CACHE);
      return;
    }
    if (resource === 'course') {
      const id = params.get('id') ?? '';
      if (!id.startsWith('TAG:') || id.length > 200) {
        sendJson(response, 400, { error: 'Course inconnue' });
        return;
      }
      sendJson(response, 200, await loadJourney(id), CACHE);
      return;
    }
    sendJson(response, 400, { error: 'Ressource inconnue', allowed: ['vehicules', 'lignes', 'course'] });
  } catch (error) {
    if (error.status === 404) {
      sendJson(response, 404, { error: 'Course terminée' });
      return;
    }
    sendJson(response, 502, { error: 'Bus Tracker injoignable' });
  }
}
