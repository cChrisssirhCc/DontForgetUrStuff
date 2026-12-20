import type { LocationFix } from './types';

export const EARTH_RADIUS_METERS = 6_371_000;
export const MAX_VALID_ACCURACY_METERS = 50;
export const MOVEMENT_DISTANCE_METERS = 100;
export const MOVEMENT_CONFIRMATIONS_REQUIRED = 3;

const DEG_TO_RAD = Math.PI / 180;

export interface BaselineLocation {
  latitude: number;
  longitude: number;
}

export function haversineDistanceMeters(a: BaselineLocation, b: BaselineLocation): number {
  const latitudeDelta = (b.latitude - a.latitude) * DEG_TO_RAD;
  const longitudeDelta = (b.longitude - a.longitude) * DEG_TO_RAD;
  const latitudeA = a.latitude * DEG_TO_RAD;
  const latitudeB = b.latitude * DEG_TO_RAD;

  const sinLatitude = Math.sin(latitudeDelta / 2);
  const sinLongitude = Math.sin(longitudeDelta / 2);
  const haversine =
    sinLatitude * sinLatitude +
    Math.cos(latitudeA) * Math.cos(latitudeB) * sinLongitude * sinLongitude;
  const centralAngle = 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
  return EARTH_RADIUS_METERS * centralAngle;
}

export function isValidAccuracy(accuracyMeters: number | null | undefined): boolean {
  return (
    typeof accuracyMeters === 'number' &&
    Number.isFinite(accuracyMeters) &&
    accuracyMeters > 0 &&
    accuracyMeters <= MAX_VALID_ACCURACY_METERS
  );
}

export function isBeyondMovementThreshold(distanceMeters: number): boolean {
  return distanceMeters > MOVEMENT_DISTANCE_METERS;
}

export interface MovementEvaluationInput {
  baseline: BaselineLocation;
  baselineCapturedAt: string;
  previousConfirmations: number;
  samples: LocationFix[];
}

export interface MovementEvaluation {
  confirmations: number;
  lastFix: LocationFix | null;
  lastValidDistanceMeters: number | null;
  triggered: boolean;
}

export function evaluateMovementSamples(input: MovementEvaluationInput): MovementEvaluation {
  const baselineCapturedAtMs = Date.parse(input.baselineCapturedAt);
  const orderedSamples = [...input.samples].sort((a, b) => a.timestamp - b.timestamp);
  let confirmations = Math.max(0, input.previousConfirmations);
  let lastFix: LocationFix | null = null;
  let lastValidDistanceMeters: number | null = null;

  for (const sample of orderedSamples) {
    if (Number.isFinite(baselineCapturedAtMs) && sample.timestamp < baselineCapturedAtMs) {
      continue;
    }

    lastFix = sample;

    if (!isValidAccuracy(sample.accuracyMeters)) {
      continue;
    }

    const distance = haversineDistanceMeters(input.baseline, {
      latitude: sample.latitude,
      longitude: sample.longitude,
    });
    lastValidDistanceMeters = distance;

    if (isBeyondMovementThreshold(distance)) {
      confirmations += 1;
      if (confirmations >= MOVEMENT_CONFIRMATIONS_REQUIRED) {
        return {
          confirmations,
          lastFix,
          lastValidDistanceMeters,
          triggered: true,
        };
      }
    } else {
      confirmations = 0;
    }
  }

  return {
    confirmations,
    lastFix,
    lastValidDistanceMeters,
    triggered: false,
  };
}

/**
 * Demo-only helper: produces three valid samples about 111 m north of the baseline.
 * These samples still go through the same movement evaluation path as real GPS fixes.
 */
export function createSyntheticMovementSamples(
  baseline: BaselineLocation,
  startTime: Date = new Date(),
): LocationFix[] {
  return [0, 1, 2].map((index) => ({
    latitude: baseline.latitude + 0.001,
    longitude: baseline.longitude,
    accuracyMeters: 5,
    timestamp: startTime.getTime() + index * 1000,
    mocked: true,
  }));
}
