// src/app/(tabs)/focus.tsx
import { useEffect, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
const SUBJECTS = [
  { id: "1", name: "Mathematics", code: "MATH-301", color: "#6366f1" },
  { id: "2", name: "Computer Science", code: "CS-210", color: "#10b981" },
  { id: "3", name: "Physics", code: "PHY-101", color: "#0ea5e9" },
  { id: "4", name: "Database Systems", code: "DB-220", color: "#f97316" },
];

const COUNTDOWN_PRESETS = [15, 25, 45, 60]; // minutes

type Mode = "stopwatch" | "countdown";

const formatClock = (totalSeconds: number) => {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

export default function FocusScreen() {
  const [subjectId, setSubjectId] = useState(SUBJECTS[0].id);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("stopwatch");
  const [targetMinutes, setTargetMinutes] = useState(25);
  const [notes, setNotes] = useState("");

  // Timestamp-based timer: stays accurate even if the app is backgrounded
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [accumulatedMs, setAccumulatedMs] = useState(0);
  const [, setTick] = useState(0);

  const isRunning = startedAt !== null;
  const subject = SUBJECTS.find((s) => s.id === subjectId)!;

  const elapsedMs = accumulatedMs + (startedAt ? Date.now() - startedAt : 0);
  const elapsedSec = Math.floor(elapsedMs / 1000);
  const remainingSec = Math.max(targetMinutes * 60 - elapsedSec, 0);
  const displaySec = mode === "stopwatch" ? elapsedSec : remainingSec;
  const hasStarted = elapsedMs > 0;
  const isFinished = mode === "countdown" && remainingSec === 0 && hasStarted;

  // Re-render every 250ms while running
  useEffect(() => {
    if (!isRunning) return;
    const id = setInterval(() => setTick((t) => t + 1), 250);
    return () => clearInterval(id);
  }, [isRunning]);

  // Stop automatically when the countdown reaches zero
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
      setStartedAt(Date.now());
    }
  };

  const reset = () => {
    setStartedAt(null);
    setAccumulatedMs(0);
  };

  const changeMode = (next: Mode) => {
    if (isRunning || next === mode) return;
    setMode(next);
    reset();
  };

  const finishSession = () => {
    const studiedSec = elapsedSec;
    if (studiedSec < 1) {
      Alert.alert("Nothing to save", "Start the timer before finishing a session.");
      return;
    }
    // TODO: saveSession({ subjectId, duration: studiedSec, notes, endedAt: Date.now() })
    Alert.alert(
      "Session saved",
      `${subject.name}: ${Math.floor(studiedSec / 60)} min ${studiedSec % 60} s`
    );
    reset();
    setNotes("");
  };

  const badgeText = isFinished
    ? "SESSION COMPLETE"
    : mode === "stopwatch"
    ? "OPEN FOCUS STOPWATCH"
    : `FOCUS COUNTDOWN · ${targetMinutes} MIN`;

  const startLabel = isRunning ? "Pause" : hasStarted && !isFinished ? "Resume" : "Start Studying";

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
          {/* Select subject */}
          <Text className="text-xs font-bold tracking-widest text-slate-400">
            SELECT SUBJECT
          </Text>

          <Pressable
            onPress={() => !isRunning && setPickerOpen((o) => !o)}
            className={`mt-2 flex-row items-center justify-between rounded-xl border border-slate-700 bg-slate-950 px-4 py-4 ${
              isRunning ? "opacity-50" : ""
            }`}
          >
            <View className="flex-1 flex-row items-center">
              <View
                className="mr-3 h-3 w-3 rounded-full"
                style={{ backgroundColor: subject.color }}
              />
              <Text className="flex-1 font-medium text-white" numberOfLines={1}>
                {subject.name} ({subject.code})
              </Text>
            </View>
            <Text className="text-slate-400">{pickerOpen ? "▲" : "▼"}</Text>
          </Pressable>

          {pickerOpen && (
            <View className="mt-2 overflow-hidden rounded-xl border border-slate-700 bg-slate-950">
              {SUBJECTS.map((s, i) => (
                <Pressable
                  key={s.id}
                  onPress={() => {
                    setSubjectId(s.id);
                    setPickerOpen(false);
                  }}
                  className={`flex-row items-center px-4 py-3 active:bg-slate-800 ${
                    i > 0 ? "border-t border-slate-800" : ""
                  }`}
                >
                  <View
                    className="mr-3 h-3 w-3 rounded-full"
                    style={{ backgroundColor: s.color }}
                  />
                  <Text
                    className={`flex-1 ${
                      s.id === subjectId ? "font-bold text-white" : "text-slate-300"
                    }`}
                  >
                    {s.name} ({s.code})
                  </Text>
                  {s.id === subjectId && <Text className="text-indigo-400">✓</Text>}
                </Pressable>
              ))}
            </View>
          )}

          {/* Timer style */}
          <Text className="mt-6 text-xs font-bold tracking-widest text-slate-400">
            TIMER STYLE
          </Text>
          <View className={`mt-2 flex-row rounded-xl bg-slate-950 p-1 ${isRunning ? "opacity-50" : ""}`}>
            {(
              [
                { key: "stopwatch", label: "Stopwatch" },
                { key: "countdown", label: "Countdown" },
              ] as const
            ).map((opt) => (
              <Pressable
                key={opt.key}
                onPress={() => changeMode(opt.key)}
                className={`flex-1 items-center rounded-lg py-3 ${
                  mode === opt.key ? "bg-indigo-600" : ""
                }`}
              >
                <Text
                  className={`text-sm font-semibold ${
                    mode === opt.key ? "text-white" : "text-slate-400"
                  }`}
                >
                  {opt.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {/* Countdown presets */}
          {mode === "countdown" && (
            <View className={`mt-3 flex-row gap-2 ${isRunning || hasStarted ? "opacity-50" : ""}`}>
              {COUNTDOWN_PRESETS.map((min) => (
                <Pressable
                  key={min}
                  onPress={() => !isRunning && !hasStarted && setTargetMinutes(min)}
                  className={`flex-1 items-center rounded-lg border py-2 ${
                    targetMinutes === min
                      ? "border-indigo-500 bg-indigo-500/15"
                      : "border-slate-700"
                  }`}
                >
                  <Text
                    className={`text-sm font-semibold ${
                      targetMinutes === min ? "text-indigo-300" : "text-slate-400"
                    }`}
                  >
                    {min}m
                  </Text>
                </Pressable>
              ))}
            </View>
          )}

          <View className="my-6 h-px bg-slate-800" />

          {/* Timer display */}
          <View className="items-center">
            <View className="rounded-full bg-indigo-500/15 px-4 py-2">
              <Text className="text-xs font-bold tracking-widest text-indigo-300">
                {badgeText}
              </Text>
            </View>

            <Text
              className="mt-6 font-extrabold text-white"
              style={{ fontSize: 76, fontVariant: ["tabular-nums"] }}
              adjustsFontSizeToFit
              numberOfLines={1}
            >
              {formatClock(displaySec)}
            </Text>

            {/* Controls */}
            <View className="mt-8 w-full flex-row gap-3">
              <Pressable
                onPress={toggle}
                disabled={isFinished}
                className={`flex-1 flex-row items-center justify-center rounded-2xl py-4 ${
                  isFinished
                    ? "bg-slate-700"
                    : isRunning
                    ? "bg-amber-500 active:bg-amber-600"
                    : "bg-indigo-600 active:bg-indigo-700"
                }`}
              >
                <Text className="mr-2 text-lg text-white">{isRunning ? "⏸" : "▶"}</Text>
                <Text className="text-base font-bold text-white">{startLabel}</Text>
              </Pressable>

              <Pressable
                onPress={reset}
                className="flex-row items-center justify-center rounded-2xl border border-slate-700 px-6 py-4 active:bg-slate-800"
              >
                <Text className="mr-2 text-lg text-slate-300">↻</Text>
                <Text className="text-base font-semibold text-slate-200">Reset</Text>
              </Pressable>
            </View>
          </View>

          <View className="my-6 h-px bg-slate-800" />

          {/* Notes */}
          <Text className="text-lg font-bold text-white">Session Notes & Completion</Text>
          <Text className="mt-3 text-sm text-slate-400">What did you cover in this session?</Text>

          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="e.g. Read chapters 4-6 and summarized key formulas"
            placeholderTextColor="#475569"
            multiline
            textAlignVertical="top"
            className="mt-2 min-h-[110px] rounded-xl border border-slate-700 bg-slate-950 p-4 text-white"
          />

          <Pressable
            onPress={finishSession}
            className="mt-4 items-center rounded-2xl bg-emerald-500 py-4 active:bg-emerald-600"
          >
            <Text className="text-base font-bold text-white">Finish & Save Session</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}