import { fmt } from "@/utils/time";
import { Pressable, Text, TextInput, View } from "react-native";

type Props = {
  label: string;
  emoji: string;
  value: string;
  onChange: (v: string) => void;
  presets: number[];
  max?: number;
};

export default function MinutesField({ label, emoji, value, onChange, presets, max = 1440 }: Props) {
  const minutes = value === "" ? 0 : parseInt(value, 10);
  const adjust = (delta: number) =>
    onChange(String(Math.min(Math.max((Number.isFinite(minutes) ? minutes : 0) + delta, 0), max)));

  return (
    <View className="mt-6">
      <View className="flex-row items-center justify-between">
        <Text className="text-xs font-bold tracking-widest text-slate-400">
          {emoji} {label}
        </Text>
        <Text className="text-sm font-semibold text-indigo-300">
          {minutes > 0 ? fmt(minutes) : "None"}
        </Text>
      </View>

      <View className="mt-3 flex-row items-center">
        <Pressable
          onPress={() => adjust(-15)}
          className="h-14 w-14 items-center justify-center rounded-xl bg-slate-800 active:bg-slate-700"
        >
          <Text className="text-2xl font-bold text-white">−</Text>
        </Pressable>

        <View className="mx-3 flex-1 rounded-xl border border-slate-700 bg-slate-950">
          <TextInput
            value={value}
            onChangeText={(t) => onChange(t.replace(/[^0-9]/g, "").slice(0, 4))}
            keyboardType="number-pad"
            maxLength={4}
            selectTextOnFocus
            placeholder="0"
            placeholderTextColor="#475569"
            style={{
              height: 56,
              fontSize: 26,
              lineHeight: 32,
              fontWeight: "700",
              color: "white",
              textAlign: "center",
              textAlignVertical: "center",
              paddingVertical: 0,
              paddingHorizontal: 8,
              includeFontPadding: false,
            }}
          />
        </View>

        <Pressable
          onPress={() => adjust(15)}
          className="h-14 w-14 items-center justify-center rounded-xl bg-slate-800 active:bg-slate-700"
        >
          <Text className="text-2xl font-bold text-white">+</Text>
        </Pressable>
      </View>

      <View className="mt-3 flex-row flex-wrap gap-2">
        {presets.map((p) => {
          const active = minutes === p;
          return (
            <Pressable
              key={p}
              onPress={() => onChange(String(p))}
              className="items-center rounded-full border px-4 py-2"
              style={{
                borderColor: active ? "#6366f1" : "#334155",
                backgroundColor: active ? "#4f46e5" : "#020617",
              }}
            >
              <Text
                className="text-sm font-semibold"
                style={{ color: active ? "#ffffff" : "#cbd5e1" }}
              >
                {p === 0 ? "None" : fmt(p)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}