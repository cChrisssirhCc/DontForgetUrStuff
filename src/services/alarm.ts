import AlarmScheduler, {
  type AlarmAction,
  type AlarmPermissionResponse,
} from 'react-native-alarm-scheduler';

import { initialAlarmId, leaveAlarmId } from '@/domain/alarm';
import type { AlarmMode } from '@/domain/types';

const INITIAL_ALARM_TITLE = 'Time to check your items';
const LEAVE_ALARM_TITLE = 'You left the starting area';
const ALARM_SCHEDULE_DELAY_MS = 2000;

export type AlarmKind = 'initial' | 'leave';

export interface TaskAlarmInput {
  taskId: string;
  flightNumber: string;
  alarmMode: AlarmMode;
  phase: AlarmKind;
  triggerAtMs?: number;
}

function alarmIdFor(input: Pick<TaskAlarmInput, 'taskId' | 'phase'>): string {
  return input.phase === 'leave'
    ? leaveAlarmId(input.taskId)
    : initialAlarmId(input.taskId);
}

function alarmTitle(phase: AlarmKind): string {
  return phase === 'leave' ? LEAVE_ALARM_TITLE : INITIAL_ALARM_TITLE;
}

function alarmBody(flightNumber: string, phase: AlarmKind): string {
  if (phase === 'leave') {
    return `${flightNumber}: vibration-only reminder. Stop to finish the task.`;
  }
  return `${flightNumber}: check your bag before you leave. Stopping this alarm keeps monitoring until you leave the starting area.`;
}

function stopButtonTitle(phase: AlarmKind): string {
  return phase === 'leave' ? 'Stop & finish' : 'Stop alarm';
}

export async function scheduleTaskAlarm(input: TaskAlarmInput): Promise<void> {
  const triggerAtMs = input.triggerAtMs ?? Date.now() + ALARM_SCHEDULE_DELAY_MS;
  const triggerDate = new Date(triggerAtMs);
  const alarmId = alarmIdFor(input);
  const title = alarmTitle(input.phase);

  await AlarmScheduler.scheduleAlarmAsync({
    id: alarmId,
    hour: triggerDate.getHours(),
    minute: triggerDate.getMinutes(),
    timestamp: triggerAtMs,
    title,
    ios: {
      alertTitle: title,
      alertActionMode: 'default',
      stopButtonTitle: stopButtonTitle(input.phase),
      secondaryButtonTitle: 'Open app',
      stopIntentBehavior: 'recordOnly',
      secondaryButtonBehavior: 'openApp',
      silent: input.alarmMode === 'vibration_only',
    },
    android: {
      metadata: {
        taskId: input.taskId,
        alarmId,
        flightNumber: input.flightNumber,
        alarmMode: input.alarmMode,
        phase: input.phase,
      },
      alertTitle: title,
      alertBody: alarmBody(input.flightNumber, input.phase),
      alertActionMode: 'default',
      stopButtonTitle: stopButtonTitle(input.phase),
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

export async function cancelTaskAlarm(alarmId: string): Promise<void> {
  await AlarmScheduler.cancelAlarmAsync(alarmId);
}

export async function completeTaskAlarm(alarmId: string): Promise<void> {
  try {
    await AlarmScheduler.completeNativeAlarmAsync(alarmId);
  } catch (error) {
    console.warn('[alarm] Failed to complete native alarm', error);
  }
}

export async function completeAllTaskAlarms(taskId: string): Promise<void> {
  await Promise.all([
    completeTaskAlarm(initialAlarmId(taskId)),
    completeTaskAlarm(leaveAlarmId(taskId)),
  ]);
}

export async function startLeaveAlarm(input: {
  taskId: string;
  flightNumber: string;
}): Promise<void> {
  await cancelTaskAlarm(initialAlarmId(input.taskId));
  await scheduleTaskAlarm({
    taskId: input.taskId,
    flightNumber: input.flightNumber,
    alarmMode: 'vibration_only',
    phase: 'leave',
  });
}

async function replaceTaskAlarm(input: TaskAlarmInput): Promise<void> {
  await cancelTaskAlarm(alarmIdFor(input));
  await scheduleTaskAlarm({
    ...input,
    triggerAtMs: input.triggerAtMs ?? Date.now() + ALARM_SCHEDULE_DELAY_MS,
  });
}

/**
 * Makes the native alarm for the current phase match the persisted task state.
 * If the alarm is missing (for example after a reboot or app update), it is
 * re-created immediately. If it has the wrong sound mode, it is replaced.
 */
export async function ensureTaskAlarm(input: TaskAlarmInput): Promise<void> {
  const alarmId = alarmIdFor(input);
  const [scheduled, context] = await Promise.all([
    AlarmScheduler.getScheduledAlarmsAsync(),
    AlarmScheduler.getCurrentAlarmContextAsync(),
  ]);

  const exists =
    scheduled.some((alarm) => alarm.id === alarmId) ||
    context?.id === alarmId;

  if (!exists) {
    await scheduleTaskAlarm(input);
    return;
  }

  try {
    const debug = await AlarmScheduler.getNativeAlarmDebugStateAsync(alarmId);
    const isSilent = debug.sound === 'silent';
    const shouldBeSilent = input.alarmMode === 'vibration_only';
    if (isSilent !== shouldBeSilent) {
      await replaceTaskAlarm(input);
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
