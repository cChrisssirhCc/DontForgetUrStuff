import { parseNewTaskInput } from '../taskInput';

describe('parseNewTaskInput', () => {
  it('normalizes the form input and calculates the reminder timing', () => {
    const parsed = parseNewTaskInput({
      flightNumber: ' ac 101 ',
      flightDate: '2026-01-15',
      departureAirportCode: 'yyz',
      departureAirportName: ' Toronto Pearson ',
      departureTimeLocal: '15:00',
      departureTimeZone: 'America/Toronto',
      travelMinutes: 45,
    });

    expect(parsed.input.flightNumber).toBe('AC101');
    expect(parsed.input.departureAirportCode).toBe('YYZ');
    expect(parsed.input.departureAirportName).toBe('Toronto Pearson');
    expect(parsed.departureTimeUtc).toBe('2026-01-15T20:00:00.000Z');
    expect(parsed.scheduledStartTimeUtc).toBe('2026-01-15T16:15:00.000Z');
    expect(parsed.estimatedTravelSeconds).toBe(2700);
  });

  it('rejects invalid flight, airport, time zone, and duration inputs', () => {
    const base = {
      flightNumber: 'AC101',
      flightDate: '2026-01-15',
      departureAirportCode: 'YYZ',
      departureTimeLocal: '15:00',
      departureTimeZone: 'America/Toronto',
      travelMinutes: 45,
    };
    expect(() => parseNewTaskInput({ ...base, flightNumber: 'A' })).toThrow(/Flight number/);
    expect(() => parseNewTaskInput({ ...base, departureAirportCode: 'YY' })).toThrow(/Airport code/);
    expect(() => parseNewTaskInput({ ...base, departureTimeZone: 'Mars/Olympus' })).toThrow(
      /time zone/,
    );
    expect(() => parseNewTaskInput({ ...base, travelMinutes: 1.5 })).toThrow(/whole number/);
  });
});
