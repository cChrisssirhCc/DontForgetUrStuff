import * as Location from 'expo-location';
import { Vibration } from 'react-native';

import {
  getActiveTaskDetails,
  getAllTaskDetails,
  getTaskDetails,
  insertFlight,
  insertReminderTask,
  insertRouteSnapshot,
  updateReminderTask,
} from '@/db/taskRepository';
import { evaluateMovementSamples, isValidAccuracy } from '@/domain/location';
import { canCancel, canDismiss } from '@/domain/reminder';
import { parseNewTaskInput } from '@/domain/taskInput';
import { getNextReminderAt, isDue, isPast } from '@/domain/time';
import type {
  Flight,
  LocationFix,
  NewTaskInput,
  ReminderEndReason,
  ReminderState,
  ReminderTask,
  RouteSnapshot,
  StartupNotice,
} from '@/domain/types';

import {
  hasLocationMonitoringStarted,
  startLocationMonitoring,
  stopLocationMonitoring,
} from './locationMonitor';
import {
  cancelScheduledNotifications,
  cleanupNotifications,
  presentImmediateReminder,
  scheduleFutureReminders,
} from './notifications';
import {
  getMonitoringPermissions,
  hasRequiredMonitoringPermissions,
} from './permissions';

const MAX_STARTUP_FAILURES = 4;
const STARTUP_RETRY_DELAY_MS = 5 * 60 * 1000;
const STARTUP_LOCATION_TIMEOUT_MS = 20_000;

interface StartupState {
  failures: number;
  nextAttemptAt: string;
  message: string;
}

export interface AdvanceResult {
  changed: boolean;
  notice: StartupNotice | null;
}

const startupStates = new Map<string, StartupState>();
const startingTaskIds = new Set<string>();

let operationQueue: Promise<void> = Promise.resolve();
let didRecoverOnColdStart = false;

function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = operationQueue.then(operation, operation);
  operationQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function createId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function describeError(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (typeof error === 'string') {
    return error;
  }
  return 'Unknown error';
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(message));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

function startupNoticeFor(taskId: string): StartupNotice | null {
  const state = startupStates.get(taskId);
  if (!state) {
    return null;
  }
  return {
    taskId,
    attempt: state.failures,
    nextRetryAt: state.nextAttemptAt,
    message: state.message,
  };
}

async function stopLocationMonitoringIfIdle(): Promise<void> {
  const details = await getAllTaskDetails();
  if (!details.some(({ task }) => task.state === 'monitoring')) {
    await stopLocationMonitoring();
  }
}

async function markMissedInternal(task: ReminderTask, now: Date): Promise<ReminderTask> {
  const missed: ReminderTask = {
    ...task,
    state: 'missed',
    endReason: 'missed',
    updatedAt: now.toISOString(),
  };
  await updateReminderTask(missed);
  startupStates.delete(task.id);
  await cleanupNotifications(task.notificationIds);
  await stopLocationMonitoringIfIdle();
  const cleared: ReminderTask = {
    ...missed,
    notificationIds: [],
    nextReminderAt: undefined,
    lastScheduledReminderAt: undefined,
  };
  await updateReminderTask(cleared);
  return cleared;
}

async function markTaskFailedInternal(
  task: ReminderTask,
  now: Date,
): Promise<ReminderTask> {
  const failed: ReminderTask = {
    ...task,
    state: 'failed',
    endReason: 'system_or_runtime_failure',
    updatedAt: now.toISOString(),
  };
  await updateReminderTask(failed);
  startupStates.delete(task.id);
  startingTaskIds.delete(task.id);
  await cleanupNotifications(task.notificationIds);
  await stopLocationMonitoringIfIdle();
  const cleared: ReminderTask = {
    ...failed,
    notificationIds: [],
    nextReminderAt: undefined,
    lastScheduledReminderAt: undefined,
  };
  await updateReminderTask(cleared);
  return cleared;
}

