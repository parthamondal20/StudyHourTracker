// src/app/(tabs)/focus.tsx
import { ALARM_URI } from "@/assets/alarmSound";
import SubjectProgress from "@/components/dashboard/SubjectProgress";
import { getFloatingTabBarHeight } from "@/components/ui/FloatingTabBar";
import { getDailyProgress, type DailyProgress } from "@/services/analyticsServices";
import {
  deleteSession,
  getSessionsByDate,
  saveSession,
  type Session,
} from "@/services/sessionServices";
import { getSubjects } from "@/services/subjectServices";
import { getTargetsByDate, type Target } from "@/services/targetServices";
import { dismissAlarmNotification } from "@/services/timerNotifications";
import {
  ensureTimerPermissions,
  maybePromptBatteryOptimization,
} from "@/services/timerPermissions";
import {
  pauseTimer,
  resetTimer,
  resumeTimer,
  saveActiveTimer,
  startTimer,
  subscribeTimer,
  updateTimerNotes,
} from "@/services/timerService";
import { useActiveTimer } from "@/hooks/useActiveTimer";
import { setAudioModeAsync, useAudioPlayer } from "expo-audio";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import {
  Bell,
  BellOff,
  BookOpen,
  Check,
  ChevronDown,
  Clock,
  FileText,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Target as TargetIcon,
  Timer,
  Trash2,
  type LucideIcon,
} from "lucide-react-native";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  Alert,
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  Vibration,
  View,
  type TextStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle } from "react-native-svg";

type Subject = { id: number; name: string };
type Mode = "stopwatch" | "countdown";
type Kind = "study" | "test";

/* ---------- Theme (same palette as the other files; move to a shared module) ---------- */

const C = {
  bg: "#121211",
  surface: "#1A1A19",
  inset: "#0E0E0D",
  raised: "#262624",
  track: "#3A3936",
  hairline: "rgba(242, 240, 235, 0.08)",
  hairlineStrong: "rgba(242, 240, 235, 0.16)",
  text: "#F2F0EB",
  textSecondary: "#A6A39B",
  textMuted: "#726F68",
  accent: "#E5A64B",
  onAccent: "#1A1409",
  focus: "#8DB596", // calm hue while a session is running
  error: "#E08A80",
  onError: "#1F1210",
};

// Subject identity: muted, stable, keyed by name (same function as History; move to the theme).
const SUBJECT_TONES = ["#7FA6B8", "#A99BC4", "#8DB596", "#C98F7E", "#8FB0A8", "#9FB07A"];
const subjectTone = (name: string) => {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return SUBJECT_TONES[h % SUBJECT_TONES.length];
};

const MONO = Platform.select({ ios: "Menlo", default: "monospace" });
const ICON = { size: 16, strokeWidth: 1.5 } as const;
const NUM: TextStyle = { fontFamily: MONO, fontVariant: ["tabular-nums"] };
const H2: TextStyle = { color: C.text, fontSize: 16, fontWeight: "500" };

const COUNTDOWN_PRESETS = [15, 25, 45, 60];
const STOPWATCH_ALARM_PRESETS = [30, 60, 90, 120];
const MIN_CUSTOM = 1;
const MAX_CUSTOM = 600; // 10 hours
const VIBRATION_PATTERN = [0, 600, 300, 600, 300, 600];
const RING_SIZE = 240;
const RING_STROKE = 8;

/* ---------- Helpers ---------- */

const pad = (n: number) => String(n).padStart(2, "0");
const toKey = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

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
    ? new Date(iso).toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
      })
    : "";

/* ---------- Small pieces ---------- */

