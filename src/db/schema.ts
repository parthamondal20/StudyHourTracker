// src/db/schema.ts
import type { SQLiteDatabase } from "expo-sqlite";

async function hasColumn(db: SQLiteDatabase, table: string, column: string) {
  const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
  return cols.some((c) => c.name === column);
}

export async function dropAllTables(db: SQLiteDatabase) {
  // Children first, then parents, so foreign keys never block a drop
  await db.execAsync(`
    DROP TABLE IF EXISTS active_timer;
    DROP TABLE IF EXISTS study_sessions;
    DROP TABLE IF EXISTS daily_targets;
    DROP TABLE IF EXISTS subjects;
    DROP TABLE IF EXISTS settings;
  `);
  console.log("all tables dropped");
}

export async function createTables(db: SQLiteDatabase) {
  try {
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS subjects (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      CREATE TABLE IF NOT EXISTS daily_targets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject_id INTEGER NOT NULL,
        target_date TEXT NOT NULL,
        target_minutes INTEGER NOT NULL DEFAULT 60,
        test_minutes INTEGER NOT NULL DEFAULT 0,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE,
        UNIQUE(subject_id, target_date)
      );

      CREATE TABLE IF NOT EXISTS study_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        subject_id INTEGER NOT NULL,
        session_date TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
        kind TEXT NOT NULL DEFAULT 'study',
        mode TEXT NOT NULL DEFAULT 'stopwatch',
        notes TEXT,
        started_at TEXT,
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
      );

      -- The ONE timer that is running / paused / just completed right now.
      -- Single row (id = 1). Saved sessions still live in study_sessions, so
      -- calendar, statistics and targets keep working unchanged.
      CREATE TABLE IF NOT EXISTS active_timer (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        subject_id INTEGER NOT NULL,
        kind TEXT NOT NULL DEFAULT 'study',
        mode TEXT NOT NULL DEFAULT 'stopwatch',
        status TEXT NOT NULL CHECK (status IN ('running','paused','completed')),
        started_at INTEGER NOT NULL,          -- first start, epoch ms
        segment_started_at INTEGER,           -- last resume, epoch ms (NULL when paused)
        accumulated_ms INTEGER NOT NULL DEFAULT 0,
        target_ms INTEGER,                    -- countdown length, or stopwatch alarm
        alarm_fired INTEGER NOT NULL DEFAULT 0,
        notes TEXT,
        last_heartbeat INTEGER NOT NULL,
        FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_date ON study_sessions (session_date);
      CREATE INDEX IF NOT EXISTS idx_targets_date ON daily_targets (target_date);
    `);

    // ---------- Migrations for databases created by older versions ----------

    if (!(await hasColumn(db, "subjects", "created_at"))) {
      // SQLite can't add a column with a non-constant default, so add it plain
      await db.execAsync("ALTER TABLE subjects ADD COLUMN created_at TEXT");
      await db.execAsync(
        "UPDATE subjects SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL"
      );
    }

    if (!(await hasColumn(db, "daily_targets", "test_minutes"))) {
      await db.execAsync(
        "ALTER TABLE daily_targets ADD COLUMN test_minutes INTEGER NOT NULL DEFAULT 0"
      );
    }

    if (!(await hasColumn(db, "study_sessions", "kind"))) {
      await db.execAsync(
        "ALTER TABLE study_sessions ADD COLUMN kind TEXT NOT NULL DEFAULT 'study'"
      );
    }

    if (!(await hasColumn(db, "study_sessions", "mode"))) {
      await db.execAsync(
        "ALTER TABLE study_sessions ADD COLUMN mode TEXT NOT NULL DEFAULT 'stopwatch'"
      );
    }

    if (!(await hasColumn(db, "study_sessions", "started_at"))) {
      await db.execAsync("ALTER TABLE study_sessions ADD COLUMN started_at TEXT");
    }

    // NEW: marks sessions that were saved automatically after an app kill / reboot
    if (!(await hasColumn(db, "study_sessions", "auto_saved"))) {
      await db.execAsync(
        "ALTER TABLE study_sessions ADD COLUMN auto_saved INTEGER NOT NULL DEFAULT 0"
      );
    }

    console.log("tables ready");
  } catch (error) {
    console.log("failed to create tables:", error);
    // Re-throw: running the app on a half-built schema corrupts data later.
    throw error;
  }
}