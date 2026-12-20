import * as Location from 'expo-location';
import { Platform } from 'react-native';

export const LOCATION_TASK_NAME = 'dontforgeturstuff-location-monitoring';

export async function hasLocationMonitoringStarted(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK_NAME);
  } catch {
    return false;
  }
}

export async function startLocationMonitoring(flightNumber: string): Promise<void> {
  if (await hasLocationMonitoringStarted()) {
    return;
  }

  const options: Location.LocationTaskOptions = {
    accuracy: Location.Accuracy.High,
    timeInterval: 15_000,
    distanceInterval: 20,
    deferredUpdatesInterval: 0,
    mayShowUserSettingsDialog: false,
    showsBackgroundLocationIndicator: true,
    pausesUpdatesAutomatically: false,
  };

  if (Platform.OS === 'android') {
    // Android uses a location foreground service. It keeps monitoring alive while
    // the app is in the background and shows the required persistent notification.
    options.foregroundService = {
      notificationTitle: 'DontForgetUrStuff is checking your location',
      notificationBody: `Monitoring when you leave the starting point for ${flightNumber}.`,
      notificationColor: '#F5A524',
      killServiceOnDestroy: false,
    };
  }

  await Location.startLocationUpdatesAsync(LOCATION_TASK_NAME, options);
}

export async function stopLocationMonitoring(): Promise<void> {
  try {
    if (await hasLocationMonitoringStarted()) {
      await Location.stopLocationUpdatesAsync(LOCATION_TASK_NAME);
    }
  } catch (error) {
    console.warn('[location] Failed to stop location updates', error);
  }
}
