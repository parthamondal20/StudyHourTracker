// src/services/sessionServices.ts
import { SQLiteDatabase } from "expo-sqlite";
export type SessionKind = "study" | "test";

export type Session = {
  id: number;
  subject_id: number;
  name: string;
  session_date: string;
  duration_minutes: number;
  kind: SessionKind;
  mode: "stopwatch" | "countdown";
  notes: string | null;
  started_at: string | null;
};

export async function saveSession(
  db: SQLiteDatabase,
  data: {
    subjectId: number;
    date: string;
    minutes: number;
    kind: SessionKind;
    mode: "stopwatch" | "countdown";
    notes: string;
    startedAt: string | null;
  }
) {
  const result = await db.runAsync(
    `INSERT INTO study_sessions
       (subject_id, session_date, duration_minutes, kind, mode, notes, started_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    data.subjectId,
    data.date,
    data.minutes,
    data.kind,
    data.mode,
    data.notes.trim() || null,
    data.startedAt
  );
  return result.lastInsertRowId;
}

export async function getSessionsByDate(db: SQLiteDatabase, date: string) {
  return db.getAllAsync<Session>(
    `SELECT ss.id, ss.subject_id, s.name, ss.session_date, ss.duration_minutes,
            ss.kind, ss.mode, ss.notes, ss.started_at
     FROM study_sessions ss
     JOIN subjects s ON s.id = ss.subject_id
     WHERE ss.session_date = ?
     ORDER BY ss.id DESC`,
    date
  );
}
export async function deleteSession(db: SQLiteDatabase, id: number) {
    await db.runAsync("DELETE FROM study_sessions WHERE id = ?", id);
}