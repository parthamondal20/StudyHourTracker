// src/components/ui/FloatingTabBar.tsx
import { Tabs } from "expo-router";
import React from "react";
import { LayoutAnimation, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
type TabBarProps = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>
>[0];

const TAB_CONFIG: Record<string, { label: string; emoji: string }> = {
  index: { label: "Home", emoji: "📚" },
  targets: { label: "Targets", emoji: "🎯" },
  focus: { label: "Focus", emoji: "⏱️" },
  calendar: { label: "Calendar", emoji: "📅" },
};

export default function FloatingTabBar({ state, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 20,
        right: 20,
        bottom: Math.max(insets.bottom, 12) + 4,
      }}
    >
      <View
        className="flex-row items-center justify-between rounded-full border border-slate-800 bg-slate-900 p-2"
        style={{
          shadowColor: "#000",
          shadowOpacity: 0.4,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 8 },
          elevation: 12,
        }}
      >
        {state.routes.map((route, index) => {
          const config = TAB_CONFIG[route.name];
          if (!config) return null;

          const isFocused = state.index === index;

          const onPress = () => {
            const event = emitter.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              LayoutAnimation.configureNext(
                LayoutAnimation.create(220, "easeInEaseOut", "opacity")
              );
              navigateToTab(route.key); // if nothing happens, try route.name
            }
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="button"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={config.label}
              className={`h-12 flex-row items-center justify-center rounded-full ${
                isFocused ? "bg-indigo-600 px-5" : "w-12"
              }`}
            >
              <Text className={isFocused ? "text-xl" : "text-xl opacity-60"}>
                {config.emoji}
              </Text>
              {isFocused && (
                <Text className="ml-2 text-sm font-semibold text-white">
                  {config.label}
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}