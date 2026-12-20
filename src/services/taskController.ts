import * as Location from 'expo-location';

import {
  getActiveTaskDetails,
  getAllTaskDetails,
  getTaskDetails,
  insertFlight,
  insertReminderTask,
  insertRouteSnapshot,
  updateReminderTask,
} from '@/db/taskRepository';
import {
  initialAlarmId,
  leaveAlarmId,
  resolveAlarmStopOutcome,
  taskIdFromAlarmId,
} from '@/domain/alarm';
import { evaluateMovementSamples, isValidAccuracy } from '@/domain/location';
import { canCancel, canDismiss } from '@/domain/reminder';
import { parseNewTaskInput } from '@/domain/taskInput';
import { isDue, isPast } from '@/domain/time';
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
  clearPendingAlarmActions,
  completeAllTaskAlarms,
  completeTaskAlarm,
  ensureTaskAlarm,
  getPendingAlarmActions,
  scheduleTaskAlarm,
  startLeaveAlarm,
} from './alarm';
import {
  hasLocationMonitoringStarted,
  startLocationMonitoring,
  stopLocationMonitoring,
} from './locationMonitor';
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

async function ensureAlarmForMonitoringTask(
  task: ReminderTask,
  flightNumber: string,
): Promise<void> {
  if (task.alarmPhase === 'initial') {
    await completeTaskAlarm(leaveAlarmId(task.id));
    await ensureTaskAlarm({
      taskId: task.id,
      flightNumber,
      alarmMode: task.alarmMode,
      phase: 'initial',
    });
    return;
  }

  if (task.alarmPhase === 'leave') {
    await completeTaskAlarm(initialAlarmId(task.id));
    await ensureTaskAlarm({
      taskId: task.id,
      flightNumber,
      alarmMode: 'vibration_only',
      phase: 'leave',
    });
    return;
  }

  await completeAllTaskAlarms(task.id);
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
  await completeAllTaskAlarms(task.id);
  await stopLocationMonitoringIfIdle();
  return missed;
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
  await completeAllTaskAlarms(task.id);
  await stopLocationMonitoringIfIdle();
  return failed;
}

async function acknowledgeInitialAlarmInternal(task: ReminderTask): Promise<void> {
  if (task.alarmPhase !== 'initial') {
    return;
  }

  const acknowledged: ReminderTask = {
    ...task,
    alarmPhase: 'acknowledged',
    updatedAt: new Date().toISOString(),
  };
  await updateReminderTask(acknowledged);
  await completeTaskAlarm(initialAlarmId(task.id));
}

async function handleAlarmStopActionInternal(alarmId: string): Promise<boolean> {
  const taskId = taskIdFromAlarmId(alarmId);
  const details = await getTaskDetails(taskId);
  if (!details) {
    await completeTaskAlarm(alarmId);
    return false;
  }

  const { task } = details;
  if (task.state !== 'monitoring') {
    await completeTaskAlarm(alarmId);
    return false;
  }

  const stopOutcome = resolveAlarmStopOutcome(task.alarmPhase, alarmId);
  if (stopOutcome === 'acknowledge') {
    await acknowledgeInitialAlarmInternal(task);
    return true;
  }
  if (stopOutcome === 'end') {
    await dismissTaskInternal(task.id);
    return true;
  }

  // A delayed action from an older alarm phase must not end the current task.
  await completeTaskAlarm(alarmId);
  return false;
}

