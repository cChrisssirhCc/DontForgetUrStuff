import * as Location from 'expo-location';
import { Platform } from 'react-native';

import {
  getNotificationPermissionGranted,
  initializeNotifications,
  requestNotificationPermission,
} from './notifications';

export interface MonitoringPermissions {
  notifications: boolean;
  foregroundLocation: boolean;
  backgroundLocation: boolean;
  backgroundRequired: boolean;
}

async function readPermissions(): Promise<MonitoringPermissions> {
  const [notifications, foreground, background] = await Promise.all([
    getNotificationPermissionGranted(),
    Location.getForegroundPermissionsAsync(),
    Location.getBackgroundPermissionsAsync(),
  ]);

  return {
    notifications,
    foregroundLocation: foreground.granted,
    backgroundLocation: background.granted,
    backgroundRequired: Platform.OS !== 'android',
  };
}

export async function getMonitoringPermissions(): Promise<MonitoringPermissions> {
  return readPermissions();
}

export async function requestMonitoringPermissions(): Promise<MonitoringPermissions> {
  await initializeNotifications();

  const notifications = await requestNotificationPermission();

  let foreground = await Location.getForegroundPermissionsAsync();
  if (!foreground.granted) {
    foreground = await Location.requestForegroundPermissionsAsync();
  }

  if (Platform.OS !== 'android' && foreground.granted) {
    const currentBackground = await Location.getBackgroundPermissionsAsync();
    if (!currentBackground.granted) {
      await Location.requestBackgroundPermissionsAsync();
    }
  }

  return {
    notifications,
    foregroundLocation: foreground.granted,
    backgroundLocation: (await Location.getBackgroundPermissionsAsync()).granted,
    backgroundRequired: Platform.OS !== 'android',
  };
}

export function hasRequiredMonitoringPermissions(
  permissions: MonitoringPermissions,
): boolean {
  return (
    permissions.notifications &&
    permissions.foregroundLocation &&
    (!permissions.backgroundRequired || permissions.backgroundLocation)
  );
}

export function getMissingPermissionsMessage(
  permissions: MonitoringPermissions,
): string | null {
  const missing: string[] = [];
  if (!permissions.notifications) {
    missing.push('notifications');
  }
  if (!permissions.foregroundLocation) {
    missing.push('location');
  }
  if (permissions.backgroundRequired && !permissions.backgroundLocation) {
    missing.push('background location');
  }

  if (missing.length === 0) {
    return null;
  }
  return `Permission is required for ${missing.join(', ')} to keep the reminder running.`;
}
