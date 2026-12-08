// src/app/(tabs)/calendar.tsx
import { getFloatingTabBarHeight } from "@/components/ui/FloatingTabBar";
import { getDailyProgress, type DailyProgress } from "@/services/analyticsServices";
import { getMonthSummary, type DaySummary, type MonthSummary } from "@/services/calendarServices";
import { deleteSession, getSessionsByDate, type Session } from "@/services/sessionServices";
import { fmt } from "@/utils/time";
import { useFocusEffect, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Search,
  Timer,
  Trash2,
  X,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Platform,
  Pressable,
  SectionList,
  Text,
  TextInput,
  View,
  ScrollView,
  type TextStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/* ---------- Theme (same palette as the other files; move to a shared module) ---------- */

const C = {
  bg: "#121211",
  surface: "#1A1A19",
  inset: "#0E0E0D",
  raised: "#262624",
  track: "#3A3936",
  hairline: "rgba(242, 240, 235, 0.08)",
  hairlineStrong: "rgba(242, 240, 235, 0.24)",
  text: "#F2F0EB",
  textSecondary: "#A6A39B",
  textMuted: "#726F68",
  accent: "#E5A64B",
  onAccent: "#1A1409",
  // Semantic: meaning only, toned down to sit inside the palette.
  met: "#8DB596",
  partial: "#D1A45C",
  missed: "#E08A80",
};

// Subject identity: muted, stable, keyed by name. Reuse this in every screen that shows a subject.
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

/* ---------- Helpers ---------- */

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const pad = (n: number) => String(n).padStart(2, "0");
const toKey = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const fromKey = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const shortDate = (key: string) =>
  fromKey(key).toLocaleDateString("en-US", { month: "short", day: "numeric" });

const timeRangeLabel = (s: Session) => {
  if (!s.started_at) return s.mode === "countdown" ? "Countdown" : "Stopwatch";
  const start = new Date(s.started_at);
  const end = new Date(start.getTime() + s.duration_minutes * 60 * 1000);
  const f = (d: Date) =>
    d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return `${f(start)}–${f(end)}`;
};

type DayStatus = "none" | "planned" | "met" | "partial" | "missed";

const dayStatus = (s: DaySummary | undefined, key: string, todayKey: string): DayStatus => {
  if (!s || s.study_target + s.test_target === 0) return "none";
  if (key > todayKey) return "planned";
  const met = s.study_done >= s.study_target && s.test_done >= s.test_target;
  if (met) return "met";
  if (key === todayKey) return "partial";
  return s.study_done + s.test_done > 0 ? "partial" : "missed";
};

const STATUS_COLOR: Record<DayStatus, string> = {
  none: "transparent",
  planned: C.textMuted,
  met: C.met,
  partial: C.partial,
  missed: C.missed,
};

/* Rows: a single session, or a run of 3+ back-to-back sessions on one subject. */
type Row =
  | { type: "single"; key: string; s: Session }
  | { type: "group"; key: string; name: string; sessions: Session[]; total: number };

type DaySection = {
  key: string;
  title: string;
  total: number;
  target: number;
  data: Row[];
};

const buildRows = (list: Session[]): Row[] => {
  const sorted = [...list].sort((a, b) => (b.started_at ?? "").localeCompare(a.started_at ?? ""));
  const rows: Row[] = [];
  let i = 0;
  while (i < sorted.length) {
    let j = i + 1;
    while (j < sorted.length && sorted[j].name === sorted[i].name) j++;
    const run = sorted.slice(i, j);
    if (run.length >= 3) {
      rows.push({
        type: "group",
        key: `g-${run[0].id}`,
        name: run[0].name,
        sessions: run,
        total: run.reduce((t, s) => t + s.duration_minutes, 0),
      });
    } else {
      run.forEach((s) => rows.push({ type: "single", key: `s-${s.id}`, s }));
    }
    i = j;
  }
  return rows;
};

/* ---------- Small pieces ---------- */

function StatusDot({ color, hollow }: { color: string; hollow?: boolean }) {
  return (
    <View
      style={{
        width: 6,
        height: 6,
        borderRadius: 3,
        borderWidth: hollow ? 1 : 0,
        borderColor: color,
        backgroundColor: hollow ? "transparent" : color,
      }}
    />
  );
}

function SessionRow({
  s,
  nested,
  onDelete,
}: {
  s: Session;
  nested?: boolean;
  onDelete: (s: Session) => void;
}) {
  const [open, setOpen] = useState(false);
  const isTest = s.kind === "test";
  const KindIcon = isTest ? FileText : BookOpen;
  const ModeIcon = s.mode === "countdown" ? Timer : Clock;

  return (
    <Pressable
      onPress={() => s.notes && setOpen((o) => !o)}
      accessibilityRole="button"
      accessibilityLabel={`${s.name}, ${fmt(s.duration_minutes)}`}
      style={{
        flexDirection: "row",
        alignItems: "stretch",
        gap: 12,
        minHeight: 64,
        paddingVertical: 12,
        paddingLeft: nested ? 12 : 16,
        paddingRight: 8,
      }}
    >
      <View style={{ width: 4, borderRadius: 2, backgroundColor: subjectTone(s.name) }} />

      <View style={{ flex: 1, justifyContent: "center" }}>
        <Text numberOfLines={1} style={{ color: C.text, fontSize: 15, fontWeight: "500" }}>
          {s.name}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 }}>
          <KindIcon {...ICON} color={C.textMuted} />
          <ModeIcon {...ICON} color={C.textMuted} />
          <Text numberOfLines={1} style={{ ...NUM, color: C.textSecondary, fontSize: 12, flexShrink: 1 }}>
            {isTest ? "Test" : "Study"} · {timeRangeLabel(s)}
          </Text>
        </View>
        {s.notes ? (
          <Text
            numberOfLines={open ? undefined : 1}
            style={{ color: C.textSecondary, fontSize: 13, lineHeight: 20, marginTop: 8 }}
          >
            {s.notes}
          </Text>
        ) : null}
      </View>

      <View style={{ alignItems: "flex-end", justifyContent: "space-between" }}>
        <Text style={{ ...NUM, color: C.text, fontSize: 14, fontWeight: "500", marginTop: 8 }}>
          {fmt(s.duration_minutes)}
        </Text>
      </View>

      <Pressable
        onPress={() => onDelete(s)}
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
    </Pressable>
  );
}

