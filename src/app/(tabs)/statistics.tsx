// src/app/(tabs)/statistics.tsx
import { getFloatingTabBarHeight } from "@/components/ui/FloatingTabBar";
import {
  getStatistics,
  type StatisticsData,
  type Timeframe,
} from "@/services/statisticsServices";
import { fmt } from "@/utils/time";
import { useFocusEffect, useRouter } from "expo-router";
import { useSQLiteContext } from "expo-sqlite";
import { useCallback, useRef, useState, type ReactNode } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
  type TextStyle,
  type ViewStyle,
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
  hairlineStrong: "rgba(242, 240, 235, 0.16)",
  text: "#F2F0EB",
  textSecondary: "#A6A39B",
  textMuted: "#726F68",
  accent: "#E5A64B",
  onAccent: "#1A1409",
};

const MONO = Platform.select({ ios: "Menlo", default: "monospace" });
const NUM: TextStyle = { fontFamily: MONO, fontVariant: ["tabular-nums"] };
const H2: TextStyle = { color: C.text, fontSize: 16, fontWeight: "500" };

const TIMEFRAME_OPTIONS: { key: Timeframe; label: string }[] = [
  { key: "week", label: "Week" },
  { key: "month", label: "Month" },
  { key: "all", label: "All time" },
];

const PLOT_HEIGHT = 128;
const WIDE_BREAKPOINT = 768;
const GHOST_HEIGHTS = [40, 72, 56, 96, 64, 88, 48];

const fmtHours = (h: number) => (Number.isInteger(h) ? `${h}h` : `${h.toFixed(1)}h`);

/* ---------- Small pieces ---------- */

