import type { SQLiteDatabase } from "expo-sqlite";

export type DailyProgress = {
  subject_id: number;
  name: string;
  study_target: number;
  test_target: number;
  study_done: number;
  test_done: number;
};

export type DayTotals = Record<string, { target: number; studied: number }>;

/** Study and test: target vs done, per subject, for one day. */
export async function getDailyProgress(db: SQLiteDatabase, date: string) {
  const rows = await db.getAllAsync<DailyProgress>(
    `SELECT s.id AS subject_id, s.name,
            COALESCE(t.target_minutes, 0) AS study_target,
            COALESCE(t.test_minutes, 0) AS test_target,
            COALESCE((SELECT SUM(duration_minutes) FROM study_sessions
                      WHERE subject_id = s.id AND session_date = ? AND kind = 'study'), 0) AS study_done,
            COALESCE((SELECT SUM(duration_minutes) FROM study_sessions
                      WHERE subject_id = s.id AND session_date = ? AND kind = 'test'), 0) AS test_done
     FROM subjects s
     LEFT JOIN daily_targets t ON t.subject_id = s.id AND t.target_date = ?
     ORDER BY s.name COLLATE NOCASE`,
    date,
    date,
    date
  );
  return rows.filter(
    (r) => r.study_target + r.test_target + r.study_done + r.test_done > 0
  );
}

/** Total target and studied minutes per date (inclusive range). */
export async function getDayTotals(db: SQLiteDatabase, from: string, to: string) {
  const totals: DayTotals = {};

  const targets = await db.getAllAsync<{ day: string; total: number }>(
    `SELECT target_date AS day, SUM(target_minutes + test_minutes) AS total
     FROM daily_targets WHERE target_date BETWEEN ? AND ?
     GROUP BY target_date`,
    from,
    to
  );
  targets.forEach((r) => (totals[r.day] = { target: r.total, studied: 0 }));

  const studied = await db.getAllAsync<{ day: string; total: number }>(
    `SELECT session_date AS day, SUM(duration_minutes) AS total
     FROM study_sessions WHERE session_date BETWEEN ? AND ?
     GROUP BY session_date`,
    from,
    to
  );
  studied.forEach((r) => {
    totals[r.day] = { target: totals[r.day]?.target ?? 0, studied: r.total };
  });

  return totals;
}