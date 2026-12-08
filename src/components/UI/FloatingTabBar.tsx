// src/components/ui/FloatingTabBar.tsx
import { Tabs } from "expo-router";
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  Target,
  Timer,
  type LucideIcon,
} from "lucide-react-native";
import React from "react";
import { LayoutAnimation, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type TabBarProps = Parameters<
  NonNullable<React.ComponentProps<typeof Tabs>["tabBar"]>
>[0];

/* Same palette as the other screens; move to a shared theme module. */
const C = {
  surface: "#1A1A19",
  inset: "#0E0E0D",
  raised: "#262624",
  hairline: "rgba(242, 240, 235, 0.08)",
  hairlineStrong: "rgba(242, 240, 235, 0.16)",
  text: "#F2F0EB",
  textMuted: "#726F68",
};

const TAB_CONFIG: Record<string, { label: string; Icon: LucideIcon }> = {
  index: { label: "Subjects", Icon: BookOpen },
  targets: { label: "Goals", Icon: Target },
  focus: { label: "Timer", Icon: Timer },
  calendar: { label: "History", Icon: CalendarDays },
  statistics: { label: "Stats", Icon: BarChart3 },
};

// Bar: 8 padding + 44 item + 8 padding + 1 hairline top and bottom.
const BAR_PADDING = 8;
const ITEM_HEIGHT = 44;
const BAR_HEIGHT = BAR_PADDING * 2 + ITEM_HEIGHT + 2;
const BAR_RADIUS = 20;
const ITEM_RADIUS = BAR_RADIUS - BAR_PADDING - 1; // nested: 11, rounded to 12 below for controls

export function getFloatingTabBarHeight(bottomInset: number): number {
  const bottomOffset = Math.max(bottomInset, 12) + 4;
  return bottomOffset + BAR_HEIGHT;
}

export default function FloatingTabBar({
  state,
  emitter,
  navigateToTab,
}: TabBarProps) {
  const insets = useSafeAreaInsets();
  const bottomOffset = Math.max(insets.bottom, 12) + 4;

  return (
    <View
      pointerEvents="box-none"
      style={{ position: "absolute", left: 16, right: 16, bottom: bottomOffset }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          padding: BAR_PADDING,
          borderRadius: BAR_RADIUS,
          borderWidth: 1,
          borderColor: C.hairline,
          backgroundColor: C.surface,
        }}
      >
        {state.routes.map((route, index) => {
          const config = TAB_CONFIG[route.name];
          if (!config) return null;

          const { Icon, label } = config;
          const isFocused = state.index === index;

          const onPress = () => {
            const event = emitter.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              LayoutAnimation.configureNext(
                LayoutAnimation.create(200, "easeInEaseOut", "opacity")
              );
              navigateToTab(route.key);
            }
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="button"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={label}
              style={({ pressed }) => ({
                height: ITEM_HEIGHT,
                width: isFocused ? undefined : 48,
                paddingHorizontal: isFocused ? 16 : 0,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: isFocused ? C.hairlineStrong : "transparent",
                backgroundColor: isFocused
                  ? C.raised
                  : pressed
                    ? C.inset
                    : "transparent",
              })}
            >
              <Icon
                size={18}
                strokeWidth={1.5}
                color={isFocused ? C.text : C.textMuted}
              />
              {isFocused && (
                <Text style={{ color: C.text, fontSize: 13, fontWeight: "500" }}>
                  {label}
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}