import type {
  Flight,
  ReminderTask,
  RouteSnapshot,
  TaskWithDetails,
} from '@/domain/types';

import { getDatabase } from './database';

interface FlightRow {
  id: string;
  flight_number: string;
  flight_date: string;
  departure_airport_code: string;
  departure_airport_name: string | null;
  departure_time_utc: string;
  departure_time_zone: string;
  source: string;
  created_at: string;
  updated_at: string;
}

interface RouteSnapshotRow {
  id: string;
  flight_id: string;
  origin_latitude: number | null;
  origin_longitude: number | null;
  destination_airport_code: string;
  distance_meters: number | null;
  duration_seconds: number;
  calculated_at: string;
  source: string;
}

interface ReminderTaskRow {
  id: string;
  flight_id: string;
  route_snapshot_id: string | null;
  state: string;
  end_reason: string | null;
  departure_time_utc: string;
  estimated_travel_seconds: number;
  scheduled_start_time_utc: string;
  baseline_latitude: number | null;
  baseline_longitude: number | null;
  baseline_accuracy_meters: number | null;
  baseline_captured_at: string | null;
  last_latitude: number | null;
  last_longitude: number | null;
  last_accuracy_meters: number | null;
  last_location_at: string | null;
  movement_confirmation_count: number;
  next_reminder_at: string | null;
  notification_ids: string;
  last_scheduled_reminder_at: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

function optionalNumber(value: number | null): number | undefined {
  return value === null ? undefined : value;
}

function optionalString(value: string | null): string | undefined {
  return value === null ? undefined : value;
}

function mapFlight(row: FlightRow): Flight {
  return {
    id: row.id,
    flightNumber: row.flight_number,
    flightDate: row.flight_date,
    departureAirportCode: row.departure_airport_code,
    departureAirportName: optionalString(row.departure_airport_name),
    departureTimeUtc: row.departure_time_utc,
    departureTimeZone: row.departure_time_zone,
    source: row.source === 'api' ? 'api' : 'manual',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapRouteSnapshot(row: RouteSnapshotRow): RouteSnapshot {
  return {
    id: row.id,
    flightId: row.flight_id,
    originLatitude: optionalNumber(row.origin_latitude),
    originLongitude: optionalNumber(row.origin_longitude),
    destinationAirportCode: row.destination_airport_code,
    distanceMeters: optionalNumber(row.distance_meters),
    durationSeconds: row.duration_seconds,
    calculatedAt: row.calculated_at,
    source: row.source === 'google_routes' ? 'google_routes' : 'manual',
  };
}

function parseNotificationIds(value: string): string[] {
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === 'string')) {
      return parsed;
    }
  } catch {
    // Fall through to an empty list for malformed rows.
  }
  return [];
}

function mapTask(row: ReminderTaskRow): ReminderTask {
  return {
    id: row.id,
    flightId: row.flight_id,
    routeSnapshotId: row.route_snapshot_id,
    state: row.state as ReminderTask['state'],
    endReason: row.end_reason as ReminderTask['endReason'],
    departureTimeUtc: row.departure_time_utc,
    estimatedTravelSeconds: row.estimated_travel_seconds,
    scheduledStartTimeUtc: row.scheduled_start_time_utc,
    baselineLatitude: optionalNumber(row.baseline_latitude),
    baselineLongitude: optionalNumber(row.baseline_longitude),
    baselineAccuracyMeters: optionalNumber(row.baseline_accuracy_meters),
    baselineCapturedAt: optionalString(row.baseline_captured_at),
    lastLatitude: optionalNumber(row.last_latitude),
    lastLongitude: optionalNumber(row.last_longitude),
    lastAccuracyMeters: optionalNumber(row.last_accuracy_meters),
    lastLocationAt: optionalString(row.last_location_at),
    movementConfirmationCount: row.movement_confirmation_count,
    nextReminderAt: optionalString(row.next_reminder_at),
    notificationIds: parseNotificationIds(row.notification_ids),
    lastScheduledReminderAt: optionalString(row.last_scheduled_reminder_at),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: optionalString(row.completed_at),
  };
}

export async function insertFlight(flight: Flight): Promise<void> {
  const database = await getDatabase();
  await database.runAsync(
    `INSERT INTO flights (
      id, flight_number, flight_date, departure_airport_code, departure_airport_name,
      departure_time_utc, departure_time_zone, source, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      flight.id,
      flight.flightNumber,
      flight.flightDate,
      flight.departureAirportCode,
      flight.departureAirportName ?? null,
      flight.departureTimeUtc,
      flight.departureTimeZone,
      flight.source,
      flight.createdAt,
      flight.updatedAt,
    ],
  );
}

export async function insertRouteSnapshot(route: RouteSnapshot): Promise<void> {
  const database = await getDatabase();
  await database.runAsync(
    `INSERT INTO route_snapshots (
      id, flight_id, origin_latitude, origin_longitude, destination_airport_code,
      distance_meters, duration_seconds, calculated_at, source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      route.id,
      route.flightId,
      route.originLatitude ?? null,
      route.originLongitude ?? null,
      route.destinationAirportCode,
      route.distanceMeters ?? null,
      route.durationSeconds,
      route.calculatedAt,
      route.source,
    ],
  );
}

