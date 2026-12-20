import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import {
  getFutureReminderTimes,
  getNextReminderAt,
  REMINDER_BATCH_HORIZON_HOURS,
} from '@/domain/time';

export const REMINDER_CHANNEL_ID = 'reminders';
export const REMINDER_CATEGORY_ID = 'item-check-reminder';
export const DISMISS_ACTION_ID = 'dismiss-reminder';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    priority: Notifications.AndroidNotificationPriority.MAX,
  }),
});

let initializationPromise: Promise<void> | null = null;

async function initialize(): Promise<void> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(REMINDER_CHANNEL_ID, {
      name: 'Reminder alarms',
      description: 'Periodic checks for essential items before heading to the airport.',
      importance: Notifications.AndroidImportance.MAX,
      sound: 'default',
      vibrationPattern: [0, 500, 250, 500],
      enableVibrate: true,
      enableLights: true,
      lightColor: '#F5A524',
      showBadge: true,
    });
  }

  await Notifications.setNotificationCategoryAsync(REMINDER_CATEGORY_ID, [
    {
      identifier: DISMISS_ACTION_ID,
      buttonTitle: 'Dismiss',
      options: {
        isDestructive: true,
        opensAppToForeground: true,
      },
    },
  ]);
}

export function initializeNotifications(): Promise<void> {
  if (!initializationPromise) {
    initializationPromise = initialize().catch((error) => {
      initializationPromise = null;
      throw error;
    });
  }
  return initializationPromise;
}

export async function getNotificationPermissionGranted(): Promise<boolean> {
  const permissions = await Notifications.getPermissionsAsync();
  return permissions.granted;
}

export async function requestNotificationPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) {
    return true;
  }
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

function buildContent(taskId: string, flightNumber: string): Notifications.NotificationContentInput {
  return {
    title: 'Time to check your items',
    body: `${flightNumber}: check your bag before you head to the airport.`,
    data: { taskId },
    sound: 'default',
    priority: Notifications.AndroidNotificationPriority.MAX,
    categoryIdentifier: REMINDER_CATEGORY_ID,
    threadIdentifier: `task-${taskId}`,
  };
}

export async function presentImmediateReminder(
  taskId: string,
  flightNumber: string,
): Promise<string> {
  return Notifications.scheduleNotificationAsync({
    content: buildContent(taskId, flightNumber),
    // A channel-aware trigger delivers immediately on Android while using our
    // high-importance channel. On iOS it behaves like an immediate notification.
    trigger: { channelId: REMINDER_CHANNEL_ID },
  });
}

export async function scheduleFutureReminders(
  taskId: string,
  flightNumber: string,
  monitoringStartedAtUtc: string,
  now: Date,
): Promise<{
  notificationIds: string[];
  nextReminderAt: string | null;
  lastScheduledReminderAt: string | null;
}> {
  const times = getFutureReminderTimes(
    monitoringStartedAtUtc,
    now,
    REMINDER_BATCH_HORIZON_HOURS,
  );
  const notificationIds: string[] = [];

  try {
    for (const time of times) {
      const notificationId = await Notifications.scheduleNotificationAsync({
        content: buildContent(taskId, flightNumber),
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(time),
          channelId: REMINDER_CHANNEL_ID,
        },
      });
      notificationIds.push(notificationId);
    }
  } catch (error) {
    await cancelScheduledNotifications(notificationIds);
    throw error;
  }

  return {
    notificationIds,
    nextReminderAt: getNextReminderAt(monitoringStartedAtUtc, now),
    lastScheduledReminderAt: times.length > 0 ? times[times.length - 1] : null,
  };
}

export async function cancelScheduledNotifications(notificationIds: string[]): Promise<void> {
  await Promise.allSettled(
    notificationIds.map((notificationId) =>
      Notifications.cancelScheduledNotificationAsync(notificationId),
    ),
  );
}

export async function dismissPresentedNotifications(notificationIds: string[]): Promise<void> {
  await Promise.allSettled(
    notificationIds.map((notificationId) =>
      Notifications.dismissNotificationAsync(notificationId),
    ),
  );
}

export async function cleanupNotifications(notificationIds: string[]): Promise<void> {
  await cancelScheduledNotifications(notificationIds);
  await dismissPresentedNotifications(notificationIds);
}
