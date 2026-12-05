// src/app/(tabs)/focus.tsx
import SubjectProgress from "@/components/dashboard/SubjectProgress";
import { getDailyProgress, type DailyProgress } from "@/services/analyticsServices";
import {
  deleteSession,
  getSessionsByDate,
  saveSession,
  type Session,
} from "@/services/sessionServices";
import { getSubjects } from "@/services/subjectServices";
import { getTargetsByDate } from "@/services/targetServices";
import { useFocusEffect } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

type Subject = { id: number; name: string };
type Mode = "stopwatch" | "countdown";

const COUNTDOWN_PRESETS = [15, 25, 45, 60];

/* ---------- Helpers ---------- */

const pad = (n: number) => String(n).padStart(2, "0");
const toKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const formatClock = (totalSeconds: number) => {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
};

const fmt = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
};

const timeLabel = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    : "";

/* ---------- Screen ---------- */

export default function FocusScreen() {
  const db = useSQLiteContext();

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("stopwatch");
  const [targetMinutes, setTargetMinutes] = useState(25);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [kind, setKind] = useState<"study" | "test">("study");
  const [progress, setProgress] = useState<DailyProgress[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [todayTarget, setTodayTarget] = useState(0);

  // Timestamp-based timer (accurate in the background)
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [accumulatedMs, setAccumulatedMs] = useState(0);
  const [, setTick] = useState(0);
  const sessionStart = useRef<string | null>(null); // ISO time of the first start

  const isRunning = startedAt !== null;
  const subject = subjects.find((s) => s.id === subjectId) ?? null;

  const elapsedMs = accumulatedMs + (startedAt ? Date.now() - startedAt : 0);
  const elapsedSec = Math.floor(elapsedMs / 1000);
  const remainingSec = Math.max(targetMinutes * 60 - elapsedSec, 0);
  const displaySec = mode === "stopwatch" ? elapsedSec : remainingSec;
  const hasStarted = elapsedMs > 0;
  const isFinished = mode === "countdown" && remainingSec === 0 && hasStarted;

  const todayKey = toKey(new Date());
  const todayStudied = sessions.reduce((sum, s) => sum + s.duration_minutes, 0);
  const todayPct = todayTarget > 0 ? Math.min(Math.round((todayStudied / todayTarget) * 100), 100) : 0;

  /* ----- Load subjects + today's sessions ----- */

  const reload = useCallback(async () => {
    try {
      const date = toKey(new Date());
      const [subjectRows, sessionRows, targetRows, progressRows] = await Promise.all([
        getSubjects(db) as Promise<Subject[]>,
        getSessionsByDate(db, date),
        getTargetsByDate(db, date),
        getDailyProgress(db, date),
      ]);
      setSubjects(subjectRows);
      setSessions(sessionRows);
      setProgress(progressRows);
      setTodayTarget(targetRows.reduce((sum, t) => sum + t.target_minutes + t.test_minutes, 0));
    } catch (error) {
      console.log("Failed to load focus data:", error);
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload])
  );

  /* ----- Timer ----- */

  useEffect(() => {
    if (!isRunning) return;
    const id = setInterval(() => setTick((t) => t + 1), 250);
    return () => clearInterval(id);
  }, [isRunning]);

  useEffect(() => {
    if (isRunning && mode === "countdown" && remainingSec === 0) {
      setAccumulatedMs(targetMinutes * 60 * 1000);
      setStartedAt(null);
    }
  }, [isRunning, mode, remainingSec, targetMinutes]);

  const toggle = () => {
    if (isFinished) return;
    if (startedAt) {
      setAccumulatedMs(accumulatedMs + (Date.now() - startedAt));
      setStartedAt(null);
    } else {
      if (!hasStarted) sessionStart.current = new Date().toISOString();
      setStartedAt(Date.now());
    }
  };

  const reset = () => {
    setStartedAt(null);
    setAccumulatedMs(0);
    sessionStart.current = null;
  };

  const changeMode = (next: Mode) => {
    if (isRunning || hasStarted || next === mode) return;
    setMode(next);
  };

  /* ----- Save / delete ----- */

  const finishSession = async () => {
    Keyboard.dismiss();
    if (subjectId === null) {
      Alert.alert("No subject", "Add a subject on the Home tab first.");
      return;
    }
    const minutes = Math.round(elapsedSec / 60);
    if (minutes < 1) {
      Alert.alert("Too short", "Study for at least 30 seconds before saving a session.");
      return;
    }
    if (saving) return;

    setSaving(true);
    try {
      await saveSession(db, {
        subjectId,
        date: toKey(new Date()),
        minutes,
        kind,
        mode,
        notes,
        startedAt: sessionStart.current,
      });
      reset();
      setNotes("");
      await reload();
    } catch (error) {
      console.log("Failed to save session:", error);
      Alert.alert("Error", "Could not save the session. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (session: Session) => {
    Alert.alert("Delete session", `Remove this ${fmt(session.duration_minutes)} session?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteSession(db, session.id);
            await reload();
          } catch (error) {
            console.log("Failed to delete session:", error);
          }
        },
      },
    ]);
  };

  const badgeText = isFinished
    ? "SESSION COMPLETE"
    : mode === "stopwatch"
      ? "OPEN FOCUS STOPWATCH"
      : `FOCUS COUNTDOWN · ${targetMinutes} MIN`;

  const startLabel = isRunning ? "Pause" : hasStarted && !isFinished ? "Resume" : "Start Studying";
  const lockedSetup = isRunning || hasStarted;
  const noSubjects = subjects.length === 0;

  // Dynamic colors live in style so the className never changes shape
  const startBg = isFinished ? "#334155" : isRunning ? "#f59e0b" : "#4f46e5";

  return (
    <KeyboardAvoidingView
      className="flex-1 bg-slate-950"
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 130 }}
      >
        {/* Header */}
        <View className="px-6 pb-4 pt-16">
          <Text className="text-3xl font-bold text-white">Focus & Timer</Text>
          <Text className="mt-1 text-slate-400">Pick a subject and start a session.</Text>
        </View>

        <View className="mx-4 rounded-3xl border border-slate-800 bg-slate-900 p-5">
          {/* Subject */}
          <Text className="text-xs font-bold tracking-widest text-slate-400">SELECT SUBJECT</Text>

          <Pressable
            onPress={() => !lockedSetup && !noSubjects && setPickerOpen((o) => !o)}
            className="mt-2 flex-row items-center justify-between rounded-xl border border-slate-700 bg-slate-950 px-4 py-4"
            style={{ opacity: lockedSetup ? 0.5 : 1 }}
          >
            <Text className="flex-1 font-medium text-white" numberOfLines={1}>
              {subject ? `📘 ${subject.name}` : "No subjects yet. Add one on Home."}
            </Text>
            <Text className="text-slate-400">{pickerOpen ? "▲" : "▼"}</Text>
          </Pressable>

          {pickerOpen && (
            <View
              key="picker"
              className="mt-2 overflow-hidden rounded-xl border border-slate-700 bg-slate-950"
            >
              {subjects.map((s, i) => (
                <Pressable
                  key={s.id}
                  onPress={() => {
                    setSubjectId(s.id);
                    setPickerOpen(false);
                  }}
                  className="flex-row items-center px-4 py-3"
                  style={{ borderTopWidth: i > 0 ? 1 : 0, borderTopColor: "#1e293b" }}
                >
                  <Text
                    className="flex-1 text-slate-200"
                    style={{ fontWeight: s.id === subjectId ? "700" : "400" }}
                  >
                    {s.name}
                  </Text>
                  {s.id === subjectId && <Text className="text-indigo-400">✓</Text>}
                </Pressable>
              ))}
            </View>
          )}

          <Text className="mt-6 text-xs font-bold tracking-widest text-slate-400">SESSION TYPE</Text>
          <View
            className="mt-2 flex-row rounded-xl bg-slate-950 p-1"
            style={{ opacity: lockedSetup ? 0.5 : 1 }}
          >
            {(
              [
                { key: "study", label: "📖 Study" },
                { key: "test", label: "📝 Test" },
              ] as const
            ).map((opt) => (
              <Pressable
                key={opt.key}
                onPress={() => !lockedSetup && setKind(opt.key)}
                className="flex-1 items-center rounded-lg py-3"
                style={{ backgroundColor: kind === opt.key ? "#4f46e5" : "transparent" }}
              >
                <Text
                  className="text-sm font-semibold"
                  style={{ color: kind === opt.key ? "#ffffff" : "#94a3b8" }}
                >
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>


          {/* Timer style */}
          <Text className="mt-6 text-xs font-bold tracking-widest text-slate-400">TIMER STYLE</Text>
          <View
            className="mt-2 flex-row rounded-xl bg-slate-950 p-1"
            style={{ opacity: lockedSetup ? 0.5 : 1 }}
          >
            {(
              [
                { key: "stopwatch", label: "Stopwatch" },
                { key: "countdown", label: "Countdown" },
              ] as const
            ).map((opt) => (
              <Pressable
                key={opt.key}
                onPress={() => changeMode(opt.key)}
                className="flex-1 items-center rounded-lg py-3"
                style={{ backgroundColor: mode === opt.key ? "#4f46e5" : "transparent" }}
              >
                <Text
                  className="text-sm font-semibold"
                  style={{ color: mode === opt.key ? "#ffffff" : "#94a3b8" }}
                >
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {mode === "countdown" && (
            <View
              key="presets"
              className="mt-3 flex-row gap-2"
              style={{ opacity: lockedSetup ? 0.5 : 1 }}
            >
              {COUNTDOWN_PRESETS.map((min) => (
                <Pressable
                  key={min}
                  onPress={() => !lockedSetup && setTargetMinutes(min)}
                  className="flex-1 items-center rounded-lg border py-2"
                  style={{
                    borderColor: targetMinutes === min ? "#6366f1" : "#334155",
                    backgroundColor: targetMinutes === min ? "#1e293b" : "transparent",
                  }}
                >
                  <Text
                    className="text-sm font-semibold"
                    style={{ color: targetMinutes === min ? "#a5b4fc" : "#94a3b8" }}
                  >
                    {min}m
                  </Text>
                </Pressable>
              ))}
            </View>
          )}

          <View className="my-6 h-px bg-slate-800" />

          {/* Timer */}
          <View className="items-center">
            <View className="rounded-full bg-slate-800 px-4 py-2">
              <Text className="text-xs font-bold tracking-widest text-indigo-300">{badgeText}</Text>
            </View>

            <Text
              className="mt-6 font-extrabold text-white"
              style={{ fontSize: 76, lineHeight: 88, fontVariant: ["tabular-nums"] }}
              adjustsFontSizeToFit
              numberOfLines={1}
            >
              {formatClock(displaySec)}
            </Text>

            <View className="mt-8 w-full flex-row gap-3">
              <Pressable
                onPress={toggle}
                disabled={isFinished || noSubjects}
                className="flex-1 flex-row items-center justify-center rounded-2xl py-4 active:opacity-80 will-change-pressable"
                style={{ backgroundColor: startBg, opacity: noSubjects ? 0.5 : 1 }}
              >
                <Text className="mr-2 text-lg text-white">{isRunning ? "⏸" : "▶"}</Text>
                <Text className="text-base font-bold text-white">{startLabel}</Text>
              </Pressable>

              <Pressable
                onPress={reset}
                className="flex-row items-center justify-center rounded-2xl border border-slate-700 px-6 py-4 active:opacity-80 will-change-pressable"
              >
                <Text className="mr-2 text-lg text-slate-300">↻</Text>
                <Text className="text-base font-semibold text-slate-200">Reset</Text>
              </Pressable>
            </View>
          </View>

          <View className="my-6 h-px bg-slate-800" />

          {/* Notes + save */}
          <Text className="text-lg font-bold text-white">Session Notes & Completion</Text>
          <Text className="mt-3 text-sm text-slate-400">What did you cover in this session?</Text>

          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="e.g. Read chapters 4-6 and summarized key formulas"
            placeholderTextColor="#475569"
            multiline
            textAlignVertical="top"
            className="mt-2 rounded-xl border border-slate-700 bg-slate-950 p-4 text-white"
            style={{ minHeight: 110 }}
          />

          <Pressable
            onPress={finishSession}
            disabled={saving || noSubjects}
            className="mt-4 items-center rounded-2xl bg-emerald-500 py-4 active:bg-emerald-600 will-change-pressable"
            style={{ opacity: saving || noSubjects ? 0.5 : 1 }}
          >
            <Text className="text-base font-bold text-white">
              {saving ? "Saving…" : "💾 Finish & Save Session"}
            </Text>
          </Pressable>
        </View>

        {/* ================= Today's sessions ================= */}
        <View className="mx-6 mt-8">
          <View className="mb-4 flex-row items-center justify-between">
            <Text className="text-xl font-bold text-white">Today's sessions</Text>
            <Text className="text-sm text-slate-400">
              {sessions.length} {sessions.length === 1 ? "session" : "sessions"}
            </Text>
          </View>

          {/* Daily summary */}
          <View className="mb-4 rounded-3xl bg-indigo-600 p-5">
            <Text className="text-sm text-indigo-100">Studied today</Text>
            <Text className="mt-1 text-4xl font-bold text-white">{fmt(todayStudied)}</Text>

            {todayTarget > 0 ? (
              <View key="with-target">
                <View className="mt-4 h-3 overflow-hidden rounded-full bg-indigo-400">
                  <View
                    className="h-full rounded-full bg-white"
                    style={{ width: `${todayPct}%` }}
                  />
                </View>
                <Text className="mt-2 text-xs text-indigo-100">
                  {todayStudied >= todayTarget
                    ? `✅ Goal reached · target ${fmt(todayTarget)}`
                    : `🎯 ${fmt(todayTarget - todayStudied)} left to reach ${fmt(todayTarget)}`}
                </Text>
              </View>
            ) : (
              <Text key="no-target" className="mt-3 text-xs text-indigo-100">
                No target set for today. Add one on the Targets tab.
              </Text>
            )}
          </View>


          {/* Per-subject study/test progress */}
          <Text className="mb-3 text-lg font-bold text-white">By subject</Text>
          {progress.length === 0 ? (
            <View
              key="no-progress"
              className="mb-4 items-center rounded-2xl border border-dashed border-slate-800 py-6"
            >
              <Text className="text-slate-400">Set targets or save a session to see progress.</Text>
            </View>
          ) : (
            progress.map((p) => <SubjectProgress key={p.subject_id} row={p} />)
          )}

          <Text className="mb-3 mt-3 text-lg font-bold text-white">Session log</Text>

          {/* List */}
          {sessions.length === 0 ? (
            <View
              key="no-sessions"
              className="items-center rounded-2xl border border-dashed border-slate-800 py-10"
            >
              <Text className="text-3xl">⏱️</Text>
              <Text className="mt-2 text-slate-400">No sessions saved today.</Text>
            </View>
          ) : (
            sessions.map((s) => (
              <View
                key={s.id}
                className="mb-3 rounded-2xl border border-slate-800 bg-slate-900 p-4"
              >
                <View className="flex-row items-center">
                  <View className="h-11 w-11 items-center justify-center rounded-xl bg-slate-800">
                    <Text className="text-xl">{s.mode === "countdown" ? "⏳" : "⏱️"}</Text>
                  </View>

                  <View className="ml-3 flex-1">
                    <Text className="font-semibold text-white" numberOfLines={1}>
                      {s.name}
                    </Text>
                    <Text className="mt-1 text-xs text-slate-400">
                      {s.kind === "test" ? "📝 Test" : "📖 Study"}
                      {s.started_at ? ` · ${timeLabel(s.started_at)}` : ""}
                      {` · ${s.mode === "countdown" ? "Countdown" : "Stopwatch"}`}
                    </Text>
                  </View>

                  <Text className="mr-1 font-bold text-emerald-400">
                    {fmt(s.duration_minutes)}
                  </Text>

                  <Pressable onPress={() => handleDelete(s)} hitSlop={8} className="p-2">
                    <Text className="text-lg">🗑️</Text>
                  </Pressable>
                </View>

                {s.notes ? (
                  <Text className="mt-3 text-sm text-slate-300">{s.notes}</Text>
                ) : null}
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}