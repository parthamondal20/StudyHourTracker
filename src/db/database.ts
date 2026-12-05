import * as SQLite from "expo-sqlite";
export const DATABASE_NAME = "study_tracker.db";

export async function initDatabase(db:SQLite.SQLiteDatabase) {
    await db.execAsync(`
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;
    `);
    console.log("SQLite database initialized successfully!");
}