// src/services/timerPermissions.ts
import { getDb } from "@/db/database";
import { getSetting, setSetting } from "@/services/settingsServices";
import { Alert } from "react-native";
import notifee, {
  AndroidNotificationSetting,
  AuthorizationStatus,
} from "react-native-notify-kit";

/**
 * Asks for notification permission (Android 13+) and checks the exact-alarm
 * setting. Never throws. Returns whether notifications are allowed.
 */
export async function ensureTimerPermissions(): Promise<boolean> {
  try {
    const settings = await notifee.requestPermission();
    const allowed = settings.authorizationStatus >= AuthorizationStatus.AUTHORIZED;

    const current = await notifee.getNotificationSettings();
    if (current.android.alarm === AndroidNotificationSetting.DISABLED) {
      Alert.alert(
        "Allow alarms",
        "StudyFlow needs permission to set exact alarms so your timer rings on time.",
        [
          { text: "Not now", style: "cancel" },
          { text: "Open settings", onPress: () => notifee.openAlarmPermissionSettings() },
        ]
      );
    }
    return allowed;
  } catch (error) {
    console.log("Permission check failed:", error);
    return false;
  }
}

/**
 * One-time prompt. Battery optimisation is the #1 reason timers die on
 * Xiaomi, Oppo, Vivo and Samsung phones.
 */
export async function maybePromptBatteryOptimization() {
  try {
    const db = await getDb();
    if (await getSetting(db, "battery_prompt_shown")) return;
    await setSetting(db, "battery_prompt_shown", "1");

    if (!(await notifee.isBatteryOptimizationEnabled())) return;

    const info = await notifee.getPowerManagerInfo();
    const buttons: { text: string; style?: "cancel"; onPress?: () => void }[] = [
      { text: "Later", style: "cancel" },
      { text: "Open settings", onPress: () => notifee.openBatteryOptimizationSettings() },
    ];
    if (info.activity) {
      buttons.push({
        text: `${info.manufacturer} settings`,
        onPress: () => notifee.openPowerManagerSettings(),
      });
    }

    Alert.alert(
      "Keep your timer reliable",
      "Your phone may stop the timer in the background to save battery. Turn off battery optimisation for StudyFlow so alarms and the notification controls keep working.",
      buttons
    );
  } catch (error) {
    console.log("Battery prompt failed:", error);
  }
}