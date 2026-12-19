// src/services/timerNotifications.ts
// Everything that touches the notification library lives here, so swapping
// the library later means editing one file. Replaces the old timerAlarm.ts.
import { formatClock, fmt } from "@/utils/time";
import { getElapsedMs, type ActiveTimer } from "@/utils/timer";
import notifee, {
  AlarmType,
  AndroidCategory,
  AndroidForegroundServiceType,
  AndroidImportance,
  AndroidVisibility,
  TriggerType,
} from "react-native-notify-kit";

export const ONGOING_ID = "active-timer";
export const ALARM_ID = "timer-alarm";
const INFO_ID = "timer-info";

const CH_ONGOING = "timer-ongoing";
const CH_ALARM = "timer-alarm-v4";
const CH_INFO = "timer-info";

const ACCENT = "#E5A64B";
const noop = () => {};

let channelsReady: Promise<void> | null = null;

/** Safe to call many times. Channels are created once per process. */
export function setupNotifications(): Promise<void> {
  if (!channelsReady) {
    channelsReady = (async () => {
      await notifee.createChannel({
        id: CH_ONGOING,
        name: "Active timer",
        importance: AndroidImportance.LOW, // silent, no pop-up on each update
        visibility: AndroidVisibility.PUBLIC,
      });
      await notifee.createChannel({
        id: CH_ALARM,
        name: "Timer alarm",
        importance: AndroidImportance.HIGH,
        visibility: AndroidVisibility.PUBLIC,
        sound: "default",
        vibration: true,
        vibrationPattern: [300, 600, 300, 600],
      });
      await notifee.createChannel({
        id: CH_INFO,
        name: "Timer updates",
        importance: AndroidImportance.LOW,
      });
      // Old channel from the expo-notifications version
      await notifee.deleteChannel("timer-alarm-v3").catch(noop);
    })().catch((error) => {
      channelsReady = null;
      throw error;
    });
  }
  return channelsReady;
}

/* ---------- Ongoing notification (status bar + lock screen) ---------- */

export async function showOngoingNotification(
  t: ActiveTimer,
  subjectName: string,
  opts: { confirmReset?: boolean } = {}
) {
  await setupNotifications();

  const now = Date.now();
  const running = t.status === "running";
  const elapsed = getElapsedMs(t, now);
  const countdown = t.mode === "countdown" && t.target_ms !== null;

  await notifee.displayNotification({
    id: ONGOING_ID,
    title: `${t.kind === "test" ? "Test" : "Study"} · ${subjectName}`,
    body: running
      ? countdown
        ? "Countdown running"
        : "Stopwatch running"
      : `Paused at ${formatClock(Math.floor(elapsed / 1000))}`,
    android: {
      channelId: CH_ONGOING,
      color: ACCENT,
      asForegroundService: true,
      foregroundServiceTypes: [AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_SPECIAL_USE],
      ongoing: true,
      autoCancel: false,
      onlyAlertOnce: true,
      visibility: AndroidVisibility.PUBLIC,
      // The system draws the ticking, so there are no per-second updates and
      // it keeps counting while the app is frozen or killed.
      showChronometer: running,
      chronometerDirection: countdown ? "down" : "up",
      timestamp: running
        ? countdown
          ? now + ((t.target_ms as number) - elapsed) // moment the countdown hits zero
          : now - elapsed // moment the stopwatch "would have" started
        : now,
      pressAction: { id: "open", launchActivity: "default" },
      actions: [
        {
          title: running ? "Pause" : "Resume",
          pressAction: { id: running ? "pause" : "resume" },
        },
        { title: "Save", pressAction: { id: "save" } },
        {
          title: opts.confirmReset ? "Tap again to reset" : "Reset",
          pressAction: { id: "reset" },
        },
      ],
    },
  });
}

/** Removes the ongoing notification and stops the foreground service. */
export async function hideOngoingNotification() {
  await notifee.stopForegroundService().catch(noop);
  await notifee.cancelNotification(ONGOING_ID).catch(noop);
}

/* ---------- Alarm (fires even if the app is closed) ---------- */

export async function scheduleAlarmNotification(
  fireAt: number,
  subjectName: string,
  t: ActiveTimer
) {
  await setupNotifications();
  const isCountdown = t.mode === "countdown";
  const kindLabel = t.kind === "test" ? "test" : "study";
  const targetMin = Math.round((t.target_ms ?? 0) / 60000);

  await notifee.createTriggerNotification(
    {
      id: ALARM_ID,
      title: "⏰ Time's up!",
      body: isCountdown
        ? `Your ${subjectName} ${kindLabel} session is complete.`
        : `You've been on ${subjectName} for ${fmt(targetMin)}.`,
      android: {
        channelId: CH_ALARM,
        color: ACCENT,
        category: AndroidCategory.ALARM,
        importance: AndroidImportance.HIGH,
        visibility: AndroidVisibility.PUBLIC,
        sound: "default",
        loopSound: true, // keeps ringing until it is dismissed
        autoCancel: true,
        pressAction: { id: "open", launchActivity: "default" },
        actions: [
          ...(isCountdown ? [{ title: "Save", pressAction: { id: "save" } }] : []),
          { title: "Stop alarm", pressAction: { id: "stop-alarm" } },
        ],
      },
    },
    {
      type: TriggerType.TIMESTAMP,
      timestamp: fireAt,
      // Doze-exempt: the most reliable way to ring on time on Android
      alarmManager: { type: AlarmType.SET_ALARM_CLOCK },
    }
  );
}

export async function cancelAlarmNotification() {
  await notifee.cancelTriggerNotification(ALARM_ID).catch(noop);
}

/** Silences the alarm, whether it is still pending or already ringing. */
export async function dismissAlarmNotification() {
  await notifee.cancelTriggerNotification(ALARM_ID).catch(noop);
  await notifee.cancelDisplayedNotification(ALARM_ID).catch(noop);
}

/** Cancels everything timer-related (session saved or discarded). */
export async function clearTimerNotifications() {
  await cancelAlarmNotification();
  await hideOngoingNotification();
}

/* ---------- Short confirmations ---------- */

export async function showResultNotification(title: string, body: string) {
  await setupNotifications();
  await notifee.displayNotification({
    id: INFO_ID,
    title,
    body,
    android: {
      channelId: CH_INFO,
      color: ACCENT,
      timeoutAfter: 8000,
      pressAction: { id: "open", launchActivity: "default" },
    },
  });
}