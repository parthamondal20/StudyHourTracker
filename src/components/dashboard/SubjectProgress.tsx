import type { DailyProgress } from "@/services/analyticsServices";
import { fmt } from "@/utils/time";
import { Text, View } from "react-native";

const RED = "#f87171";
const GREEN = "#34d399";

function Line({
  emoji,
  label,
  target,
  done,
  past,
}: {
  emoji: string;
  label: string;
  target: number;
  done: number;
  past: boolean;
}) {
  if (target === 0 && done === 0) return null;

  const diff = done - target;
  const good = target > 0 ? diff >= 0 : done > 0;
  const color = good ? GREEN : RED;
  const pct = target > 0 ? Math.min(done / target, 1) * 100 : 100;

  let note: string;
  if (target === 0) note = `+${fmt(done)} extra (no target)`;
  else if (diff > 0) note = `+${fmt(diff)} over`;
  else if (diff === 0) note = "Target met";
  else note = past ? `${fmt(-diff)} short` : `${fmt(-diff)} left`;

  return (
    <View className="mt-3">
      <View className="flex-row items-center justify-between">
        <Text className="text-sm text-slate-300">
          {emoji} {label}
        </Text>
        <Text style={{ color, fontWeight: "700", fontSize: 13 }}>{note}</Text>
      </View>
      <View className="mt-2 h-2 overflow-hidden rounded-full bg-slate-700">
        <View
          className="h-full rounded-full"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </View>
      <Text className="mt-1 text-xs text-slate-400">
        {fmt(done)} done · target {target > 0 ? fmt(target) : "none"}
      </Text>
    </View>
  );
}

export default function SubjectProgress({
  row,
  past = false,
}: {
  row: DailyProgress;
  past?: boolean;
}) {
  return (
    <View className="mb-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <Text className="font-semibold text-white" numberOfLines={1}>
        📘 {row.name}
      </Text>
      <Line emoji="📖" label="Study" target={row.study_target} done={row.study_done} past={past} />
      <Line emoji="📝" label="Test" target={row.test_target} done={row.test_done} past={past} />
    </View>
  );
}