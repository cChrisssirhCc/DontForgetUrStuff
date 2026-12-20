import { DateTime } from 'luxon';

import type { AlarmPhase, ReminderEndReason, ReminderTask } from '@/domain/types';

const DATE_TIME_FORMAT = 'EEE, MMM d, yyyy • HH:mm';

export function formatDateTimeInZone(iso: string, timeZone: string): string {
  const dt = DateTime.fromISO(iso, { zone: 'utc' }).setZone(timeZone);
  return dt.isValid ? dt.toFormat(DATE_TIME_FORMAT) : '—';
}

export function formatDeviceDateTime(iso: string): string {
  const dt = DateTime.fromISO(iso, { zone: 'utc' }).toLocal();
  return dt.isValid ? dt.toFormat(DATE_TIME_FORMAT) : '—';
}

export function getDeviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

export function formatDateOnly(date: string): string {
  const dt = DateTime.fromFormat(date, 'yyyy-MM-dd');
  return dt.isValid ? dt.toFormat('MMM d, yyyy') : date;
}

export function formatCountdown(targetIso: string, now: Date = new Date()): string {
  const target = Date.parse(targetIso);
  if (Number.isNaN(target)) {
    return '—';
  }
  const differenceMs = target - now.getTime();
  if (differenceMs <= 0) {
    return 'Now';
  }

  const totalSeconds = Math.ceil(differenceMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, '0')}m ${String(seconds).padStart(2, '0')}s`;
  }
  if (minutes > 0) {
    return `${minutes}m ${String(seconds).padStart(2, '0')}s`;
  }
  return `${seconds}s`;
}

export function formatTravelDuration(seconds: number): string {
  const totalMinutes = Math.round(seconds / 60);
  if (totalMinutes < 60) {
    return `${totalMinutes} min`;
  }
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes > 0 ? `${hours} h ${minutes} min` : `${hours} h`;
}

export function formatDistance(meters: number | undefined): string {
  if (meters === undefined || !Number.isFinite(meters)) {
    return '—';
  }
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${Math.round(meters)} m`;
}

export function formatAlarmPhase(phase: AlarmPhase): string {
  switch (phase) {
    case 'initial':
      return 'Initial alarm';
    case 'acknowledged':
      return 'Alarm stopped — waiting for departure';
    case 'leave':
      return 'Leave alarm';
  }
}

export type StatusTone = 'info' | 'success' | 'warning' | 'danger' | 'neutral';

export function getStatusLabel(task: ReminderTask): string {
  switch (task.state) {
    case 'draft':
      return 'Draft';
    case 'scheduled':
      return 'Scheduled';
    case 'monitoring':
      return 'Monitoring';
    case 'dismissed':
      return 'Stopped';
    case 'movement_triggered':
      return 'Left the area';
    case 'completed':
      if (task.endReason === 'movement_over_100m') {
        return 'Left the area';
      }
      if (task.endReason === 'user_dismissed') {
        return 'Stopped';
      }
      return 'Completed';
    case 'failed':
      return 'Failed';
    case 'cancelled':
      return 'Cancelled';
    case 'missed':
      return 'Missed';
  }
}

export function getStatusTone(task: ReminderTask): StatusTone {
  if (task.state === 'monitoring') {
    return 'warning';
  }
  if (task.state === 'scheduled') {
    return 'info';
  }
  if (task.state === 'completed') {
    return task.endReason === 'movement_over_100m' ? 'success' : 'neutral';
  }
  if (task.state === 'failed') {
    return 'danger';
  }
  if (task.state === 'missed') {
    return 'warning';
  }
  return 'neutral';
}

export function formatEndReason(endReason: ReminderEndReason): string {
  switch (endReason) {
    case 'user_dismissed':
      return 'Stopped by the user';
    case 'movement_over_100m':
      return 'Moved more than 100 m from the starting point';
    case 'user_cancelled':
      return 'Cancelled before the alarm started';
    case 'missed':
      return 'The alarm start time passed before the task started';
    case 'system_or_runtime_failure':
      return 'Stopped because of a permission or runtime error';
    case null:
      return '—';
  }
}
