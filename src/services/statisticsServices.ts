// src/services/statisticsServices.ts
import type { SQLiteDatabase } from "expo-sqlite";

export type Timeframe = "week" | "month" | "all";

export type DailyBarPoint = {
  date: string;
  label: string;
  subLabel: string;
  studyMinutes: number;
  testMinutes: number;
  totalMinutes: number;
};

export type SubjectDistributionRow = {
  subject_id: number;
  name: string;
  studyMinutes: number;
  testMinutes: number;
  totalMinutes: number;
  percentage: number;
};

export type StatisticsData = {
  totalMinutes: number;
  studyMinutes: number;
  testMinutes: number;
  dailyAverageMinutes: number;
  longestSessionMinutes: number;
  longestSessionSubject: string | null;
  currentStreakDays: number;
  mostProductiveDay: string;
  mostProductiveDayMinutes: number;
  bars: DailyBarPoint[];
  subjectDistribution: SubjectDistributionRow[];
};

const pad = (n: number) => String(n).padStart(2, "0");

const toDateKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const fromDateKey = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};

const shiftDateKey = (key: string, deltaDays: number) => {
  const d = fromDateKey(key);
  d.setDate(d.getDate() + deltaDays);
  return toDateKey(d);
};

export async function getStatistics(
  db: SQLiteDatabase,
  timeframe: Timeframe
): Promise<StatisticsData> {
  const now = new Date();
  const todayKey = toDateKey(now);

  let fromKey: string | null = null;
  let daySpan = 1;

  if (timeframe === "week") {
    fromKey = shiftDateKey(todayKey, -6);
    daySpan = 7;
  } else if (timeframe === "month") {
    fromKey = shiftDateKey(todayKey, -29);
    daySpan = 30;
  }

  const sessionRows = fromKey
    ? await db.getAllAsync<{
        id: number;
        subject_id: number;
        subject_name: string;
        session_date: string;
        duration_minutes: number;
        kind: "study" | "test";
      }>(
        `SELECT ss.id, ss.subject_id, s.name AS subject_name, ss.session_date,
                ss.duration_minutes, ss.kind
         FROM study_sessions ss
         LEFT JOIN subjects s ON s.id = ss.subject_id
         WHERE ss.session_date BETWEEN ? AND ?
         ORDER BY ss.session_date ASC, ss.id ASC`,
        fromKey,
        todayKey
      )
    : await db.getAllAsync<{
        id: number;
        subject_id: number;
        subject_name: string;
        session_date: string;
        duration_minutes: number;
        kind: "study" | "test";
      }>(
        `SELECT ss.id, ss.subject_id, s.name AS subject_name, ss.session_date,
                ss.duration_minutes, ss.kind
         FROM study_sessions ss
         LEFT JOIN subjects s ON s.id = ss.subject_id
         WHERE ss.session_date <= ?
         ORDER BY ss.session_date ASC, ss.id ASC`,
        todayKey
      );

  let totalMinutes = 0;
  let studyMinutes = 0;
  let testMinutes = 0;
  let longestSessionMinutes = 0;
  let longestSessionSubject: string | null = null;

  const dayMap: Record<string, { study: number; test: number; total: number }> = {};
  const weekdayTotals: number[] = Array(7).fill(0);
  const subjectMap: Record<
    number,
    { subject_id: number; name: string; study: number; test: number; total: number }
  > = {};

  for (const row of sessionRows) {
    const dur = Math.max(0, row.duration_minutes ?? 0);
    totalMinutes += dur;

    if (row.kind === "test") {
      testMinutes += dur;
    } else {
      studyMinutes += dur;
    }

    if (dur > longestSessionMinutes) {
      longestSessionMinutes = dur;
      longestSessionSubject = row.subject_name ?? "Subject";
    }

    if (!dayMap[row.session_date]) {
      dayMap[row.session_date] = { study: 0, test: 0, total: 0 };
    }
    if (row.kind === "test") {
      dayMap[row.session_date].test += dur;
    } else {
      dayMap[row.session_date].study += dur;
    }
    dayMap[row.session_date].total += dur;

    const dt = fromDateKey(row.session_date);
    weekdayTotals[dt.getDay()] += dur;

    const sid = row.subject_id;
    if (!subjectMap[sid]) {
      subjectMap[sid] = {
        subject_id: sid,
        name: row.subject_name ?? "Archived Subject",
        study: 0,
        test: 0,
        total: 0,
      };
    }
    if (row.kind === "test") {
      subjectMap[sid].test += dur;
    } else {
      subjectMap[sid].study += dur;
    }
    subjectMap[sid].total += dur;
  }

  // If "All Time", compute span from earliest session date to today (at least 1 day)
  if (!fromKey) {
    if (sessionRows.length > 0) {
      const firstDate = fromDateKey(sessionRows[0].session_date);
      const diffMs = fromDateKey(todayKey).getTime() - firstDate.getTime();
      daySpan = Math.max(1, Math.floor(diffMs / (1000 * 60 * 60 * 24)) + 1);
    } else {
      daySpan = 1;
    }
  }

  const dailyAverageMinutes = Math.round(totalMinutes / daySpan);

  // Most productive weekday
  const weekdayNames = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];
  let bestWeekdayIndex = 0;
  for (let i = 1; i < weekdayTotals.length; i++) {
    if (weekdayTotals[i] > weekdayTotals[bestWeekdayIndex]) {
      bestWeekdayIndex = i;
    }
  }
  const mostProductiveDayMinutes = weekdayTotals[bestWeekdayIndex];
  const mostProductiveDay =
    mostProductiveDayMinutes > 0 ? weekdayNames[bestWeekdayIndex] : "—";

  // Current consecutive study streak ending today or yesterday
  const activeDatesRows = await db.getAllAsync<{ session_date: string }>(
    `SELECT DISTINCT session_date
     FROM study_sessions
     WHERE duration_minutes > 0 AND session_date <= ?
     ORDER BY session_date DESC`,
    todayKey
  );
  const activeSet = new Set(activeDatesRows.map((r) => r.session_date));

  let currentStreakDays = 0;
  let cursor = activeSet.has(todayKey)
    ? todayKey
    : activeSet.has(shiftDateKey(todayKey, -1))
      ? shiftDateKey(todayKey, -1)
      : null;

  while (cursor && activeSet.has(cursor)) {
    currentStreakDays += 1;
    cursor = shiftDateKey(cursor, -1);
  }

  // Build chart bars (7 bars for Week, 10 grouped/sampled or 14/30 bars for Month)
  const bars: DailyBarPoint[] = [];
  if (timeframe === "week") {
    for (let i = 6; i >= 0; i--) {
      const k = shiftDateKey(todayKey, -i);
      const dt = fromDateKey(k);
      const entry = dayMap[k];
      bars.push({
        date: k,
        label: dt.toLocaleDateString("en-US", { weekday: "short" }),
        subLabel: `${dt.getDate()}`,
        studyMinutes: entry?.study ?? 0,
        testMinutes: entry?.test ?? 0,
        totalMinutes: entry?.total ?? 0,
      });
    }
  } else if (timeframe === "month") {
    for (let i = 29; i >= 0; i--) {
      const k = shiftDateKey(todayKey, -i);
      const dt = fromDateKey(k);
      const entry = dayMap[k];
      bars.push({
        date: k,
        label: i % 5 === 0 || i === 0 ? `${dt.getDate()}` : "",
        subLabel: dt.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        studyMinutes: entry?.study ?? 0,
        testMinutes: entry?.test ?? 0,
        totalMinutes: entry?.total ?? 0,
      });
    }
  } else {
    // All time: last 7 active/recent days or up to 14 days so bars remain readable
    const sliceCount = Math.min(daySpan, 14);
    for (let i = sliceCount - 1; i >= 0; i--) {
      const k = shiftDateKey(todayKey, -i);
      const dt = fromDateKey(k);
      const entry = dayMap[k];
      bars.push({
        date: k,
        label: i % 2 === 0 || sliceCount <= 7 ? `${dt.getDate()}` : "",
        subLabel: dt.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        studyMinutes: entry?.study ?? 0,
        testMinutes: entry?.test ?? 0,
        totalMinutes: entry?.total ?? 0,
      });
    }
  }

  const subjectDistribution: SubjectDistributionRow[] = Object.values(subjectMap)
    .sort((a, b) => b.total - a.total)
    .map((item) => ({
      subject_id: item.subject_id,
      name: item.name,
      studyMinutes: item.study,
      testMinutes: item.test,
      totalMinutes: item.total,
      percentage:
        totalMinutes > 0 ? Math.round((item.total / totalMinutes) * 100) : 0,
    }));

  return {
    totalMinutes,
    studyMinutes,
    testMinutes,
    dailyAverageMinutes,
    longestSessionMinutes,
    longestSessionSubject,
    currentStreakDays,
    mostProductiveDay,
    mostProductiveDayMinutes,
    bars,
    subjectDistribution,
  };
}