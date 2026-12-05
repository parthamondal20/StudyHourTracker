// src/app/(tabs)/targets.tsx
import SubjectProgress from "@/components/dashboard/SubjectProgress";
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
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Keyboard, Pressable, ScrollView, Text, View } from "react-native";

type Subject = { id: number; name: string };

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
const CHART_HEIGHT = 90;

/* ---------- Screen ---------- */

export default function TargetsScreen() {
  const db = useSQLiteContext();
  const todayKey = toKey(new Date());

  const [date, setDate] = useState(todayKey);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loadedTargets, setLoadedTargets] = useState<Target[]>([]);
  const [progress, setProgress] = useState<DailyProgress[]>([]);
  const [weekTotals, setWeekTotals] = useState<DayTotals>({});
  const [loadedDate, setLoadedDate] = useState<string | null>(null);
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

  const dateLabel = fromKey(date).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const shortLabel = fromKey(date).toLocaleDateString("en-US", { month: "short", day: "numeric" });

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

  // Fill the form from the saved target, or reset it
  useEffect(() => {
    if (!ready || isPast) return;
    setStudyText(existing ? String(existing.target_minutes) : "60");
    setTestText(existing ? String(existing.test_minutes) : "0");
  }, [ready, isPast, date, subjectId, existing?.target_minutes, existing?.test_minutes]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = async () => {
    if (isPast) return;
    Keyboard.dismiss();
    if (subjectId === null) {
      Alert.alert("No subject", "Add a subject on the Home tab first.");
      return;
    }
    if (!formValid) {
      Alert.alert(
        "Invalid target",
        `Set a study or test target (each up to ${MAX_MINUTES} minutes).`
      );
      return;
    }
    try {
      await saveTarget(db, subjectId, date, studyMin, testMin);
      await reload();
    } catch (error) {
      console.log("Failed to save target:", error);
      Alert.alert("Error", "Could not save the target. Please try again.");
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

  /* ---------- Past-day analytics ---------- */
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
    <View className="flex-1 bg-slate-950">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 130 }}
      >
        {/* Header */}
        <View className="px-6 pb-4 pt-16">
          <Text className="text-sm text-slate-400">STUDY HOUR TRACKER</Text>
          <Text className="mt-2 text-3xl font-bold text-white">Daily Targets</Text>
          <Text className="mt-1 text-slate-400">
            {isPast ? "Review how this day went." : "Set study and test goals for each subject."}
          </Text>
        </View>

        {/* Date selector */}
        <View className="mx-6 flex-row items-center justify-between rounded-2xl border border-slate-800 bg-slate-900 p-3">
          <Pressable
            onPress={() => setDate(shiftDay(date, -1))}
            className="h-10 w-10 items-center justify-center rounded-full bg-slate-800 active:bg-slate-700"
          >
            <Text className="text-lg text-white">‹</Text>
          </Pressable>

          <Pressable onPress={() => setDate(todayKey)} className="flex-1 items-center">
            <Text className="text-base font-bold text-white">{dateLabel}</Text>
            <Text className="mt-0.5 text-xs text-indigo-400">
              {date === todayKey
                ? "📅 Today"
                : `${isPast ? "🕘 Past day" : "🗓️ Upcoming"} · tap for today`}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setDate(shiftDay(date, 1))}
            className="h-10 w-10 items-center justify-center rounded-full bg-slate-800 active:bg-slate-700"
          >
            <Text className="text-lg text-white">›</Text>
          </Pressable>
        </View>

        {isPast ? (
          /* ================= PAST DAY: READ-ONLY ================= */
          <View key="past-view">
            <View className="mx-6 mt-4 flex-row items-center rounded-xl border border-slate-800 bg-slate-900 px-4 py-3">
              <Text className="mr-2 text-base">🔒</Text>
              <Text className="flex-1 text-xs text-slate-400">
                Past days are read-only. Targets can only be set for today and upcoming days.
              </Text>
            </View>

            {!ready ? (
              <View className="items-center py-10">
                <Text className="text-slate-500">Loading…</Text>
              </View>
            ) : (
              <>
                <View className="mx-6 mt-6 rounded-3xl bg-indigo-600 p-6">
                  <Text className="text-sm text-indigo-100">Day summary · {shortLabel}</Text>
                  <Text className="mt-2 text-5xl font-bold text-white">
                    {dayPct === null ? "—" : `${dayPct}%`}
                  </Text>
                  <Text className="mt-1 text-sm text-indigo-100">
                    {dayTarget === 0
                      ? dayDone > 0
                        ? `${fmt(dayDone)} done, no target was set`
                        : "No target or study time recorded"
                      : `${fmt(dayDone)} done · ${fmt(dayTarget)} targeted`}
                  </Text>
                  <View className="mt-4 h-3 overflow-hidden rounded-full bg-indigo-400">
                    <View
                      className="h-full rounded-full bg-white"
                      style={{ width: `${Math.min(dayPct ?? 0, 100)}%` }}
                    />
                  </View>
                  <Text className="mt-3 text-xs text-indigo-100">
                    {lines.length > 0
                      ? `🎯 Goals met: ${goalsMet} of ${lines.length} (study + test)`
                      : "🎯 No goals for this day"}
                  </Text>
                </View>

                <View className="mx-6 mt-8">
                  <Text className="mb-4 text-xl font-bold text-white">By subject</Text>
                  {progress.length === 0 ? (
                    <View className="items-center rounded-2xl border border-dashed border-slate-800 py-10">
                      <Text className="text-3xl">🕘</Text>
                      <Text className="mt-2 text-slate-400">Nothing recorded for this day.</Text>
                    </View>
                  ) : (
                    progress.map((p) => <SubjectProgress key={p.subject_id} row={p} past />)
                  )}
                </View>

                <View className="mx-6 mt-5">
                  <Text className="mb-1 text-xl font-bold text-white">Last 7 days</Text>
                  <Text className="mb-4 text-xs text-slate-400">
                    {fmt(weekStudied)} done of {fmt(weekTarget)} targeted · tap a bar to open that day
                  </Text>
                  <View className="rounded-3xl border border-slate-800 bg-slate-900 p-4">
                    <View className="flex-row justify-between">
                      {weekDays.map((d) => {
                        const t = weekTotals[d]?.target ?? 0;
                        const s = weekTotals[d]?.studied ?? 0;
                        return (
                          <Pressable key={d} onPress={() => setDate(d)} className="flex-1 items-center">
                            <View className="flex-row items-end" style={{ height: CHART_HEIGHT }}>
                              <View
                                className="mr-[2px] w-2 rounded-t-sm bg-slate-600"
                                style={{ height: Math.max((t / weekMax) * CHART_HEIGHT, 3) }}
                              />
                              <View
                                className="w-2 rounded-t-sm bg-emerald-500"
                                style={{ height: Math.max((s / weekMax) * CHART_HEIGHT, 3) }}
                              />
                            </View>
                            <Text
                              className="mt-2 text-[10px] font-semibold"
                              style={{ color: d === date ? "#a5b4fc" : "#64748b" }}
                            >
                              {fromKey(d).toLocaleDateString("en-US", { weekday: "short" }).slice(0, 2)}
                            </Text>
                            <Text className="text-[9px] text-slate-500">{fromKey(d).getDate()}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <View className="mt-4 flex-row justify-center gap-5">
                      <View className="flex-row items-center">
                        <View className="mr-2 h-2 w-2 rounded-full bg-slate-600" />
                        <Text className="text-xs text-slate-400">Target</Text>
                      </View>
                      <View className="flex-row items-center">
                        <View className="mr-2 h-2 w-2 rounded-full bg-emerald-500" />
                        <Text className="text-xs text-slate-400">Done</Text>
                      </View>
                    </View>
                  </View>
                </View>
              </>
            )}
          </View>
        ) : (
          /* ================= TODAY / FUTURE: EDITABLE ================= */
          <View key="edit-view">
            <View className="mx-6 mt-6 rounded-3xl border border-slate-800 bg-slate-900 p-5">
              <Text className="text-xs font-bold tracking-widest text-slate-400">SUBJECT</Text>

              {noSubjects ? (
                <View
                  key="empty-subjects"
                  className="mt-3 items-center rounded-xl border border-dashed border-slate-700 py-6"
                >
                  <Text className="text-3xl">📚</Text>
                  <Text className="mt-2 text-center text-slate-400">
                    No subjects yet. Add one on the Home tab.
                  </Text>
                </View>
              ) : (
                <View key="chips" className="mt-3 flex-row flex-wrap gap-2 will-change-variable">
                  {subjects.map((s) => {
                    const selected = s.id === subjectId;
                    const hasTarget = targets.some((t) => t.subject_id === s.id);
                    return (
                      <Pressable
                        key={s.id}
                        onPress={() => setSubjectId(s.id)}
                        className="flex-row items-center rounded-full border px-4 py-2"
                        style={{
                          borderColor: selected ? "#6366f1" : "#334155",
                          backgroundColor: selected ? "#4f46e5" : "#020617",
                        }}
                      >
                        <Text style={{ color: selected ? "#ffffff" : "#cbd5e1", fontWeight: selected ? "600" : "400" }}>
                          {s.name}
                        </Text>
                        {hasTarget && <Text className="ml-1.5 text-xs">🎯</Text>}
                      </Pressable>
                    );
                  })}
                </View>
              )}

              <MinutesField
                label="STUDY TARGET"
                emoji="📖"
                value={studyText}
                onChange={setStudyText}
                presets={STUDY_PRESETS}
                max={MAX_MINUTES}
              />
              <MinutesField
                label="TEST TARGET"
                emoji="📝"
                value={testText}
                onChange={setTestText}
                presets={TEST_PRESETS}
                max={MAX_MINUTES}
              />

              <Pressable
                onPress={handleSave}
                disabled={noSubjects}
                className="mt-8 flex-row items-center justify-center rounded-2xl bg-emerald-500 py-4 active:bg-emerald-600 will-change-pressable"
                style={{ opacity: noSubjects || !formValid ? 0.5 : 1 }}
              >
                <Text className="mr-2 text-lg">{existing ? "✏️" : "💾"}</Text>
                <Text className="text-base font-bold text-white">
                  {existing ? "Update Targets" : "Save Targets"} · {shortLabel}
                </Text>
              </Pressable>
            </View>

            {/* Saved targets */}
            <View className="mx-6 mt-8">
              <View className="mb-4 flex-row items-center justify-between">
                <Text className="flex-1 text-xl font-bold text-white" numberOfLines={1}>
                  Targets · {shortLabel}
                </Text>
                {targets.length > 0 && (
                  <Text className="text-xs font-semibold text-indigo-400">
                    📖 {fmt(totalStudy)} · 📝 {fmt(totalTest)}
                  </Text>
                )}
              </View>

              {!ready ? (
                <View key="loading" className="items-center py-10">
                  <Text className="text-slate-500">Loading…</Text>
                </View>
              ) : targets.length === 0 ? (
                <View
                  key="no-targets"
                  className="items-center rounded-2xl border border-dashed border-slate-800 py-10"
                >
                  <Text className="text-3xl">🎯</Text>
                  <Text className="mt-2 text-slate-400">No targets set for this day.</Text>
                </View>
              ) : (
                targets.map((t) => (
                  <Pressable
                    key={t.id}
                    onPress={() => setSubjectId(t.subject_id)}
                    className="mb-3 flex-row items-center rounded-2xl border p-4"
                    style={{
                      borderColor: t.subject_id === subjectId ? "#6366f1" : "#1e293b",
                      backgroundColor: t.subject_id === subjectId ? "#1e293b" : "#0f172a",
                    }}
                  >
                    <View className="ml-1 flex-1">
                      <Text className="font-semibold text-white" numberOfLines={1}>
                        {t.name}
                      </Text>
                      <Text className="mt-1 text-xs text-slate-400">
                        📖 Study {t.target_minutes > 0 ? fmt(t.target_minutes) : "—"} · 📝 Test{" "}
                        {t.test_minutes > 0 ? fmt(t.test_minutes) : "—"}
                      </Text>
                    </View>
                    <Pressable onPress={() => handleDelete(t)} hitSlop={8} className="p-2">
                      <Text className="text-lg">🗑️</Text>
                    </Pressable>
                  </Pressable>
                ))
              )}
            </View>
          </View>
        )}
      </ScrollView>
    </View>
  );
}