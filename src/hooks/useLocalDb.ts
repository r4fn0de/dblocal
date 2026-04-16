import { useCallback, useEffect, useRef, useState } from "react";
import type { PGlite } from "@electric-sql/pglite";
import type { QueryResult, ColumnMeta } from "@/lib/types";

interface UseLocalDbReturn {
  db: PGlite | null;
  isLoading: boolean;
  error: string | null;
  isReady: boolean;
  execute: (sql: string) => Promise<QueryResult>;
}

const DB_NAME = "dblocal";

export function useLocalDb(): UseLocalDbReturn {
  const dbRef = useRef<PGlite | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isReady, setIsReady] = useState(false);

  useEffect(() => {
    let mounted = true;

    const initDb = async () => {
      try {
        setIsLoading(true);
        setError(null);

        // Import dinâmico do PGlite para carregar WASM corretamente
        const { PGlite } = await import("@electric-sql/pglite");
        const db = new PGlite(`idb://${DB_NAME}`);
        await db.waitReady;

        if (!mounted) {
          db.close().catch(() => {});
          return;
        }

        dbRef.current = db;
        setIsReady(true);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Failed to initialize PGlite",
        );
      } finally {
        setIsLoading(false);
      }
    };

    initDb().catch(() => {});

    return () => {
      mounted = false;
      if (dbRef.current) {
        dbRef.current.close();
        dbRef.current = null;
      }
    };
  }, []);

  const execute = useCallback(
    async (sql: string): Promise<QueryResult> => {
      if (!dbRef.current || !isReady) {
        throw new Error("Database not initialized");
      }

      try {
        const result = await dbRef.current.query(sql);

        // Converte resultado PGlite para QueryResult
        const columns: ColumnMeta[] = result.fields.map((field) => ({
          name: field.name,
          type_name: String(field.dataTypeID),
        }));

        const rows = result.rows.map((row) =>
          result.fields.map((field) => {
            const typedRow = row as Record<string, unknown>;
            const value = typedRow[field.name];
            // Converte valores especiais
            if (value === null) return null;
            if (value instanceof Date) return value.toISOString();
            if (typeof value === "bigint") return Number(value);
            return value;
          }),
        );

        return {
          columns,
          rows,
          row_count: rows.length,
        };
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
