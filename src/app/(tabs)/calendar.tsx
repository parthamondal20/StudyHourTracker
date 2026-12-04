// src/app/(tabs)/calendar.tsx
import { useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
type Session = {
  id: string;
  subject: string;
  kind: "study" | "test";
  minutes: number;
  note: string;
  time: string;
  dot: string; // subject color
  score?: number;
};

// Mock data keyed by YYYY-MM-DD. Replace with SQLite queries later.
const SESSIONS: Record<string, Session[]> = {
  "2026-12-01": [
    { id: "a1", subject: "Mathematics", kind: "study", minutes: 110, note: "Integration practice", time: "09:00 AM", dot: "#6366f1" },
  ],
  "2026-12-02": [
    { id: "b1", subject: "Computer Science", kind: "study", minutes: 200, note: "Sorting algorithms", time: "10:00 AM", dot: "#10b981" },
  ],
  "2026-12-03": [
    { id: "c1", subject: "Physics", kind: "study", minutes: 65, note: "Electrostatics notes", time: "11:00 AM", dot: "#0ea5e9" },
    { id: "c2", subject: "Mathematics", kind: "test", minutes: 60, note: "Weekly quiz", time: "04:00 PM", dot: "#6366f1", score: 74 },
  ],
  "2026-12-04": [
    { id: "d1", subject: "Mathematics", kind: "study", minutes: 75, note: "Completed problem set 4 on partial derivatives", time: "09:30 AM", dot: "#6366f1" },
    { id: "d2", subject: "Computer Science", kind: "study", minutes: 95, note: "Graph traversal optimization & memoization", time: "11:15 AM", dot: "#10b981" },
    { id: "d3", subject: "Physics", kind: "test", minutes: 45, note: "Mock quiz on Gauss Law & Electrostatics", time: "02:30 PM", dot: "#0ea5e9", score: 88 },
  ],
};

const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const pad = (n: number) => String(n).padStart(2, "0");
const toKey = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;

const fmt = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
};

const totalFor = (sessions: Session[] | undefined, kind?: "study" | "test") =>
  (sessions ?? [])
    .filter((s) => !kind || s.kind === kind)
    .reduce((sum, s) => sum + s.minutes, 0);

