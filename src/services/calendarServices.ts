// src/services/calendarServices.ts
import type { SQLiteDatabase } from "expo-sqlite";

export type DaySummary = {
    study_done: number;
    test_done: number;
    study_target: number;
    test_target: number;
    sessions: number;
};

export type MonthSummary = Record<string, DaySummary>;

const empty = (): DaySummary => ({
    study_done: 0,
    test_done: 0,
    study_target: 0,
    test_target: 0,
    sessions: 0,
});

/** Study/test minutes, targets and session counts for every day in a date range. */
export async function getMonthSummary(db: SQLiteDatabase, from: string, to: string) {
    const summary: MonthSummary = {};

    const sessions = await db.getAllAsync<{
        day: string;
        kind: string;
        total: number;
        count: number;
    }>(
        `SELECT session_date AS day, kind, SUM(duration_minutes) AS total, COUNT(*) AS count
     FROM study_sessions
     WHERE session_date BETWEEN ? AND ?
     GROUP BY session_date, kind`,
        from,
        to
    );

    sessions.forEach((r) => {
        const d = (summary[r.day] ??= empty());
        if (r.kind === "test") d.test_done += r.total;
        else d.study_done += r.total;
        d.sessions += r.count;
    });

    const targets = await db.getAllAsync<{ day: string; study: number; test: number }>(
        `SELECT target_date AS day, SUM(target_minutes) AS study, SUM(test_minutes) AS test
     FROM daily_targets
     WHERE target_date BETWEEN ? AND ?
     GROUP BY target_date`,
        from,
        to
    );

    targets.forEach((r) => {
        const d = (summary[r.day] ??= empty());
        d.study_target = r.study;
        d.test_target = r.test;
    });

    return summary;
}