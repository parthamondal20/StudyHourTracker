
import SafeAreaView from "@/components/SafeAreaView";
import { router, useLocalSearchParams } from "expo-router";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
export default function SubjectDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();

  // Temporary sample data. SQLite will replace this later.
  const subjectName = id?.replace(/-/g, " ") ?? "Subject";

  return (
    <SafeAreaView className="flex-1 bg-slate-950">
      <ScrollView className="flex-1 px-5">

        {/* Header */}
        <View className="mt-8 mb-8">
          <TouchableOpacity onPress={() => router.back()}>
            <Text className="text-indigo-400 text-base">
              ← Back
            </Text>
          </TouchableOpacity>

          <Text className="text-white text-3xl font-bold mt-6 capitalize">
            {subjectName}
          </Text>

          <Text className="text-slate-400 mt-2">
            Track your study and test sessions.
          </Text>
        </View>

        {/* Study Timer */}
        <View className="bg-slate-900 rounded-2xl p-5 mb-5">
          <Text className="text-emerald-400 text-lg font-bold">
            Study Time
          </Text>

          <Text className="text-white text-4xl font-bold mt-4">
            00:00:00
          </Text>

          <Text className="text-slate-400 mt-2">
            Total learning time
          </Text>

          <TouchableOpacity
            onPress={() =>
              router.push({
                pathname: "/focus",
                params: { subjectId: id, type: "study" },
              })
            }
            className="bg-emerald-500 rounded-xl py-4 items-center mt-5"
          >
            <Text className="text-white font-bold">
              Start Studying
            </Text>
          </TouchableOpacity>
        </View>

        {/* Test Timer */}
        <View className="bg-slate-900 rounded-2xl p-5 mb-5">
          <Text className="text-indigo-400 text-lg font-bold">
            Test Time
          </Text>

          <Text className="text-white text-4xl font-bold mt-4">
            00:00:00
          </Text>

          <Text className="text-slate-400 mt-2">
            Total practice and test time
          </Text>

          <TouchableOpacity
            onPress={() =>
              router.push({
                pathname: "/focus",
                params: { subjectId: id, type: "test" },
              })
            }
            className="bg-indigo-600 rounded-xl py-4 items-center mt-5"
          >
            <Text className="text-white font-bold">
              Start Test
            </Text>
          </TouchableOpacity>
        </View>

      </ScrollView>
    </SafeAreaView>
  );
}
