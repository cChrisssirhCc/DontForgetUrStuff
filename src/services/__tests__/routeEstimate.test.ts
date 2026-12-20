import { parseRouteEstimateResponse } from '../routeEstimate';

describe('Mapbox Directions parsing', () => {
  it('returns distance and traffic-aware duration from the first route', () => {
    expect(
      parseRouteEstimateResponse({
        code: 'Ok',
        routes: [{ distance: 24831.4, duration: 1875.2 }],
      }),
    ).toEqual({
      distanceMeters: 24831.4,
      durationSeconds: 1875.2,
      profile: 'driving-traffic',
    });
  });

  it('returns null when no route is present', () => {
    expect(parseRouteEstimateResponse({ code: 'NoRoute', routes: [] })).toBeNull();
    expect(parseRouteEstimateResponse(null)).toBeNull();
  });
});