export default function CalendarScreen() {
  const now = new Date();
  const todayKey = toKey(now.getFullYear(), now.getMonth(), now.getDate());

  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [selected, setSelected] = useState(todayKey);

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
    setYear(d.getFullYear());
    setMonth(d.getMonth());
  };

  const selectedSessions = SESSIONS[selected];
  const studyMin = totalFor(selectedSessions, "study");
  const testMin = totalFor(selectedSessions, "test");

  const [sy, sm, sd] = selected.split("-").map(Number);
  const selectedLabel = new Date(sy, sm - 1, sd).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <View className="flex-1 bg-slate-950">
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 130 }}
      >
        {/* Header */}
        <View className="px-6 pb-4 pt-16">
          <Text className="text-3xl font-bold text-white">Study Calendar</Text>
          <Text className="mt-1 text-slate-400">Plan and review your study days.</Text>
        </View>

        {/* Calendar card */}
        <View className="mx-4 rounded-3xl bg-slate-900 p-3">
          {/* Month navigation */}
          <View className="mb-3 flex-row items-center justify-between px-2 pt-1">
            <Pressable
              onPress={() => changeMonth(-1)}
              className="h-9 w-9 items-center justify-center rounded-full bg-slate-800 active:bg-slate-700"
            >
              <Text className="text-lg text-white">‹</Text>
            </Pressable>

            <Text className="text-lg font-bold text-white">
              {MONTHS[month]} {year}
            </Text>

            <Pressable
              onPress={() => changeMonth(1)}
              className="h-9 w-9 items-center justify-center rounded-full bg-slate-800 active:bg-slate-700"
            >
              <Text className="text-lg text-white">›</Text>
            </Pressable>
          </View>

          {/* Weekday row */}
          <View className="mb-1 flex-row">
            {WEEKDAYS.map((d) => (
              <View key={d} style={{ width: "14.2857%" }} className="items-center py-2">
                <Text className="text-[10px] font-semibold tracking-wider text-slate-500">
                  {d}
                </Text>
              </View>
            ))}
          </View>

          {/* Day grid */}
          <View className="flex-row flex-wrap">
            {cells.map((day, i) => {
              if (day === null) {
                return <View key={`empty-${i}`} style={{ width: "14.2857%", aspectRatio: 0.82 }} />;
              }

              const key = toKey(year, month, day);
              const sessions = SESSIONS[key];
              const total = totalFor(sessions);
              const hasStudy = (sessions ?? []).some((s) => s.kind === "study");
              const hasTest = (sessions ?? []).some((s) => s.kind === "test");
              const isToday = key === todayKey;
              const isSelected = key === selected;

              return (
                <View key={key} style={{ width: "14.2857%", aspectRatio: 0.82 }} className="p-[2px]">
                  <Pressable
                    onPress={() => setSelected(key)}
                    className={`flex-1 items-center rounded-xl border px-[2px] py-1 ${
                      isSelected
                        ? "border-indigo-500 bg-indigo-500/10"
                        : "border-slate-800 bg-slate-950/60"
                    }`}
                  >
                    <View
                      className={`h-6 w-6 items-center justify-center rounded-full ${
                        isToday ? "bg-indigo-600" : ""
                      }`}
                    >
                      <Text
                        className={`text-xs font-bold ${
                          isToday ? "text-white" : "text-slate-300"
                        }`}
                      >
                        {day}
                      </Text>
                    </View>

                    {total > 0 && (
                      <Text className="mt-1 text-[9px] font-semibold text-slate-300" numberOfLines={1}>
                        {fmt(total).replace(" ", "")}
                      </Text>
                    )}

                    <View className="mt-auto flex-row gap-[3px] pb-1">
                      {hasStudy && <View className="h-[6px] w-[6px] rounded-full bg-indigo-400" />}
                      {hasTest && <View className="h-[6px] w-[6px] rounded-full bg-orange-400" />}
                    </View>
                  </Pressable>
                </View>
              );
            })}
          </View>

          {/* Legend */}
          <View className="mt-3 flex-row items-center justify-center gap-5 pb-1">
            <View className="flex-row items-center">
              <View className="mr-2 h-2 w-2 rounded-full bg-indigo-400" />
              <Text className="text-xs text-slate-400">Study</Text>
            </View>
            <View className="flex-row items-center">
              <View className="mr-2 h-2 w-2 rounded-full bg-orange-400" />
              <Text className="text-xs text-slate-400">Test</Text>
            </View>
          </View>
        </View>

        {/* Selected day details */}
        <View className="mx-6 mt-7">
          <Text className="mb-4 text-xl font-bold text-white">{selectedLabel}</Text>

          {/* Summary cards */}
          <View className="mb-4 flex-row gap-3">
            <View className="flex-1 rounded-2xl border border-indigo-500/30 bg-indigo-500/10 p-4">
              <Text className="text-xs text-indigo-200">Study Time</Text>
              <Text className="mt-1 text-2xl font-bold text-white">{fmt(studyMin) || "0m"}</Text>
            </View>
            <View className="flex-1 rounded-2xl border border-orange-500/30 bg-orange-500/10 p-4">
              <Text className="text-xs text-orange-200">Test Time</Text>
              <Text className="mt-1 text-2xl font-bold text-white">{fmt(testMin) || "0m"}</Text>
            </View>
          </View>

          {/* Session list */}
          {selectedSessions?.length ? (
            selectedSessions.map((s) => {
              const isTest = s.kind === "test";
              return (
                <View
                  key={s.id}
                  className={`mb-3 rounded-2xl border p-4 ${
                    isTest
                      ? "border-orange-500/30 bg-orange-500/10"
                      : "border-slate-800 bg-slate-900"
                  }`}
                >
                  <View className="flex-row items-center justify-between">
                    <View className="flex-1 flex-row items-center">
                      <View
                        className="mr-3 h-3 w-3 rounded-full"
                        style={{ backgroundColor: s.dot }}
                      />
                      <Text className="flex-1 font-semibold text-white" numberOfLines={1}>
                        {s.subject}
                      </Text>
                    </View>

                    <View
                      className={`rounded-full px-3 py-1 ${
                        isTest ? "bg-orange-500/20" : "bg-indigo-500/20"
                      }`}
                    >
                      <Text
                        className={`text-[10px] font-bold ${
                          isTest ? "text-orange-300" : "text-indigo-300"
                        }`}
                      >
                        {s.kind.toUpperCase()} · {fmt(s.minutes).replace(" ", "").toUpperCase()}
                      </Text>
                    </View>
                  </View>

                  {isTest && s.score !== undefined && (
                    <View className="mt-3 self-start rounded-lg bg-emerald-500/15 px-3 py-1">
                      <Text className="text-xs font-semibold text-emerald-400">
                        Score: {s.score}%
                      </Text>
                    </View>
                  )}

                  <Text className="mt-3 text-sm text-slate-300">{s.note}</Text>
                  <Text className="mt-2 text-xs text-slate-500">{s.time}</Text>
                </View>
              );
            })
          ) : (
            <View className="items-center rounded-2xl border border-dashed border-slate-800 py-10">
              <Text className="text-3xl">📅</Text>
              <Text className="mt-2 text-slate-400">No sessions on this day.</Text>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}