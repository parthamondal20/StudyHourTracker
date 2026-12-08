// src/components/ui/MinutesField.tsx
import { fmt } from "@/utils/time";
import { Minus, Plus } from "lucide-react-native";
import { useState } from "react";
import { Platform, Pressable, Text, TextInput, View, type TextStyle } from "react-native";

/* Same palette as the other files; move to a shared theme module. */
const C = {
  inset: "#0E0E0D",
  track: "#3A3936",
  hairline: "rgba(242, 240, 235, 0.08)",
  text: "#F2F0EB",
  textSecondary: "#A6A39B",
  textMuted: "#726F68",
  accent: "#E5A64B",
  onAccent: "#1A1409",
};

const MONO = Platform.select({ ios: "Menlo", default: "monospace" });
const ICON = { size: 16, strokeWidth: 1.5 } as const;
const NUM: TextStyle = { fontFamily: MONO, fontVariant: ["tabular-nums"] };

type Props = {
  label: string;
  value: string;
  onChange: (v: string) => void;
  presets: number[];
  max?: number;
};

export default function MinutesField({ label, value, onChange, presets, max = 1440 }: Props) {
  const [focused, setFocused] = useState(false);
  const minutes = value === "" ? 0 : parseInt(value, 10);
  const adjust = (delta: number) =>
    onChange(String(Math.min(Math.max((Number.isFinite(minutes) ? minutes : 0) + delta, 0), max)));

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

  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text style={{ color: C.textSecondary, fontSize: 12, fontWeight: "500" }}>{label}</Text>
        <Text style={{ ...NUM, color: C.text, fontSize: 14 }}>
          {minutes > 0 ? fmt(minutes) : "None"}
        </Text>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12 }}>
        <Pressable
          onPress={() => adjust(-15)}
          accessibilityRole="button"
          accessibilityLabel={`Decrease ${label.toLowerCase()} by 15 minutes`}
          style={({ pressed }) => stepper(pressed)}
        >
          <Minus {...ICON} color={C.textSecondary} />
        </Pressable>

        <TextInput
          value={value}
          onChangeText={(t) => onChange(t.replace(/[^0-9]/g, "").slice(0, 4))}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          keyboardType="number-pad"
          maxLength={4}
          selectTextOnFocus
          selectionColor={C.accent}
          placeholder="0"
          placeholderTextColor={C.textMuted}
          accessibilityLabel={`${label} in minutes`}
          style={{
            ...NUM,
            flex: 1,
            height: 48,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: focused ? C.accent : C.hairline,
            backgroundColor: C.inset,
            color: C.text,
            fontSize: 24,
            fontWeight: "500",
            textAlign: "center",
            textAlignVertical: "center",
            paddingVertical: 0,
            paddingHorizontal: 8,
            includeFontPadding: false,
          }}
        />

        <Pressable
          onPress={() => adjust(15)}
          accessibilityRole="button"
          accessibilityLabel={`Increase ${label.toLowerCase()} by 15 minutes`}
          style={({ pressed }) => stepper(pressed)}
        >
          <Plus {...ICON} color={C.textSecondary} />
        </Pressable>
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
        {presets.map((p) => {
          const active = minutes === p;
          return (
            <Pressable
              key={p}
              onPress={() => onChange(String(p))}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={({ pressed }) => ({
                height: 36,
                paddingHorizontal: 12,
                borderRadius: 10,
                borderWidth: 1,
                alignItems: "center",
                justifyContent: "center",
                borderColor: active ? C.accent : C.hairline,
                backgroundColor: active ? C.accent : pressed ? C.track : C.inset,
              })}
            >
              <Text
                style={{
                  ...NUM,
                  fontSize: 13,
                  fontWeight: "500",
                  color: active ? C.onAccent : C.text,
                }}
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