async function processPendingAlarmStopActionsInternal(): Promise<boolean> {
  const actions = await getPendingAlarmActions();
  let changed = false;

  for (const action of actions) {
    if (action.action !== 'nativeStop' && action.action !== 'dismiss') {
      continue;
    }

    if (await handleAlarmStopActionInternal(action.alarmId)) {
      changed = true;
    }
    await clearPendingAlarmActions([action.id]);
  }

  return changed;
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
    alarmMode: 'audible',
    alarmPhase: 'initial',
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
    throw new Error('Task not found.');
  }
  const { task } = details;
  if (task.state === 'cancelled') {
    return;
  }
  if (!canCancel(task)) {
    throw new Error('Only a task waiting to start can be cancelled.');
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
  await completeAllTaskAlarms(task.id);
  await stopLocationMonitoringIfIdle();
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
  await completeAllTaskAlarms(task.id);
  await stopLocationMonitoringIfIdle();

  const completed: ReminderTask = {
    ...dismissed,
    state: 'completed',
    completedAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
  await updateReminderTask(completed);
}

async function dismissTaskInternal(taskId: string): Promise<void> {
  const details = await getTaskDetails(taskId);
  if (!details) {
    throw new Error('Task not found.');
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
    throw new Error('Only an active monitoring task can be ended.');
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
      alarmMode: task.alarmMode,
      alarmPhase: 'initial',
      updatedAt: capturedAt,
    };

    try {
      await updateReminderTask(monitoringTask);
    } catch (error) {
      await stopLocationMonitoring();
      throw error;
    }

    try {
      await scheduleTaskAlarm({
        taskId: task.id,
        flightNumber,
        alarmMode: monitoringTask.alarmMode,
        phase: 'initial',
      });
    } catch {
      await markTaskFailedInternal(monitoringTask, new Date());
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
  }

  return { changed: false, notice: null };
}

async function processLocationFixesInternal(fixes: LocationFix[]): Promise<void> {
  await processPendingAlarmStopActionsInternal();

  const active = await getActiveTaskDetails();
  if (!active || active.task.state !== 'monitoring') {
    await stopLocationMonitoringIfIdle();
    return;
  }

  const { task, flight } = active;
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

  if (evaluation.triggered && task.alarmPhase !== 'leave') {
    const leaveTask: ReminderTask = {
      ...updated,
      alarmMode: 'vibration_only',
      alarmPhase: 'leave',
      updatedAt: nowIso,
    };
    await updateReminderTask(leaveTask);

    try {
      await startLeaveAlarm({
        taskId: task.id,
        flightNumber: flight.flightNumber,
      });
    } catch (error) {
      console.warn('[alarm] Could not start the leave alarm', error);
      await markTaskFailedInternal(leaveTask, new Date());
    }
    return;
  }

  await updateReminderTask(updated);
}

async function recoverOnColdStartInternal(): Promise<{ changed: boolean }> {
  if (didRecoverOnColdStart) {
    return { changed: false };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  let changed = await processPendingAlarmStopActionsInternal();
  const details = await getAllTaskDetails();

  for (const { task, flight } of details) {
    if (task.state === 'scheduled') {
      if (isPast(task.scheduledStartTimeUtc, now)) {
        await markMissedInternal(task, now);
        changed = true;
      }
      continue;
    }

    if (task.state === 'dismissed' || task.state === 'movement_triggered') {
      await completeAllTaskAlarms(task.id);
      await stopLocationMonitoringIfIdle();
      const completed: ReminderTask = {
        ...task,
        state: 'completed',
        completedAt: nowIso,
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
        await ensureAlarmForMonitoringTask(task, flight.flightNumber);
      } catch {
        await markTaskFailedInternal(task, now);
        changed = true;
        continue;
      }
      continue;
    }

    if (task.state === 'failed') {
      await completeAllTaskAlarms(task.id);
    }
  }

  await stopLocationMonitoringIfIdle();
  didRecoverOnColdStart = true;
  return { changed };
}

async function onAppForegroundInternal(): Promise<{ changed: boolean }> {
  const now = new Date();
  let changed = await processPendingAlarmStopActionsInternal();
  const details = await getAllTaskDetails();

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

    try {
      await ensureAlarmForMonitoringTask(task, flight.flightNumber);
    } catch {
      await markTaskFailedInternal(task, now);
      changed = true;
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

export function handleAlarmStop(alarmId: string): Promise<void> {
  return serialize(async () => {
    await handleAlarmStopActionInternal(alarmId);
  });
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