async function handleStartupFailure(
  task: ReminderTask,
  reason: string,
): Promise<AdvanceResult> {
  const previous = startupStates.get(task.id);
  const failures = (previous?.failures ?? 0) + 1;
  const failureTime = new Date();

  if (failures >= MAX_STARTUP_FAILURES) {
    await markTaskFailedInternal(task, failureTime);
    return { changed: true, notice: null };
  }

  const nextAttemptAt = new Date(
    failureTime.getTime() + STARTUP_RETRY_DELAY_MS,
  ).toISOString();
  const message = `Could not get a valid location: ${reason}. Retrying in 5 minutes (retry ${failures} of 3).`;
  startupStates.set(task.id, {
    failures,
    nextAttemptAt,
    message,
  });
  return { changed: false, notice: startupNoticeFor(task.id) };
}

async function createTaskInternal(input: NewTaskInput): Promise<ReminderTask> {
  const parsed = parseNewTaskInput(input);
  const existing = await getActiveTaskDetails();
  if (existing) {
    throw new Error(
      'An active reminder already exists. Finish or cancel it before creating another.',
    );
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const flightId = createId('flight');
  const routeSnapshotId = createId('route');
  const taskId = createId('task');

  const flight: Flight = {
    id: flightId,
    flightNumber: parsed.input.flightNumber,
    flightDate: parsed.input.flightDate,
    departureAirportCode: parsed.input.departureAirportCode,
    departureAirportName: parsed.input.departureAirportName,
    departureTimeUtc: parsed.departureTimeUtc,
    departureTimeZone: parsed.input.departureTimeZone,
    source: 'manual',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const route: RouteSnapshot = {
    id: routeSnapshotId,
    flightId,
    destinationAirportCode: parsed.input.departureAirportCode,
    durationSeconds: parsed.estimatedTravelSeconds,
    calculatedAt: nowIso,
    source: 'manual',
  };

  const missed = isPast(parsed.scheduledStartTimeUtc, now);
  const state: ReminderState = missed ? 'missed' : 'scheduled';
  const endReason: ReminderEndReason = missed ? 'missed' : null;

  const task: ReminderTask = {
    id: taskId,
    flightId,
    routeSnapshotId,
    state,
    endReason,
    departureTimeUtc: parsed.departureTimeUtc,
    estimatedTravelSeconds: parsed.estimatedTravelSeconds,
    scheduledStartTimeUtc: parsed.scheduledStartTimeUtc,
    movementConfirmationCount: 0,
    notificationIds: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  await insertFlight(flight);
  await insertRouteSnapshot(route);
  await insertReminderTask(task);
  return task;
}

async function cancelTaskInternal(taskId: string): Promise<void> {
  const details = await getTaskDetails(taskId);
  if (!details) {
    throw new Error('Reminder not found.');
  }
  const { task } = details;
  if (task.state === 'cancelled') {
    return;
  }
  if (!canCancel(task)) {
    throw new Error('Only a reminder waiting to start can be cancelled.');
  }

  const now = new Date();
  const cancelled: ReminderTask = {
    ...task,
    state: 'cancelled',
    endReason: 'user_cancelled',
    updatedAt: now.toISOString(),
  };
  await updateReminderTask(cancelled);
  startupStates.delete(task.id);
  startingTaskIds.delete(task.id);
  await cleanupNotifications(task.notificationIds);
  await stopLocationMonitoringIfIdle();
  await updateReminderTask({
    ...cancelled,
    notificationIds: [],
    nextReminderAt: undefined,
    lastScheduledReminderAt: undefined,
  });
}

async function completeUserDismissal(task: ReminderTask, now: Date): Promise<void> {
  const dismissed: ReminderTask = {
    ...task,
    state: 'dismissed',
    endReason: 'user_dismissed',
    updatedAt: now.toISOString(),
  };
  await updateReminderTask(dismissed);
  startupStates.delete(task.id);
  await cleanupNotifications(task.notificationIds);
  await stopLocationMonitoringIfIdle();

  const completed: ReminderTask = {
    ...dismissed,
    state: 'completed',
    completedAt: now.toISOString(),
    notificationIds: [],
    nextReminderAt: undefined,
    lastScheduledReminderAt: undefined,
    updatedAt: now.toISOString(),
  };
  await updateReminderTask(completed);
}

async function dismissTaskInternal(taskId: string): Promise<void> {
  const details = await getTaskDetails(taskId);
  if (!details) {
    throw new Error('Reminder not found.');
  }
  const { task } = details;

  if (task.state === 'completed' && task.endReason === 'user_dismissed') {
    return;
  }
  if (task.state === 'dismissed') {
    await completeUserDismissal(task, new Date());
    return;
  }
  if (!canDismiss(task)) {
    throw new Error('Only an active monitoring reminder can be dismissed.');
  }

  await completeUserDismissal(task, new Date());
}

async function attemptStartScheduledTask(
  task: ReminderTask,
  flightNumber: string,
): Promise<AdvanceResult> {
  if (startingTaskIds.has(task.id)) {
    return { changed: false, notice: startupNoticeFor(task.id) };
  }
  startingTaskIds.add(task.id);

  try {
    const permissions = await getMonitoringPermissions();
    if (!hasRequiredMonitoringPermissions(permissions)) {
      await markTaskFailedInternal(task, new Date());
      return { changed: true, notice: null };
    }

    let position: Location.LocationObject;
    try {
      position = await withTimeout(
        Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High,
          mayShowUserSettingsDialog: false,
        }),
        STARTUP_LOCATION_TIMEOUT_MS,
        'Location fix timed out',
      );
    } catch (error) {
      return handleStartupFailure(task, describeError(error));
    }

    if (!isValidAccuracy(position.coords.accuracy)) {
      return handleStartupFailure(task, 'Location accuracy is not sufficient');
    }

    try {
      await startLocationMonitoring(flightNumber);
    } catch (error) {
      return handleStartupFailure(task, describeError(error));
    }

    const capturedAt = new Date().toISOString();
    const monitoringTask: ReminderTask = {
      ...task,
      state: 'monitoring',
      endReason: null,
      baselineLatitude: position.coords.latitude,
      baselineLongitude: position.coords.longitude,
      baselineAccuracyMeters: position.coords.accuracy ?? undefined,
      baselineCapturedAt: capturedAt,
      lastLatitude: position.coords.latitude,
      lastLongitude: position.coords.longitude,
      lastAccuracyMeters: position.coords.accuracy ?? undefined,
      lastLocationAt: capturedAt,
      movementConfirmationCount: 0,
      notificationIds: [],
      nextReminderAt: undefined,
      lastScheduledReminderAt: undefined,
      updatedAt: capturedAt,
    };

    try {
      await updateReminderTask(monitoringTask);
    } catch (error) {
      await stopLocationMonitoring();
      throw error;
    }

    let immediateNotificationId: string;
    try {
      immediateNotificationId = await presentImmediateReminder(task.id, flightNumber);
    } catch {
      await markTaskFailedInternal(monitoringTask, new Date());
      return { changed: true, notice: null };
    }

    const taskWithImmediate: ReminderTask = {
      ...monitoringTask,
      notificationIds: [immediateNotificationId],
      updatedAt: new Date().toISOString(),
    };
    await updateReminderTask(taskWithImmediate);

    try {
      const schedule = await scheduleFutureReminders(
        task.id,
        flightNumber,
        capturedAt,
        new Date(),
      );
      const fullyStartedTask: ReminderTask = {
        ...taskWithImmediate,
        notificationIds: [immediateNotificationId, ...schedule.notificationIds],
        nextReminderAt: schedule.nextReminderAt ?? undefined,
        lastScheduledReminderAt: schedule.lastScheduledReminderAt ?? undefined,
        updatedAt: new Date().toISOString(),
      };
      await updateReminderTask(fullyStartedTask);
    } catch {
      await markTaskFailedInternal(taskWithImmediate, new Date());
      return { changed: true, notice: null };
    }

    startupStates.delete(task.id);
    return { changed: true, notice: null };
  } finally {
    startingTaskIds.delete(task.id);
  }
}

async function advanceActiveTasksInternal(now: Date): Promise<AdvanceResult> {
  const active = await getActiveTaskDetails();
  if (!active) {
    return { changed: false, notice: null };
  }

  const { task, flight } = active;

  if (task.state === 'scheduled') {
    if (!isDue(task.scheduledStartTimeUtc, now)) {
      return { changed: false, notice: null };
    }

    const startup = startupStates.get(task.id);
    if (startup && Date.parse(startup.nextAttemptAt) > now.getTime()) {
      return { changed: false, notice: startupNoticeFor(task.id) };
    }
    if (startingTaskIds.has(task.id)) {
      return { changed: false, notice: startupNoticeFor(task.id) };
    }

    return attemptStartScheduledTask(task, flight.flightNumber);
  }

  if (task.state === 'monitoring') {
    startupStates.delete(task.id);
    if (!task.baselineCapturedAt) {
      return { changed: false, notice: null };
    }
    const nextReminderAt = getNextReminderAt(task.baselineCapturedAt, now);
    if (nextReminderAt && nextReminderAt !== task.nextReminderAt) {
      await updateReminderTask({
        ...task,
        nextReminderAt,
        updatedAt: now.toISOString(),
      });
      return { changed: true, notice: null };
    }
  }

  return { changed: false, notice: null };
}

async function processLocationFixesInternal(fixes: LocationFix[]): Promise<void> {
  const active = await getActiveTaskDetails();
  if (!active || active.task.state !== 'monitoring') {
    await stopLocationMonitoringIfIdle();
    return;
  }

  const { task } = active;
  if (
    task.baselineLatitude === undefined ||
    task.baselineLongitude === undefined ||
    !task.baselineCapturedAt ||
    !isValidAccuracy(task.baselineAccuracyMeters)
  ) {
    await markTaskFailedInternal(task, new Date());
    return;
  }

  const evaluation = evaluateMovementSamples({
    baseline: {
      latitude: task.baselineLatitude,
      longitude: task.baselineLongitude,
    },
    baselineCapturedAt: task.baselineCapturedAt,
    previousConfirmations: task.movementConfirmationCount,
    samples: fixes,
  });

  const now = new Date();
  const nowIso = now.toISOString();
  let updated: ReminderTask = {
    ...task,
    movementConfirmationCount: evaluation.confirmations,
    updatedAt: nowIso,
  };

  if (evaluation.lastFix) {
    const lastFixTime = new Date(evaluation.lastFix.timestamp);
    updated = {
      ...updated,
      lastLatitude: evaluation.lastFix.latitude,
      lastLongitude: evaluation.lastFix.longitude,
      lastAccuracyMeters: evaluation.lastFix.accuracyMeters ?? undefined,
      lastLocationAt: Number.isNaN(lastFixTime.getTime())
        ? nowIso
        : lastFixTime.toISOString(),
    };
  }

  if (evaluation.triggered) {
    const movementTriggered: ReminderTask = {
      ...updated,
      state: 'movement_triggered',
      endReason: 'movement_over_100m',
      updatedAt: nowIso,
    };
    await updateReminderTask(movementTriggered);

    try {
      Vibration.vibrate(600);
    } catch (error) {
      console.warn('[movement] Failed to vibrate', error);
    }

    await cleanupNotifications(movementTriggered.notificationIds);
    await stopLocationMonitoringIfIdle();

    const completed: ReminderTask = {
      ...movementTriggered,
      state: 'completed',
      completedAt: nowIso,
      notificationIds: [],
      nextReminderAt: undefined,
      lastScheduledReminderAt: undefined,
      updatedAt: nowIso,
    };
    await updateReminderTask(completed);
    return;
  }

  const nextReminderAt = getNextReminderAt(task.baselineCapturedAt, now);
  if (nextReminderAt) {
    updated = { ...updated, nextReminderAt };
  }
  await updateReminderTask(updated);
}

async function recoverOnColdStartInternal(): Promise<{ changed: boolean }> {
  if (didRecoverOnColdStart) {
    return { changed: false };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const details = await getAllTaskDetails();
  let changed = false;

  for (const { task, flight } of details) {
    if (task.state === 'scheduled') {
      if (isPast(task.scheduledStartTimeUtc, now)) {
        await markMissedInternal(task, now);
        changed = true;
      }
      continue;
    }

    if (task.state === 'dismissed' || task.state === 'movement_triggered') {
      await cleanupNotifications(task.notificationIds);
      await stopLocationMonitoringIfIdle();
      const completed: ReminderTask = {
        ...task,
        state: 'completed',
        completedAt: nowIso,
        notificationIds: [],
        nextReminderAt: undefined,
        lastScheduledReminderAt: undefined,
        updatedAt: nowIso,
      };
      await updateReminderTask(completed);
      changed = true;
      continue;
    }

    if (task.state === 'monitoring') {
      const permissions = await getMonitoringPermissions();
      if (
        !hasRequiredMonitoringPermissions(permissions) ||
        task.baselineLatitude === undefined ||
        task.baselineLongitude === undefined ||
        !task.baselineCapturedAt ||
        !isValidAccuracy(task.baselineAccuracyMeters)
      ) {
        await markTaskFailedInternal(task, now);
        changed = true;
        continue;
      }

      try {
        await startLocationMonitoring(flight.flightNumber);
      } catch {
        await markTaskFailedInternal(task, now);
        changed = true;
        continue;
      }

      try {
        await cancelScheduledNotifications(task.notificationIds);
        const schedule = await scheduleFutureReminders(
          task.id,
          flight.flightNumber,
          task.baselineCapturedAt,
          now,
        );
        await updateReminderTask({
          ...task,
          notificationIds: schedule.notificationIds,
          nextReminderAt: schedule.nextReminderAt ?? undefined,
          lastScheduledReminderAt: schedule.lastScheduledReminderAt ?? undefined,
          updatedAt: nowIso,
        });
      } catch {
        await markTaskFailedInternal(task, now);
      }
      changed = true;
      continue;
    }

    if (task.state === 'failed' && task.notificationIds.length > 0) {
      await cleanupNotifications(task.notificationIds);
      await stopLocationMonitoringIfIdle();
      await updateReminderTask({
        ...task,
        notificationIds: [],
        nextReminderAt: undefined,
        lastScheduledReminderAt: undefined,
        updatedAt: nowIso,
      });
      changed = true;
    }
  }

  await stopLocationMonitoringIfIdle();
  didRecoverOnColdStart = true;
  return { changed };
}

async function onAppForegroundInternal(): Promise<{ changed: boolean }> {
  const now = new Date();
  const details = await getAllTaskDetails();
  let changed = false;

  for (const { task, flight } of details) {
    if (task.state !== 'monitoring') {
      continue;
    }

    const permissions = await getMonitoringPermissions();
    if (!hasRequiredMonitoringPermissions(permissions)) {
      await markTaskFailedInternal(task, now);
      changed = true;
      continue;
    }

    if (!(await hasLocationMonitoringStarted())) {
      try {
        await startLocationMonitoring(flight.flightNumber);
      } catch {
        await markTaskFailedInternal(task, now);
        changed = true;
      }
    }
  }

  return { changed };
}

export function getStartupNotice(taskId: string): StartupNotice | null {
  return startupNoticeFor(taskId);
}

export function createTask(input: NewTaskInput): Promise<ReminderTask> {
  return serialize(() => createTaskInternal(input));
}

export function cancelTask(taskId: string): Promise<void> {
  return serialize(() => cancelTaskInternal(taskId));
}

export function dismissTask(taskId: string): Promise<void> {
  return serialize(() => dismissTaskInternal(taskId));
}

export function advanceActiveTasks(now: Date = new Date()): Promise<AdvanceResult> {
  return serialize(() => advanceActiveTasksInternal(now));
}

export function processLocationFixes(fixes: LocationFix[]): Promise<void> {
  return serialize(() => processLocationFixesInternal(fixes));
}

export function recoverOnColdStart(): Promise<{ changed: boolean }> {
  return serialize(() => recoverOnColdStartInternal());
}

export function onAppForeground(): Promise<{ changed: boolean }> {
  return serialize(() => onAppForegroundInternal());
}
