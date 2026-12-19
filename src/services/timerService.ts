// src/services/timerService.ts
// The single source of truth for the running timer. The React screen, the
// notification buttons and the alarm ALL go through these functions, so there
// is one code path and no races between them.
//
// State lives in the `active_timer` table. Saved sessions go to `study_sessions`.
import { getDb } from "@/db/database";
import { saveSession } from "@/services/sessionServices";
import {
  clearTimerNotifications,
  dismissAlarmNotification,
  cancelAlarmNotification,
  hideOngoingNotification,
  scheduleAlarmNotification,
  showOngoingNotification,
  showResultNotification,
} from "@/services/timerNotifications";
import { fmt } from "@/utils/time";
import {
  MAX_SESSION_MS,
  STALE_PAUSED_MS,
  STALE_RUNNING_MS,
  getAlarmDueAt,
  getElapsedMs,
  isAlarmDue,
  type ActiveTimer,
  type TimerKind,
  type TimerMode,
} from "@/utils/timer";
import { EventType, type Event } from "react-native-notify-kit";

const RESET_CONFIRM_MS = 5000;
const ALARM_SLACK_MS = 1500; // OS delivers the alarm a hair before our own clock agrees
const LIVE_ALARM_WINDOW_MS = 8000; // later than this, the alarm already rang while we were away

/* ---------- Tiny event bus so the UI refreshes when a notification button is used ---------- */

type TimerEvent = "changed" | "alarm";
const listeners = new Set<(event: TimerEvent) => void>();

