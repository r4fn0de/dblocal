import type { PGlite } from "@electric-sql/pglite";
import { useCallback, useEffect, useRef, useState } from "react";
import { getDb } from "@/lib/local-db/manager";
import { touchDatabase } from "@/lib/local-db/registry";
import { LEGACY_DB_ID } from "@/lib/local-db/types";
import type { ColumnMeta, QueryResult } from "@/lib/types";

interface UseLocalDbReturn {
  db: PGlite | null;
  isLoading: boolean;
  error: string | null;
  isReady: boolean;
  execute: (sql: string) => Promise<QueryResult>;
}

export function useLocalDb(dbId: string = LEGACY_DB_ID): UseLocalDbReturn {
  const dbRef = useRef<PGlite | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    setIsLoading(true);
    setError(null);
    setIsReady(false);
    dbRef.current = null;

    getDb(dbId)
      .then((db) => {
        if (!mounted) return;
        dbRef.current = db;
        setIsReady(true);
        touchDatabase(dbId);
      })
      .catch((err: unknown) => {
        if (!mounted) return;
        setError(
          err instanceof Error ? err.message : "Failed to initialize PGlite",
        );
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
      const db = dbRef.current;
      if (!db || !isReady) {
        throw new Error("Database not initialized");
      }

      try {
        const result = await db.query(sql);
        const columns: ColumnMeta[] = result.fields.map((field) => ({
          name: field.name,
          type_name: String(field.dataTypeID),
        }));
        const rows = result.rows.map((row) =>
          result.fields.map((field) => {
            const typedRow = row as Record<string, unknown>;
            const value = typedRow[field.name];
            if (value === null || value === undefined) return null;
            if (value instanceof Date) return value.toISOString();
            if (typeof value === "bigint") return Number(value);
            return value;
          }),
        );
        return { columns, rows, row_count: rows.length };
      } catch (err) {
        throw new Error(err instanceof Error ? err.message : "Query failed");
      }
    },
    [isReady],
  );

  return {
    db: dbRef.current,
    isLoading,
    error,
    isReady,
    execute,
  };
}
