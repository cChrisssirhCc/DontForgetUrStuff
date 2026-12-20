import * as Location from 'expo-location';
import { PermissionsAndroid, Platform } from 'react-native';

import { getAlarmPermissionStatus } from './alarm';

export {
  openAlarmSettings,
  openFullScreenIntentSettings,
  requestAlarmPermission,
} from './alarm';

export interface MonitoringPermissions {
  notifications: boolean;
  foregroundLocation: boolean;
  backgroundLocation: boolean;
  backgroundRequired: boolean;
  exactAlarm: boolean;
  fullScreenIntent: boolean;
}

async function getNotificationPermissionGranted(): Promise<boolean> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) {
    return true;
  }
  return PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  );
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) {
    return true;
  }
  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
  );
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

export async function requestLocationPermission(): Promise<void> {
  let foreground = await Location.getForegroundPermissionsAsync();
  if (!foreground.granted) {
    foreground = await Location.requestForegroundPermissionsAsync();
  }

  if (Platform.OS !== 'android' && foreground.granted) {
    const background = await Location.getBackgroundPermissionsAsync();
    if (!background.granted) {
      await Location.requestBackgroundPermissionsAsync();
    }
  }
}

async function readPermissions(): Promise<MonitoringPermissions> {
  const [notifications, foreground, background, alarm] = await Promise.all([
    getNotificationPermissionGranted(),
    Location.getForegroundPermissionsAsync(),
    Location.getBackgroundPermissionsAsync(),
    getAlarmPermissionStatus(),
  ]);

  return {
    notifications,
    foregroundLocation: foreground.granted,
    backgroundLocation: background.granted,
    backgroundRequired: Platform.OS !== 'android',
    exactAlarm: alarm.canScheduleExactAlarms,
    fullScreenIntent: alarm.canUseFullScreenIntent ?? true,
  };
}

export async function getMonitoringPermissions(): Promise<MonitoringPermissions> {
  return readPermissions();
}

export function hasRequiredMonitoringPermissions(
  permissions: MonitoringPermissions,
): boolean {
  return (
    permissions.notifications &&
    permissions.foregroundLocation &&
    permissions.exactAlarm &&
    (!permissions.backgroundRequired || permissions.backgroundLocation)
  );
}

export function hasFullScreenAlarmPermission(
  permissions: MonitoringPermissions,
): boolean {
  return permissions.fullScreenIntent;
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
  if (!permissions.exactAlarm) {
    missing.push('Alarms & reminders');
  }

  if (missing.length === 0) {
    return null;
  }
  return `Permission is required for ${missing.join(', ')} to run the alarm.`;
}
