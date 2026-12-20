import {
  calculateReminderTiming,
  isValidTimeZone,
  localDepartureToUtc,
} from './time';
import type { NewTaskInput } from './types';

export interface ParsedTaskInput {
  input: NewTaskInput;
  departureTimeUtc: string;
  scheduledStartTimeUtc: string;
  estimatedTravelSeconds: number;
}

export function normalizeNewTaskInput(input: NewTaskInput): NewTaskInput {
  return {
    flightNumber: input.flightNumber.replace(/\s+/g, '').trim().toUpperCase(),
    flightDate: input.flightDate.trim(),
    departureAirportCode: input.departureAirportCode.trim().toUpperCase(),
    departureAirportName: input.departureAirportName?.trim() || undefined,
    departureTimeLocal: input.departureTimeLocal.trim(),
    departureTimeZone: input.departureTimeZone.trim(),
    travelMinutes: input.travelMinutes,
  };
}

export function parseNewTaskInput(input: NewTaskInput): ParsedTaskInput {
  const normalized = normalizeNewTaskInput(input);

  if (!/^[A-Z0-9]{2,8}$/.test(normalized.flightNumber)) {
    throw new Error('Flight number must contain 2 to 8 letters or digits.');
  }
  if (!/^[A-Z0-9]{3,4}$/.test(normalized.departureAirportCode)) {
    throw new Error('Airport code must contain 3 or 4 letters or digits.');
  }
  if (!isValidTimeZone(normalized.departureTimeZone)) {
    throw new Error('Departure time zone must be a valid IANA time zone.');
  }
  if (!Number.isInteger(normalized.travelMinutes)) {
    throw new Error('Travel time must be a whole number of minutes.');
  }

  const departureTimeUtc = localDepartureToUtc(
    normalized.flightDate,
    normalized.departureTimeLocal,
    normalized.departureTimeZone,
  );
  const timing = calculateReminderTiming(departureTimeUtc, normalized.travelMinutes);

  return {
    input: normalized,
    departureTimeUtc: timing.departureTimeUtc,
    scheduledStartTimeUtc: timing.scheduledStartTimeUtc,
    estimatedTravelSeconds: timing.estimatedTravelSeconds,
  };
}
