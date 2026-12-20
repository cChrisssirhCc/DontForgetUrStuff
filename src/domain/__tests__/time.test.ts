import {
  calculateReminderTiming,
  getFutureReminderTimes,
  getNextReminderAt,
  isDue,
  isPast,
  isValidTimeZone,
  localDepartureToUtc,
} from '../time';

describe('localDepartureToUtc', () => {
  it('converts an airport-local departure time to UTC', () => {
    expect(localDepartureToUtc('2026-01-15', '15:00', 'America/Toronto')).toBe(
      '2026-01-15T20:00:00.000Z',
    );
  });

  it('handles a flight that departs just after local midnight', () => {
    expect(localDepartureToUtc('2026-01-16', '00:30', 'Asia/Tokyo')).toBe(
      '2026-01-15T15:30:00.000Z',
    );
  });

  it('uses the summer offset after a daylight-saving change', () => {
    expect(localDepartureToUtc('2026-03-08', '15:00', 'America/New_York')).toBe(
      '2026-03-08T19:00:00.000Z',
    );
  });

  it('rejects a local time that does not exist during a daylight-saving jump', () => {
    expect(() => localDepartureToUtc('2026-03-08', '02:30', 'America/New_York')).toThrow(
      /does not exist/,
    );
  });

  it('rejects an invalid time zone and malformed input', () => {
    expect(isValidTimeZone('America/Toronto')).toBe(true);
    expect(isValidTimeZone('Not/A_Real_Zone')).toBe(false);
    expect(() => localDepartureToUtc('01/15/2026', '15:00', 'America/Toronto')).toThrow();
    expect(() => localDepartureToUtc('2026-01-15', '3pm', 'America/Toronto')).toThrow();
    expect(() => localDepartureToUtc('2026-01-15', '15:00', 'Not/A_Real_Zone')).toThrow();
  });
});

describe('calculateReminderTiming', () => {
  it('subtracts three hours and the route duration', () => {
    expect(calculateReminderTiming('2026-01-15T20:00:00.000Z', 45)).toEqual({
      departureTimeUtc: '2026-01-15T20:00:00.000Z',
      estimatedTravelSeconds: 2700,
      scheduledStartTimeUtc: '2026-01-15T16:15:00.000Z',
    });
  });

  it('crosses into the previous UTC day when needed', () => {
    expect(calculateReminderTiming('2026-01-16T02:00:00.000Z', 30).scheduledStartTimeUtc).toBe(
      '2026-01-15T22:30:00.000Z',
    );
  });

  it('rejects invalid route durations', () => {
    expect(() => calculateReminderTiming('2026-01-15T20:00:00.000Z', -1)).toThrow();
    expect(() => calculateReminderTiming('2026-01-15T20:00:00.000Z', 12.5)).toThrow();
  });
});

describe('time comparisons', () => {
  it('distinguishes past and due timestamps', () => {
    const now = new Date('2026-01-15T16:15:00.000Z');
    expect(isPast('2026-01-15T16:14:59.999Z', now)).toBe(true);
    expect(isPast('2026-01-15T16:15:00.000Z', now)).toBe(false);
    expect(isDue('2026-01-15T16:15:00.000Z', now)).toBe(true);
    expect(isDue('2026-01-15T16:15:00.001Z', now)).toBe(false);
  });
});

describe('periodic reminder times', () => {
  const startedAt = '2026-01-15T16:00:00.000Z';

  it('returns the next 30-minute boundary after the supplied time', () => {
    expect(getNextReminderAt(startedAt, new Date('2026-01-15T16:00:00.000Z'))).toBe(
      '2026-01-15T16:30:00.000Z',
    );
    expect(getNextReminderAt(startedAt, new Date('2026-01-15T16:29:59.999Z'))).toBe(
      '2026-01-15T16:30:00.000Z',
    );
    expect(getNextReminderAt(startedAt, new Date('2026-01-15T16:30:00.000Z'))).toBe(
      '2026-01-15T17:00:00.000Z',
    );
  });

  it('builds future reminder slots without the immediate reminder', () => {
    expect(
      getFutureReminderTimes(startedAt, new Date('2026-01-15T16:00:00.000Z'), 2),
    ).toEqual([
      '2026-01-15T16:30:00.000Z',
      '2026-01-15T17:00:00.000Z',
      '2026-01-15T17:30:00.000Z',
      '2026-01-15T18:00:00.000Z',
    ]);
  });

  it('skips slots that have already passed when rescheduling', () => {
    expect(
      getFutureReminderTimes(startedAt, new Date('2026-01-15T16:45:00.000Z'), 1),
    ).toEqual([
      '2026-01-15T17:00:00.000Z',
      '2026-01-15T17:30:00.000Z',
    ]);
  });
});
