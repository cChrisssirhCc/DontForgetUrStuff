import {
  createSyntheticMovementSamples,
  evaluateMovementSamples,
  haversineDistanceMeters,
  isBeyondMovementThreshold,
  isValidAccuracy,
} from '../location';
import type { LocationFix } from '../types';

const baseline = { latitude: 43.6532, longitude: -79.3832 };
const baselineCapturedAt = '2026-01-15T16:00:00.000Z';
const baseTime = Date.parse(baselineCapturedAt);

function sample(latitudeOffset: number, accuracyMeters: number | null, offsetSeconds = 0): LocationFix {
  return {
    latitude: baseline.latitude + latitudeOffset,
    longitude: baseline.longitude,
    accuracyMeters,
    timestamp: baseTime + offsetSeconds * 1000,
  };
}

describe('haversineDistanceMeters', () => {
  it('returns a plausible distance for a small latitude change', () => {
    expect(
      haversineDistanceMeters(baseline, {
        latitude: baseline.latitude + 0.001,
        longitude: baseline.longitude,
      }),
    ).toBeCloseTo(111.2, 0);
  });
});

describe('accuracy filtering', () => {
  it('accepts 50 m or better and rejects worse or missing accuracy', () => {
    expect(isValidAccuracy(5)).toBe(true);
    expect(isValidAccuracy(50)).toBe(true);
    expect(isValidAccuracy(50.01)).toBe(false);
    expect(isValidAccuracy(null)).toBe(false);
    expect(isValidAccuracy(undefined)).toBe(false);
  });
});

describe('movement threshold', () => {
  it('requires a distance strictly greater than 100 m', () => {
    expect(isBeyondMovementThreshold(100)).toBe(false);
    expect(isBeyondMovementThreshold(100.0001)).toBe(true);
    expect(isBeyondMovementThreshold(101)).toBe(true);
  });
});

describe('movement evaluation', () => {
  it('requires three consecutive valid samples beyond 100 m', () => {
    const two = evaluateMovementSamples({
      baseline,
      baselineCapturedAt,
      previousConfirmations: 0,
      samples: [sample(0.001, 5, 1), sample(0.001, 5, 2)],
    });
    expect(two.triggered).toBe(false);
    expect(two.confirmations).toBe(2);

    const three = evaluateMovementSamples({
      baseline,
      baselineCapturedAt,
      previousConfirmations: two.confirmations,
      samples: [sample(0.001, 5, 3)],
    });
    expect(three.triggered).toBe(true);
    expect(three.confirmations).toBe(3);
  });

  it('ignores low-accuracy samples without breaking the valid streak', () => {
    const result = evaluateMovementSamples({
      baseline,
      baselineCapturedAt,
      previousConfirmations: 0,
      samples: [
        sample(0.001, 5, 1),
        sample(0.001, 5, 2),
        sample(0.001, 80, 3),
        sample(0.001, 5, 4),
      ],
    });
    expect(result.triggered).toBe(true);
    expect(result.confirmations).toBe(3);
  });

  it('resets the streak on a valid sample within 100 m', () => {
    const result = evaluateMovementSamples({
      baseline,
      baselineCapturedAt,
      previousConfirmations: 0,
      samples: [
        sample(0.001, 5, 1),
        sample(0.001, 5, 2),
        sample(0.0005, 5, 3),
        sample(0.001, 5, 4),
        sample(0.001, 5, 5),
      ],
    });
    expect(result.triggered).toBe(false);
    expect(result.confirmations).toBe(2);
  });

  it('ignores samples taken before the baseline was captured', () => {
    const result = evaluateMovementSamples({
      baseline,
      baselineCapturedAt,
      previousConfirmations: 0,
      samples: [0, 1, 2].map((index) => ({
        ...sample(0.001, 5),
        timestamp: baseTime - (3 - index) * 1000,
      })),
    });
    expect(result.triggered).toBe(false);
    expect(result.confirmations).toBe(0);
    expect(result.lastFix).toBeNull();
  });

  it('never triggers on repeated low-accuracy locations', () => {
    const result = evaluateMovementSamples({
      baseline,
      baselineCapturedAt,
      previousConfirmations: 0,
      samples: [0, 1, 2, 3].map((index) => sample(0.001, 51, index + 1)),
    });
    expect(result.triggered).toBe(false);
    expect(result.confirmations).toBe(0);
  });
});

describe('demo movement samples', () => {
  it('creates three valid locations beyond the threshold', () => {
    const samples = createSyntheticMovementSamples(baseline, new Date(baseTime));
    expect(samples).toHaveLength(3);
    expect(samples.every((item) => isValidAccuracy(item.accuracyMeters))).toBe(true);
    const result = evaluateMovementSamples({
      baseline,
      baselineCapturedAt,
      previousConfirmations: 0,
      samples,
    });
    expect(result.triggered).toBe(true);
  });
});
