import { useCallback, useEffect, useState } from "react";
import { deleteDb, getStorageEstimate } from "@/lib/local-db/manager";
import {
  createDatabase as createInRegistry,
  ensureLegacyEntry,
  listDatabases,
  removeDatabase,
  renameDatabase as renameInRegistry,
} from "@/lib/local-db/registry";
import type { LocalDbMeta } from "@/lib/local-db/types";

export interface LocalDbStorageInfo {
  usage: number | null;
  quota: number | null;
}

interface UseLocalDatabasesReturn {
  databases: LocalDbMeta[];
  storage: LocalDbStorageInfo;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  create: (name: string) => Promise<LocalDbMeta>;
  rename: (id: string, name: string) => Promise<LocalDbMeta>;
  remove: (id: string) => Promise<void>;
}

export function useLocalDatabases(): UseLocalDatabasesReturn {
  const [databases, setDatabases] = useState<LocalDbMeta[]>([]);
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
      ensureLegacyEntry();
      setDatabases(listDatabases());
      setStorage(await getStorageEstimate());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load local databases",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh().catch(() => undefined);
  }, [refresh]);

  const create = useCallback(
    async (name: string): Promise<LocalDbMeta> => {
      const entry = createInRegistry(name);
      await refresh();
      return entry;
    },
    [refresh],
  );

  const rename = useCallback(
    async (id: string, name: string): Promise<LocalDbMeta> => {
      const entry = renameInRegistry(id, name);
      await refresh();
      return entry;
    },
    [refresh],
  );

  const remove = useCallback(
    async (id: string): Promise<void> => {
      await deleteDb(id);
      removeDatabase(id);
      await refresh();
    },
    [refresh],
  );

  return {
    databases,
    storage,
    isLoading,
    error,
    refresh,
    create,
    rename,
    remove,
  };
}
