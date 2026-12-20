import { ApiRequestError, fetchJson } from './http';

const AERODATABOX_HOST = 'aerodatabox.p.rapidapi.com';

export interface FlightLookupResult {
  flightNumber: string;
  airlineName?: string;
  departureAirportCode: string;
  departureAirportName: string;
  departureAirportTimeZone?: string;
  departureAirportLatitude?: number;
  departureAirportLongitude?: number;
  departureLocalDate: string;
  departureLocalTime: string;
  departureTerminal?: string;
}

export interface AirportLookupResult {
  code: string;
  name: string;
  timeZone?: string;
  latitude?: number;
  longitude?: number;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function parseLocalDateTime(value: string | undefined): {
  date: string;
  time: string;
} | null {
  const match = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(value ?? '');
  if (!match) {
    return null;
  }
  return { date: match[1], time: match[2] };
}

export function parseFlightLookupResponse(payload: unknown): FlightLookupResult[] {
  if (!Array.isArray(payload)) {
    return [];
  }

  const results: FlightLookupResult[] = [];
  const seen = new Set<string>();

  for (const item of payload) {
    const record = asRecord(item);
    if (!record || record.isCargo === true) {
      continue;
    }

    const departure = asRecord(record.departure);
    const airport = asRecord(departure?.airport);
    const scheduled = asRecord(departure?.scheduledTime);
    const airportLocation = asRecord(airport?.location);
    const airline = asRecord(record.airline);
    const flightNumber = asString(record.number);
    const airportCode = asString(airport?.iata) ?? asString(airport?.icao);
    const local = parseLocalDateTime(asString(scheduled?.local));

    if (!flightNumber || !airportCode || !local) {
      continue;
    }

    const key = `${flightNumber}|${airportCode}|${local.date}|${local.time}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);

    results.push({
      flightNumber,
      airlineName: asString(airline?.name),
      departureAirportCode: airportCode,
      departureAirportName:
        asString(airport?.name) ?? asString(airport?.shortName) ?? airportCode,
      departureAirportTimeZone: asString(airport?.timeZone),
      departureAirportLatitude: asNumber(airportLocation?.lat),
      departureAirportLongitude: asNumber(airportLocation?.lon),
      departureLocalDate: local.date,
      departureLocalTime: local.time,
      departureTerminal: asString(departure?.terminal),
    });
  }

  return results.sort((a, b) =>
    `${a.departureLocalDate} ${a.departureLocalTime}`.localeCompare(
      `${b.departureLocalDate} ${b.departureLocalTime}`,
    ),
  );
}

export function parseAirportLookupResponse(
  payload: unknown,
  fallbackCode?: string,
): AirportLookupResult | null {
  const record = asRecord(payload);
  if (!record) {
    return null;
  }

  const code =
    asString(record.iata) ?? asString(record.icao) ?? fallbackCode?.toUpperCase();
  if (!code) {
    return null;
  }

  const location = asRecord(record.location);
  return {
    code,
    name: asString(record.fullName) ?? asString(record.shortName) ?? code,
    timeZone: asString(record.timeZone),
    latitude: asNumber(location?.lat),
    longitude: asNumber(location?.lon),
  };
}

function aerodataboxHeaders(apiKey: string): Record<string, string> {
  return {
    'X-RapidAPI-Key': apiKey,
    'X-RapidAPI-Host': AERODATABOX_HOST,
  };
}

export async function lookupFlightsByNumber(input: {
  flightNumber: string;
  date: string;
  apiKey: string;
}): Promise<FlightLookupResult[]> {
  const flightNumber = input.flightNumber.replace(/\s+/g, '').toUpperCase();
  if (!flightNumber) {
    throw new ApiRequestError(
      'AeroDataBox',
      'bad_request',
      'Enter a flight number to look up.',
    );
  }

  const url = `https://${AERODATABOX_HOST}/flights/number/${encodeURIComponent(
    flightNumber,
  )}/${encodeURIComponent(input.date)}`;
  const payload = await fetchJson<unknown>({
    url,
    provider: 'AeroDataBox',
    headers: aerodataboxHeaders(input.apiKey),
  });
  return parseFlightLookupResponse(payload);
}

export async function lookupAirportByCode(input: {
  code: string;
  apiKey: string;
}): Promise<AirportLookupResult> {
  const code = input.code.trim().toUpperCase();
  if (!code) {
    throw new ApiRequestError(
      'AeroDataBox',
      'bad_request',
      'Enter a departure airport code first.',
    );
  }

  const codeType = code.length === 4 ? 'icao' : 'iata';
  const url = `https://${AERODATABOX_HOST}/airports/${codeType}/${encodeURIComponent(
    code,
  )}`;
  const payload = await fetchJson<unknown>({
    url,
    provider: 'AeroDataBox',
    headers: aerodataboxHeaders(input.apiKey),
  });
  const airport = parseAirportLookupResponse(payload, code);
  if (!airport) {
    throw new ApiRequestError(
      'AeroDataBox',
      'no_data',
      'AeroDataBox returned no airport data for that code.',
    );
  }
  return airport;
}

export async function testFlightApiKey(apiKey: string): Promise<void> {
  await lookupAirportByCode({ code: 'YYZ', apiKey });
}
