/**
 * Tiny IndexedDB wrapper for the offline outbox. Two stores:
 * - outbox: changes waiting to sync, in the order they were made (auto-numbered `seq`).
 * - kv: saved workouts ("snap:<session id>") and the start kit ("kit").
 */
const DB_NAME = "coltasi-offline";
const DB_VERSION = 1;
export const OUTBOX = "outbox";
export const KV = "kv";

let dbp: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  if (dbp) return dbp;
  dbp = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(OUTBOX)) db.createObjectStore(OUTBOX, { keyPath: "seq", autoIncrement: true });
      if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
    };
    req.onsuccess = () => {
      const db = req.result;
      // Another tab upgraded the database: let it, and reopen next time.
      db.onversionchange = () => { db.close(); dbp = null; };
      resolve(db);
    };
    req.onerror = () => { dbp = null; reject(req.error); };
    req.onblocked = () => { dbp = null; reject(new Error("Offline storage is blocked by another tab.")); };
  });
  return dbp;
}

/** Runs `fn` in one transaction over `stores` and resolves once it has been written to disk. */
export async function tx<T>(stores: string[], mode: IDBTransactionMode, fn: (t: IDBTransaction) => T | Promise<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(stores, mode, { durability: "strict" } as IDBTransactionOptions);
    let out: T;
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error ?? new Error("Offline save was cancelled."));
    Promise.resolve(fn(t)).then((v) => { out = v; }, (e) => { try { t.abort(); } catch {} reject(e); });
  });
}

export const req = <T>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return tx([KV], "readonly", (t) => req(t.objectStore(KV).get(key) as IDBRequest<T | undefined>));
}
export async function kvSet(key: string, value: unknown): Promise<void> {
  await tx([KV], "readwrite", (t) => { t.objectStore(KV).put(value, key); });
}
export async function kvDel(key: string): Promise<void> {
  await tx([KV], "readwrite", (t) => { t.objectStore(KV).delete(key); });
}
export async function kvKeys(): Promise<string[]> {
  return tx([KV], "readonly", (t) => req(t.objectStore(KV).getAllKeys()).then((k) => k.map(String)));
}
