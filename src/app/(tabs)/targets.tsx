// src/app/(tabs)/targets.tsx
import { Text, View } from "react-native";

export default function TargetsScreen() {
  return (
    <View className="flex-1 bg-slate-950 px-6 pt-16">
      <Text className="text-3xl font-bold text-white">Daily Targets</Text>
      <Text className="mt-2 text-slate-400">Set and track your study goals.</Text>
    </View>
  );
}