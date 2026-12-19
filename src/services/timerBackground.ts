// src/services/timerBackground.ts
// Imported by index.ts BEFORE the app mounts. It runs even when the app is
// opened with no UI (notification button, alarm), so keep it free of React.
import { handleNotificationEvent, touchHeartbeat } from "@/services/timerService";
import notifee from "react-native-notify-kit";

// Button taps and alarm events while the app is in the background or killed
notifee.onBackgroundEvent(handleNotificationEvent);

// The foreground service keeps the process alive while a timer exists.
// While it lives we write a heartbeat, which recovery uses to tell
// "service was alive" from "phone killed the app".
let heartbeat: ReturnType<typeof setInterval> | null = null;

notifee.registerForegroundService(
  () =>
    new Promise<void>((resolve) => {
      if (heartbeat) clearInterval(heartbeat);
      heartbeat = setInterval(async () => {
        try {
          const alive = await touchHeartbeat();
          if (!alive && heartbeat) {
            clearInterval(heartbeat);
            heartbeat = null;
            resolve();
          }
        } catch (error) {
          console.log("[timer] heartbeat failed:", error);
        }
      }, 30_000);
    })
);