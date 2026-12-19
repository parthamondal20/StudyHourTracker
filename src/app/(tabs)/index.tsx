// src/app/(tabs)/index.tsx
import { useCallback, useState } from "react";
import {
  Alert,
  FlatList,
  Keyboard,
  Platform,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useSQLiteContext } from "expo-sqlite";
import { useFocusEffect, useRouter } from "expo-router";
import { BookOpen, Plus, Timer, Trash2 } from "lucide-react-native";

import { getFloatingTabBarHeight } from "@/components/ui/FloatingTabBar";
import {
  addSubject,
  deleteSubject,
  getSubjects,
} from "@/services/subjectServices";
import { resetTimerIfSubject } from "@/services/timerService";

interface Subject {
  id: number;
  name: string;
}

// One neutral ramp (graphite, tinted slightly warm), three text roles, one accent.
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
  error: "#E08A80",
};

const MONO = Platform.select({ ios: "Menlo", default: "monospace" });
const ICON = { size: 16, strokeWidth: 1.5 } as const;

export default function HomeScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [subjectName, setSubjectName] = useState("");
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const bottomPadding = getFloatingTabBarHeight(insets.bottom) + 24;

  const loadSubjects = useCallback(async () => {
    try {
      const data = await getSubjects(db);
      setSubjects(data as Subject[]);
    } catch (error) {
      console.log("Failed to load subjects:", error);
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      loadSubjects();
    }, [loadSubjects])
  );

  function handleChangeText(text: string) {
    setSubjectName(text);
    if (errorText) {
      setErrorText(null);
    }
  }

  async function handleAddSubject() {
    const name = subjectName.trim();

    if (!name) {
      setErrorText("Enter a subject name");
      return;
    }

    const alreadyExists = subjects.some(
      (item) => item.name.toLowerCase() === name.toLowerCase()
    );

    if (alreadyExists) {
      setErrorText("This subject is already in your list");
      return;
    }

    try {
      setIsSaving(true);
      await addSubject(db, name);
      setSubjectName("");
      setErrorText(null);
      Keyboard.dismiss();
      await loadSubjects();
    } catch (error) {
      console.log("Failed to add subject:", error);
      Alert.alert("Couldn't save", "The subject was not saved. Try again.");
    } finally {
      setIsSaving(false);
    }
  }

  function handleDeleteSubject(id: number, name: string) {
    Alert.alert("Delete subject", `Remove "${name}" from your active subjects?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await resetTimerIfSubject(id);
            await deleteSubject(db, id);
            await loadSubjects();
          } catch (error) {
            console.log("Failed to delete subject:", error);
            Alert.alert("Couldn't delete", "The subject was not deleted. Try again.");
          }
        },
      },
    ]);
  }

  const todayFormatted = new Date().toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={["top"]}>
      <View style={{ flex: 1, paddingHorizontal: 24, paddingTop: 16 }}>
        {/* Header */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <View>
            <Text style={{ color: C.textMuted, fontSize: 12, fontFamily: MONO }}>
              {todayFormatted}
            </Text>
            <Text
              style={{
                color: C.text,
                fontSize: 28,
                fontWeight: "500",
                marginTop: 4,
              }}
            >
              Subjects
            </Text>
          </View>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => router.push("/focus")}
            accessibilityRole="button"
            accessibilityLabel="Open focus timer"
            style={{
              height: 36,
              paddingHorizontal: 12,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: C.hairline,
              backgroundColor: C.surface,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
            }}
          >
            <Timer {...ICON} color={C.textSecondary} />
            <Text style={{ color: C.text, fontSize: 14, fontWeight: "500" }}>
              Focus
            </Text>
          </TouchableOpacity>
        </View>

        <Text
          style={{
            color: C.textSecondary,
            fontSize: 14,
            lineHeight: 20,
            marginTop: 8,
          }}
        >
          Set up your subjects before planning daily study and test targets
        </Text>

        {/* Add subject */}
        <View
          style={{
            backgroundColor: C.surface,
            borderWidth: 1,
            borderColor: errorText ? C.error : C.hairline,
            borderRadius: 16,
            padding: 16,
            marginTop: 24,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 12,
            }}
          >
            <Text style={{ color: C.text, fontSize: 14, fontWeight: "500" }}>
              New subject
            </Text>
            <Text
              style={{
                color: C.textMuted,
                fontSize: 12,
                fontFamily: MONO,
                fontVariant: ["tabular-nums"],
              }}
            >
              {subjectName.trim().length}/50
            </Text>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <TextInput
              placeholder="e.g. Data Structures & Algorithms"
              placeholderTextColor={C.textMuted}
              selectionColor={C.accent}
              value={subjectName}
              maxLength={50}
              onChangeText={handleChangeText}
              onSubmitEditing={handleAddSubject}
              returnKeyType="done"
              style={{
                flex: 1,
                height: 44,
                backgroundColor: C.inset,
                borderWidth: 1,
                borderColor: C.hairline,
                color: C.text,
                paddingHorizontal: 12,
                borderRadius: 10,
                fontSize: 14,
              }}
            />

            <TouchableOpacity
              activeOpacity={0.8}
              disabled={isSaving}
              onPress={handleAddSubject}
              accessibilityRole="button"
              style={{
                height: 44,
                paddingHorizontal: 16,
                borderRadius: 10,
                backgroundColor: C.accent,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                opacity: isSaving ? 0.5 : 1,
              }}
            >
              <Plus {...ICON} color={C.onAccent} />
              <Text style={{ color: C.onAccent, fontWeight: "500", fontSize: 14 }}>
                {isSaving ? "Adding" : "Add"}
              </Text>
            </TouchableOpacity>
          </View>

          {errorText ? (
            <Text style={{ color: C.error, fontSize: 12, marginTop: 8 }}>
              {errorText}
            </Text>
          ) : null}
        </View>

        {/* List header */}
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: 24,
            marginBottom: 12,
          }}
        >
          <Text style={{ color: C.text, fontSize: 16, fontWeight: "500" }}>
            Active
          </Text>
          <Text
            style={{
              color: C.textMuted,
              fontSize: 12,
              fontFamily: MONO,
              fontVariant: ["tabular-nums"],
            }}
          >
            {subjects.length} {subjects.length === 1 ? "subject" : "subjects"}
          </Text>
        </View>

        {/* List */}
        <FlatList
          data={subjects}
          keyExtractor={(item) => item.id.toString()}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: bottomPadding, flexGrow: 1 }}
          ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
          ListEmptyComponent={
            <View
              style={{
                alignItems: "center",
                backgroundColor: C.surface,
                borderWidth: 1,
                borderColor: C.hairline,
                borderRadius: 16,
                paddingHorizontal: 24,
                paddingVertical: 40,
              }}
            >
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 12,
                  backgroundColor: C.inset,
                  borderWidth: 1,
                  borderColor: C.hairline,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <BookOpen size={20} strokeWidth={1.5} color={C.textSecondary} />
              </View>
              <Text
                style={{
                  color: C.text,
                  fontSize: 16,
                  fontWeight: "500",
                  marginTop: 16,
                }}
              >
                No subjects yet
              </Text>
              <Text
                style={{
                  color: C.textSecondary,
                  fontSize: 14,
                  marginTop: 8,
                  textAlign: "center",
                  lineHeight: 20,
                }}
              >
                Add your first subject above to start planning daily targets and
                focus sessions.
              </Text>
            </View>
          }
          renderItem={({ item, index }) => (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() =>
                router.push({ pathname: "/subject/[id]", params: { id: String(item.id) } })
              }
              accessibilityRole="button"
              accessibilityLabel={`Open ${item.name}`}
              style={{
                height: 56,
                backgroundColor: C.surface,
                borderWidth: 1,
                borderColor: C.hairline,
                borderRadius: 16,
                paddingLeft: 16,
                paddingRight: 8,
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              <Text
                style={{
                  width: 32,
                  color: C.textMuted,
                  fontSize: 12,
                  fontFamily: MONO,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {String(index + 1).padStart(2, "0")}
              </Text>

              <Text
                numberOfLines={1}
                style={{ flex: 1, color: C.text, fontSize: 15, fontWeight: "500" }}
              >
                {item.name}
              </Text>

              <TouchableOpacity
                activeOpacity={0.6}
                onPress={() => handleDeleteSubject(item.id, item.name)}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${item.name}`}
                hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 10,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Trash2 {...ICON} color={C.textMuted} />
              </TouchableOpacity>
            </TouchableOpacity>
          )}
        />
      </View>
    </SafeAreaView>
  );
}