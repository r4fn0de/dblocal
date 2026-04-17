import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import type { QueryResult } from "@/lib/types";

interface UseLocalDbReturn {
  isLoading: boolean;
  error: string | null;
  isReady: boolean;
  execute: (sql: string) => Promise<QueryResult>;
}

export function useLocalDb(dbId?: string): UseLocalDbReturn {
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    setIsLoading(true);
    setError(null);
    setIsReady(false);

    if (!dbId) {
      setError("No local database selected");
      setIsLoading(false);
      return () => {
        mounted = false;
      };
    }

    invoke<{ running: boolean }>("get_local_db_status", { id: dbId })
      .then((status) => {
        if (!mounted) return;
        if (status.running) {
          setIsReady(true);
        } else {
          setError("Database is paused. Start it first.");
        }
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err instanceof Error ? err.message : "Failed to connect");
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [dbId]);

  const execute = useCallback(
    async (sql: string): Promise<QueryResult> => {
      if (!dbId) {
        throw new Error("No local database selected");
      }
      return await invoke<QueryResult>("execute_local_query", {
        id: dbId,
        sql,
      });
    },
    [dbId],
  );

  return {
    isLoading,
    error,
    isReady,
    execute,
  };
}
