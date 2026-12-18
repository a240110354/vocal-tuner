// The last recording, kept in the visitor's own browser (IndexedDB) so a
// Google sign-in or a plain refresh returns them to the same recording with
// it intact — the pricing contract's return-to-recording rule. The take
// never leaves the device: this store holds only what was already in the
// page's memory, and nothing here is ever uploaded.

export type TracePoint = {
  /** Seconds since the take started. */
  t: number;
  /** Detected frequency in Hz. */
  hz: number;
  /** Continuous MIDI pitch (69 = A4). */
  mf: number;
  /** Cents away from the nearest chromatic note. */
  cents: number;
};

export type TakeSummary = {
  /** Share of detected frames within ±10 cents, as a whole number 0–100. */
  inTunePct: number;
  /** Seconds. */
  duration: number;
  /** Lowest and highest detected pitch, as MIDI note numbers. */
  lowest: number | null;
  highest: number | null;
  /** Pitch jumps larger than a semitone inside 300 ms — read as unsteady. */
  unsteady: number;
};

export type StoredTake = {
  slot: "A" | "B";
  blob: Blob;
  mime: string;
  points: TracePoint[];
  summary: TakeSummary;
  savedAt: number;
};

const DB_NAME = "vocaltuner-takes";
const STORE = "takes";
const KEY = "last";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Save (or replace) the last take. Silent on any storage failure: the page
 * keeps its in-memory copy, and the take was never on a server anyway. */
export async function saveLastTake(take: StoredTake): Promise<void> {
  try {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(take, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Storage may be unavailable (private mode, quota). The take still works
    // in memory for this page load; only the return-after-sign-in loses it.
  }
}

/** The last take this browser saw, or null. */
export async function loadLastTake(): Promise<StoredTake | null> {
  try {
    const db = await open();
    const take = await new Promise<StoredTake | null>((resolve, reject) => {
      const request = db.transaction(STORE, "readonly").objectStore(STORE).get(KEY);
      request.onsuccess = () => resolve((request.result as StoredTake | undefined) ?? null);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return take;
  } catch {
    return null;
  }
}

/** Forget the stored take — the visitor's "Clear recordings" control. The
 * in-memory copies on screen are cleared by the caller. */
export async function clearLastTake(): Promise<void> {
  try {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // nothing stored, or storage unavailable — already gone either way
  }
}
