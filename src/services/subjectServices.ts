import { SQLiteDatabase } from "expo-sqlite";

export type Subject = {
  id: number;
  name: string;
  created_at: string;
};

export type SubjectSummary = {
  id: number;
  name: string;
  study_minutes: number;
  test_minutes: number;
  today_minutes: number;
  session_count: number;
};

export async function addSubject(db: SQLiteDatabase, name: string) {
  const result = await db.runAsync(`INSERT INTO subjects(name) VALUES (?)`, name.trim());
  return result.lastInsertRowId;
}

export async function getSubjects(db: SQLiteDatabase) {
  return db.getAllAsync<Subject>("SELECT * FROM subjects ORDER BY created_at DESC");
}

/** Real totals for the subject details screen (replaces the old 00:00:00 placeholders). */
export async function getSubjectSummary(db: SQLiteDatabase, id: number, today: string) {
  return db.getFirstAsync<SubjectSummary>(
    `SELECT s.id, s.name,
       COALESCE((SELECT SUM(duration_minutes) FROM study_sessions
                 WHERE subject_id = s.id AND kind = 'study'), 0) AS study_minutes,
       COALESCE((SELECT SUM(duration_minutes) FROM study_sessions
                 WHERE subject_id = s.id AND kind = 'test'), 0) AS test_minutes,
       COALESCE((SELECT SUM(duration_minutes) FROM study_sessions
                 WHERE subject_id = s.id AND session_date = ?), 0) AS today_minutes,
       (SELECT COUNT(*) FROM study_sessions WHERE subject_id = s.id) AS session_count
     FROM subjects s
     WHERE s.id = ?`,
    today,
    id
  );
}

export async function deleteSubject(db: SQLiteDatabase, id: number) {
  await db.runAsync("DELETE FROM subjects WHERE id = ?", id);
}