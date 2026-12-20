import AlarmScheduler, {
  type AlarmAction,
  type AlarmPermissionResponse,
} from 'react-native-alarm-scheduler';

import type { AlarmMode } from '@/domain/types';

const ALARM_TITLE = 'Time to check your items';
const ALARM_SCHEDULE_DELAY_MS = 2000;

export interface TaskAlarmInput {
  taskId: string;
  flightNumber: string;
  alarmMode: AlarmMode;
  triggerAtMs?: number;
}

function alarmBody(flightNumber: string, alarmMode: AlarmMode): string {
  if (alarmMode === 'vibration_only') {
    return `${flightNumber}: vibration-only alarm. Check your items before you leave.`;
  }
  return `${flightNumber}: check your bag before you leave for the airport.`;
}

export async function scheduleTaskAlarm(input: TaskAlarmInput): Promise<void> {
  const triggerAtMs = input.triggerAtMs ?? Date.now() + ALARM_SCHEDULE_DELAY_MS;
  const triggerDate = new Date(triggerAtMs);

  await AlarmScheduler.scheduleAlarmAsync({
    id: input.taskId,
    hour: triggerDate.getHours(),
    minute: triggerDate.getMinutes(),
    timestamp: triggerAtMs,
    title: ALARM_TITLE,
    ios: {
      alertTitle: ALARM_TITLE,
      silent: input.alarmMode === 'vibration_only',
    },
    android: {
      metadata: {
        taskId: input.taskId,
        flightNumber: input.flightNumber,
        alarmMode: input.alarmMode,
      },
      alertTitle: ALARM_TITLE,
      alertBody: alarmBody(input.flightNumber, input.alarmMode),
      alertActionMode: 'default',
      stopButtonTitle: 'Stop alarm',
      secondaryButtonTitle: 'Open app',
      stopIntentBehavior: 'recordOnly',
      secondaryButtonBehavior: 'openApp',
      silent: input.alarmMode === 'vibration_only',
      vibrate: true,
      enforceVolume: true,
      restoreVolume: true,
      volume: 1,
      fullScreen: true,
      fullScreenTarget: 'native',
      maxRingDurationSeconds: 0,
    },
  });
}

export async function cancelTaskAlarm(taskId: string): Promise<void> {
  await AlarmScheduler.cancelAlarmAsync(taskId);
}

export async function completeTaskAlarm(taskId: string): Promise<void> {
  try {
    await AlarmScheduler.completeNativeAlarmAsync(taskId);
  } catch (error) {
    console.warn('[alarm] Failed to complete native alarm', error);
  }
}

export async function switchTaskAlarmMode(input: TaskAlarmInput): Promise<void> {
  await cancelTaskAlarm(input.taskId);
  await scheduleTaskAlarm({
    ...input,
    triggerAtMs: input.triggerAtMs ?? Date.now() + ALARM_SCHEDULE_DELAY_MS,
  });
}

/**
 * Makes the native alarm match the persisted task mode. If the alarm is missing
 * (for example after a reboot or app update), it is re-created immediately. If
 * the alarm exists with the wrong sound mode, it is replaced.
 */
export async function ensureTaskAlarm(input: TaskAlarmInput): Promise<void> {
  const [scheduled, context] = await Promise.all([
    AlarmScheduler.getScheduledAlarmsAsync(),
    AlarmScheduler.getCurrentAlarmContextAsync(),
  ]);

  const exists =
    scheduled.some((alarm) => alarm.id === input.taskId) ||
    context?.id === input.taskId;

  if (!exists) {
    await scheduleTaskAlarm(input);
    return;
  }

  try {
    const debug = await AlarmScheduler.getNativeAlarmDebugStateAsync(input.taskId);
    const isSilent = debug.sound === 'silent';
    const shouldBeSilent = input.alarmMode === 'vibration_only';
    if (isSilent !== shouldBeSilent) {
      await switchTaskAlarmMode(input);
    }
  } catch (error) {
    console.warn('[alarm] Could not inspect native alarm mode', error);
  }
}

export async function getAlarmPermissionStatus(): Promise<AlarmPermissionResponse> {
  return AlarmScheduler.getPermissionsAsync();
}

export async function requestAlarmPermission(): Promise<AlarmPermissionResponse> {
  return AlarmScheduler.requestPermissionsAsync();
}

export async function openAlarmSettings(): Promise<boolean> {
  return AlarmScheduler.openAlarmSettingsAsync();
}

export async function openFullScreenIntentSettings(): Promise<boolean> {
  return AlarmScheduler.openFullScreenIntentSettingsAsync();
}

export async function getPendingAlarmActions(): Promise<AlarmAction[]> {
  return AlarmScheduler.getPendingAlarmActionsAsync();
}

export async function clearPendingAlarmActions(ids?: string[]): Promise<void> {
  await AlarmScheduler.clearPendingAlarmActionsAsync(ids);
}

export async function getPendingAlarmHandoff(): Promise<AlarmAction | null> {
  return AlarmScheduler.getPendingNativeAlarmHandoffAsync();
}

export async function clearPendingAlarmHandoff(): Promise<void> {
  await AlarmScheduler.clearPendingNativeAlarmHandoffAsync();
}

export function subscribeToAlarmActions(
  handler: (action: AlarmAction) => void,
): { remove: () => void } {
  return AlarmScheduler.addListener('onAlarmAction', handler);
}
