import type { SQLiteDatabase } from "expo-sqlite";

async function hasColumn(db: SQLiteDatabase, table: string, column: string) {
  const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
  return cols.some((c) => c.name === column);
}

export async function createTables(db: SQLiteDatabase) {
  try {
    await db.execAsync(`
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

      CREATE INDEX IF NOT EXISTS idx_sessions_date ON study_sessions (session_date);
    `);

    // Migrations for tables created before these columns existed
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
  } catch (error) {
    console.log("failed to create tables:", error);
  }
}