function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: T; label: string; Icon?: LucideIcon }[];
  value: T;
  onChange: (key: T) => void;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        padding: 4,
        gap: 4,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: C.hairline,
        backgroundColor: C.inset,
      }}
    >
      {options.map(({ key, label, Icon }) => {
        const active = value === key;
        return (
          <Pressable
            key={key}
            onPress={() => onChange(key)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={{
              flex: 1,
              height: 36,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              borderRadius: 8,
              borderWidth: 1,
              backgroundColor: active ? C.raised : "transparent",
              borderColor: active ? C.hairlineStrong : "transparent",
            }}
          >
            {Icon && <Icon {...ICON} color={active ? C.text : C.textMuted} />}
            <Text style={{ fontSize: 14, fontWeight: "500", color: active ? C.text : C.textMuted }}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Ring({ ratio, color, children }: { ratio: number; color: string; children: ReactNode }) {
  const r = (RING_SIZE - RING_STROKE) / 2;
  const c = 2 * Math.PI * r;
  const clamped = Math.min(Math.max(ratio, 0), 1);
  const mid = RING_SIZE / 2;
  return (
    <View
      style={{
        width: RING_SIZE,
        height: RING_SIZE,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Svg width={RING_SIZE} height={RING_SIZE} style={{ position: "absolute" }}>
        <Circle cx={mid} cy={mid} r={r} stroke={C.raised} strokeWidth={RING_STROKE} fill="none" />
        {clamped > 0 && (
          <Circle
            cx={mid}
            cy={mid}
            r={r}
            stroke={color}
            strokeWidth={RING_STROKE}
            strokeLinecap="round"
            strokeDasharray={`${c} ${c}`}
            strokeDashoffset={c * (1 - clamped)}
            rotation={-90}
            origin={`${mid}, ${mid}`}
            fill="none"
          />
        )}
      </Svg>
      {children}
    </View>
  );
}

function Meta({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      {icon}
      <Text style={{ ...NUM, color: C.textSecondary, fontSize: 12 }}>{children}</Text>
    </View>
  );
}

function Card({ children, style }: { children: ReactNode; style?: object }) {
  return (
    <View
      style={{
        padding: 16,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: C.hairline,
        backgroundColor: C.surface,
        ...style,
      }}
    >
      {children}
    </View>
  );
}

function EmptyState({ icon, title }: { icon: ReactNode; title: string }) {
  return (
    <View
      style={{
        alignItems: "center",
        paddingHorizontal: 24,
        paddingVertical: 32,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: C.hairline,
        backgroundColor: C.surface,
      }}
    >
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: C.hairline,
          backgroundColor: C.inset,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {icon}
      </View>
      <Text style={{ ...H2, marginTop: 16, textAlign: "center" }}>{title}</Text>
    </View>
  );
}

/* ---------- Screen ---------- */

export default function FocusScreen() {
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const bottomPadding = getFloatingTabBarHeight(insets.bottom) + 24;

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [setupSubjectId, setSubjectId] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [setupMode, setMode] = useState<Mode>("stopwatch");
  const [setupTargetMinutes, setTargetMinutes] = useState(25);
  const [isCustom, setIsCustom] = useState(false);
  const [customText, setCustomText] = useState("30");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [setupKind, setKind] = useState<Kind>("study");
  const [progress, setProgress] = useState<DailyProgress[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [todayTargets, setTodayTargets] = useState<Target[]>([]);
  const [ringing, setRinging] = useState(false);

  // Persisted timer: survives backgrounding, swipe-away and restarts
  const { timer, elapsedMs } = useActiveTimer();
  const [stopwatchAlarmMin, setStopwatchAlarmMin] = useState<number | null>(null);
  const notesDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const params = useLocalSearchParams<{ subjectId?: string; kind?: string }>();

  // While a timer exists its own settings win over the setup controls
  const subjectId = timer?.subject_id ?? setupSubjectId;
  const mode: Mode = timer?.mode ?? setupMode;
  const kind: Kind = timer?.kind ?? setupKind;
  const targetMinutes =
    timer?.mode === "countdown" && timer.target_ms
      ? Math.round(timer.target_ms / 60000)
      : setupTargetMinutes;

  // In-app alarm sound (used while the app is open; the notification covers the rest)
  const alarmPlayer = useAudioPlayer({ uri: ALARM_URI });

  const isRunning = timer?.status === "running";
  const hasStarted = timer !== null;
  const subject = subjects.find((s) => s.id === subjectId) ?? null;

  const elapsedSec = Math.floor(elapsedMs / 1000);
  const targetMs = targetMinutes * 60 * 1000;
  const remainingMs = Math.max(targetMs - elapsedMs, 0);
  const remainingSec = Math.ceil(remainingMs / 1000);
  const displaySec = mode === "stopwatch" ? elapsedSec : remainingSec;
  const isFinished =
    hasStarted &&
    mode === "countdown" &&
    (timer?.status === "completed" || elapsedMs >= targetMs);

  const todayTarget = todayTargets.reduce(
    (sum, t) => sum + t.target_minutes + t.test_minutes,
    0
  );
  const todayStudied = sessions.reduce((sum, s) => sum + s.duration_minutes, 0);
  const todayPct =
    todayTarget > 0 ? Math.min(Math.round((todayStudied / todayTarget) * 100), 100) : 0;

  // Linked goal for currently selected subject & session type
  const activeTargetRow = todayTargets.find((t) => t.subject_id === subjectId);
  const linkedGoalMin = activeTargetRow
    ? kind === "test"
      ? activeTargetRow.test_minutes || activeTargetRow.target_minutes
      : activeTargetRow.target_minutes || activeTargetRow.test_minutes
    : 0;

  const ringRatio =
    mode === "countdown"
      ? targetMs > 0
        ? remainingMs / targetMs
        : 0
      : linkedGoalMin > 0
        ? Math.min(elapsedSec / (linkedGoalMin * 60), 1)
        : Math.min((elapsedSec % 3600) / 3600, 1);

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
      setTodayTargets(targetRows);
      setSubjectId((current) =>
        subjectRows.some((s) => s.id === current) ? current : subjectRows[0]?.id ?? null
      );
    } catch (error) {
      console.log("Failed to load focus data:", error);
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload])
  );

  /* ----- Alarm sound ----- */

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true }).catch((e) =>
      console.log("Audio mode failed:", e)
    );
  }, []);

  const startRinging = useCallback(() => {
    try {
      alarmPlayer.loop = true;
      alarmPlayer.seekTo(0);
      alarmPlayer.play();
    } catch (e) {
      console.log("Alarm sound failed:", e);
    }
    Vibration.vibrate(VIBRATION_PATTERN, true);
    setRinging(true);
  }, [alarmPlayer]);

  const stopRinging = useCallback(() => {
    try {
      alarmPlayer.pause();
      alarmPlayer.seekTo(0);
    } catch {
      // player already released
    }
    Vibration.cancel();
    setRinging(false);
  }, [alarmPlayer]);

  /* ----- Alarm & completion events ----- */

  // The alarm moment arrived. App open: ring in-app. App closed: the notification rings.
  useEffect(() => {
    return subscribeTimer((event) => {
      if (event === "alarm" && AppState.currentState === "active") {
        dismissAlarmNotification();
        startRinging();
      }
    });
  }, [startRinging]);

  // If the alarm rang while we were away, silence its notification once we are back
  const alarmFired = timer?.alarm_fired === 1;
  useEffect(() => {
    if (alarmFired) dismissAlarmNotification();
  }, [alarmFired]);

  useEffect(() => {
    return () => {
      Vibration.cancel();
    };
  }, []);

  // Opened from a subject page: preselect the subject and the session type
  useEffect(() => {
    const id = Number(params.subjectId);
    if (id) setSubjectId(id);
    if (params.kind === "study" || params.kind === "test") setKind(params.kind);
  }, [params.subjectId, params.kind]);

  // A recovered timer brings its notes back
  useEffect(() => {
    if (timer) setNotes(timer.notes ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timer?.started_at]);

  /* ----- Custom countdown time ----- */

  const lockedSetup = isRunning || hasStarted;
  const noSubjects = subjects.length === 0;
  const pauseResumeLabel = isRunning ? "Pause" : hasStarted && !isFinished ? "Resume" : "Start focus";

  const selectPreset = (min: number) => {
    if (lockedSetup) return;
    setIsCustom(false);
    setTargetMinutes(min);
  };

  const selectCustom = () => {
    if (lockedSetup) return;
    setIsCustom(true);
    const n = parseInt(customText, 10);
    if (n >= MIN_CUSTOM && n <= MAX_CUSTOM) setTargetMinutes(n);
  };

  const changeCustomText = (t: string) => {
    const clean = t.replace(/[^0-9]/g, "").slice(0, 3);
    setCustomText(clean);
    const n = parseInt(clean, 10);
    if (n >= MIN_CUSTOM && n <= MAX_CUSTOM) setTargetMinutes(n);
  };

  const adjustCustom = (delta: number) => {
    if (lockedSetup) return;
    const base = parseInt(customText, 10) || 0;
    const next = Math.min(Math.max(base + delta, MIN_CUSTOM), MAX_CUSTOM);
    setCustomText(String(next));
    setTargetMinutes(next);
  };

  const customValue = parseInt(customText, 10);
  const customValid = customValue >= MIN_CUSTOM && customValue <= MAX_CUSTOM;

  /* ----- Controls ----- */

  const toggle = async () => {
    if (isFinished) return;

    try {
      if (timer?.status === "running") {
        await pauseTimer();
        return;
      }
      if (timer) {
        await resumeTimer();
        return;
      }

      if (subjectId === null) {
        Alert.alert("No subject", "Add a subject on the Subjects tab first");
        return;
      }
      if (mode === "countdown" && isCustom && !customValid) {
        Alert.alert("Invalid time", `Enter between ${MIN_CUSTOM} and ${MAX_CUSTOM} minutes`);
        return;
      }

      const allowed = await ensureTimerPermissions();
      if (!allowed) {
        Alert.alert(
          "Notifications are off",
          "The alarm will still ring while the app is open. Allow notifications in Settings to hear it, and to use the timer controls, when the app is in the background."
        );
      }

      await startTimer({
        subjectId,
        kind,
        mode,
        targetMs:
          mode === "countdown"
            ? targetMinutes * 60 * 1000
            : stopwatchAlarmMin
              ? stopwatchAlarmMin * 60 * 1000
              : null,
        notes,
      });
      maybePromptBatteryOptimization();
    } catch (error) {
      console.log("Timer action failed:", error);
      Alert.alert("Timer error", "Something went wrong. Try again.");
    }
  };

  const reset = async () => {
    stopRinging();
    setNotes("");
    try {
      await resetTimer();
    } catch (error) {
      console.log("Failed to reset timer:", error);
    }
  };

  const changeMode = (next: Mode) => {
    if (lockedSetup || next === mode) return;
    setMode(next);
  };

  // Notes are persisted as you type, so an auto-saved session keeps them
  const handleNotesChange = (text: string) => {
    setNotes(text);
    if (!timer) return;
    if (notesDebounce.current) clearTimeout(notesDebounce.current);
    notesDebounce.current = setTimeout(() => {
      updateTimerNotes(text).catch(() => {});
    }, 500);
  };

  /* ----- Save / delete ----- */

  const finishSession = async () => {
    Keyboard.dismiss();
    if (!timer || saving) return;
    if (Math.round(elapsedSec / 60) < 1) {
      Alert.alert("Too short", "Study for at least 30 seconds before saving a session");
      return;
    }

    setSaving(true);
    try {
      await saveActiveTimer({ notes });
      stopRinging();
      setNotes("");
      await reload();
    } catch (error) {
      console.log("Failed to save session:", error);
      Alert.alert("Couldn't save", "The session was not saved. Try again.");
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

  /* ----- Derived display ----- */

  const ringColor = isFinished ? C.accent : isRunning ? C.focus : C.textMuted;
  const KindIcon = kind === "test" ? FileText : BookOpen;
  const alarmActive = isFinished
    ? false
    : timer
      ? timer.target_ms !== null && timer.alarm_fired === 0
      : mode === "countdown" || stopwatchAlarmMin !== null;
  const loggedMinutes = Math.round(elapsedSec / 60);
  const progressLabel =
    todayTarget > 0 ? `${fmt(todayStudied)} / ${fmt(todayTarget)} goal` : `${fmt(todayStudied)} today`;

  const stepper = (pressed: boolean) => ({
    width: 48,
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.hairline,
    backgroundColor: pressed ? C.track : C.inset,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  });

  const resetHold = (
    <Pressable
      onLongPress={reset}
      delayLongPress={800}
      accessibilityRole="button"
      accessibilityLabel="Reset timer"
      accessibilityHint="Press and hold to reset"
      style={({ pressed }) => ({
        height: 40,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        borderRadius: 10,
        backgroundColor: pressed ? C.raised : "transparent",
      })}
    >
      <RotateCcw {...ICON} color={C.textMuted} />
      <Text style={{ color: C.textMuted, fontSize: 14, fontWeight: "500" }}>Hold to reset</Text>
    </Pressable>
  );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: C.bg }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: bottomPadding }}
      >
        <View
          style={{
            width: "100%",
            maxWidth: 480,
            alignSelf: "center",
            paddingHorizontal: 24,
            paddingTop: 56,
          }}
        >
          {/* Top bar: subject tag and today's progress */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Pressable
              onPress={() => !lockedSetup && !noSubjects && setPickerOpen((o) => !o)}
              accessibilityRole="button"
              accessibilityLabel={subject ? `Subject ${subject.name}` : "No subject selected"}
              accessibilityState={{ expanded: pickerOpen, disabled: lockedSetup || noSubjects }}
              style={({ pressed }) => ({
                flexShrink: 1,
                height: 36,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingHorizontal: 12,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: C.hairline,
                backgroundColor: pressed ? C.track : C.surface,
              })}
            >
              {subject && (
                <View
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: subjectTone(subject.name),
                  }}
                />
              )}
              <Text
                numberOfLines={1}
                style={{ flexShrink: 1, color: C.text, fontSize: 14, fontWeight: "500" }}
              >
                {subject ? subject.name : "No subject"}
              </Text>
              {!lockedSetup && !noSubjects && <ChevronDown {...ICON} color={C.textMuted} />}
            </Pressable>

            <View style={{ flex: 1 }} />

            <View
              style={{
                flexShrink: 0,
                height: 36,
                justifyContent: "center",
                paddingHorizontal: 12,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: C.hairline,
                backgroundColor: C.surface,
              }}
            >
              <Text style={{ ...NUM, color: C.textSecondary, fontSize: 12 }}>{progressLabel}</Text>
            </View>
          </View>

          {/* Subject picker */}
          {pickerOpen && !lockedSetup && (
            <View
              key="picker"
              style={{
                marginTop: 8,
                overflow: "hidden",
                borderRadius: 12,
                borderWidth: 1,
                borderColor: C.hairline,
                backgroundColor: C.surface,
              }}
            >
              {subjects.map((s, i) => {
                const active = s.id === subjectId;
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => {
                      setSubjectId(s.id);
                      setPickerOpen(false);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={({ pressed }) => ({
                      height: 44,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      paddingHorizontal: 12,
                      borderTopWidth: i > 0 ? 1 : 0,
                      borderTopColor: C.hairline,
                      backgroundColor: pressed || active ? C.raised : "transparent",
                    })}
                  >
                    <View
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 4,
                        backgroundColor: subjectTone(s.name),
                      }}
                    />
                    <Text
                      numberOfLines={1}
                      style={{
                        flex: 1,
                        color: active ? C.text : C.textSecondary,
                        fontSize: 14,
                        fontWeight: "500",
                      }}
                    >
                      {s.name}
                    </Text>
                    {active && <Check {...ICON} color={C.text} />}
                  </Pressable>
                );
              })}
            </View>
          )}

          {/* Setup: hidden while a session is active */}
          {!lockedSetup && (
            <View key="setup" style={{ marginTop: 24, gap: 12 }}>
              <Segmented<Mode>
                value={mode}
                onChange={changeMode}
                options={[
                  { key: "stopwatch", label: "Stopwatch", Icon: Clock },
                  { key: "countdown", label: "Countdown", Icon: Timer },
                ]}
              />

              {mode === "stopwatch" && (
                <View key="stopwatch-alarm" style={{ gap: 8 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Bell {...ICON} color={C.textMuted} />
                    <Text style={{ color: C.textSecondary, fontSize: 12 }}>
                      Ring an alarm after (optional)
                    </Text>
                  </View>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {[null, ...STOPWATCH_ALARM_PRESETS].map((min) => {
                      const selected = stopwatchAlarmMin === min;
                      return (
                        <Pressable
                          key={min ?? "off"}
                          onPress={() => setStopwatchAlarmMin(min)}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          style={({ pressed }) => ({
                            flex: 1,
                            height: 36,
                            borderRadius: 10,
                            borderWidth: 1,
                            alignItems: "center",
                            justifyContent: "center",
                            borderColor: selected ? C.accent : C.hairline,
                            backgroundColor: selected ? C.accent : pressed ? C.track : C.inset,
                          })}
                        >
                          <Text
                            style={{
                              ...NUM,
                              fontSize: 13,
                              fontWeight: "500",
                              color: selected ? C.onAccent : C.text,
                            }}
                          >
                            {min === null ? "Off" : `${min}m`}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              )}

              {mode === "countdown" && (
                <View key="countdown-setup" style={{ gap: 12 }}>
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {COUNTDOWN_PRESETS.map((min) => {
                      const selected = !isCustom && targetMinutes === min;
                      return (
                        <Pressable
                          key={min}
                          onPress={() => selectPreset(min)}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                          style={({ pressed }) => ({
                            flex: 1,
                            height: 36,
                            borderRadius: 10,
                            borderWidth: 1,
                            alignItems: "center",
                            justifyContent: "center",
                            borderColor: selected ? C.accent : C.hairline,
                            backgroundColor: selected ? C.accent : pressed ? C.track : C.inset,
                          })}
                        >
                          <Text
                            style={{
                              ...NUM,
                              fontSize: 13,
                              fontWeight: "500",
                              color: selected ? C.onAccent : C.text,
                            }}
                          >
                            {min}m
                          </Text>
                        </Pressable>
                      );
                    })}

                    <Pressable
                      onPress={selectCustom}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isCustom }}
                      style={({ pressed }) => ({
                        flex: 1,
                        height: 36,
                        borderRadius: 10,
                        borderWidth: 1,
                        alignItems: "center",
                        justifyContent: "center",
                        borderColor: isCustom ? C.accent : C.hairline,
                        backgroundColor: isCustom ? C.accent : pressed ? C.track : C.inset,
                      })}
                    >
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: "500",
                          color: isCustom ? C.onAccent : C.text,
                        }}
                      >
                        Custom
                      </Text>
                    </Pressable>
                  </View>

                  {isCustom && (
                    <View key="custom-input">
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Pressable
                          onPress={() => adjustCustom(-5)}
                          accessibilityRole="button"
                          accessibilityLabel="Decrease by 5 minutes"
                          style={({ pressed }) => stepper(pressed)}
                        >
                          <Minus {...ICON} color={C.textSecondary} />
                        </Pressable>

                        <View
                          style={{
                            flex: 1,
                            height: 48,
                            flexDirection: "row",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 8,
                            borderRadius: 10,
                            borderWidth: 1,
                            borderColor: customValid ? C.hairline : C.error,
                            backgroundColor: C.inset,
                          }}
                        >
                          <TextInput
                            value={customText}
                            onChangeText={changeCustomText}
                            keyboardType="number-pad"
                            maxLength={3}
                            selectTextOnFocus
                            selectionColor={C.accent}
                            placeholder="0"
                            placeholderTextColor={C.textMuted}
                            accessibilityLabel="Countdown minutes"
                            style={{
                              ...NUM,
                              minWidth: 64,
                              height: 48,
                              fontSize: 24,
                              fontWeight: "500",
                              color: C.text,
                              textAlign: "center",
                              textAlignVertical: "center",
                              paddingVertical: 0,
                              includeFontPadding: false,
                            }}
                          />
                          <Text style={{ color: C.textMuted, fontSize: 14 }}>min</Text>
                        </View>

                        <Pressable
                          onPress={() => adjustCustom(5)}
                          accessibilityRole="button"
                          accessibilityLabel="Increase by 5 minutes"
                          style={({ pressed }) => stepper(pressed)}
                        >
                          <Plus {...ICON} color={C.textSecondary} />
                        </Pressable>
                      </View>

                      <Text
                        style={{
                          marginTop: 8,
                          textAlign: "center",
                          fontSize: 12,
                          color: customValid ? C.textSecondary : C.error,
                        }}
                      >
                        {customValid
                          ? `${fmt(customValue)} countdown`
                          : `Enter ${MIN_CUSTOM}–${MAX_CUSTOM} minutes`}
                      </Text>
                    </View>
                  )}
                </View>
              )}

              <Segmented<Kind>
                value={kind}
                onChange={setKind}
                options={[
                  { key: "study", label: "Study", Icon: BookOpen },
                  { key: "test", label: "Test", Icon: FileText },
                ]}
              />
            </View>
          )}

          {/* Timer dial */}
          <View style={{ alignItems: "center", marginTop: 24 }}>
            <Ring ratio={ringRatio} color={ringColor}>
              <KindIcon {...ICON} color={C.textMuted} />
              <Text
                adjustsFontSizeToFit
                numberOfLines={1}
                style={{
                  ...NUM,
                  width: 176,
                  marginTop: 8,
                  color: C.text,
                  fontSize: 56,
                  lineHeight: 64,
                  fontWeight: "500",
                  textAlign: "center",
                }}
              >
                {formatClock(displaySec)}
              </Text>
              <Text style={{ ...NUM, marginTop: 4, color: C.textMuted, fontSize: 12 }}>
                {isFinished
                  ? "Timer complete"
                  : mode === "countdown"
                    ? `${fmt(targetMinutes)} countdown`
                    : `${fmt(Math.floor(elapsedSec / 60))} elapsed`}
              </Text>
            </Ring>

            {(linkedGoalMin > 0 || alarmActive) && (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 16, marginTop: 16 }}>
                {linkedGoalMin > 0 && (
                  <Meta icon={<TargetIcon {...ICON} color={C.textMuted} />}>
                    {fmt(linkedGoalMin)} goal
                  </Meta>
                )}
                {alarmActive && (
                  <Meta icon={<Bell {...ICON} color={C.textMuted} />}>Alarm on</Meta>
                )}
              </View>
            )}
          </View>

          {/* Task intent (saved as the session note) */}
          <TextInput
            value={notes}
            onChangeText={handleNotesChange}
            placeholder="What are you focusing on?"
            placeholderTextColor={C.textMuted}
            selectionColor={C.accent}
            multiline
            textAlignVertical="top"
            accessibilityLabel="Session notes"
            style={{
              marginTop: 24,
              minHeight: 48,
              maxHeight: 96,
              paddingHorizontal: 12,
              paddingVertical: 14,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: C.hairline,
              backgroundColor: C.inset,
              color: C.text,
              fontSize: 14,
              lineHeight: 20,
            }}
          />

          {/* Stop alarm, only while ringing */}
          {ringing ? (
            <Pressable
              key="stop-alarm"
              onPress={stopRinging}
              accessibilityRole="button"
              style={({ pressed }) => ({
                height: 56,
                marginTop: 16,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                borderRadius: 12,
                backgroundColor: C.error,
                opacity: pressed ? 0.85 : 1,
              })}
            >
              <BellOff {...ICON} color={C.onError} />
              <Text style={{ color: C.onError, fontSize: 15, fontWeight: "500" }}>Stop alarm</Text>
            </Pressable>
          ) : null}

          {/* Controls */}
          {isFinished ? (
            <View key="complete" style={{ marginTop: 16, gap: 8 }}>
              <Card>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: C.hairline,
                      backgroundColor: C.inset,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Check {...ICON} color={C.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={H2}>Timer complete</Text>
                    <Text numberOfLines={1} style={{ ...NUM, color: C.textSecondary, fontSize: 12, marginTop: 4 }}>
                      +{fmt(loggedMinutes)}
                      {subject ? ` for ${subject.name}` : ""}
                    </Text>
                  </View>
                </View>
              </Card>

              <Pressable
                onPress={finishSession}
                disabled={saving || noSubjects}
                accessibilityRole="button"
                style={({ pressed }) => ({
                  height: 56,
                  borderRadius: 12,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: C.accent,
                  opacity: saving || noSubjects ? 0.5 : pressed ? 0.85 : 1,
                })}
              >
                <Text style={{ color: C.onAccent, fontSize: 15, fontWeight: "500" }}>
                  {saving ? "Saving" : "Save session"}
                </Text>
              </Pressable>
              {resetHold}
            </View>
          ) : (
            <View key="controls" style={{ marginTop: 16, gap: 8 }}>
              <View style={{ flexDirection: "row", gap: 12 }}>
                <Pressable
                  onPress={toggle}
                  disabled={noSubjects}
                  accessibilityRole="button"
                  style={({ pressed }) => ({
                    flex: 1,
                    height: 56,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    borderRadius: 12,
                    backgroundColor: C.accent,
                    opacity: noSubjects ? 0.45 : pressed ? 0.85 : 1,
                  })}
                >
                  {isRunning ? (
                    <Pause {...ICON} color={C.onAccent} />
                  ) : (
                    <Play {...ICON} color={C.onAccent} />
                  )}
                  <Text style={{ color: C.onAccent, fontSize: 15, fontWeight: "500" }}>
                    {pauseResumeLabel}
                  </Text>
                </Pressable>

                {hasStarted && (
                  <Pressable
                    onPress={finishSession}
                    disabled={saving || noSubjects}
                    accessibilityRole="button"
                    style={({ pressed }) => ({
                      flex: 1,
                      height: 56,
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: C.hairline,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: pressed ? C.track : C.surface,
                      opacity: saving || noSubjects ? 0.5 : 1,
                    })}
                  >
                    <Text style={{ color: C.text, fontSize: 15, fontWeight: "500" }}>
                      {saving ? "Saving" : "End session"}
                    </Text>
                  </Pressable>
                )}
              </View>

              {hasStarted && resetHold}
            </View>
          )}

          {/* ================= TODAY: hidden while a session is active ================= */}
          {!lockedSetup && (
            <View key="today" style={{ marginTop: 32 }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "baseline",
                  justifyContent: "space-between",
                  marginBottom: 12,
                }}
              >
                <Text style={H2}>Today</Text>
                <Text style={{ ...NUM, color: C.textMuted, fontSize: 12 }}>
                  {sessions.length} {sessions.length === 1 ? "session" : "sessions"}
                </Text>
              </View>

              <Card style={{ padding: 20 }}>
                <Text style={{ color: C.textSecondary, fontSize: 12 }}>Studied today</Text>
                <Text style={{ ...NUM, color: C.text, fontSize: 32, fontWeight: "500", marginTop: 8 }}>
                  {fmt(todayStudied)}
                </Text>

                {todayTarget > 0 ? (
                  <View key="with-target">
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
                          width: `${todayPct}%`,
                          backgroundColor: C.accent,
                        }}
                      />
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 }}>
                      {todayStudied >= todayTarget ? (
                        <Check {...ICON} color={C.textMuted} />
                      ) : (
                        <TargetIcon {...ICON} color={C.textMuted} />
                      )}
                      <Text style={{ color: C.textSecondary, fontSize: 13 }}>
                        {todayStudied >= todayTarget
                          ? `Goal reached · target ${fmt(todayTarget)}`
                          : `${fmt(todayTarget - todayStudied)} left to reach ${fmt(todayTarget)}`}
                      </Text>
                    </View>
                  </View>
                ) : (
                  <Text key="no-target" style={{ color: C.textSecondary, fontSize: 13, marginTop: 12 }}>
                    No target set for today. Add one on the Goals tab
                  </Text>
                )}
              </Card>

              <Text style={{ ...H2, marginTop: 24, marginBottom: 12 }}>By subject</Text>
              {progress.length === 0 ? (
                <View key="no-progress">
                  <EmptyState
                    icon={<TargetIcon size={20} strokeWidth={1.5} color={C.textSecondary} />}
                    title="Set targets or save a session to see progress"
                  />
                </View>
              ) : (
                <View>
                  {progress.map((p) => (
                    <SubjectProgress key={p.subject_id} row={p} />
                  ))}
                </View>
              )}

              <Text style={{ ...H2, marginTop: 24, marginBottom: 12 }}>Session log</Text>
              {sessions.length === 0 ? (
                <View key="no-sessions">
                  <EmptyState
                    icon={<Clock size={20} strokeWidth={1.5} color={C.textSecondary} />}
                    title="No sessions saved today"
                  />
                </View>
              ) : (
                sessions.map((s) => {
                  const RowKindIcon = s.kind === "test" ? FileText : BookOpen;
                  const ModeIcon = s.mode === "countdown" ? Timer : Clock;
                  return (
                    <Card key={s.id} style={{ marginBottom: 12 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                        <View
                          style={{
                            width: 4,
                            alignSelf: "stretch",
                            borderRadius: 2,
                            backgroundColor: subjectTone(s.name),
                          }}
                        />
                        <View style={{ flex: 1 }}>
                          <Text
                            numberOfLines={1}
                            style={{ color: C.text, fontSize: 15, fontWeight: "500" }}
                          >
                            {s.name}
                          </Text>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 }}>
                            <RowKindIcon {...ICON} color={C.textMuted} />
                            <ModeIcon {...ICON} color={C.textMuted} />
                            <Text
                              numberOfLines={1}
                              style={{ ...NUM, flexShrink: 1, color: C.textSecondary, fontSize: 12 }}
                            >
                              {s.kind === "test" ? "Test" : "Study"}
                              {s.started_at ? ` · ${timeLabel(s.started_at)}` : ""}
                            </Text>
                          </View>
                        </View>

                        <Text style={{ ...NUM, color: C.text, fontSize: 14, fontWeight: "500" }}>
                          {fmt(s.duration_minutes)}
                        </Text>

                        <Pressable
                          onPress={() => handleDelete(s)}
                          hitSlop={4}
                          accessibilityRole="button"
                          accessibilityLabel={`Delete ${s.name} session`}
                          style={({ pressed }) => ({
                            width: 40,
                            height: 40,
                            borderRadius: 10,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: pressed ? C.track : "transparent",
                          })}
                        >
                          <Trash2 {...ICON} color={C.textMuted} />
                        </Pressable>
                      </View>

                      {s.notes ? (
                        <Text
                          numberOfLines={2}
                          style={{ color: C.textSecondary, fontSize: 13, lineHeight: 20, marginTop: 12 }}
                        >
                          {s.notes}
                        </Text>
                      ) : null}
                    </Card>
                  );
                })
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}