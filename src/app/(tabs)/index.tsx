import { useRouter } from "expo-router";
import {
  Alert,
  Pressable,
  ScrollView,
  StatusBar,
  Text,
  View,
} from "react-native";
const weeklyData = [
  { day: "M", hours: 2, height: "h-16" },
  { day: "T", hours: 4, height: "h-28" },
  { day: "W", hours: 3, height: "h-20" },
  { day: "T", hours: 5, height: "h-36" },
  { day: "F", hours: 2, height: "h-16" },
  { day: "S", hours: 4, height: "h-28" },
  { day: "S", hours: 0, height: "h-3" },
];

const subjects = [
  {
    name: "Data Structures",
    time: "8h 30m",
    progress: "w-[75%]",
    color: "bg-blue-500",
    background: "bg-blue-100",
    icon: "💻",
  },
  {
    name: "Java Development",
    time: "5h 20m",
    progress: "w-[55%]",
    color: "bg-purple-500",
    background: "bg-purple-100",
    icon: "☕",
  },
  {
    name: "Database Systems",
    time: "3h 15m",
    progress: "w-[35%]",
    color: "bg-orange-500",
    background: "bg-orange-100",
    icon: "🗄️",
  },
];

export default function HomeScreen() {
  const today = new Date();
  const router = useRouter();
  const formattedDate = today.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <View className="flex-1 bg-slate-950">
      <StatusBar barStyle="light-content" />

      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 35 }}
      >
        {/* Header */}
        <View className="px-6 pt-16 pb-6">
          <View className="flex-row items-center justify-between">
            <View>
              <Text className="text-sm text-slate-400">
                {formattedDate}
              </Text>

              <Text className="mt-2 text-3xl font-bold text-white">
                Good evening 👋
              </Text>

              <Text className="mt-1 text-slate-400">
                Ready to make today productive?
              </Text>
            </View>

            <View className="h-12 w-12 items-center justify-center rounded-full bg-slate-800">
              <Text className="text-xl">🎓</Text>
            </View>
          </View>
        </View>

        {/* Today's Summary */}
        <View className="mx-6 rounded-3xl bg-indigo-600 p-6">
          <View className="flex-row items-center justify-between">
            <Text className="text-base font-medium text-indigo-100">
              Today's Study Time
            </Text>

            <Text className="rounded-full bg-indigo-500 px-3 py-1 text-xs text-white">
              TODAY
            </Text>
          </View>

          <Text className="mt-4 text-5xl font-bold text-white">
            04h 25m
          </Text>

          <Text className="mt-2 text-sm text-indigo-100">
            Keep going! You're doing great.
          </Text>

          {/* Daily Goal */}
          <View className="mt-7">
            <View className="mb-2 flex-row justify-between">
              <Text className="text-sm text-indigo-100">
                Daily Goal
              </Text>

              <Text className="text-sm font-semibold text-white">
                4h 25m / 6h
              </Text>
            </View>

            <View className="h-3 overflow-hidden rounded-full bg-indigo-400">
              <View
                className="h-full rounded-full bg-white"
                style={{ width: "74%" }}
              />
            </View>

            <Text className="mt-2 text-xs text-indigo-100">
              1h 35m remaining to reach your goal
            </Text>
          </View>
        </View>

        {/* Start Session */}
        <View className="mx-6 mt-6">
          <Pressable
            onPress={() => router.push("/focus")}
            className="flex-row items-center justify-center rounded-2xl bg-emerald-500 py-5 active:bg-emerald-600"
          >
            <Text className="mr-3 text-xl">▶</Text>
            <Text className="text-lg font-bold text-white">
              Start Studying
            </Text>
          </Pressable>
        </View>

        {/* Weekly Activity */}
        <View className="mx-6 mt-9">
          <View className="mb-5 flex-row items-center justify-between">
            <Text className="text-xl font-bold text-white">
              Weekly Activity
            </Text>

            <Text className="text-sm text-indigo-400">
              This Week
            </Text>
          </View>

          <View className="rounded-3xl bg-slate-900 p-5">
            <View className="mb-6 flex-row items-end justify-between">
              <View>
                <Text className="text-sm text-slate-400">
                  Total Study Hours
                </Text>

                <Text className="mt-1 text-3xl font-bold text-white">
                  23h 40m
                </Text>
              </View>

              <Text className="text-sm text-emerald-400">
                ↑ 12% this week
              </Text>
            </View>

            <View className="h-40 flex-row items-end justify-between">
              {weeklyData.map((item, index) => (
                <View
                  key={index}
                  className="flex-1 items-center"
                >
                  <View
                    className={`w-6 rounded-t-lg ${item.hours > 0
                        ? "bg-indigo-500"
                        : "bg-slate-700"
                      } ${item.height}`}
                  />

                  <Text className="mt-3 text-xs text-slate-400">
                    {item.day}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </View>

        {/* Subjects */}
        <View className="mx-6 mt-9">
          <View className="mb-5 flex-row items-center justify-between">
            <Text className="text-xl font-bold text-white">
              My Subjects
            </Text>

            <Pressable
              onPress={() =>
                Alert.alert("Subjects", "Subject management is coming next.")
              }
            >
              <Text className="text-sm font-semibold text-indigo-400">
                View All →
              </Text>
            </Pressable>
          </View>

          {subjects.map((subject, index) => (
            <View
              key={index}
              className="mb-3 rounded-2xl bg-slate-900 p-4"
            >
              <View className="flex-row items-center">
                <View
                  className={`h-12 w-12 items-center justify-center rounded-xl ${subject.background}`}
                >
                  <Text className="text-xl">
                    {subject.icon}
                  </Text>
                </View>

                <View className="ml-3 flex-1">
                  <Text className="font-semibold text-white">
                    {subject.name}
                  </Text>

                  <Text className="mt-1 text-xs text-slate-400">
                    {subject.time} studied
                  </Text>
                </View>

                <Text className="text-sm font-semibold text-slate-300">
                  {index === 0 ? "75%" : index === 1 ? "55%" : "35%"}
                </Text>
              </View>

              <View className="mt-4 h-2 overflow-hidden rounded-full bg-slate-700">
                <View
                  className={`h-full rounded-full ${subject.color} ${subject.progress}`}
                />
              </View>
            </View>
          ))}
        </View>

        {/* Recent Sessions */}
        <View className="mx-6 mt-8">
          <Text className="mb-5 text-xl font-bold text-white">
            Recent Sessions
          </Text>

          <View className="rounded-2xl bg-slate-900 p-4">
            <View className="flex-row items-center">
              <View className="h-11 w-11 items-center justify-center rounded-xl bg-blue-500/20">
                <Text className="text-xl">💻</Text>
              </View>

              <View className="ml-3 flex-1">
                <Text className="font-semibold text-white">
                  Data Structures
                </Text>

                <Text className="mt-1 text-xs text-slate-400">
                  Today • 10:00 AM - 11:30 AM
                </Text>
              </View>

              <Text className="font-bold text-emerald-400">
                1h 30m
              </Text>
            </View>

            <View className="my-4 h-px bg-slate-800" />

            <View className="flex-row items-center">
              <View className="h-11 w-11 items-center justify-center rounded-xl bg-purple-500/20">
                <Text className="text-xl">☕</Text>
              </View>

              <View className="ml-3 flex-1">
                <Text className="font-semibold text-white">
                  Java Development
                </Text>

                <Text className="mt-1 text-xs text-slate-400">
                  Today • 12:00 PM - 01:15 PM
                </Text>
              </View>

              <Text className="font-bold text-emerald-400">
                1h 15m
              </Text>
            </View>
          </View>
        </View>

      </ScrollView>
    </View>
  );
}
