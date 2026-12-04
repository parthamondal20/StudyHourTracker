
import { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
} from "react-native";
import { router } from "expo-router";
import SafeAreaView from "@/components/SafeAreaView";
export default function SubjectScreen() {
  const [subject, setSubject] = useState("");
  const [subjects, setSubjects] = useState<string[]>([
    "Data Structures & Algorithms",
    "Java Development",
    "React Native",
  ]);

  const addSubject = () => {
    const name = subject.trim();

    if (!name) return;

    // Avoid duplicate subjects
    if (subjects.some((s) => s.toLowerCase() === name.toLowerCase())) {
      return;
    }

    setSubjects((prev) => [...prev, name]);
    setSubject("");
  };

  return (
    <SafeAreaView className="flex-1 bg-slate-950 px-5">

      {/* Header */}
      <Text className="text-white text-3xl font-bold mt-8 mb-6">
        My Subjects
      </Text>

      {/* Add Subject */}
      <View className="flex-row gap-2 mb-6">
        <TextInput
          value={subject}
          onChangeText={setSubject}
          placeholder="Enter subject name"
          placeholderTextColor="#94a3b8"
          className="flex-1 bg-slate-900 text-white rounded-xl px-4"
        />

        <TouchableOpacity
          onPress={addSubject}
          className="bg-indigo-600 rounded-xl px-5 justify-center"
        >
          <Text className="text-white font-bold">
            Add
          </Text>
        </TouchableOpacity>
      </View>

      {/* Subject List */}
      <FlatList
        data={subjects}
        keyExtractor={(item) => item}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() =>
              router.push({
                pathname: "/subject/[id]",
                params: { id: item },
              })
            }
            className="bg-slate-900 rounded-xl p-5 mb-3"
          >
            <Text className="text-white text-lg font-semibold">
              {item}
            </Text>

            <Text className="text-slate-400 text-sm mt-2">
              Study and Test progress
            </Text>

            <Text className="text-indigo-400 text-sm mt-3">
              View Subject →
            </Text>
          </TouchableOpacity>
        )}
      />

    </SafeAreaView>
  );
}
