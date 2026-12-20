import {
  parseAirportLookupResponse,
  parseFlightLookupResponse,
} from '../flightLookup';

describe('AeroDataBox flight parsing', () => {
  it('parses departure airport time, time zone, and coordinates', () => {
    const result = parseFlightLookupResponse([
      {
        number: 'AC101',
        airline: { name: 'Air Canada' },
        departure: {
          airport: {
            iata: 'YYZ',
            name: 'Toronto Pearson International Airport',
            timeZone: 'America/Toronto',
            location: { lat: 43.6777, lon: -79.6248 },
          },
          scheduledTime: {
            local: '2026-12-20 15:00-05:00',
            utc: '2026-12-20 20:00Z',
          },
          terminal: '1',
        },
        isCargo: false,
      },
    ]);

    expect(result).toEqual([
      {
        flightNumber: 'AC101',
        airlineName: 'Air Canada',
        departureAirportCode: 'YYZ',
        departureAirportName: 'Toronto Pearson International Airport',
        departureAirportTimeZone: 'America/Toronto',
        departureAirportLatitude: 43.6777,
        departureAirportLongitude: -79.6248,
        departureLocalDate: '2026-12-20',
        departureLocalTime: '15:00',
        departureTerminal: '1',
      },
    ]);
  });

  it('drops cargo flights and malformed entries', () => {
    const result = parseFlightLookupResponse([
      { number: 'FX1', isCargo: true, departure: {} },
      { number: 'BAD', departure: { airport: { iata: 'YYZ' } } },
    ]);
    expect(result).toEqual([]);
  });

  it('returns an empty list for a no-content response', () => {
    expect(parseFlightLookupResponse(null)).toEqual([]);
  });

  it('parses an airport response with time zone and coordinates', () => {
    expect(
      parseAirportLookupResponse({
        iata: 'YYZ',
        fullName: 'Toronto Pearson International Airport',
        timeZone: 'America/Toronto',
        location: { lat: 43.6777, lon: -79.6248 },
      }),
    ).toEqual({
      code: 'YYZ',
      name: 'Toronto Pearson International Airport',
      timeZone: 'America/Toronto',
      latitude: 43.6777,
      longitude: -79.6248,
    });
  });
});
