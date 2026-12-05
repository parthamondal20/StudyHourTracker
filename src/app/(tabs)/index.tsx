import { useCallback, useState } from "react";
import {
  Alert,
  FlatList,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSQLiteContext } from "expo-sqlite";
import { useFocusEffect } from "expo-router";

import {
  addSubject,
  deleteSubject,
  getSubjects,
} from "@/services/subjectServices";

interface Subject {
  id: number;
  name: string;
}

export default function HomeScreen() {
  const db = useSQLiteContext();

  const [subjectName, setSubjectName] = useState("");
  const [subjects, setSubjects] = useState<Subject[]>([]);

  const loadSubjects = useCallback(async () => {
    const data = await getSubjects(db);
    setSubjects(data as Subject[]);
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      loadSubjects();
    }, [loadSubjects])
  );

  async function handleAddSubject() {
    const name = subjectName.trim();

    if (!name) {
      Alert.alert("Missing subject", "Please enter a subject name.");
      return;
    }

    const alreadyExists = subjects.some(
      (item) => item.name.toLowerCase() === name.toLowerCase()
    );

    if (alreadyExists) {
      Alert.alert("Already exists", "This subject is already added.");
      return;
    }

    await addSubject(db, name);
    setSubjectName("");
    await loadSubjects();
  }

  function handleDeleteSubject(id: number, name: string) {
    Alert.alert(
      "Delete Subject",
      `Are you sure you want to delete ${name}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            await deleteSubject(db, id);
            await loadSubjects();
          },
        },
      ]
    );
  }

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: "#020617" }}
      edges={["top"]}
    >
      <View style={{ flex: 1, paddingHorizontal: 22, paddingTop: 20 }}>

        {/* Header */}
        <Text style={{ color: "#94a3b8", fontSize: 13 }}>
          STUDY HOUR TRACKER
        </Text>

        <Text
          style={{
            color: "white",
            fontSize: 30,
            fontWeight: "bold",
            marginTop: 8,
          }}
        >
          My Subjects
        </Text>

        <Text style={{ color: "#94a3b8", marginTop: 6 }}>
          Manage the subjects you want to study.
        </Text>

        {/* Add Subject */}
        <View
          style={{
            backgroundColor: "#0f172a",
            borderWidth: 1,
            borderColor: "#1e293b",
            borderRadius: 16,
            padding: 16,
            marginTop: 28,
          }}
        >
          <Text
            style={{
              color: "white",
              fontSize: 16,
              fontWeight: "600",
              marginBottom: 12,
            }}
          >
            Add a new subject
          </Text>

          <TextInput
            placeholder="e.g. Data Structures & Algorithms"
            placeholderTextColor="#64748b"
            value={subjectName}
            onChangeText={setSubjectName}
            onSubmitEditing={handleAddSubject}
            returnKeyType="done"
            style={{
              backgroundColor: "#1e293b",
              color: "white",
              padding: 14,
              borderRadius: 10,
              fontSize: 14,
            }}
          />

          <TouchableOpacity
            onPress={handleAddSubject}
            style={{
              backgroundColor: "#06b6d4",
              padding: 14,
              borderRadius: 10,
              alignItems: "center",
              marginTop: 12,
              flexDirection: "row",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <Text style={{ fontSize: 16 }}>➕</Text>
            <Text style={{ color: "#020617", fontWeight: "bold" }}>
              Add Subject
            </Text>
          </TouchableOpacity>
        </View>

        {/* Subject List Header */}
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: 30,
            marginBottom: 14,
          }}
        >
          <Text style={{ color: "white", fontSize: 19, fontWeight: "bold" }}>
            Your Subjects
          </Text>

          <Text style={{ color: "#94a3b8", fontSize: 13 }}>
            {subjects.length} subjects
          </Text>
        </View>

        {/* Subject List */}
        <FlatList
          data={subjects}
          keyExtractor={(item) => item.id.toString()}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 130, flexGrow: 1 }}
          ListEmptyComponent={
            <View
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                paddingVertical: 45,
              }}
            >
              <Text style={{ fontSize: 48 }}>📚</Text>
              <Text
                style={{
                  color: "white",
                  fontSize: 17,
                  fontWeight: "600",
                  marginTop: 15,
                }}
              >
                No subjects yet
              </Text>
              <Text
                style={{
                  color: "#94a3b8",
                  marginTop: 6,
                  textAlign: "center",
                }}
              >
                Add your first subject to get started.
              </Text>
            </View>
          }
          renderItem={({ item, index }) => (
            <View
              style={{
                backgroundColor: "#0f172a",
                borderWidth: 1,
                borderColor: "#1e293b",
                borderRadius: 14,
                padding: 16,
                marginBottom: 12,
                flexDirection: "row",
                alignItems: "center",
              }}
            >
              <View
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 12,
                  backgroundColor: "#164e63",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ color: "#67e8f9", fontWeight: "bold" }}>
                  {index + 1}
                </Text>
              </View>

              <Text
                style={{
                  color: "white",
                  fontSize: 15,
                  fontWeight: "500",
                  flex: 1,
                  marginLeft: 14,
                }}
              >
                {item.name}
              </Text>

              <TouchableOpacity
                onPress={() => handleDeleteSubject(item.id, item.name)}
                style={{ padding: 8 }}
              >
                <Text style={{ fontSize: 20 }}>🗑️</Text>
              </TouchableOpacity>
            </View>
          )}
        />
      </View>
    </SafeAreaView>
  );
}