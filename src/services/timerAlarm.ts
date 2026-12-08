import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

const CHANNEL_ID = "timer-alarm-v3";
const ALARM_ID = "countdown-done";

let channelReady = false;

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Never throws. Creates the Android channel, then asks for permission. */
export async function ensureAlarmReady(): Promise<boolean> {
  if (Platform.OS === "android" && !channelReady) {
    try {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: "Timer alarm",
        importance: Notifications.AndroidImportance.MAX,
        sound: "default",
        vibrationPattern: [0, 600, 300, 600, 300, 600],
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      });
      channelReady = true;
    } catch (e) {
      console.log("Full channel failed, retrying minimal:", e);
      try {
        await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
          name: "Timer alarm",
          importance: Notifications.AndroidImportance.MAX,
        });
        channelReady = true;
      } catch (e2) {
        console.log("Channel setup failed, using default channel:", e2);
      }
    }
  }

  try {
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    const asked = await Notifications.requestPermissionsAsync();
    return asked.granted;
  } catch (e) {
    console.log("Permission check failed:", e);
    return false;
  }
}

export async function scheduleCountdownAlarm(seconds: number, subjectName?: string) {
  const fireAt = new Date(Date.now() + Math.max(Math.ceil(seconds), 1) * 1000);

  try {
    await Notifications.cancelScheduledNotificationAsync(ALARM_ID);
  } catch {
    // nothing scheduled yet
  }

  try {
    await Notifications.scheduleNotificationAsync({
      identifier: ALARM_ID,
      content: {
        title: "⏰ Time's up!",
        body: subjectName
          ? `Your ${subjectName} focus session is complete.`
          : "Your focus session is complete.",
        sound: "default",
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: fireAt,
        ...(Platform.OS === "android" && channelReady ? { channelId: CHANNEL_ID } : {}),
      },
    });

    const all = await Notifications.getAllScheduledNotificationsAsync();
    console.log(`Alarm scheduled for ${fireAt.toLocaleTimeString()} (${all.length} pending)`);
    return true;
  } catch (e) {
    console.log("scheduleNotificationAsync error:", e);
    return false;
  }
}

export async function cancelCountdownAlarm(): Promise<void> {
  try {
    await Notifications.cancelScheduledNotificationAsync(ALARM_ID);
  } catch {
    // nothing scheduled
  }
  try {
    await Notifications.dismissNotificationAsync(ALARM_ID);
  } catch {
    // not presented
  }
}