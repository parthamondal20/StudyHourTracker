import { DATABASE_NAME, initDatabase } from "@/db/database";
import { createTables,dropAllTables } from "@/db/schema";
import { Stack } from "expo-router";
import { SQLiteProvider } from "expo-sqlite";
import "../../global.css";
async function initializeDatabase(db: any) {
  await initDatabase(db);
  // await dropAllTables(db);
  await createTables(db);
}
export default function RootLayout() {
  return (
    <SQLiteProvider
      databaseName={DATABASE_NAME}
      onInit={initializeDatabase}
    >
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(tabs)" />
      </Stack>
    </SQLiteProvider>
  );
}