import {
  LEGACY_DB_ID,
  LEGACY_DB_INDEXED_NAME,
  type LocalDbMeta,
} from "./types";

const STORAGE_KEY = "dblocal:registry:v1";

interface RegistryShape {
  version: 1;
  databases: LocalDbMeta[];
}

function emptyRegistry(): RegistryShape {
  return { version: 1, databases: [] };
}

function isLocalDbMeta(value: unknown): value is LocalDbMeta {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    typeof v.name === "string" &&
    typeof v.createdAt === "string" &&
    (v.lastOpenedAt === null || typeof v.lastOpenedAt === "string")
  );
}

function isRegistryShape(value: unknown): value is RegistryShape {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    v.version === 1 &&
    Array.isArray(v.databases) &&
    v.databases.every(isLocalDbMeta)
  );
}

function readRaw(): RegistryShape {
  if (typeof localStorage === "undefined") return emptyRegistry();
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return emptyRegistry();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isRegistryShape(parsed)) return parsed;
    return emptyRegistry();
  } catch {
    return emptyRegistry();
  }
}

function writeRaw(reg: RegistryShape): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(reg));
}

function randomId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `db-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function listDatabases(): LocalDbMeta[] {
  const reg = readRaw();
  return [...reg.databases].sort((a, b) =>
    a.createdAt < b.createdAt ? 1 : -1,
  );
}

export function getDatabase(id: string): LocalDbMeta | null {
  const reg = readRaw();
  return reg.databases.find((db) => db.id === id) ?? null;
}

export function createDatabase(name: string): LocalDbMeta {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Database name cannot be empty");
  const reg = readRaw();
  if (reg.databases.some((db) => db.name === trimmed)) {
    throw new Error(`A database named "${trimmed}" already exists`);
  }
  const entry: LocalDbMeta = {
    id: randomId(),
    name: trimmed,
    createdAt: new Date().toISOString(),
    lastOpenedAt: null,
  };
  reg.databases.push(entry);
  writeRaw(reg);
  return entry;
}

export function renameDatabase(id: string, name: string): LocalDbMeta {
  const trimmed = name.trim();
  if (!trimmed) throw new Error("Database name cannot be empty");
  const reg = readRaw();
  const target = reg.databases.find((db) => db.id === id);
  if (!target) throw new Error(`Database ${id} not found`);
  if (reg.databases.some((db) => db.id !== id && db.name === trimmed)) {
    throw new Error(`A database named "${trimmed}" already exists`);
  }
  target.name = trimmed;
  writeRaw(reg);
  return target;
}

export function removeDatabase(id: string): void {
  const reg = readRaw();
  reg.databases = reg.databases.filter((db) => db.id !== id);
  writeRaw(reg);
}

export function touchDatabase(id: string): void {
  const reg = readRaw();
  const target = reg.databases.find((db) => db.id === id);
  if (!target) return;
  target.lastOpenedAt = new Date().toISOString();
  writeRaw(reg);
}

export function ensureLegacyEntry(): LocalDbMeta | null {
  const reg = readRaw();
  if (reg.databases.some((db) => db.id === LEGACY_DB_ID)) return null;
  if (typeof indexedDB === "undefined") return null;
  const entry: LocalDbMeta = {
    id: LEGACY_DB_ID,
    name: "Default",
    createdAt: new Date().toISOString(),
    lastOpenedAt: null,
  };
  reg.databases.push(entry);
  writeRaw(reg);
  return entry;
}

export function indexedDbNameFor(id: string): string {
  if (id === LEGACY_DB_ID) return LEGACY_DB_INDEXED_NAME;
  return `dblocal-${id}`;
}
