import { ApiRequestError, fetchJson } from './http';

export interface RoutePoint {
  latitude: number;
  longitude: number;
}

export interface RouteEstimate {
  distanceMeters: number;
  durationSeconds: number;
  profile: 'driving-traffic';
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : null;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function parseRouteEstimateResponse(payload: unknown): RouteEstimate | null {
  const record = asRecord(payload);
  const routes = Array.isArray(record?.routes) ? record.routes : [];

  for (const route of routes) {
    const routeRecord = asRecord(route);
    const distanceMeters = asNumber(routeRecord?.distance);
    const durationSeconds = asNumber(routeRecord?.duration);
    if (distanceMeters !== undefined && durationSeconds !== undefined) {
      return { distanceMeters, durationSeconds, profile: 'driving-traffic' };
    }
  }

  return null;
}

function validPoint(point: RoutePoint): boolean {
  return (
    Number.isFinite(point.latitude) &&
    Number.isFinite(point.longitude) &&
    point.latitude >= -90 &&
    point.latitude <= 90 &&
    point.longitude >= -180 &&
    point.longitude <= 180
  );
}

export async function getRouteEstimate(input: {
  origin: RoutePoint;
  destination: RoutePoint;
  token: string;
}): Promise<RouteEstimate> {
  if (!input.token.trim()) {
    throw new ApiRequestError('Mapbox', 'unauthorized', 'Enter a Mapbox public token.');
  }
  if (!validPoint(input.origin) || !validPoint(input.destination)) {
    throw new ApiRequestError(
      'Mapbox',
      'bad_request',
      'Valid origin and destination coordinates are required for route calculation.',
    );
  }

  const coordinates = `${input.origin.longitude},${input.origin.latitude};${input.destination.longitude},${input.destination.latitude}`;
  const url = `https://api.mapbox.com/directions/v5/mapbox/driving-traffic/${coordinates}?overview=false&steps=false&alternatives=false&access_token=${encodeURIComponent(
    input.token.trim(),
  )}`;

  const payload = await fetchJson<unknown>({
    url,
    provider: 'Mapbox',
  });
  const estimate = parseRouteEstimateResponse(payload);
  if (!estimate) {
    throw new ApiRequestError(
      'Mapbox',
      'no_data',
      'Mapbox could not find a driving route between these points.',
    );
  }
  return estimate;
}

export async function testMapboxToken(token: string): Promise<void> {
  await getRouteEstimate({
    origin: { latitude: 43.6532, longitude: -79.3832 },
    destination: { latitude: 43.6777, longitude: -79.6248 },
    token,
  });
}