function GroupRow({ row, onDelete }: { row: Extract<Row, { type: "group" }>; onDelete: (s: Session) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          minHeight: 64,
          paddingVertical: 12,
          paddingLeft: 16,
          paddingRight: 16,
        }}
      >
        <View style={{ width: 4, alignSelf: "stretch", borderRadius: 2, backgroundColor: subjectTone(row.name) }} />
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ color: C.text, fontSize: 15, fontWeight: "500" }}>
            {row.name}
          </Text>
          <Text style={{ ...NUM, color: C.textSecondary, fontSize: 12, marginTop: 4 }}>
            {row.sessions.length} sessions
          </Text>
        </View>
        <Text style={{ ...NUM, color: C.text, fontSize: 14, fontWeight: "500" }}>{fmt(row.total)}</Text>
        <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
          <ChevronDown {...ICON} color={C.textMuted} />
        </View>
      </Pressable>
      {open &&
        row.sessions.map((s) => (
          <View key={s.id} style={{ borderTopWidth: 1, borderTopColor: C.hairline }}>
            <SessionRow s={s} nested onDelete={onDelete} />
          </View>
        ))}
    </View>
  );
}

function EmptyState({
  title,
  action,
  onAction,
}: {
  title: string;
  action: string;
  onAction: () => void;
}) {
  return (
    <View
      style={{
        alignItems: "center",
        marginHorizontal: 24,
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
        <Clock size={20} strokeWidth={1.5} color={C.textSecondary} />
      </View>
      <Text style={{ ...H2, marginTop: 16, textAlign: "center" }}>{title}</Text>
      <Pressable
        onPress={onAction}
        accessibilityRole="button"
        style={({ pressed }) => ({
          height: 36,
          marginTop: 16,
          paddingHorizontal: 16,
          borderRadius: 10,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: C.accent,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        <Text style={{ color: C.onAccent, fontSize: 14, fontWeight: "500" }}>{action}</Text>
      </Pressable>
    </View>
  );
}

/* ---------- Screen ---------- */

export default function CalendarScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const floatingClearance = getFloatingTabBarHeight(insets.bottom) + 12;

  const now = new Date();
  const todayKey = toKey(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterdayKey = (() => {
    const d = fromKey(todayKey);
    d.setDate(d.getDate() - 1);
    return toKey(d.getFullYear(), d.getMonth(), d.getDate());
  })();

  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth());
  const [selected, setSelected] = useState(todayKey);

  const [summary, setSummary] = useState<MonthSummary>({});
  const [progress, setProgress] = useState<DailyProgress[]>([]);
  const [byDay, setByDay] = useState<Record<string, Session[]>>({});
  const [monthLoaded, setMonthLoaded] = useState<string | null>(null);
  const [dayLoaded, setDayLoaded] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [subjectFilter, setSubjectFilter] = useState<string | null>(null);
  const [hiddenIds, setHiddenIds] = useState<number[]>([]);
  const [toastVisible, setToastVisible] = useState(false);

  const listRef = useRef<SectionList<Row, DaySection>>(null);

  const monthId = `${year}-${month}`;
  const monthReady = monthLoaded === monthId;
  const dayReady = dayLoaded === selected;
  const isCurrentMonth = year === now.getFullYear() && month === now.getMonth();

  /* ----- Load month: summary and every day's sessions ----- */
  const monthReq = useRef(0);
  const loadMonth = useCallback(async () => {
    const id = ++monthReq.current;
    try {
      const last = new Date(year, month + 1, 0).getDate();
      const monthIndex = year * 12 + month;
      const nowIndex = now.getFullYear() * 12 + now.getMonth();
      const limit = monthIndex > nowIndex ? 0 : monthIndex === nowIndex ? now.getDate() : last;

      const keys = Array.from({ length: limit }, (_, i) => toKey(year, month, i + 1));
      const [data, lists] = await Promise.all([
        getMonthSummary(db, toKey(year, month, 1), toKey(year, month, last)),
        Promise.all(keys.map((k) => getSessionsByDate(db, k))),
      ]);
      if (id !== monthReq.current) return;

      const map: Record<string, Session[]> = {};
      keys.forEach((k, i) => {
        if (lists[i].length > 0) map[k] = lists[i];
      });
      setSummary(data);
      setByDay(map);
      setMonthLoaded(`${year}-${month}`);
    } catch (error) {
      console.log("Failed to load month:", error);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, year, month]);

  /* ----- Load selected day progress (by subject) ----- */
  const dayReq = useRef(0);
  const loadDay = useCallback(async () => {
    const id = ++dayReq.current;
    try {
      const prog = await getDailyProgress(db, selected);
      if (id !== dayReq.current) return;
      setProgress(prog);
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

  /* ----- Delete with undo ----- */
  const loadMonthRef = useRef(loadMonth);
  loadMonthRef.current = loadMonth;
  const loadDayRef = useRef(loadDay);
  loadDayRef.current = loadDay;
  const pendingRef = useRef<{ id: number; timer: ReturnType<typeof setTimeout> } | null>(null);

  const commitPending = useCallback(async () => {
    const p = pendingRef.current;
    if (!p) return;
    clearTimeout(p.timer);
    pendingRef.current = null;
    setToastVisible(false);
    try {
      await deleteSession(db, p.id);
    } catch (error) {
      console.log("Failed to delete session:", error);
    }
    await Promise.all([loadMonthRef.current(), loadDayRef.current()]);
    setHiddenIds((h) => h.filter((x) => x !== p.id));
  }, [db]);

  const commitRef = useRef(commitPending);
  commitRef.current = commitPending;
  useEffect(() => () => void commitRef.current(), []);

  const handleDelete = async (s: Session) => {
    if (pendingRef.current) await commitPending();
    setHiddenIds((h) => [...h, s.id]);
    pendingRef.current = { id: s.id, timer: setTimeout(() => void commitRef.current(), 5000) };
    setToastVisible(true);
  };

  const undoDelete = () => {
    const p = pendingRef.current;
    if (!p) return;
    clearTimeout(p.timer);
    pendingRef.current = null;
    setHiddenIds((h) => h.filter((x) => x !== p.id));
    setToastVisible(false);
  };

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
    setSelected(y === now.getFullYear() && m === now.getMonth() ? todayKey : toKey(y, m, 1));
  };

  const goToday = () => {
    setYear(now.getFullYear());
    setMonth(now.getMonth());
    setSelected(todayKey);
  };

  /* ----- Filters and day sections ----- */
  const subjectNames = useMemo(() => {
    const names = new Set<string>();
    Object.values(byDay).forEach((list) => list.forEach((s) => names.add(s.name)));
    return Array.from(names).sort();
  }, [byDay]);

  const activeSubject = subjectFilter && subjectNames.includes(subjectFilter) ? subjectFilter : null;
  const q = query.trim().toLowerCase();
  const filtersOn = q.length > 0 || activeSubject !== null;

  const monthSessionCount = useMemo(
    () => Object.values(byDay).reduce((n, list) => n + list.length, 0),
    [byDay]
  );

  const sections = useMemo<DaySection[]>(() => {
    return Object.keys(byDay)
      .sort((a, b) => b.localeCompare(a))
      .map((key) => {
        const visible = byDay[key].filter(
          (s) =>
            !hiddenIds.includes(s.id) &&
            (!activeSubject || s.name === activeSubject) &&
            (!q || s.name.toLowerCase().includes(q) || (s.notes ?? "").toLowerCase().includes(q))
        );
        const sd = summary[key];
        const title =
          key === todayKey
            ? `Today — ${shortDate(key)}`
            : key === yesterdayKey
              ? `Yesterday — ${shortDate(key)}`
              : fromKey(key).toLocaleDateString("en-US", {
                  weekday: "short",
                  month: "short",
                  day: "numeric",
                });
        return {
          key,
          title,
          total: visible.reduce((t, s) => t + s.duration_minutes, 0),
          target: (sd?.study_target ?? 0) + (sd?.test_target ?? 0),
          data: buildRows(visible),
        };
      })
      .filter((sec) => sec.data.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byDay, hiddenIds, activeSubject, q, summary, todayKey]);

  const selectDay = (key: string) => {
    setSelected(key);
    const idx = sections.findIndex((s) => s.key === key);
    if (idx >= 0) {
      listRef.current?.scrollToLocation({ sectionIndex: idx, itemIndex: 0, animated: true });
    }
  };

  /* ----- Selected day: by subject ----- */
  const subjectDurations = useMemo(
    () =>
      progress
        .map((p) => ({
          subject_id: p.subject_id,
          name: p.name,
          done: p.study_done + p.test_done,
          target: p.study_target + p.test_target,
        }))
        .filter((item) => item.done > 0 || item.target > 0),
    [progress]
  );

  const navButton = (pressed: boolean) => ({
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.hairline,
    backgroundColor: pressed ? C.track : C.inset,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  });

  /* ---------- List header: title, controls, calendar, selected-day breakdown ---------- */
  const header = (
    <View>
      {/* Title */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 24,
          paddingTop: 56,
        }}
      >
        <Text style={{ color: C.text, fontSize: 28, fontWeight: "500" }}>History</Text>
        {(selected !== todayKey || !isCurrentMonth) && (
          <Pressable
            onPress={goToday}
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

      {/* Search */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          height: 44,
          marginHorizontal: 24,
          marginTop: 24,
          paddingHorizontal: 12,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: C.hairline,
          backgroundColor: C.inset,
        }}
      >
        <Search {...ICON} color={C.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search subject or notes"
          placeholderTextColor={C.textMuted}
          selectionColor={C.accent}
          returnKeyType="search"
          accessibilityLabel="Search sessions"
          style={{ flex: 1, height: 44, color: C.text, fontSize: 14, paddingVertical: 0 }}
        />
        {query.length > 0 && (
          <Pressable onPress={() => setQuery("")} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search">
            <X {...ICON} color={C.textMuted} />
          </Pressable>
        )}
      </View>

      {/* Subject filter */}
      {subjectNames.length > 1 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flexGrow: 0, marginTop: 12 }}
          contentContainerStyle={{ paddingHorizontal: 24, gap: 8 }}
        >
          {[null, ...subjectNames].map((name) => {
            const active = activeSubject === name;
            return (
              <Pressable
                key={name ?? "all"}
                onPress={() => setSubjectFilter(name)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={{
                  height: 36,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  paddingHorizontal: 12,
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: active ? C.hairlineStrong : C.hairline,
                  backgroundColor: active ? C.raised : C.inset,
                }}
              >
                {name && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: subjectTone(name) }} />}
                <Text style={{ fontSize: 14, fontWeight: "500", color: active ? C.text : C.textSecondary }}>
                  {name ?? "All subjects"}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      {/* Calendar card */}
      <View
        style={{
          marginHorizontal: 24,
          marginTop: 16,
          padding: 16,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: C.hairline,
          backgroundColor: C.surface,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 12,
          }}
        >
          <Pressable
            onPress={() => changeMonth(-1)}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            style={({ pressed }) => navButton(pressed)}
          >
            <ChevronLeft {...ICON} color={C.textSecondary} />
          </Pressable>

          <Pressable onPress={goToday} accessibilityRole="button" style={{ alignItems: "center" }}>
            <Text style={H2}>
              {MONTHS[month]} {year}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => changeMonth(1)}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel="Next month"
            style={({ pressed }) => navButton(pressed)}
          >
            <ChevronRight {...ICON} color={C.textSecondary} />
          </Pressable>
        </View>

        <View style={{ flexDirection: "row", marginBottom: 4 }}>
          {WEEKDAYS.map((d) => (
            <View key={d} style={{ width: "14.2857%", alignItems: "center", paddingVertical: 8 }}>
              <Text style={{ color: C.textMuted, fontSize: 12, fontWeight: "500" }}>{d}</Text>
            </View>
          ))}
        </View>

        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {cells.map((day, i) => {
            if (day === null) {
              return <View key={`empty-${i}`} style={{ width: "14.2857%", height: 48 }} />;
            }

            const key = toKey(year, month, day);
            const s = monthReady ? summary[key] : undefined;
            const hasActivity = (s?.study_done ?? 0) + (s?.test_done ?? 0) > 0;
            const status = dayStatus(s, key, todayKey);
            const isSelected = key === selected;
            const isToday = key === todayKey;

            const baseColor =
              status !== "none" ? STATUS_COLOR[status] : hasActivity ? C.textSecondary : "transparent";
            const dotColor = isSelected && baseColor !== "transparent" ? C.onAccent : baseColor;

            return (
              <View
                key={key}
                style={{ width: "14.2857%", height: 48, alignItems: "center", justifyContent: "center" }}
              >
                <Pressable
                  onPress={() => selectDay(key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                  style={({ pressed }) => ({
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    borderWidth: 1,
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 4,
                    backgroundColor: isSelected ? C.accent : pressed ? C.track : "transparent",
                    borderColor: isSelected ? C.accent : isToday ? C.hairlineStrong : "transparent",
                  })}
                >
                  <Text
                    style={{
                      ...NUM,
                      fontSize: 13,
                      fontWeight: "500",
                      color: isSelected ? C.onAccent : C.text,
                    }}
                  >
                    {day}
                  </Text>
                  <StatusDot color={dotColor} hollow={status === "planned"} />
                </Pressable>
              </View>
            );
          })}
        </View>
      </View>

      {/* Selected day: by subject (done / target) */}
      {dayReady && subjectDurations.length > 0 && (
        <View
          style={{
            marginHorizontal: 24,
            marginTop: 12,
            paddingHorizontal: 16,
            paddingTop: 16,
            paddingBottom: 8,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: C.hairline,
            backgroundColor: C.surface,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 8,
            }}
          >
            <Text style={{ color: C.textSecondary, fontSize: 14 }}>By subject</Text>
            <Text style={{ ...NUM, color: C.textMuted, fontSize: 12 }}>{shortDate(selected)}</Text>
          </View>
          {subjectDurations.map((item, idx) => (
            <View
              key={item.subject_id}
              style={{
                height: 44,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                borderTopWidth: idx > 0 ? 1 : 0,
                borderTopColor: C.hairline,
              }}
            >
              <View style={{ width: 4, height: 16, borderRadius: 2, backgroundColor: subjectTone(item.name) }} />
              <Text numberOfLines={1} style={{ flex: 1, color: C.text, fontSize: 14, fontWeight: "500" }}>
                {item.name}
              </Text>
              <Text style={{ ...NUM, color: C.text, fontSize: 14 }}>
                {fmt(item.done)}
                {item.target > 0 ? <Text style={{ color: C.textMuted }}> / {fmt(item.target)}</Text> : null}
              </Text>
            </View>
          ))}
        </View>
      )}

      <View style={{ height: 8 }} />
    </View>
  );

  /* ---------- Render ---------- */
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <SectionList<Row, DaySection>
        ref={listRef}
        sections={monthReady ? sections : []}
        keyExtractor={(row) => row.key}
        stickySectionHeadersEnabled={false}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onScrollToIndexFailed={() => {}}
        contentContainerStyle={{ paddingBottom: floatingClearance + 72 }}
        ListHeaderComponent={header}
        renderSectionHeader={({ section }) => (
          <View
            style={{
              flexDirection: "row",
              alignItems: "baseline",
              justifyContent: "space-between",
              marginHorizontal: 24,
              marginTop: 24,
              marginBottom: 8,
            }}
          >
            <Text style={H2}>{section.title}</Text>
            <Text style={{ ...NUM, color: C.textSecondary, fontSize: 12 }}>
              {fmt(section.total)}
              {section.target > 0 ? (
                <Text style={{ color: C.textMuted }}> / {fmt(section.target)} target</Text>
              ) : null}
            </Text>
          </View>
        )}
        renderItem={({ item, index, section }) => {
          const first = index === 0;
          const last = index === section.data.length - 1;
          return (
            <View
              style={{
                marginHorizontal: 24,
                borderLeftWidth: 1,
                borderRightWidth: 1,
                borderTopWidth: first ? 1 : 0,
                borderBottomWidth: 1,
                borderColor: C.hairline,
                borderTopLeftRadius: first ? 16 : 0,
                borderTopRightRadius: first ? 16 : 0,
                borderBottomLeftRadius: last ? 16 : 0,
                borderBottomRightRadius: last ? 16 : 0,
                overflow: "hidden",
                backgroundColor: C.surface,
              }}
            >
              {item.type === "group" ? (
                <GroupRow row={item} onDelete={handleDelete} />
              ) : (
                <SessionRow s={item.s} onDelete={handleDelete} />
              )}
            </View>
          );
        }}
        ListEmptyComponent={
          !monthReady ? (
            <View style={{ alignItems: "center", paddingVertical: 40 }}>
              <Text style={{ color: C.textMuted, fontSize: 14 }}>Loading</Text>
            </View>
          ) : filtersOn && monthSessionCount > 0 ? (
            <View style={{ marginTop: 24 }}>
              <EmptyState
                title={
                  q
                    ? `No sessions match “${query.trim()}” in ${MONTHS[month]}`
                    : `No ${activeSubject} sessions in ${MONTHS[month]}`
                }
                action="Clear filters"
                onAction={() => {
                  setQuery("");
                  setSubjectFilter(null);
                }}
              />
            </View>
          ) : (
            <View style={{ marginTop: 24 }}>
              <EmptyState
                title={`No sessions in ${MONTHS[month]}`}
                action="Start a session"
                onAction={() => router.push("/focus")}
              />
            </View>
          )
        }
      />

      {/* Undo toast */}
      {toastVisible && (
        <View
          style={{
            position: "absolute",
            left: 24,
            right: 24,
            bottom: floatingClearance + 8,
            height: 48,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingLeft: 16,
            paddingRight: 4,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: C.hairlineStrong,
            backgroundColor: C.raised,
          }}
        >
          <Text style={{ color: C.text, fontSize: 14 }}>Session deleted</Text>
          <Pressable
            onPress={undoDelete}
            accessibilityRole="button"
            style={({ pressed }) => ({
              height: 40,
              paddingHorizontal: 12,
              borderRadius: 8,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: pressed ? C.track : "transparent",
            })}
          >
            <Text style={{ color: C.accent, fontSize: 14, fontWeight: "500" }}>Undo</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}