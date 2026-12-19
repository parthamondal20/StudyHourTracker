// src/utils/timer.ts
// Pure timer maths. No React, no SQLite, no notifications, so it is trivial to test.
// Rule: elapsed time is ALWAYS computed from timestamps, never by counting ticks.

export type TimerKind = "study" | "test";
export type TimerMode = "stopwatch" | "countdown";
export type TimerStatus = "running" | "paused" | "completed";

export type ActiveTimer = {
  id: number; // always 1
  subject_id: number;
  kind: TimerKind;
  mode: TimerMode;
  status: TimerStatus;
  started_at: number; // epoch ms of the first start
  segment_started_at: number | null; // epoch ms of the last resume (null when paused)
  accumulated_ms: number; // time banked before the current segment
  target_ms: number | null; // countdown length, or the stopwatch's optional alarm
  alarm_fired: number; // 0 | 1
  notes: string | null;
  last_heartbeat: number;
};

/** A forgotten stopwatch never credits more than this. */
export const MAX_SESSION_MS = 8 * 60 * 60 * 1000;
/** A running stopwatch with no heartbeat for this long is treated as "app was killed". */
export const STALE_RUNNING_MS = 3 * 60 * 1000;
/** A paused timer untouched for this long is saved automatically. */
export const STALE_PAUSED_MS = 6 * 60 * 60 * 1000;

export function getElapsedMs(t: ActiveTimer, now: number = Date.now()): number {
  const live =
    t.status === "running" && t.segment_started_at !== null
      ? Math.max(now - t.segment_started_at, 0)
      : 0;
  const total = t.accumulated_ms + live;
  // A countdown stops at its target. A stopwatch keeps going past its alarm.
  return t.mode === "countdown" && t.target_ms !== null ? Math.min(total, t.target_ms) : total;
}

export function getRemainingMs(t: ActiveTimer, now: number = Date.now()): number | null {
  return t.target_ms === null ? null : Math.max(t.target_ms - getElapsedMs(t, now), 0);
}

/** Epoch ms at which the alarm should ring (null if no alarm or not running). */
export function getAlarmDueAt(t: ActiveTimer): number | null {
  if (t.status !== "running" || t.target_ms === null || t.segment_started_at === null) {
    return null;
  }
  return t.segment_started_at + (t.target_ms - t.accumulated_ms);
}

export function isAlarmDue(t: ActiveTimer, now: number = Date.now(), slackMs = 0): boolean {
  if (t.alarm_fired === 1) return false;
  const dueAt = getAlarmDueAt(t);
  return dueAt !== null && now + slackMs >= dueAt;
}