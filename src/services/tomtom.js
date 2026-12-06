export const tomtomKey = process.env.REACT_APP_TOMTOM_API_KEY || "JXPnqva3lZanMKstFTttkppZnHor4IXr";

async function requestTomTom(path, params, signal) {
  const query = new URLSearchParams({ ...params, key: tomtomKey });
  const response = await fetch(`https://api.tomtom.com/${path}?${query}`, { signal });
  if (!response.ok) throw new Error('TomTom mapping service is unavailable. Try again in a moment.');
  return response.json();
}

export async function geocodePickup(address, signal) {
  if (!address?.trim()) throw new Error('Enter a pickup address or landmark.');
  const { results } = await requestTomTom(`search/2/search/${encodeURIComponent(address.trim())}.json`, {
    limit: '3', lat: '28.6139', lon: '77.209', countrySet: 'IN', idxSet: 'POI,PAD,Str,Xstr,Addr',
  }, signal);
  const match = results?.find(({ position }) => Number.isFinite(position?.lon) && Number.isFinite(position?.lat));
  if (!match) throw new Error('Pickup address could not be found. Enter a street address or landmark.');
  return { address: match.address.freeformAddress || address, latitude: match.position.lat, longitude: match.position.lon };
}

export async function getRoadRoute(positions, { signal, routeType = 'fastest' } = {}) {
  const waypoints = positions.map(([lng, lat]) => `${lat},${lng}`).join(':');
  const { routes } = await requestTomTom(`routing/1/calculateRoute/${waypoints}/json`, {
    traffic: 'true', routeType, travelMode: 'car', routeRepresentation: 'polyline',
  }, signal);
  const route = routes?.[0];
  const coordinates = route?.legs?.flatMap(({ points }) => points.map(({ longitude, latitude }) => [longitude, latitude]));
  const duration = route?.summary?.travelTimeInSeconds;
  const distance = route?.summary?.lengthInMeters;
  if (!coordinates || coordinates.length < 2 || !Number.isFinite(duration) || !Number.isFinite(distance)) {
    throw new Error('No drivable route was returned for this pickup.');
  }
  return { coordinates, duration_seconds: Math.max(1, duration), distance_meters: distance, legs: route.legs.map(({ summary }) => summary) };
}
