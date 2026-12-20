export type ReminderState =
  | 'draft'
  | 'scheduled'
  | 'monitoring'
  | 'dismissed'
  | 'movement_triggered'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'missed';

export type ReminderEndReason =
  | 'user_dismissed'
  | 'movement_over_100m'
  | 'user_cancelled'
  | 'missed'
  | 'system_or_runtime_failure'
  | null;

export interface Flight {
  id: string;
  flightNumber: string;
  flightDate: string;
  departureAirportCode: string;
  departureAirportName?: string;
  departureTimeUtc: string;
  departureTimeZone: string;
  source: 'api' | 'manual';
  createdAt: string;
  updatedAt: string;
}

export interface RouteSnapshot {
  id: string;
  flightId: string;
  originLatitude?: number;
  originLongitude?: number;
  destinationAirportCode: string;
  distanceMeters?: number;
  durationSeconds: number;
  calculatedAt: string;
  source: 'manual' | 'google_routes';
}

export interface ReminderTask {
  id: string;
  flightId: string;
  routeSnapshotId: string | null;
  state: ReminderState;
  endReason: ReminderEndReason;
  departureTimeUtc: string;
  estimatedTravelSeconds: number;
  scheduledStartTimeUtc: string;
  baselineLatitude?: number;
  baselineLongitude?: number;
  baselineAccuracyMeters?: number;
  baselineCapturedAt?: string;
  lastLatitude?: number;
  lastLongitude?: number;
  lastAccuracyMeters?: number;
  lastLocationAt?: string;
  movementConfirmationCount: number;
  nextReminderAt?: string;
  notificationIds: string[];
  lastScheduledReminderAt?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface TaskWithDetails {
  task: ReminderTask;
  flight: Flight;
  route: RouteSnapshot | null;
}

export interface NewTaskInput {
  flightNumber: string;
  flightDate: string;
  departureAirportCode: string;
  departureAirportName?: string;
  departureTimeLocal: string;
  departureTimeZone: string;
  travelMinutes: number;
}

export interface LocationFix {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  timestamp: number;
  mocked?: boolean;
}

export interface StartupNotice {
  taskId: string;
  attempt: number;
  nextRetryAt: string | null;
  message: string;
}
