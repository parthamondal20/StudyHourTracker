// src/db/database.ts
import * as SQLite from "expo-sqlite";
import { createTables } from "@/db/schema";

export const DATABASE_NAME = "study_tracker.db";

/** Per-connection pragmas. Run on every connection that is opened. */
export async function initDatabase(db: SQLite.SQLiteDatabase) {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `);
  console.log("SQLite database initialized successfully!");
}

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/**
 * Shared connection for code that runs outside React (notification buttons,
 * alarms, headless tasks). It also owns schema creation, so the schema is
 * created exactly once per process no matter who starts first.
 */
export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
      await initDatabase(db);
      await createTables(db);
      return db;
    })().catch((error) => {
      dbPromise = null; // allow a retry on the next call
      throw error;
    });
  }
  return dbPromise;
}

/** For <SQLiteProvider onInit>: waits for the one-time schema setup. */
export async function ensureSchema() {
  await getDb();
}