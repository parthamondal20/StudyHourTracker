// src/app/subject/[id].tsx
import { getSubjectSummary, type SubjectSummary } from "@/services/subjectServices";
import { fmt } from "@/utils/time";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { ArrowLeft, BookOpen, FileText, Play } from "lucide-react-native";
import { useCallback, useState } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

const C = {
  bg: "#121211",
  surface: "#1A1A19",
  inset: "#0E0E0D",
  hairline: "rgba(242, 240, 235, 0.08)",
  text: "#F2F0EB",
  textSecondary: "#A6A39B",
  textMuted: "#726F68",
  accent: "#E5A64B",
  onAccent: "#1A1409",
};
const MONO = Platform.select({ ios: "Menlo", default: "monospace" });
const ICON = { size: 16, strokeWidth: 1.5 } as const;

const pad = (n: number) => String(n).padStart(2, "0");
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export default function SubjectDetailsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [summary, setSummary] = useState<SubjectSummary | null>(null);
  const [missing, setMissing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      const subjectId = Number(id);
      if (!subjectId) {
        setMissing(true);
        return;
      }
      getSubjectSummary(db, subjectId, todayKey())
        .then((row) => {
          setSummary(row);
          setMissing(!row);
        })
        .catch((e) => console.log("Failed to load subject:", e));
    }, [db, id])
  );

  const start = (kind: "study" | "test") =>
    router.push({ pathname: "/focus", params: { subjectId: String(id), kind } });

  const Block = ({
    kind,
    label,
    minutes,
    Icon,
  }: {
    kind: "study" | "test";
    label: string;
    minutes: number;
    Icon: typeof BookOpen;
  }) => (
    <View
      style={{
        backgroundColor: C.surface,
        borderWidth: 1,
        borderColor: C.hairline,
        borderRadius: 16,
        padding: 20,
        marginTop: 12,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon {...ICON} color={C.textMuted} />
        <Text style={{ color: C.textSecondary, fontSize: 12 }}>{label}</Text>
      </View>
      <Text
        style={{
          color: C.text,
          fontSize: 32,
          fontWeight: "500",
          marginTop: 8,
          fontFamily: MONO,
          fontVariant: ["tabular-nums"],
        }}
      >
        {fmt(minutes)}
      </Text>
      <Pressable
        onPress={() => start(kind)}
        accessibilityRole="button"
        accessibilityLabel={kind === "study" ? "Start studying" : "Start a test"}
        style={({ pressed }) => ({
          height: 48,
          marginTop: 16,
          borderRadius: 12,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          backgroundColor: C.accent,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Play {...ICON} color={C.onAccent} />
        <Text style={{ color: C.onAccent, fontSize: 15, fontWeight: "500" }}>
          {kind === "study" ? "Start studying" : "Start test"}
        </Text>
      </Pressable>
    </View>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ padding: 24 }}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
          style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 36 }}
        >
          <ArrowLeft {...ICON} color={C.textSecondary} />
          <Text style={{ color: C.textSecondary, fontSize: 14 }}>Back</Text>
        </Pressable>

        {missing ? (
          <Text style={{ color: C.textSecondary, marginTop: 24 }}>This subject no longer exists.</Text>
        ) : (
          <>
            <Text style={{ color: C.text, fontSize: 28, fontWeight: "500", marginTop: 16 }}>
              {summary?.name ?? ""}
            </Text>
            <Text style={{ color: C.textSecondary, fontSize: 14, marginTop: 8 }}>
              {summary
                ? `${fmt(summary.today_minutes)} today · ${summary.session_count} ${
                    summary.session_count === 1 ? "session" : "sessions"
                  } in total`
                : " "}
            </Text>

            <Block kind="study" label="Study time" minutes={summary?.study_minutes ?? 0} Icon={BookOpen} />
            <Block kind="test" label="Test time" minutes={summary?.test_minutes ?? 0} Icon={FileText} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}