function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return (
    <View
      style={{
        padding: 20,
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

function Stat({
  label,
  value,
  note,
  style,
}: {
  label: string;
  value: string;
  note?: string | null;
  style?: ViewStyle;
}) {
  // Fixed min height so the card does not jump between loading and loaded.
  return (
    <Card style={{ minHeight: 104, ...style }}>
      <Text style={{ color: C.textSecondary, fontSize: 12 }}>{label}</Text>
      <Text style={{ ...NUM, color: C.text, fontSize: 24, fontWeight: "500", marginTop: 8 }}>
        {value}
      </Text>
      {note ? (
        <Text numberOfLines={1} style={{ color: C.textMuted, fontSize: 12, marginTop: 4 }}>
          {note}
        </Text>
      ) : null}
    </Card>
  );
}

/* ---------- Screen ---------- */

export default function StatisticsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE_BREAKPOINT;
  const bottomPadding = getFloatingTabBarHeight(insets.bottom) + 24;

  const [timeframe, setTimeframe] = useState<Timeframe>("week");
  const [stats, setStats] = useState<StatisticsData | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const reqId = useRef(0);

  const loadStats = useCallback(async () => {
    const id = ++reqId.current;
    try {
      const data = await getStatistics(db, timeframe);
      if (id !== reqId.current) return;
      setStats(data);
      setLoadedKey(timeframe);
      setSelectedIdx(null);
    } catch (error) {
      console.log("Failed to load statistics:", error);
    }
  }, [db, timeframe]);

  useFocusEffect(
    useCallback(() => {
      loadStats();
    }, [loadStats])
  );

  const ready = loadedKey === timeframe && stats !== null;
  const isEmpty = ready && stats.totalMinutes === 0;

  const bars = ready ? stats.bars : [];
  const maxBarMinutes = Math.max(60, ...bars.map((b) => b.totalMinutes));

  // Axis starts at zero and ends at a whole hour, so the ticks stay honest.
  const yMaxHours = Math.ceil(maxBarMinutes / 60);
  const yMaxMinutes = yMaxHours * 60;
  const yTicks = [yMaxHours, yMaxHours / 2, 0];

  const activeIdx = selectedIdx ?? bars.length - 1;
  const activeBar = bars[activeIdx];

  const barWidth = bars.length <= 7 ? 16 : bars.length <= 14 ? 10 : 6;
  const labelStep = Math.ceil(Math.max(bars.length, 1) / 7);

  const studyRatio =
    ready && stats.totalMinutes > 0 ? Math.round((stats.studyMinutes / stats.totalMinutes) * 100) : 0;
  const testRatio = ready && stats.totalMinutes > 0 ? 100 - studyRatio : 0;

  const contentWidth: ViewStyle = {
    width: "100%",
    maxWidth: 1100,
    alignSelf: "center",
    paddingHorizontal: 24,
  };
  const grid: ViewStyle = { flexDirection: "row", flexWrap: "wrap", gap: 16 };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        stickyHeaderIndices={[0]}
        contentContainerStyle={{ paddingBottom: bottomPadding }}
      >
        {/* Top bar: title and timeframe control, sticky */}
        <View style={{ backgroundColor: C.bg, paddingTop: 56, paddingBottom: 16 }}>
          <View
            style={{
              ...contentWidth,
              flexDirection: wide ? "row" : "column",
              alignItems: wide ? "center" : "stretch",
              justifyContent: "space-between",
              gap: 16,
            }}
          >
            <Text style={{ color: C.text, fontSize: 28, fontWeight: "500" }}>Statistics</Text>

            <View
              style={{
                flexDirection: "row",
                padding: 4,
                gap: 4,
                width: wide ? 280 : undefined,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: C.hairline,
                backgroundColor: C.inset,
              }}
            >
              {TIMEFRAME_OPTIONS.map((opt) => {
                const active = timeframe === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => setTimeframe(opt.key)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={{
                      flex: 1,
                      height: 36,
                      borderRadius: 8,
                      borderWidth: 1,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: active ? C.raised : "transparent",
                      borderColor: active ? C.hairlineStrong : "transparent",
                    }}
                  >
                    <Text
                      style={{ fontSize: 14, fontWeight: "500", color: active ? C.text : C.textMuted }}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        <View style={{ ...contentWidth, gap: 16 }}>
          {/* Row 1: KPI summary (4 across on wide, 2x2 on phones) */}
          <View style={grid}>
            <Stat
              label="Total time"
              value={ready ? fmt(stats.totalMinutes) : "—"}
              style={{ flexGrow: 1, flexBasis: wide ? "22%" : "45%" }}
            />
            <Stat
              label="Daily average"
              value={ready ? fmt(stats.dailyAverageMinutes) : "—"}
              style={{ flexGrow: 1, flexBasis: wide ? "22%" : "45%" }}
            />
            <Stat
              label="Current streak"
              value={
                ready
                  ? `${stats.currentStreakDays} ${stats.currentStreakDays === 1 ? "day" : "days"}`
                  : "—"
              }
              style={{ flexGrow: 1, flexBasis: wide ? "22%" : "45%" }}
            />
            <Stat
              label="Longest session"
              value={ready && stats.longestSessionMinutes > 0 ? fmt(stats.longestSessionMinutes) : "—"}
              note={ready ? stats.longestSessionSubject : null}
              style={{ flexGrow: 1, flexBasis: wide ? "22%" : "45%" }}
            />
          </View>

          {/* Row 2: primary trend chart */}
          <Card>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                height: 24,
                marginBottom: 16,
              }}
            >
              <Text style={H2}>Time studied</Text>
              {ready && activeBar && !isEmpty ? (
                <Text style={{ ...NUM, color: C.textSecondary, fontSize: 12 }}>
                  {activeBar.label} · {fmt(activeBar.totalMinutes)}
                </Text>
              ) : null}
            </View>

            <View style={{ flexDirection: "row" }}>
              {/* Y axis */}
              <View
                style={{
                  width: 32,
                  height: PLOT_HEIGHT,
                  justifyContent: "space-between",
                  alignItems: "flex-end",
                  paddingRight: 8,
                }}
              >
                {yTicks.map((hr, idx) => (
                  <Text key={`${hr}-${idx}`} style={{ ...NUM, color: C.textMuted, fontSize: 11 }}>
                    {fmtHours(hr)}
                  </Text>
                ))}
              </View>

              {/* Gridlines and bars */}
              <View style={{ flex: 1, height: PLOT_HEIGHT }}>
                {[0, 1, 2].map((i) => (
                  <View
                    key={i}
                    style={{
                      position: "absolute",
                      left: 0,
                      right: 0,
                      top: (i * (PLOT_HEIGHT - 1)) / 2,
                      height: 1,
                      backgroundColor: C.hairline,
                    }}
                  />
                ))}

                <View style={{ flex: 1, flexDirection: "row", alignItems: "flex-end" }}>
                  {!ready || isEmpty
                    ? GHOST_HEIGHTS.map((h, i) => (
                        <View key={i} style={{ flex: 1, alignItems: "center", justifyContent: "flex-end" }}>
                          <View
                            style={{
                              width: 16,
                              height: h,
                              borderTopLeftRadius: 2,
                              borderTopRightRadius: 2,
                              backgroundColor: C.track,
                              opacity: 0.35,
                            }}
                          />
                        </View>
                      ))
                    : bars.map((bar, idx) => {
                        const heightPx =
                          bar.totalMinutes > 0
                            ? Math.max(Math.round((bar.totalMinutes / yMaxMinutes) * PLOT_HEIGHT), 8)
                            : 4;
                        return (
                          <Pressable
                            key={bar.date}
                            onPress={() => setSelectedIdx(idx)}
                            accessibilityRole="button"
                            accessibilityLabel={`${bar.label}, ${fmt(bar.totalMinutes)}`}
                            accessibilityState={{ selected: idx === activeIdx }}
                            style={{ flex: 1, height: PLOT_HEIGHT, alignItems: "center", justifyContent: "flex-end" }}
                          >
                            <View
                              style={{
                                width: barWidth,
                                height: heightPx,
                                borderTopLeftRadius: 2,
                                borderTopRightRadius: 2,
                                backgroundColor: idx === activeIdx ? C.accent : C.track,
                              }}
                            />
                          </Pressable>
                        );
                      })}
                </View>

                {/* Empty state over the ghost chart */}
                {isEmpty && (
                  <View
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      right: 0,
                      bottom: 0,
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 12,
                      paddingHorizontal: 16,
                      backgroundColor: "rgba(26, 26, 25, 0.8)",
                    }}
                  >
                    <Text style={{ color: C.textSecondary, fontSize: 14, textAlign: "center" }}>
                      Start your first focus session to unlock trends
                    </Text>
                    <Pressable
                      onPress={() => router.push("/focus")}
                      accessibilityRole="button"
                      style={({ pressed }) => ({
                        height: 36,
                        paddingHorizontal: 16,
                        borderRadius: 10,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: C.accent,
                        opacity: pressed ? 0.85 : 1,
                      })}
                    >
                      <Text style={{ color: C.onAccent, fontSize: 14, fontWeight: "500" }}>
                        Start a session
                      </Text>
                    </Pressable>
                  </View>
                )}
              </View>
            </View>

            {/* X labels, thinned when there are many bars */}
            <View style={{ flexDirection: "row", marginLeft: 32, marginTop: 8, height: 16 }}>
              {bars.map((bar, idx) => (
                <View key={bar.date} style={{ flex: 1, alignItems: "center" }}>
                  {bars.length <= 7 || idx % labelStep === 0 ? (
                    <Text numberOfLines={1} style={{ ...NUM, color: C.textMuted, fontSize: 11 }}>
                      {bar.label}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          </Card>

          {/* Row 3: subject distribution (ranked bars) */}
          <Card style={{ paddingBottom: 12 }}>
            <Text style={{ ...H2, marginBottom: 8 }}>By subject</Text>

            {!ready ? (
              <View style={{ height: 96, justifyContent: "center" }}>
                <Text style={{ color: C.textMuted, fontSize: 14 }}>Loading</Text>
              </View>
            ) : stats.subjectDistribution.length === 0 ? (
              <Text style={{ color: C.textSecondary, fontSize: 14, paddingVertical: 16 }}>
                No study sessions in this period yet
              </Text>
            ) : (
              stats.subjectDistribution.map((row, idx) => (
                <View
                  key={row.subject_id}
                  style={{
                    paddingVertical: 12,
                    borderTopWidth: idx > 0 ? 1 : 0,
                    borderTopColor: C.hairline,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text
                      numberOfLines={1}
                      style={{ flex: 1, color: C.text, fontSize: 14, fontWeight: "500" }}
                    >
                      {row.name}
                    </Text>
                    <Text style={{ ...NUM, color: C.text, fontSize: 14 }}>{fmt(row.totalMinutes)}</Text>
                    <Text style={{ ...NUM, color: C.textMuted, fontSize: 12, width: 40, textAlign: "right" }}>
                      {row.percentage}%
                    </Text>
                  </View>
                  <View
                    style={{
                      height: 4,
                      borderRadius: 2,
                      marginTop: 8,
                      overflow: "hidden",
                      backgroundColor: C.inset,
                    }}
                  >
                    <View
                      style={{
                        height: 4,
                        borderRadius: 2,
                        width: `${row.percentage}%`,
                        backgroundColor: idx === 0 ? C.accent : C.track,
                      }}
                    />
                  </View>
                </View>
              ))
            )}
          </Card>

          {/* Row 4: patterns */}
          <View style={grid}>
            <Stat
              label="Most productive day"
              value={ready ? stats.mostProductiveDay : "—"}
              note={
                ready && stats.mostProductiveDayMinutes > 0
                  ? `${fmt(stats.mostProductiveDayMinutes)} logged`
                  : null
              }
              style={{ flexGrow: 1, flexBasis: wide ? "45%" : "100%" }}
            />

            <Card style={{ minHeight: 104, flexGrow: 1, flexBasis: wide ? "45%" : "100%" }}>
              <Text style={{ color: C.textSecondary, fontSize: 12 }}>Study vs test</Text>
              <View
                style={{
                  flexDirection: "row",
                  height: 8,
                  borderRadius: 4,
                  marginTop: 16,
                  overflow: "hidden",
                  backgroundColor: C.inset,
                }}
              >
                {ready && stats.totalMinutes > 0 && (
                  <>
                    <View style={{ flex: studyRatio, backgroundColor: C.accent }} />
                    <View style={{ flex: testRatio, backgroundColor: C.track }} />
                  </>
                )}
              </View>
              <View style={{ flexDirection: "row", gap: 16, marginTop: 12 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.accent }} />
                  <Text style={{ ...NUM, color: C.text, fontSize: 12 }}>Study {studyRatio}%</Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.track }} />
                  <Text style={{ ...NUM, color: C.textSecondary, fontSize: 12 }}>Test {testRatio}%</Text>
                </View>
              </View>
            </Card>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}