export function subscribeTimer(listener: (event: TimerEvent) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emit(event: TimerEvent) {
  listeners.forEach((listener) => {
    try {
      listener(event);
    } catch (error) {
      console.log("[timer] listener failed:", error);
    }
  });
}

/** A notification problem must never stop the timer or lose data. */
async function safe(label: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (error) {
    console.log(`[timer] ${label} failed:`, error);
  }
}

/* ---------- Small helpers ---------- */

const pad = (n: number) => String(n).padStart(2, "0");
const toDateKey = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

async function getSubjectName(subjectId: number) {
  const db = await getDb();
  const row = await db.getFirstAsync<{ name: string }>(
    "SELECT name FROM subjects WHERE id = ?",
    subjectId
  );
  return row?.name ?? "Subject";
}

export async function getActiveTimer(): Promise<ActiveTimer | null> {
  const db = await getDb();
  return db.getFirstAsync<ActiveTimer>("SELECT * FROM active_timer WHERE id = 1");
}

/** Brings the notification and the OS alarm in line with the saved timer state. */
async function syncNotifications(t: ActiveTimer | null) {
  if (!t) {
    await safe("clear notifications", clearTimerNotifications);
    return;
  }
  const name = await getSubjectName(t.subject_id);

  if (t.status === "completed") {
    await safe("hide ongoing", hideOngoingNotification);
    return;
  }

  await safe("show ongoing", () => showOngoingNotification(t, name));

  const now = Date.now();
  const dueAt = getAlarmDueAt(t);
  if (t.status === "running" && t.alarm_fired === 0 && dueAt !== null && dueAt > now) {
    await safe("schedule alarm", () => scheduleAlarmNotification(dueAt, name, t));
  } else {
    await safe("cancel alarm", cancelAlarmNotification);
  }
}

/* ---------- Actions ---------- */

export async function startTimer(p: {
  subjectId: number;
  kind: TimerKind;
  mode: TimerMode;
  /** Countdown length, or the optional "ring after" for a stopwatch. */
  targetMs: number | null;
  notes?: string;
}) {
  const db = await getDb();
  if (await getActiveTimer()) throw new Error("A timer is already active");

  const now = Date.now();
  await db.runAsync(
    `INSERT INTO active_timer
       (id, subject_id, kind, mode, status, started_at, segment_started_at,
        accumulated_ms, target_ms, alarm_fired, notes, last_heartbeat)
     VALUES (1, ?, ?, ?, 'running', ?, ?, 0, ?, 0, ?, ?)`,
    p.subjectId,
    p.kind,
    p.mode,
    now,
    now,
    p.targetMs,
    p.notes?.trim() || null,
    now
  );

  const t = await getActiveTimer();
  await syncNotifications(t);
  emit("changed");
  return t;
}

export async function pauseTimer() {
  const db = await getDb();
  const now = Date.now();
  await db.runAsync(
    `UPDATE active_timer
        SET status = 'paused',
            accumulated_ms = accumulated_ms + (? - segment_started_at),
            segment_started_at = NULL,
            last_heartbeat = ?
      WHERE id = 1 AND status = 'running'`,
    now,
    now
  );
  await syncNotifications(await getActiveTimer());
  emit("changed");
}

export async function resumeTimer() {
  const db = await getDb();
  const now = Date.now();
  await db.runAsync(
    `UPDATE active_timer
        SET status = 'running', segment_started_at = ?, last_heartbeat = ?
      WHERE id = 1 AND status = 'paused'`,
    now,
    now
  );
  await syncNotifications(await getActiveTimer());
  emit("changed");
}

export async function updateTimerNotes(notes: string) {
  const db = await getDb();
  await db.runAsync("UPDATE active_timer SET notes = ? WHERE id = 1", notes);
}

/** Returns false when there is no live timer left to keep alive. */
export async function touchHeartbeat() {
  const db = await getDb();
  const result = await db.runAsync(
    "UPDATE active_timer SET last_heartbeat = ? WHERE id = 1 AND status != 'completed'",
    Date.now()
  );
  return result.changes > 0;
}

export type SaveResult =
  | { status: "saved"; minutes: number; subjectName: string }
  | { status: "too_short" }
  | { status: "none" };

/**
 * Turns the active timer into a saved study session.
 * `endAt` lets recovery end a session at the last heartbeat instead of "now".
 */
export async function saveActiveTimer(
  opts: { notes?: string; autoSaved?: boolean; endAt?: number } = {}
): Promise<SaveResult> {
  const db = await getDb();
  const t = await getActiveTimer();
  if (!t) return { status: "none" };

  const endAt = opts.endAt ?? Date.now();
  const cap = Math.max(MAX_SESSION_MS, t.target_ms ?? 0);
  const elapsed = Math.min(getElapsedMs(t, endAt), cap);
  const minutes = Math.round(elapsed / 60000);
  const subjectName = await getSubjectName(t.subject_id);

  if (minutes < 1) {
    // study_sessions requires duration_minutes > 0, so tiny sessions are dropped
    await db.runAsync("DELETE FROM active_timer WHERE id = 1");
  } else {
    await db.withTransactionAsync(async () => {
      await saveSession(db, {
        subjectId: t.subject_id,
        date: toDateKey(t.started_at),
        minutes,
        kind: t.kind,
        mode: t.mode,
        notes: opts.notes ?? t.notes ?? "",
        startedAt: new Date(t.started_at).toISOString(),
        autoSaved: opts.autoSaved,
      });
      await db.runAsync("DELETE FROM active_timer WHERE id = 1");
    });
  }

  await safe("clear notifications", clearTimerNotifications);
  emit("changed");

  return minutes < 1 ? { status: "too_short" } : { status: "saved", minutes, subjectName };
}

export async function resetTimer() {
  const db = await getDb();
  await db.runAsync("DELETE FROM active_timer WHERE id = 1");
  await safe("clear notifications", clearTimerNotifications);
  emit("changed");
}

/** Call before deleting a subject so no orphaned notification keeps running. */
export async function resetTimerIfSubject(subjectId: number) {
  const t = await getActiveTimer();
  if (t && t.subject_id === subjectId) await resetTimer();
}

/* ---------- Alarm ---------- */

/**
 * Idempotent: the first caller flips `alarm_fired`, everyone else gets false.
 * Safe to call from the UI tick, the notification delivery event and recovery.
 */
export async function handleAlarmDue(slackMs = 0): Promise<boolean> {
  const db = await getDb();
  const t = await getActiveTimer();
  const now = Date.now();
  if (!t || !isAlarmDue(t, now, slackMs)) return false;

  const isCountdown = t.mode === "countdown";
  const result = isCountdown
    ? await db.runAsync(
        `UPDATE active_timer
            SET status = 'completed', accumulated_ms = target_ms,
                segment_started_at = NULL, alarm_fired = 1
          WHERE id = 1 AND alarm_fired = 0`
      )
    : await db.runAsync(
        "UPDATE active_timer SET alarm_fired = 1 WHERE id = 1 AND alarm_fired = 0"
      );
  if (result.changes === 0) return false;

  if (isCountdown) await safe("hide ongoing", hideOngoingNotification);

  const overdueMs = now - (getAlarmDueAt(t) ?? now);
  emit("changed");
  if (overdueMs < LIVE_ALARM_WINDOW_MS) emit("alarm");
  return true;
}

/* ---------- Recovery after the app was killed ---------- */

export type RecoveryResult = { minutes: number; subjectName: string } | null;

/**
 * Run once at app launch. Saves anything that can no longer continue, and
 * re-arms the notification and alarm for a timer that is still valid.
 */
export async function recoverTimer(): Promise<RecoveryResult> {
  const t = await getActiveTimer();
  if (!t) return null;

  const now = Date.now();
  let endAt: number | null = null;

  if (t.status === "completed") {
    endAt = now; // elapsed is already pinned to the target
  } else if (t.status === "running") {
    if (t.mode === "countdown" && t.target_ms !== null && getElapsedMs(t, now) >= t.target_ms) {
      endAt = now; // it finished while the app was closed
    } else if (t.mode === "stopwatch" && now - t.last_heartbeat > STALE_RUNNING_MS) {
      endAt = t.last_heartbeat; // trust the last sign of life, not "now"
    }
  } else if (t.status === "paused" && now - t.last_heartbeat > STALE_PAUSED_MS) {
    endAt = now;
  }

  if (endAt === null) {
    // Still a valid timer: put the notification and the alarm back
    await syncNotifications(t);
    emit("changed");
    return null;
  }

  const result = await saveActiveTimer({ autoSaved: true, endAt });
  return result.status === "saved"
    ? { minutes: result.minutes, subjectName: result.subjectName }
    : null;
}

/* ---------- Notification events (foreground and background share this) ---------- */

let resetArmedAt = 0;

async function saveFromNotification() {
  const result = await saveActiveTimer();
  await safe("dismiss alarm", dismissAlarmNotification);
  if (result.status === "saved") {
    await safe("result", () =>
      showResultNotification("Session saved", `${fmt(result.minutes)} · ${result.subjectName}`)
    );
  } else if (result.status === "too_short") {
    await safe("result", () =>
      showResultNotification("Too short to save", "Sessions under 30 seconds are discarded.")
    );
  }
}

async function resetFromNotification() {
  const t = await getActiveTimer();
  if (!t) return;

  // Reset is destructive and sits next to Pause, so it needs two taps.
  if (Date.now() - resetArmedAt < RESET_CONFIRM_MS) {
    resetArmedAt = 0;
    await resetTimer();
    await safe("result", () => showResultNotification("Timer discarded", "Nothing was saved."));
    return;
  }

  resetArmedAt = Date.now();
  const name = await getSubjectName(t.subject_id);
  await safe("arm reset", () => showOngoingNotification(t, name, { confirmReset: true }));
  setTimeout(async () => {
    resetArmedAt = 0;
    const current = await getActiveTimer();
    if (current && current.status !== "completed") {
      const currentName = await getSubjectName(current.subject_id);
      await safe("disarm reset", () => showOngoingNotification(current, currentName));
    }
  }, RESET_CONFIRM_MS);
}

export async function handleNotificationEvent({ type, detail }: Event) {
  try {
    if (type === EventType.ACTION_PRESS) {
      switch (detail.pressAction?.id) {
        case "pause":
          await pauseTimer();
          break;
        case "resume":
          await resumeTimer();
          break;
        case "save":
          await saveFromNotification();
          break;
        case "reset":
          await resetFromNotification();
          break;
        case "stop-alarm":
          await dismissAlarmNotification();
          break;
      }
    } else if (type === EventType.DELIVERED && detail.notification?.id === "timer-alarm") {
      await handleAlarmDue(ALARM_SLACK_MS);
    } else if (type === EventType.DISMISSED && detail.notification?.id === "active-timer") {
      // Android 14+ lets users swipe a foreground-service notification away.
      const t = await getActiveTimer();
      if (t && t.status !== "completed") await syncNotifications(t);
    }
  } catch (error) {
    console.log("[timer] notification event failed:", error);
  }
}