import { SQLiteDatabase } from "expo-sqlite";

export async function addSubject(db: SQLiteDatabase, name: string) {
    const result = await db.runAsync(
        `INSERT INTO subjects(name) VALUES (?)`, name.trim()
    )
    return result.lastInsertRowId;
}

export async function getSubjects(db: SQLiteDatabase) {
    return await db.getAllAsync(
        "SELECT * FROM subjects ORDER BY created_at DESC"
    );
}

export async function deleteSubject(db: SQLiteDatabase, id: number) {
    await db.runAsync(
        "DELETE FROM subjects WHERE id = ?",
        id
    );
}