export async function insertReminderTask(task: ReminderTask): Promise<void> {
  const database = await getDatabase();
  await database.runAsync(
    `INSERT INTO reminder_tasks (
      id, flight_id, route_snapshot_id, state, end_reason, departure_time_utc,
      estimated_travel_seconds, scheduled_start_time_utc, baseline_latitude,
      baseline_longitude, baseline_accuracy_meters, baseline_captured_at,
      last_latitude, last_longitude, last_accuracy_meters, last_location_at,
      movement_confirmation_count, next_reminder_at, notification_ids,
      last_scheduled_reminder_at, created_at, updated_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      task.id,
      task.flightId,
      task.routeSnapshotId,
      task.state,
      task.endReason,
      task.departureTimeUtc,
      task.estimatedTravelSeconds,
      task.scheduledStartTimeUtc,
      task.baselineLatitude ?? null,
      task.baselineLongitude ?? null,
      task.baselineAccuracyMeters ?? null,
      task.baselineCapturedAt ?? null,
      task.lastLatitude ?? null,
      task.lastLongitude ?? null,
      task.lastAccuracyMeters ?? null,
      task.lastLocationAt ?? null,
      task.movementConfirmationCount,
      task.nextReminderAt ?? null,
      JSON.stringify(task.notificationIds),
      task.lastScheduledReminderAt ?? null,
      task.createdAt,
      task.updatedAt,
      task.completedAt ?? null,
    ],
  );
}

export async function updateReminderTask(task: ReminderTask): Promise<void> {
  const database = await getDatabase();
  await database.runAsync(
    `UPDATE reminder_tasks SET
      flight_id = ?, route_snapshot_id = ?, state = ?, end_reason = ?,
      departure_time_utc = ?, estimated_travel_seconds = ?, scheduled_start_time_utc = ?,
      baseline_latitude = ?, baseline_longitude = ?, baseline_accuracy_meters = ?,
      baseline_captured_at = ?, last_latitude = ?, last_longitude = ?,
      last_accuracy_meters = ?, last_location_at = ?, movement_confirmation_count = ?,
      next_reminder_at = ?, notification_ids = ?, last_scheduled_reminder_at = ?,
      created_at = ?, updated_at = ?, completed_at = ?
    WHERE id = ?`,
    [
      task.flightId,
      task.routeSnapshotId,
      task.state,
      task.endReason,
      task.departureTimeUtc,
      task.estimatedTravelSeconds,
      task.scheduledStartTimeUtc,
      task.baselineLatitude ?? null,
      task.baselineLongitude ?? null,
      task.baselineAccuracyMeters ?? null,
      task.baselineCapturedAt ?? null,
      task.lastLatitude ?? null,
      task.lastLongitude ?? null,
      task.lastAccuracyMeters ?? null,
      task.lastLocationAt ?? null,
      task.movementConfirmationCount,
      task.nextReminderAt ?? null,
      JSON.stringify(task.notificationIds),
      task.lastScheduledReminderAt ?? null,
      task.createdAt,
      task.updatedAt,
      task.completedAt ?? null,
      task.id,
    ],
  );
}

async function getFlightById(id: string): Promise<Flight | null> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<FlightRow>(
    'SELECT * FROM flights WHERE id = ?',
    [id],
  );
  return row ? mapFlight(row) : null;
}

async function getRouteSnapshotById(id: string): Promise<RouteSnapshot | null> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<RouteSnapshotRow>(
    'SELECT * FROM route_snapshots WHERE id = ?',
    [id],
  );
  return row ? mapRouteSnapshot(row) : null;
}

export async function getTaskDetails(id: string): Promise<TaskWithDetails | null> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<ReminderTaskRow>(
    'SELECT * FROM reminder_tasks WHERE id = ?',
    [id],
  );
  if (!row) {
    return null;
  }

  return loadTaskDetails(row);
}

async function loadTaskDetails(row: ReminderTaskRow): Promise<TaskWithDetails | null> {
  const task = mapTask(row);
  const [flight, route] = await Promise.all([
    getFlightById(task.flightId),
    task.routeSnapshotId ? getRouteSnapshotById(task.routeSnapshotId) : Promise.resolve(null),
  ]);

  if (!flight) {
    return null;
  }
  return { task, flight, route };
}

export async function getAllTaskDetails(): Promise<TaskWithDetails[]> {
  const database = await getDatabase();
  const [taskRows, flightRows, routeRows] = await Promise.all([
    database.getAllAsync<ReminderTaskRow>(
      'SELECT * FROM reminder_tasks ORDER BY created_at DESC',
    ),
    database.getAllAsync<FlightRow>('SELECT * FROM flights'),
    database.getAllAsync<RouteSnapshotRow>('SELECT * FROM route_snapshots'),
  ]);

  const flightMap = new Map(flightRows.map((row) => [row.id, mapFlight(row)]));
  const routeMap = new Map(routeRows.map((row) => [row.id, mapRouteSnapshot(row)]));

  return taskRows.flatMap((row) => {
    const task = mapTask(row);
    const flight = flightMap.get(task.flightId);
    if (!flight) {
      return [];
    }
    return [
      {
        task,
        flight,
        route: task.routeSnapshotId ? routeMap.get(task.routeSnapshotId) ?? null : null,
      },
    ];
  });
}

export async function getActiveTaskDetails(): Promise<TaskWithDetails | null> {
  const database = await getDatabase();
  const row = await database.getFirstAsync<ReminderTaskRow>(
    "SELECT * FROM reminder_tasks WHERE state IN ('scheduled', 'monitoring') ORDER BY created_at DESC LIMIT 1",
  );
  if (!row) {
    return null;
  }
  return loadTaskDetails(row);
}
