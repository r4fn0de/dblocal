import type { PGlite } from "@electric-sql/pglite";
import { indexedDbNameFor } from "./registry";

type PGliteModule = typeof import("@electric-sql/pglite");

let modulePromise: Promise<PGliteModule> | null = null;
function loadModule(): Promise<PGliteModule> {
  if (!modulePromise) modulePromise = import("@electric-sql/pglite");
  return modulePromise;
}

const instances = new Map<string, Promise<PGlite>>();

async function openInstance(id: string): Promise<PGlite> {
  const { PGlite } = await loadModule();
  const db = new PGlite(`idb://${indexedDbNameFor(id)}`);
  await db.waitReady;
  return db;
}

export function getDb(id: string): Promise<PGlite> {
  let existing = instances.get(id);
  if (!existing) {
    existing = openInstance(id).catch((err) => {
      instances.delete(id);
      throw err;
    });
    instances.set(id, existing);
  }
  return existing;
}

export async function closeDb(id: string): Promise<void> {
  const existing = instances.get(id);
  if (!existing) return;
  instances.delete(id);
  const db = await existing.catch(() => null);
  if (db) {
    await db.close().catch(() => undefined);
  }
}

function deleteIndexedDb(name: string): Promise<void> {
  if (typeof indexedDB === "undefined") return Promise.resolve();
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(`/pglite/${name}`);
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
}

export async function deleteDb(id: string): Promise<void> {
  await closeDb(id);
  await deleteIndexedDb(indexedDbNameFor(id));
}

export async function getStorageEstimate(): Promise<{
  usage: number | null;
  quota: number | null;
}> {
  if (
    typeof navigator === "undefined" ||
    !navigator.storage ||
    !navigator.storage.estimate
  ) {
    return { usage: null, quota: null };
  }
  const { usage = null, quota = null } = await navigator.storage.estimate();
  return { usage, quota };
}
