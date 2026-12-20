import * as SQLite from 'expo-sqlite';

const DATABASE_NAME = 'dontforgeturstuff.db';

const SCHEMA = `
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS flights (
  id TEXT PRIMARY KEY NOT NULL,
  flight_number TEXT NOT NULL,
  flight_date TEXT NOT NULL,
  departure_airport_code TEXT NOT NULL,
  departure_airport_name TEXT,
  departure_time_utc TEXT NOT NULL,
  departure_time_zone TEXT NOT NULL,
  source TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS route_snapshots (
  id TEXT PRIMARY KEY NOT NULL,
  flight_id TEXT NOT NULL,
  origin_latitude REAL,
  origin_longitude REAL,
  destination_airport_code TEXT NOT NULL,
  distance_meters REAL,
  duration_seconds INTEGER NOT NULL,
  calculated_at TEXT NOT NULL,
  source TEXT NOT NULL,
  FOREIGN KEY (flight_id) REFERENCES flights(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS reminder_tasks (
  id TEXT PRIMARY KEY NOT NULL,
  flight_id TEXT NOT NULL,
  route_snapshot_id TEXT,
  state TEXT NOT NULL,
  end_reason TEXT,
  departure_time_utc TEXT NOT NULL,
  estimated_travel_seconds INTEGER NOT NULL,
  scheduled_start_time_utc TEXT NOT NULL,
  baseline_latitude REAL,
  baseline_longitude REAL,
  baseline_accuracy_meters REAL,
  baseline_captured_at TEXT,
  last_latitude REAL,
  last_longitude REAL,
  last_accuracy_meters REAL,
  last_location_at TEXT,
  movement_confirmation_count INTEGER NOT NULL DEFAULT 0,
  alarm_mode TEXT NOT NULL DEFAULT 'audible',
  alarm_phase TEXT NOT NULL DEFAULT 'initial',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT,
  FOREIGN KEY (flight_id) REFERENCES flights(id) ON DELETE CASCADE,
  FOREIGN KEY (route_snapshot_id) REFERENCES route_snapshots(id)
);

CREATE INDEX IF NOT EXISTS reminder_tasks_state_idx
  ON reminder_tasks(state);
`;

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function ensureMigrations(database: SQLite.SQLiteDatabase): Promise<void> {
  const columns = await database.getAllAsync<{ name: string }>(
    'PRAGMA table_info(reminder_tasks)',
  );
  if (!columns.some((column) => column.name === 'alarm_mode')) {
    await database.execAsync(
      "ALTER TABLE reminder_tasks ADD COLUMN alarm_mode TEXT NOT NULL DEFAULT 'audible'",
    );
  }
  if (!columns.some((column) => column.name === 'alarm_phase')) {
    await database.execAsync(
      "ALTER TABLE reminder_tasks ADD COLUMN alarm_phase TEXT NOT NULL DEFAULT 'initial'",
    );
    await database.execAsync(
      "UPDATE reminder_tasks SET alarm_phase = 'leave' WHERE alarm_mode = 'vibration_only'",
    );
  }
}

async function openDatabase(): Promise<SQLite.SQLiteDatabase> {
  const database = await SQLite.openDatabaseAsync(DATABASE_NAME);
  await database.execAsync(SCHEMA);
  await ensureMigrations(database);
  return database;
}

export function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = openDatabase().catch((error) => {
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}
