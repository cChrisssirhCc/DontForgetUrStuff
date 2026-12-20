import { DateTime } from 'luxon';

export const REMINDER_LEAD_SECONDS = 3 * 60 * 60;
export const PERIODIC_REMINDER_INTERVAL_SECONDS = 30 * 60;
export const REMINDER_BATCH_HORIZON_HOURS = 24;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^\d{2}:\d{2}$/;

function toIso(dt: DateTime, label: string): string {
  if (!dt.isValid) {
    throw new Error(`Invalid ${label}: ${dt.invalidReason ?? 'unknown error'}`);
  }
  const iso = dt.toUTC().toISO();
  if (!iso) {
    throw new Error(`Unable to format ${label} as ISO 8601`);
  }
  return iso;
}

export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone.trim()) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function localDepartureToUtc(date: string, time: string, timeZone: string): string {
  if (!DATE_PATTERN.test(date)) {
    throw new Error('Flight date must use YYYY-MM-DD format.');
  }
  if (!TIME_PATTERN.test(time)) {
    throw new Error('Departure time must use HH:mm format.');
  }
  if (!isValidTimeZone(timeZone)) {
    throw new Error('Departure time zone must be a valid IANA time zone.');
  }

  const requestedLocalTime = `${date} ${time}`;
  const dt = DateTime.fromFormat(requestedLocalTime, 'yyyy-MM-dd HH:mm', {
    zone: timeZone,
  });

  if (!dt.isValid) {
    throw new Error('Departure date or time is not valid.');
  }

  // Luxon shifts wall-clock times that do not exist during a daylight-saving jump.
  // Reject such inputs instead of silently scheduling a different time.
  if (dt.toFormat('yyyy-MM-dd HH:mm') !== requestedLocalTime) {
    throw new Error('That local departure time does not exist in the selected time zone.');
  }

  return toIso(dt, 'departure time');
}

export function calculateReminderTiming(
  departureTimeUtc: string,
  travelMinutes: number,
): {
  departureTimeUtc: string;
  estimatedTravelSeconds: number;
  scheduledStartTimeUtc: string;
} {
  if (!Number.isInteger(travelMinutes) || travelMinutes < 0 || travelMinutes > 1440) {
    throw new Error('Travel time must be a whole number between 0 and 1440 minutes.');
  }

  const departure = DateTime.fromISO(departureTimeUtc, { zone: 'utc' });
  if (!departure.isValid) {
    throw new Error('Departure time UTC is not valid.');
  }

  const estimatedTravelSeconds = travelMinutes * 60;
  const start = departure.minus({
    seconds: REMINDER_LEAD_SECONDS + estimatedTravelSeconds,
  });

  return {
    departureTimeUtc: toIso(departure, 'departure time'),
    estimatedTravelSeconds,
    scheduledStartTimeUtc: toIso(start, 'reminder start time'),
  };
}

export function isPast(iso: string, now: Date = new Date()): boolean {
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) {
    return false;
  }
  return now.getTime() > timestamp;
}

export function isDue(iso: string, now: Date = new Date()): boolean {
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) {
    return false;
  }
  return now.getTime() >= timestamp;
}

export function getNextReminderAt(
  monitoringStartedAtUtc: string,
  now: Date = new Date(),
): string | null {
  const start = DateTime.fromISO(monitoringStartedAtUtc, { zone: 'utc' });
  if (!start.isValid) {
    return null;
  }

  const elapsedMs = Math.max(0, now.getTime() - start.toMillis());
  const nextIndex = Math.floor(elapsedMs / (PERIODIC_REMINDER_INTERVAL_SECONDS * 1000)) + 1;
  return toIso(start.plus({ seconds: nextIndex * PERIODIC_REMINDER_INTERVAL_SECONDS }), 'next reminder');
}

export function getFutureReminderTimes(
  monitoringStartedAtUtc: string,
  after: Date = new Date(),
  horizonHours: number = REMINDER_BATCH_HORIZON_HOURS,
): string[] {
  const start = DateTime.fromISO(monitoringStartedAtUtc, { zone: 'utc' });
  if (!start.isValid) {
    return [];
  }

  const intervalMs = PERIODIC_REMINDER_INTERVAL_SECONDS * 1000;
  const startMs = start.toMillis();
  const afterMs = Math.max(after.getTime(), startMs);
  const horizonMs = afterMs + horizonHours * 60 * 60 * 1000;
  const firstIndex = Math.floor((afterMs - startMs) / intervalMs) + 1;
  const lastIndex = Math.floor((horizonMs - startMs) / intervalMs);

  const times: string[] = [];
  for (let index = firstIndex; index <= lastIndex; index += 1) {
    times.push(
      toIso(start.plus({ seconds: index * PERIODIC_REMINDER_INTERVAL_SECONDS }), 'reminder time'),
    );
  }
  return times;
}

export function addSeconds(iso: string, seconds: number): string {
  const dt = DateTime.fromISO(iso, { zone: 'utc' });
  if (!dt.isValid) {
    throw new Error('Invalid UTC timestamp.');
  }
  return toIso(dt.plus({ seconds }), 'timestamp');
}
