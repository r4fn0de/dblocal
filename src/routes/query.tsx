import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { SchemaBrowser } from "@/components/SchemaBrowser";
import { SqlEditor } from "@/components/SqlEditor";
import { useConnections } from "@/hooks/useConnections";
import type { DatabaseSchema, QueryResult } from "@/lib/types";

export function QueryPage() {
  const { connectionId: preselectedConnectionId } = Route.useSearch();
  const { connections, executeQuery, getSchema } = useConnections();
  const [selectedConnection, setSelectedConnection] = useState<string | null>(
    null,
  );
  const [isExecuting, setIsExecuting] = useState(false);
  const [lastResult, setLastResult] = useState<QueryResult | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  // Schema browser state
  const [schema, setSchema] = useState<DatabaseSchema | null>(null);
  const [isLoadingSchema, setIsLoadingSchema] = useState(false);
  const [schemaError, setSchemaError] = useState<string | null>(null);

  useEffect(() => {
    if (!preselectedConnectionId || selectedConnection) return;

    const hasConnection = connections.some(
      (connection) => connection.id === preselectedConnectionId,
    );

    if (hasConnection) {
      setSelectedConnection(preselectedConnectionId);
    }
  }, [connections, preselectedConnectionId, selectedConnection]);

  // Load schema when connection changes
  useEffect(() => {
    if (!selectedConnection) {
      setSchema(null);
      return;
    }

    const loadSchema = async () => {
      setIsLoadingSchema(true);
      setSchemaError(null);
      try {
        const result = await getSchema(selectedConnection);
        setSchema(result);
      } catch (err) {
        setSchemaError(
          err instanceof Error ? err.message : "Failed to load schema",
        );
      } finally {
        setIsLoadingSchema(false);
      }
    };

    loadSchema().catch((err) => {
      setSchemaError(
        err instanceof Error ? err.message : "Failed to load schema",
      );
      setIsLoadingSchema(false);
    });
  }, [selectedConnection, getSchema]);

  const handleExecute = async (sql: string) => {
    if (!selectedConnection) return;

    setIsExecuting(true);
    setLastError(null);
    setLastResult(null);

    try {
      const result = await executeQuery(selectedConnection, sql);
      setLastResult(result);
    } catch (err) {
      setLastError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setIsExecuting(false);
    }
  };

  const handleRefreshSchema = async () => {
    if (!selectedConnection) return;
    setIsLoadingSchema(true);
    setSchemaError(null);
    try {
      const result = await getSchema(selectedConnection);
      setSchema(result);
    } catch (err) {
      setSchemaError(
        err instanceof Error ? err.message : "Failed to load schema",
      );
    } finally {
      setIsLoadingSchema(false);
    }
  };

  return (
    <div className="h-full flex">
      {/* Schema Browser Sidebar */}
      <div className="w-72 border-r bg-muted/50 flex flex-col">
        <SchemaBrowser
          schema={schema}
          isLoading={isLoadingSchema}
          error={schemaError}
          onRefresh={handleRefreshSchema}
        />
      </div>

      {/* SQL Editor */}
      <div className="flex-1 flex flex-col">
        <div className="flex-1 p-4">
          <SqlEditor
            connections={connections}
            selectedConnection={selectedConnection}
            onSelectConnection={setSelectedConnection}
            onExecute={handleExecute}
            isExecuting={isExecuting}
            lastResult={lastResult}
            lastError={lastError}
          />
        </div>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/query")({
  validateSearch: (search: Record<string, unknown>) => ({
    connectionId:
      typeof search.connectionId === "string" ? search.connectionId : undefined,
  }),
  component: QueryPage,
});
