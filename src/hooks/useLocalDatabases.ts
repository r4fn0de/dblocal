import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import type { LocalDbInfo } from "@/lib/types";

interface CreateLocalDbOptions {
  name: string;
  postgresVersion?: string;
}

export interface LocalDbStorageInfo {
  usage: number | null;
  quota: number | null;
}

interface UseLocalDatabasesReturn {
  databases: LocalDbInfo[];
  storage: LocalDbStorageInfo;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  create: (input: CreateLocalDbOptions) => Promise<LocalDbInfo>;
  rename: (id: string, name: string) => Promise<LocalDbInfo>;
  remove: (id: string) => Promise<void>;
  start: (id: string) => Promise<LocalDbInfo>;
  pause: (id: string) => Promise<LocalDbInfo>;
  getStatus: (id: string) => Promise<LocalDbInfo>;
}

function upsertDb(list: LocalDbInfo[], db: LocalDbInfo): LocalDbInfo[] {
  const idx = list.findIndex((item) => item.id === db.id);
  if (idx === -1) return [...list, db];
  const next = [...list];
  next[idx] = db;
  return next;
}

export function useLocalDatabases(): UseLocalDatabasesReturn {
  const [databases, setDatabases] = useState<LocalDbInfo[]>([]);
  const [storage, setStorage] = useState<LocalDbStorageInfo>({
    usage: null,
    quota: null,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const dbs = await invoke<LocalDbInfo[]>("list_local_dbs");
      setDatabases(dbs);
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        setStorage({ usage: est.usage ?? null, quota: est.quota ?? null });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const create = useCallback(
    async (input: CreateLocalDbOptions): Promise<LocalDbInfo> => {
      const id = crypto.randomUUID();
      const db = await invoke<LocalDbInfo>("create_local_db", {
        id,
        name: input.name,
        version: input.postgresVersion,
      });
      setDatabases((current) => upsertDb(current, db));
      await refresh();
      return db;
    },
    [refresh],
  );

  const rename = useCallback(
    async (id: string, name: string): Promise<LocalDbInfo> => {
      const db = await invoke<LocalDbInfo>("rename_local_db", { id, name });
      setDatabases((current) => upsertDb(current, db));
      await refresh();
      return db;
    },
    [refresh],
  );

  const remove = useCallback(
    async (id: string): Promise<void> => {
      setDatabases((current) => current.filter((db) => db.id !== id));
      await invoke("delete_local_db", { id });
      await refresh();
    },
    [refresh],
  );

  const start = useCallback(
    async (id: string): Promise<LocalDbInfo> => {
      setDatabases((current) =>
        current.map((db) =>
          db.id === id ? { ...db, running: true, externally_connectable: false } : db,
        ),
      );
      const db = await invoke<LocalDbInfo>("start_local_db", { id });
      setDatabases((current) => upsertDb(current, db));
      await refresh();
      return db;
    },
    [refresh],
  );

  const pause = useCallback(
    async (id: string): Promise<LocalDbInfo> => {
      setDatabases((current) =>
        current.map((db) =>
          db.id === id ? { ...db, running: false, externally_connectable: false } : db,
        ),
      );
      const db = await invoke<LocalDbInfo>("stop_local_db", { id });
      setDatabases((current) => upsertDb(current, db));
      await refresh();
      return db;
    },
    [refresh],
  );

  const getStatus = useCallback(async (id: string): Promise<LocalDbInfo> => {
    const db = await invoke<LocalDbInfo>("get_local_db_status", { id });
    setDatabases((current) => upsertDb(current, db));
    return db;
  }, []);

  return {
    databases,
    storage,
    isLoading,
    error,
    refresh,
    create,
    rename,
    remove,
    start,
    pause,
    getStatus,
  };
}
