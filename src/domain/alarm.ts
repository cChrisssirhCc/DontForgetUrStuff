import type { AlarmPhase } from './types';

const LEAVE_ALARM_SUFFIX = ':leave';

export type AlarmStopOutcome = 'acknowledge' | 'end' | 'stale';

export function initialAlarmId(taskId: string): string {
  return taskId;
}

export function leaveAlarmId(taskId: string): string {
  return `${taskId}${LEAVE_ALARM_SUFFIX}`;
}

export function isLeaveAlarmId(alarmId: string): boolean {
  return alarmId.endsWith(LEAVE_ALARM_SUFFIX);
}

export function taskIdFromAlarmId(alarmId: string): string {
  return isLeaveAlarmId(alarmId)
    ? alarmId.slice(0, -LEAVE_ALARM_SUFFIX.length)
    : alarmId;
}

export function resolveAlarmStopOutcome(
  phase: AlarmPhase,
  alarmId: string,
): AlarmStopOutcome {
  if (!isLeaveAlarmId(alarmId) && phase === 'initial') {
    return 'acknowledge';
  }
  if (isLeaveAlarmId(alarmId) && phase === 'leave') {
    return 'end';
  }
  return 'stale';
}
