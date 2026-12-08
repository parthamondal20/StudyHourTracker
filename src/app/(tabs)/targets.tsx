// src/app/(tabs)/targets.tsx
import SubjectProgress from "@/components/dashboard/SubjectProgress";
import { getFloatingTabBarHeight } from "@/components/ui/FloatingTabBar";
import MinutesField from "@/components/ui/MinutesField";
import {
  getDailyProgress,
  getDayTotals,
  type DailyProgress,
  type DayTotals,
} from "@/services/analyticsServices";
import { getSubjects } from "@/services/subjectServices";
import {
  deleteTarget,
  getTargetsByDate,
  saveTarget,
  type Target,
} from "@/services/targetServices";
import { fmt } from "@/utils/time";
import { useFocusEffect } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import {
  BookOpen,
  Check,
  Clock,
  FileText,
  Lock,
  Plus,
  Target as TargetIcon,
  Trash2,
  X,
} from "lucide-react-native";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  type TextStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Subject = { id: number; name: string };

/* ---------- Theme (same palette as the Home screen; move to a shared file) ---------- */

const C = {
  bg: "#121211",
  surface: "#1A1A19",
  inset: "#0E0E0D",
  track: "#3A3936",
  hairline: "rgba(242, 240, 235, 0.08)",
  hairlineStrong: "rgba(242, 240, 235, 0.24)",
  text: "#F2F0EB",
  textSecondary: "#A6A39B",
  textMuted: "#726F68",
  accent: "#E5A64B",
  onAccent: "#1A1409",
  error: "#E08A80",
};

const MONO = Platform.select({ ios: "Menlo", default: "monospace" });
const ICON = { size: 16, strokeWidth: 1.5 } as const;
const NUM: TextStyle = { fontFamily: MONO, fontVariant: ["tabular-nums"] };
const H2: TextStyle = { color: C.text, fontSize: 16, fontWeight: "500" };

/* ---------- Helpers ---------- */

const pad = (n: number) => String(n).padStart(2, "0");
const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromKey = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const shiftDay = (key: string, delta: number) => {
  const d = fromKey(key);
  d.setDate(d.getDate() + delta);
  return toKey(d);
};
const toMin = (t: string) => (t === "" ? 0 : parseInt(t, 10));

const STUDY_PRESETS = [30, 60, 90, 120, 180, 240];
const TEST_PRESETS = [0, 15, 30, 45, 60, 90];
const MAX_MINUTES = 1440;
const CHART_HEIGHT = 96;

/* ---------- Small pieces ---------- */

function EmptyState({ icon, title, body }: { icon: ReactNode; title: string; body?: string }) {
  return (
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
        {icon}
      </View>
      <Text style={{ ...H2, marginTop: 16 }}>{title}</Text>
      {body ? (
        <Text
          style={{
            color: C.textSecondary,
            fontSize: 14,
            lineHeight: 20,
            marginTop: 8,
            textAlign: "center",
          }}
        >
          {body}
        </Text>
      ) : null}
    </View>
  );
}

function Meta({ icon, children, color = C.textSecondary }: { icon: ReactNode; children: ReactNode; color?: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      {icon}
      <Text style={{ ...NUM, color, fontSize: 12 }}>{children}</Text>
    </View>
  );
}

/* ---------- Screen ---------- */

