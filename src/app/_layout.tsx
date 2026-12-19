// src/app/_layout.tsx
// NOTE: I have not seen your current root layout. If it differs, MERGE the
// marked parts instead of replacing the file (keep your global.css import, etc).
import { DATABASE_NAME, ensureSchema, initDatabase } from "@/db/database";
import { setupNotifications } from "@/services/timerNotifications";
import { handleNotificationEvent, recoverTimer } from "@/services/timerService";
import { fmt } from "@/utils/time";
import { Stack } from "expo-router";
import { SQLiteProvider } from "expo-sqlite";
import { useEffect } from "react";
import { Alert } from "react-native";
import notifee from "react-native-notify-kit";
import { SafeAreaProvider } from "react-native-safe-area-context";

export default function RootLayout() {
  // ---- MERGE: timer bootstrap -------------------------------------------------
  useEffect(() => {
    setupNotifications().catch((e) => console.log("Channel setup failed:", e));

    // Notification button taps while the app is open
    const unsubscribe = notifee.onForegroundEvent(handleNotificationEvent);

    // Save anything left over from before the app was closed
    recoverTimer()
      .then((result) => {
        if (!result) return;
        Alert.alert(
          "Session saved",
          `We saved your ${fmt(result.minutes)} ${result.subjectName} session from before the app closed. If it looks wrong, delete it from the Calendar tab.`
        );
      })
      .catch((e) => console.log("Timer recovery failed:", e));

    return unsubscribe;
  }, []);
  // ----------------------------------------------------------------------------

  return (
    <SafeAreaProvider>
      <SQLiteProvider
        databaseName={DATABASE_NAME}
        onInit={async (db) => {
          await initDatabase(db); // pragmas for the provider's own connection
          await ensureSchema(); // tables + migrations, once per process
        }}
      >
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: "#121211" },
          }}
        >
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="subject/[id]" />
        </Stack>
      </SQLiteProvider>
    </SafeAreaProvider>
  );
}