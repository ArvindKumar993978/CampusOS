import { openDB } from "idb";

export interface OfflineAttendanceEntry {
  offlineClientId: string;
  attendanceSessionId: string;
  studentId: string;
  status: "PRESENT" | "ABSENT" | "LATE";
  queuedAt: string;
}

const DB_NAME = "campusos-offline";
const STORE_NAME = "attendance_queue";

async function getDb() {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "offlineClientId" });
      }
    },
  });
}

export async function enqueueOfflineAttendance(entry: OfflineAttendanceEntry): Promise<void> {
  const db = await getDb();
  await db.put(STORE_NAME, entry);
}

export async function listOfflineAttendance(): Promise<OfflineAttendanceEntry[]> {
  const db = await getDb();
  return db.getAll(STORE_NAME);
}

export async function clearOfflineAttendance(ids: string[]): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(STORE_NAME, "readwrite");
  for (const id of ids) {
    await tx.store.delete(id);
  }
  await tx.done;
}
