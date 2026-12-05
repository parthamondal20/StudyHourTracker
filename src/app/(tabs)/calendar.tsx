// src/app/(tabs)/calendar.tsx
import SubjectProgress from "@/components/dashboard/SubjectProgress";
import { getDailyProgress, type DailyProgress } from "@/services/analyticsServices";
import { getMonthSummary, type DaySummary, type MonthSummary } from "@/services/calendarServices";
import { getSessionsByDate, type Session } from "@/services/sessionServices";
import { fmt } from "@/utils/time";
import { useFocusEffect } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

/* ---------- Helpers ---------- */

const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const RED = "#f87171";
const GREEN = "#34d399";
const AMBER = "#fbbf24";
const INDIGO = "#a5b4fc";
const ORANGE = "#fdba74";
const MUTED = "#64748b";

const pad = (n: number) => String(n).padStart(2, "0");
const toKey = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const fromKey = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};

// Compact label for the small day cells: 1h50, 2h, 45m
const short = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h${pad(m)}`;
};

const timeLabel = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";

type DayStatus = "none" | "planned" | "met" | "partial" | "missed";

const dayStatus = (s: DaySummary | undefined, key: string, todayKey: string): DayStatus => {
  if (!s || s.study_target + s.test_target === 0) return "none";
  if (key > todayKey) return "planned";
  const met = s.study_done >= s.study_target && s.test_done >= s.test_target;
  if (met) return "met";
  if (key === todayKey) return "partial"; // today is still in progress
  return s.study_done + s.test_done > 0 ? "partial" : "missed";
};

const STATUS_COLOR: Record<DayStatus, string> = {
  none: "transparent",
  planned: "#64748b",
  met: GREEN,
  partial: AMBER,
  missed: RED,
};

/** One line: label, done vs target, colored note (red = left/short, green = met/over). */
function StatLine({
  emoji,
  label,
  done,
  target,
  past,
}: {
  emoji: string;
  label: string;
  done: number;
  target: number;
  past: boolean;
}) {
  const diff = done - target;
  const good = target > 0 ? diff >= 0 : done > 0;
  const color = target === 0 && done === 0 ? MUTED : good ? GREEN : RED;

  let note = "No target";
  if (target > 0) {
    if (diff > 0) note = `+${fmt(diff)} over`;
    else if (diff === 0) note = "Target met";
    else note = past ? `${fmt(-diff)} short` : `${fmt(-diff)} left`;
  } else if (done > 0) {
    note = `+${fmt(done)} extra`;
  }

  return (
    <View className="flex-1 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <Text className="text-xs text-slate-400">
        {emoji} {label}
      </Text>
      <Text className="mt-1 text-2xl font-bold text-white">{fmt(done)}</Text>
      <Text className="mt-1 text-xs text-slate-400">
        Target {target > 0 ? fmt(target) : "none"}
      </Text>
      <Text style={{ color, fontWeight: "700", fontSize: 12, marginTop: 6 }}>{note}</Text>
    </View>
  );
}

/* ---------- Screen ---------- */

export default function CalendarScreen() {
  const db = useSQLiteContext();
  const now = new Date();
  const todayKey = toKey(now.getFullYear(), now.getMonth(), now.getDate());

  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [selected, setSelected] = useState(todayKey);

  const [summary, setSummary] = useState<MonthSummary>({});
  const [progress, setProgress] = useState<DailyProgress[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [monthLoaded, setMonthLoaded] = useState<string | null>(null);
  const [dayLoaded, setDayLoaded] = useState<string | null>(null);

  const monthId = `${year}-${month}`;
  const monthReady = monthLoaded === monthId;
  const dayReady = dayLoaded === selected;
  const isPast = selected < todayKey;

  /* ----- Load month summary ----- */
  const monthReq = useRef(0);
  const loadMonth = useCallback(async () => {
    const id = ++monthReq.current;
    try {
      const last = new Date(year, month + 1, 0).getDate();
      const data = await getMonthSummary(db, toKey(year, month, 1), toKey(year, month, last));
      if (id !== monthReq.current) return;
      setSummary(data);
      setMonthLoaded(`${year}-${month}`);
    } catch (error) {
      console.log("Failed to load month:", error);
    }
  }, [db, year, month]);

  /* ----- Load selected day details ----- */
  const dayReq = useRef(0);
  const loadDay = useCallback(async () => {
    const id = ++dayReq.current;
    try {
      const [prog, sess] = await Promise.all([
        getDailyProgress(db, selected),
        getSessionsByDate(db, selected),
      ]);
      if (id !== dayReq.current) return;
      setProgress(prog);
      setSessions(sess);
      setDayLoaded(selected);
    } catch (error) {
      console.log("Failed to load day:", error);
    }
  }, [db, selected]);

  useFocusEffect(
    useCallback(() => {
      loadMonth();
      loadDay();
    }, [loadMonth, loadDay])
  );

  /* ----- Calendar grid ----- */
  const cells = useMemo(() => {
    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const list: (number | null)[] = [
      ...Array(firstDay).fill(null),
      ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
    ];
    while (list.length % 7 !== 0) list.push(null);
    return list;
  }, [year, month]);

  const changeMonth = (delta: number) => {
    const d = new Date(year, month + delta, 1);
    const y = d.getFullYear();
    const m = d.getMonth();
    setYear(y);
    setMonth(m);
    // Jump to today if we land on the current month, otherwise the 1st
    setSelected(
      y === now.getFullYear() && m === now.getMonth() ? todayKey : toKey(y, m, 1)
    );
  };

  const goToday = () => {
    setYear(now.getFullYear());
    setMonth(now.getMonth());
    setSelected(todayKey);
  };

  /* ----- Month statistics ----- */
  const stats = useMemo(() => {
    let study = 0;
    let test = 0;
    let activeDays = 0;
    let goalDays = 0;
    let bestDay = { key: "", total: 0 };

    Object.entries(summary).forEach(([key, s]) => {
      const total = s.study_done + s.test_done;
      study += s.study_done;
      test += s.test_done;
      if (total > 0) activeDays += 1;
      if (total > bestDay.total) bestDay = { key, total };
      if (dayStatus(s, key, todayKey) === "met") goalDays += 1;
    });

    return { study, test, activeDays, goalDays, bestDay };
  }, [summary, todayKey]);

  /* ----- Selected day numbers ----- */
  const sel = summary[selected];
  const selectedLabel = fromKey(selected).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  const selStatus = dayStatus(sel, selected, todayKey);
  const selDone = (sel?.study_done ?? 0) + (sel?.test_done ?? 0);
  const selTarget = (sel?.study_target ?? 0) + (sel?.test_target ?? 0);

  const statusText: Record<DayStatus, string> = {
    none: "No targets set",
    planned: "🗓️ Planned",
    met: "✅ All goals met",
    partial: selected === todayKey ? "🟡 In progress" : "🟡 Partly done",
    missed: "❌ Goals missed",
  };

  return (
    <View className="flex-1 bg-slate-950">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 130 }}>
        {/* Header */}
        <View className="px-6 pb-4 pt-16">
          <Text className="text-3xl font-bold text-white">Study Calendar</Text>
          <Text className="mt-1 text-slate-400">Tap a day to see everything you did.</Text>
        </View>

        {/* Month stats */}
        <View className="mx-4 mb-4 rounded-3xl bg-indigo-600 p-5">
          <Text className="text-sm text-indigo-100">
            {MONTHS[month]} {year}
          </Text>
          <View className="mt-3 flex-row">
            <View className="flex-1">
              <Text className="text-xs text-indigo-100">📖 Study</Text>
              <Text className="mt-1 text-2xl font-bold text-white">
                {monthReady ? fmt(stats.study) : "—"}
              </Text>
            </View>
            <View className="flex-1">
              <Text className="text-xs text-indigo-100">📝 Test</Text>
              <Text className="mt-1 text-2xl font-bold text-white">
                {monthReady ? fmt(stats.test) : "—"}
              </Text>
            </View>
          </View>
          <View className="mt-4 flex-row">
            <View className="flex-1">
              <Text className="text-xs text-indigo-100">📅 Active days</Text>
              <Text className="mt-1 text-base font-bold text-white">
                {monthReady ? stats.activeDays : "—"}
              </Text>
            </View>
            <View className="flex-1">
              <Text className="text-xs text-indigo-100">✅ Goal days</Text>
              <Text className="mt-1 text-base font-bold text-white">
                {monthReady ? stats.goalDays : "—"}
              </Text>
            </View>
            <View className="flex-1">
              <Text className="text-xs text-indigo-100">🏆 Best day</Text>
              <Text className="mt-1 text-base font-bold text-white">
                {monthReady && stats.bestDay.total > 0
                  ? `${fromKey(stats.bestDay.key).getDate()} · ${fmt(stats.bestDay.total)}`
                  : "—"}
              </Text>
            </View>
          </View>
        </View>

        {/* Calendar card */}
        <View className="mx-4 rounded-3xl bg-slate-900 p-3">
          <View className="mb-3 flex-row items-center justify-between px-2 pt-1">
            <Pressable
              onPress={() => changeMonth(-1)}
              className="h-9 w-9 items-center justify-center rounded-full bg-slate-800 active:bg-slate-700"
            >
              <Text className="text-lg text-white">‹</Text>
            </Pressable>

            <Pressable onPress={goToday} className="items-center">
              <Text className="text-lg font-bold text-white">
                {MONTHS[month]} {year}
              </Text>
              <Text className="text-[10px] text-indigo-400">tap for today</Text>
            </Pressable>

            <Pressable
              onPress={() => changeMonth(1)}
              className="h-9 w-9 items-center justify-center rounded-full bg-slate-800 active:bg-slate-700"
            >
              <Text className="text-lg text-white">›</Text>
            </Pressable>
          </View>

          <View className="mb-1 flex-row">
            {WEEKDAYS.map((d) => (
              <View key={d} style={{ width: "14.2857%" }} className="items-center py-2">
                <Text className="text-[10px] font-semibold tracking-wider text-slate-500">{d}</Text>
              </View>
            ))}
          </View>

          <View className="flex-row flex-wrap">
            {cells.map((day, i) => {
              if (day === null) {
                return (
                  <View key={`empty-${i}`} style={{ width: "14.2857%", aspectRatio: 0.78 }} />
                );
              }

              const key = toKey(year, month, day);
              const s = monthReady ? summary[key] : undefined;
              const status = dayStatus(s, key, todayKey);
              const isToday = key === todayKey;
              const isSelected = key === selected;

              return (
                <View key={key} style={{ width: "14.2857%", aspectRatio: 0.78, padding: 2 }}>
                  <Pressable
                    onPress={() => setSelected(key)}
                    className="flex-1 items-center rounded-xl border px-[1px] py-1"
                    style={{
                      borderColor: isSelected ? "#6366f1" : "#1e293b",
                      backgroundColor: isSelected ? "#1e293b" : "#020617",
                    }}
                  >
                    <View
                      className="h-6 w-6 items-center justify-center rounded-full"
                      style={{ backgroundColor: isToday ? "#4f46e5" : "transparent" }}
                    >
                      <Text
                        className="text-xs font-bold"
                        style={{ color: isToday ? "#ffffff" : "#cbd5e1" }}
                      >
                        {day}
                      </Text>
                    </View>

                    {s && s.study_done > 0 ? (
                      <Text style={{ color: INDIGO, fontSize: 9, fontWeight: "700" }} numberOfLines={1}>
                        {short(s.study_done)}
                      </Text>
                    ) : null}
                    {s && s.test_done > 0 ? (
                      <Text style={{ color: ORANGE, fontSize: 9, fontWeight: "700" }} numberOfLines={1}>
                        {short(s.test_done)}
                      </Text>
                    ) : null}

                    <View style={{ marginTop: "auto", paddingBottom: 2 }}>
                      <View
                        style={{
                          width: 14,
                          height: 4,
                          borderRadius: 2,
                          backgroundColor: STATUS_COLOR[status],
                        }}
                      />
                    </View>
                  </Pressable>
                </View>
              );
            })}
          </View>

          {/* Legend */}
          <View className="mt-3 flex-row flex-wrap justify-center gap-x-4 gap-y-1 pb-1">
            <Text style={{ color: INDIGO, fontSize: 11 }}>📖 Study</Text>
            <Text style={{ color: ORANGE, fontSize: 11 }}>📝 Test</Text>
            <Text style={{ color: GREEN, fontSize: 11 }}>▬ Goals met</Text>
            <Text style={{ color: AMBER, fontSize: 11 }}>▬ Partial</Text>
            <Text style={{ color: RED, fontSize: 11 }}>▬ Missed</Text>
            <Text style={{ color: MUTED, fontSize: 11 }}>▬ Planned</Text>
          </View>
        </View>

        {/* ================= Selected day ================= */}
        <View className="mx-6 mt-7">
          <Text className="text-xl font-bold text-white">{selectedLabel}</Text>
          <Text className="mt-1 text-sm text-slate-400">
            {selected === todayKey ? "📅 Today · " : isPast ? "🕘 Past day · " : "🗓️ Upcoming · "}
            {statusText[selStatus]}
          </Text>

          {!dayReady ? (
            <View key="loading" className="items-center py-10">
              <Text className="text-slate-500">Loading…</Text>
            </View>
          ) : (
            <View key="details">
              {/* Total vs target */}
              <View className="mt-4 rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <View className="flex-row items-center justify-between">
                  <Text className="text-sm text-slate-300">Total for the day</Text>
                  <Text className="text-sm font-bold text-white">
                    {fmt(selDone)} / {selTarget > 0 ? fmt(selTarget) : "no target"}
                  </Text>
                </View>
                <View className="mt-3 h-2 overflow-hidden rounded-full bg-slate-700">
                  <View
                    className="h-full rounded-full"
                    style={{
                      width: `${selTarget > 0 ? Math.min((selDone / selTarget) * 100, 100) : selDone > 0 ? 100 : 0}%`,
                      backgroundColor: STATUS_COLOR[selStatus] === "transparent" ? GREEN : STATUS_COLOR[selStatus],
                    }}
                  />
                </View>
                <Text className="mt-2 text-xs text-slate-400">
                  🗂️ {sel?.sessions ?? 0} {(sel?.sessions ?? 0) === 1 ? "session" : "sessions"}
                </Text>
              </View>

              {/* Study + test cards */}
              <View className="mt-3 flex-row gap-3">
                <StatLine
                  emoji="📖"
                  label="Study"
                  done={sel?.study_done ?? 0}
                  target={sel?.study_target ?? 0}
                  past={isPast}
                />
                <StatLine
                  emoji="📝"
                  label="Test"
                  done={sel?.test_done ?? 0}
                  target={sel?.test_target ?? 0}
                  past={isPast}
                />
              </View>

              {/* Per subject */}
              <Text className="mb-3 mt-7 text-lg font-bold text-white">By subject</Text>
              {progress.length === 0 ? (
                <View
                  key="no-progress"
                  className="items-center rounded-2xl border border-dashed border-slate-800 py-8"
                >
                  <Text className="text-3xl">📅</Text>
                  <Text className="mt-2 text-slate-400">Nothing planned or recorded.</Text>
                </View>
              ) : (
                progress.map((p) => <SubjectProgress key={p.subject_id} row={p} past={isPast} />)
              )}

              {/* Session log */}
              <Text className="mb-3 mt-5 text-lg font-bold text-white">Session log</Text>
              {sessions.length === 0 ? (
                <View
                  key="no-sessions"
                  className="items-center rounded-2xl border border-dashed border-slate-800 py-8"
                >
                  <Text className="text-3xl">⏱️</Text>
                  <Text className="mt-2 text-slate-400">No sessions on this day.</Text>
                </View>
              ) : (
                sessions.map((s) => {
                  const isTest = s.kind === "test";
                  return (
                    <View
                      key={s.id}
                      className="mb-3 rounded-2xl border p-4"
                      style={{
                        borderColor: isTest ? "#7c2d12" : "#1e293b",
                        backgroundColor: isTest ? "#1c1410" : "#0f172a",
                      }}
                    >
                      <View className="flex-row items-center justify-between">
                        <Text className="flex-1 font-semibold text-white" numberOfLines={1}>
                          📘 {s.name}
                        </Text>
                        <View
                          className="rounded-full px-3 py-1"
                          style={{ backgroundColor: isTest ? "#431407" : "#1e1b4b" }}
                        >
                          <Text
                            style={{
                              color: isTest ? ORANGE : INDIGO,
                              fontSize: 10,
                              fontWeight: "700",
                            }}
                          >
                            {isTest ? "TEST" : "STUDY"} · {fmt(s.duration_minutes)}
                          </Text>
                        </View>
                      </View>

                      <Text className="mt-2 text-xs text-slate-400">
                        {s.started_at ? `🕒 ${timeLabel(s.started_at)} · ` : ""}
                        {s.mode === "countdown" ? "⏳ Countdown" : "⏱️ Stopwatch"}
                      </Text>

                      {s.notes ? (
                        <Text className="mt-3 text-sm text-slate-300">{s.notes}</Text>
                      ) : null}
                    </View>
                  );
                })
              )}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}