import type { SQLiteDatabase } from "expo-sqlite";

export type Target = {
  id: number;
  subject_id: number;
  target_minutes: number; // study target
  test_minutes: number; // test target
  name: string;
};

export async function getTargetsByDate(db: SQLiteDatabase, date: string) {
  return db.getAllAsync<Target>(
    `SELECT t.id, t.subject_id, t.target_minutes, t.test_minutes, s.name
     FROM daily_targets t
     JOIN subjects s ON s.id = t.subject_id
     WHERE t.target_date = ?
     ORDER BY s.name COLLATE NOCASE`,
    date
  );
}

export async function saveTarget(
  db: SQLiteDatabase,
  subjectId: number,
  date: string,
  studyMinutes: number,
  testMinutes: number
) {
  await db.runAsync(
    `INSERT INTO daily_targets (subject_id, target_date, target_minutes, test_minutes)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(subject_id, target_date)
     DO UPDATE SET target_minutes = excluded.target_minutes,
                   test_minutes = excluded.test_minutes`,
    subjectId,
    date,
    studyMinutes,
    testMinutes
  );
}

export async function deleteTarget(db: SQLiteDatabase, id: number) {
  await db.runAsync("DELETE FROM daily_targets WHERE id = ?", id);
}