export default function TargetsScreen() {
  const db = useSQLiteContext();
  const todayKey = toKey(new Date());
  const insets = useSafeAreaInsets();
  const floatingClearance = getFloatingTabBarHeight(insets.bottom) + 12;

  const [date, setDate] = useState(todayKey);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loadedTargets, setLoadedTargets] = useState<Target[]>([]);
  const [progress, setProgress] = useState<DailyProgress[]>([]);
  const [weekTotals, setWeekTotals] = useState<DayTotals>({});
  const [loadedDate, setLoadedDate] = useState<string | null>(null);

  // Modal & Form state
  const [modalVisible, setModalVisible] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [studyText, setStudyText] = useState("60");
  const [testText, setTestText] = useState("0");

  const ready = loadedDate === date;
  const targets = ready ? loadedTargets : [];
  const isPast = date < todayKey;
  const noSubjects = subjects.length === 0;

  const studyMin = toMin(studyText);
  const testMin = toMin(testText);
  const inRange = studyMin <= MAX_MINUTES && testMin <= MAX_MINUTES;
  const formValid = inRange && studyMin + testMin > 0;

  const existing = targets.find((t) => t.subject_id === subjectId);
  const totalStudy = targets.reduce((s, t) => s + t.target_minutes, 0);
  const totalTest = targets.reduce((s, t) => s + t.test_minutes, 0);

  const headerDateLabel = fromKey(date).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const shortLabel = fromKey(date).toLocaleDateString("en-US", { month: "short", day: "numeric" });

  const stripDays = Array.from({ length: 7 }, (_, i) => shiftDay(date, i - 3));

  const requestId = useRef(0);

  const reload = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const [subjectRows, targetRows, prog, totals] = await Promise.all([
        getSubjects(db) as Promise<Subject[]>,
        getTargetsByDate(db, date),
        getDailyProgress(db, date),
        getDayTotals(db, shiftDay(date, -6), date),
      ]);
      if (id !== requestId.current) return;

      setSubjects(subjectRows);
      setLoadedTargets(targetRows);
      setProgress(prog);
      setWeekTotals(totals);
      setLoadedDate(date);
      setSubjectId((current) =>
        subjectRows.some((s) => s.id === current) ? current : subjectRows[0]?.id ?? null
      );
    } catch (error) {
      console.log("Failed to load targets:", error);
    }
  }, [db, date]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload])
  );

  useEffect(() => {
    if (!ready || isPast) return;
    setStudyText(existing ? String(existing.target_minutes) : "60");
    setTestText(existing ? String(existing.test_minutes) : "0");
  }, [ready, isPast, date, subjectId, existing?.target_minutes, existing?.test_minutes]); // eslint-disable-line react-hooks/exhaustive-deps

  const openModalForSubject = (id?: number) => {
    if (noSubjects) {
      Alert.alert("No subjects", "Add a subject on the Home tab first");
      return;
    }
    if (id !== undefined) {
      setSubjectId(id);
    } else if (subjects.length > 0 && !subjectId) {
      setSubjectId(subjects[0].id);
    }
    setModalVisible(true);
  };

  const handleSave = async () => {
    if (isPast) return;
    Keyboard.dismiss();
    if (subjectId === null) {
      Alert.alert("No subject", "Add a subject on the Home tab first");
      return;
    }
    if (!formValid) {
      Alert.alert(
        "Invalid target",
        `Set a study or test target, each up to ${MAX_MINUTES} minutes`
      );
      return;
    }
    try {
      await saveTarget(db, subjectId, date, studyMin, testMin);
      setModalVisible(false);
      await reload();
    } catch (error) {
      console.log("Failed to save target:", error);
      Alert.alert("Couldn't save", "The target was not saved. Try again.");
    }
  };

  const handleDelete = (target: Target) => {
    if (isPast) return;
    Alert.alert("Delete target", `Remove the targets for ${target.name}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteTarget(db, target.id);
            await reload();
          } catch (error) {
            console.log("Failed to delete target:", error);
          }
        },
      },
    ]);
  };

  /* ---------- Analytics Calculations ---------- */
  const lines = progress
    .flatMap((p) => [
      { t: p.study_target, d: p.study_done },
      { t: p.test_target, d: p.test_done },
    ])
    .filter((l) => l.t > 0);
  const dayTarget = lines.reduce((s, l) => s + l.t, 0);
  const credited = lines.reduce((s, l) => s + Math.min(l.d, l.t), 0);
  const goalsMet = lines.filter((l) => l.d >= l.t).length;
  const dayDone = progress.reduce((s, p) => s + p.study_done + p.test_done, 0);
  const dayPct = dayTarget > 0 ? Math.round((credited / dayTarget) * 100) : null;

  const weekDays = Array.from({ length: 7 }, (_, i) => shiftDay(date, i - 6));
  const weekMax = Math.max(
    1,
    ...weekDays.map((d) => Math.max(weekTotals[d]?.target ?? 0, weekTotals[d]?.studied ?? 0))
  );
  const weekTarget = weekDays.reduce((s, d) => s + (weekTotals[d]?.target ?? 0), 0);
  const weekStudied = weekDays.reduce((s, d) => s + (weekTotals[d]?.studied ?? 0), 0);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingBottom: isPast ? floatingClearance + 24 : floatingClearance + 120,
        }}
      >
        {/* Header */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "flex-start",
            justifyContent: "space-between",
            paddingHorizontal: 24,
            paddingTop: 56,
          }}
        >
          <View>
            <Text style={{ ...NUM, color: C.textMuted, fontSize: 12 }}>{headerDateLabel}</Text>
            <Text style={{ color: C.text, fontSize: 28, fontWeight: "500", marginTop: 4 }}>
              Daily targets
            </Text>
          </View>

          {date !== todayKey && (
            <Pressable
              onPress={() => setDate(todayKey)}
              accessibilityRole="button"
              accessibilityLabel="Jump to today"
              style={({ pressed }) => ({
                height: 36,
                paddingHorizontal: 12,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: C.hairline,
                backgroundColor: pressed ? C.track : C.surface,
                alignItems: "center",
                justifyContent: "center",
              })}
            >
              <Text style={{ color: C.text, fontSize: 14, fontWeight: "500" }}>Today</Text>
            </Pressable>
          )}
        </View>

        {/* 7-day strip */}
        <View style={{ flexDirection: "row", marginTop: 24, paddingHorizontal: 24 }}>
          {stripDays.map((d) => {
            const dt = fromKey(d);
            const isSelected = d === date;
            const isToday = d === todayKey;
            const weekdayLetter = dt
              .toLocaleDateString("en-US", { weekday: "short" })
              .slice(0, 1);
            return (
              <Pressable
                key={d}
                onPress={() => setDate(d)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                style={{ flex: 1, alignItems: "center" }}
              >
                <Text
                  style={{
                    color: isSelected ? C.text : C.textMuted,
                    fontSize: 12,
                    fontWeight: "500",
                    marginBottom: 8,
                  }}
                >
                  {weekdayLetter}
                </Text>
                <View
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 10,
                    borderWidth: 1,
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: isSelected ? C.accent : C.surface,
                    borderColor: isSelected ? C.accent : isToday ? C.hairlineStrong : C.hairline,
                  }}
                >
                  <Text
                    style={{
                      ...NUM,
                      color: isSelected ? C.onAccent : C.text,
                      fontSize: 14,
                      fontWeight: "500",
                    }}
                  >
                    {dt.getDate()}
                  </Text>
                </View>
                <View
                  style={{
                    marginTop: 8,
                    width: 4,
                    height: 4,
                    borderRadius: 2,
                    backgroundColor: isToday ? C.accent : "transparent",
                  }}
                />
              </Pressable>
            );
          })}
        </View>

        {/* Divider */}
        <View
          style={{ height: 1, marginHorizontal: 24, marginVertical: 20, backgroundColor: C.hairline }}
        />

        {isPast ? (
          /* ================= PAST DAY: READ-ONLY ================= */
          <View key="past-view" style={{ paddingHorizontal: 24 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                backgroundColor: C.surface,
                borderWidth: 1,
                borderColor: C.hairline,
                borderRadius: 12,
                paddingHorizontal: 16,
                paddingVertical: 12,
                marginBottom: 16,
              }}
            >
              <Lock {...ICON} color={C.textMuted} />
              <Text style={{ flex: 1, color: C.textSecondary, fontSize: 13, lineHeight: 18 }}>
                Past days are read-only. Targets can only be set for today and later.
              </Text>
            </View>

            {!ready ? (
              <View style={{ alignItems: "center", paddingVertical: 40 }}>
                <Text style={{ color: C.textMuted, fontSize: 14 }}>Loading</Text>
              </View>
            ) : (
              <>
                {/* Day summary */}
                <View
                  style={{
                    backgroundColor: C.surface,
                    borderWidth: 1,
                    borderColor: C.hairline,
                    borderRadius: 16,
                    padding: 20,
                  }}
                >
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Text style={{ color: C.textSecondary, fontSize: 14 }}>Day summary</Text>
                    <Text style={{ ...NUM, color: C.textMuted, fontSize: 12 }}>{shortLabel}</Text>
                  </View>
                  <Text
                    style={{ ...NUM, color: C.text, fontSize: 48, fontWeight: "500", marginTop: 12 }}
                  >
                    {dayPct === null ? "—" : `${dayPct}%`}
                  </Text>
                  <Text style={{ color: C.textSecondary, fontSize: 14, marginTop: 4 }}>
                    {dayTarget === 0
                      ? dayDone > 0
                        ? `${fmt(dayDone)} done, no target was set`
                        : "No target or study time recorded"
                      : `${fmt(dayDone)} done · ${fmt(dayTarget)} targeted`}
                  </Text>
                  <View
                    style={{
                      height: 8,
                      borderRadius: 4,
                      marginTop: 16,
                      overflow: "hidden",
                      backgroundColor: C.inset,
                    }}
                  >
                    <View
                      style={{
                        height: 8,
                        borderRadius: 4,
                        backgroundColor: C.accent,
                        width: `${Math.min(dayPct ?? 0, 100)}%`,
                      }}
                    />
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 16 }}>
                    <TargetIcon {...ICON} color={C.textMuted} />
                    <Text style={{ color: C.textSecondary, fontSize: 13 }}>
                      {lines.length > 0
                        ? `${goalsMet} of ${lines.length} goals met, study and test`
                        : "No goals for this day"}
                    </Text>
                  </View>
                </View>

                {/* By subject */}
                <View style={{ marginTop: 24 }}>
                  <Text style={{ ...H2, marginBottom: 12 }}>By subject</Text>
                  {progress.length === 0 ? (
                    <View key="past-empty">
                      <EmptyState
                        icon={<Clock size={20} strokeWidth={1.5} color={C.textSecondary} />}
                        title="Nothing recorded for this day"
                      />
                    </View>
                  ) : (
                    progress.map((p) => <SubjectProgress key={p.subject_id} row={p} past />)
                  )}
                </View>

                {/* Last 7 days */}
                <View style={{ marginTop: 24 }}>
                  <Text style={H2}>Last 7 days</Text>
                  <Text
                    style={{ color: C.textSecondary, fontSize: 12, marginTop: 4, marginBottom: 12 }}
                  >
                    {fmt(weekStudied)} done of {fmt(weekTarget)} targeted · tap a day to open it
                  </Text>
                  <View
                    style={{
                      backgroundColor: C.surface,
                      borderWidth: 1,
                      borderColor: C.hairline,
                      borderRadius: 16,
                      padding: 16,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        justifyContent: "space-between",
                        borderBottomWidth: 1,
                        borderBottomColor: C.hairline,
                      }}
                    >
                      {weekDays.map((d) => {
                        const t = weekTotals[d]?.target ?? 0;
                        const s = weekTotals[d]?.studied ?? 0;
                        const isSel = d === date;
                        return (
                          <Pressable
                            key={d}
                            onPress={() => setDate(d)}
                            accessibilityRole="button"
                            style={{ flex: 1, alignItems: "center" }}
                          >
                            <View style={{ flexDirection: "row", alignItems: "flex-end", height: CHART_HEIGHT }}>
                              <View
                                style={{
                                  width: 8,
                                  marginRight: 4,
                                  borderTopLeftRadius: 2,
                                  borderTopRightRadius: 2,
                                  backgroundColor: C.track,
                                  height: Math.max((t / weekMax) * CHART_HEIGHT, 4),
                                }}
                              />
                              <View
                                style={{
                                  width: 8,
                                  borderTopLeftRadius: 2,
                                  borderTopRightRadius: 2,
                                  backgroundColor: C.accent,
                                  height: Math.max((s / weekMax) * CHART_HEIGHT, 4),
                                }}
                              />
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 8 }}>
                      {weekDays.map((d) => {
                        const isSel = d === date;
                        return (
                          <View key={d} style={{ flex: 1, alignItems: "center" }}>
                            <Text
                              style={{
                                color: isSel ? C.text : C.textMuted,
                                fontSize: 11,
                                fontWeight: "500",
                              }}
                            >
                              {fromKey(d).toLocaleDateString("en-US", { weekday: "short" }).slice(0, 2)}
                            </Text>
                            <Text style={{ ...NUM, color: C.textMuted, fontSize: 11, marginTop: 2 }}>
                              {fromKey(d).getDate()}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                    <View
                      style={{ flexDirection: "row", justifyContent: "center", gap: 16, marginTop: 16 }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.track }} />
                        <Text style={{ color: C.textSecondary, fontSize: 12 }}>Target</Text>
                      </View>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.accent }} />
                        <Text style={{ color: C.textSecondary, fontSize: 12 }}>Done</Text>
                      </View>
                    </View>
                  </View>
                </View>
              </>
            )}
          </View>
        ) : (
          /* ================= TODAY / FUTURE: TARGET CARDS ================= */
          <View key="edit-view" style={{ paddingHorizontal: 24 }}>
            {targets.length > 0 && (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  marginBottom: 12,
                }}
              >
                <Text style={H2}>Planned</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
                  <Meta icon={<BookOpen {...ICON} color={C.textMuted} />}>{fmt(totalStudy)}</Meta>
                  {totalTest > 0 && (
                    <Meta icon={<FileText {...ICON} color={C.textMuted} />}>{fmt(totalTest)}</Meta>
                  )}
                </View>
              </View>
            )}

            {!ready ? (
              <View key="loading-targets" style={{ alignItems: "center", paddingVertical: 48 }}>
                <Text style={{ color: C.textMuted, fontSize: 14 }}>Loading targets</Text>
              </View>
            ) : targets.length === 0 ? (
              <View key="empty-targets">
                <EmptyState
                  icon={<TargetIcon size={20} strokeWidth={1.5} color={C.textSecondary} />}
                  title={`No targets for ${shortLabel}`}
                  body="Tap “Add target” below to set study or test goals for your subjects."
                />
              </View>
            ) : (
              targets.map((t) => {
                const subjProg = progress.find((p) => p.subject_id === t.subject_id);
                const totalTargetMin = t.target_minutes + t.test_minutes;
                const totalDoneMin = (subjProg?.study_done ?? 0) + (subjProg?.test_done ?? 0);
                const pct =
                  totalTargetMin > 0
                    ? Math.min(Math.round((totalDoneMin / totalTargetMin) * 100), 100)
                    : 0;
                const isCompleted = totalTargetMin > 0 && totalDoneMin >= totalTargetMin;

                return (
                  <Pressable
                    key={t.id}
                    onPress={() => openModalForSubject(t.subject_id)}
                    style={({ pressed }) => ({
                      marginBottom: 12,
                      padding: 16,
                      borderRadius: 16,
                      borderWidth: 1,
                      borderColor: C.hairline,
                      backgroundColor: pressed ? C.track : C.surface,
                    })}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center" }}>
                      {/* Status circle */}
                      <View
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 12,
                          marginRight: 12,
                          borderWidth: 1.5,
                          alignItems: "center",
                          justifyContent: "center",
                          borderColor: isCompleted ? C.accent : C.hairlineStrong,
                          backgroundColor: isCompleted ? C.accent : "transparent",
                        }}
                      >
                        {isCompleted && <Check {...ICON} color={C.onAccent} />}
                      </View>

                      <View style={{ flex: 1 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                          <Text
                            numberOfLines={1}
                            style={{ flex: 1, color: C.text, fontSize: 15, fontWeight: "500" }}
                          >
                            {t.name}
                          </Text>
                          <Text style={{ ...NUM, color: C.textMuted, fontSize: 12 }}>
                            {fmt(totalTargetMin)}
                          </Text>
                          {editMode && (
                            <Pressable
                              onPress={() => handleDelete(t)}
                              hitSlop={8}
                              accessibilityRole="button"
                              accessibilityLabel={`Delete target for ${t.name}`}
                              style={{
                                width: 32,
                                height: 32,
                                borderRadius: 8,
                                borderWidth: 1,
                                borderColor: C.hairline,
                                alignItems: "center",
                                justifyContent: "center",
                              }}
                            >
                              <Trash2 {...ICON} color={C.error} />
                            </Pressable>
                          )}
                        </View>

                        {/* Study and test breakdown */}
                        <View
                          style={{
                            flexDirection: "row",
                            flexWrap: "wrap",
                            alignItems: "center",
                            columnGap: 16,
                            rowGap: 8,
                            marginTop: 8,
                          }}
                        >
                          {t.target_minutes > 0 && (
                            <Meta icon={<BookOpen {...ICON} color={C.textMuted} />}>
                              Study {fmt(t.target_minutes)}
                            </Meta>
                          )}
                          {t.test_minutes > 0 && (
                            <Meta icon={<FileText {...ICON} color={C.textMuted} />}>
                              Test {fmt(t.test_minutes)}
                            </Meta>
                          )}
                          {totalDoneMin > 0 && (
                            <Text style={{ ...NUM, color: C.text, fontSize: 12 }}>
                              {fmt(totalDoneMin)} done
                            </Text>
                          )}
                        </View>

                        {/* Progress */}
                        <View
                          style={{
                            height: 4,
                            borderRadius: 2,
                            marginTop: 12,
                            overflow: "hidden",
                            backgroundColor: C.inset,
                          }}
                        >
                          <View
                            style={{
                              height: 4,
                              borderRadius: 2,
                              backgroundColor: C.accent,
                              width: `${pct}%`,
                            }}
                          />
                        </View>
                      </View>
                    </View>
                  </Pressable>
                );
              })
            )}
          </View>
        )}
      </ScrollView>

      {/* Bottom action panel */}
      {!isPast && (
        <View
          style={{
            position: "absolute",
            left: 16,
            right: 16,
            bottom: floatingClearance,
            padding: 12,
            borderRadius: 22,
            borderWidth: 1,
            borderColor: C.hairline,
            backgroundColor: C.surface,
          }}
        >
          <Pressable
            onPress={() => openModalForSubject()}
            accessibilityRole="button"
            style={({ pressed }) => ({
              height: 48,
              borderRadius: 10,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              backgroundColor: C.accent,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <Plus {...ICON} color={C.onAccent} />
            <Text style={{ color: C.onAccent, fontSize: 15, fontWeight: "500" }}>Add target</Text>
          </Pressable>

          {targets.length > 0 && (
            <Pressable
              onPress={() => setEditMode((prev) => !prev)}
              accessibilityRole="button"
              style={{ height: 40, alignItems: "center", justifyContent: "center", marginTop: 4 }}
            >
              <Text style={{ color: C.textSecondary, fontSize: 14, fontWeight: "500" }}>
                {editMode ? "Done" : "Edit targets"}
              </Text>
            </Pressable>
          )}
        </View>
      )}

      {/* ================= ADD / EDIT TARGET MODAL ================= */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.6)" }}
        >
          <View
            style={{
              backgroundColor: C.surface,
              borderTopLeftRadius: 20,
              borderTopRightRadius: 20,
              borderTopWidth: 1,
              borderTopColor: C.hairline,
              paddingHorizontal: 24,
              paddingTop: 24,
              paddingBottom: 40,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 16,
              }}
            >
              <Text style={{ color: C.text, fontSize: 20, fontWeight: "500" }}>
                {existing ? "Edit target" : "Add target"}
              </Text>
              <Pressable
                onPress={() => setModalVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={({ pressed }) => ({
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: pressed ? C.track : C.inset,
                })}
              >
                <X {...ICON} color={C.textSecondary} />
              </Pressable>
            </View>

            <Text style={{ color: C.textSecondary, fontSize: 12, fontWeight: "500" }}>Subject</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginTop: 8, flexGrow: 0 }}
            >
              <View style={{ flexDirection: "row", gap: 8 }}>
                {subjects.map((s) => {
                  const selected = s.id === subjectId;
                  const hasTarget = targets.some((t) => t.subject_id === s.id);
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => setSubjectId(s.id)}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      style={{
                        height: 36,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                        paddingHorizontal: 12,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: selected ? C.accent : C.hairline,
                        backgroundColor: selected ? C.accent : C.inset,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 14,
                          fontWeight: "500",
                          color: selected ? C.onAccent : C.text,
                        }}
                      >
                        {s.name}
                      </Text>
                      {hasTarget && (
                        <View
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 4,
                            backgroundColor: selected ? C.onAccent : C.accent,
                          }}
                        />
                      )}
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>

            <View
              style={{
                marginTop: 16,
                padding: 16,
                borderRadius: 16,
                gap:24,
                borderWidth: 1,
                borderColor: C.hairline,
                backgroundColor: C.inset,
              }}
            >
              <MinutesField
                label="Study target"
                value={studyText}
                onChange={setStudyText}
                presets={STUDY_PRESETS}
                max={MAX_MINUTES}               />
              <MinutesField
                label="Test target"
                value={testText}
                onChange={setTestText}
                presets={TEST_PRESETS}
                max={MAX_MINUTES}             />
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 24 }}>
              <Pressable
                onPress={() => setModalVisible(false)}
                accessibilityRole="button"
                style={({ pressed }) => ({
                  flex: 1,
                  height: 48,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: C.hairline,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: pressed ? C.track : C.inset,
                })}
              >
                <Text style={{ color: C.text, fontSize: 15, fontWeight: "500" }}>Cancel</Text>
              </Pressable>

              <Pressable
                onPress={handleSave}
                disabled={!formValid}
                accessibilityRole="button"
                style={({ pressed }) => ({
                  flex: 1,
                  height: 48,
                  borderRadius: 10,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: C.accent,
                  opacity: !formValid ? 0.4 : pressed ? 0.85 : 1,
                })}
              >
                <Text style={{ color: C.onAccent, fontSize: 15, fontWeight: "500" }}>
                  {existing ? "Save changes" : "Add target"}
                </Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}