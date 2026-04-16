import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { SchemaBrowser } from "@/components/SchemaBrowser";
import { SqlEditor } from "@/components/SqlEditor";
import { useConnections } from "@/hooks/useConnections";
import type { DatabaseSchema } from "@/lib/types";

export function QueryPage() {
  const { connectionId: preselectedConnectionId } = Route.useSearch();
  const { connections, executeQuery, getSchema } = useConnections();
  const [selectedConnection, setSelectedConnection] = useState<string | null>(
    null,
  );
  const effectiveSelectedConnection = useMemo(() => {
    if (selectedConnection) return selectedConnection;
    if (!preselectedConnectionId) return null;

    const hasConnection = connections.some(
      (connection) => connection.id === preselectedConnectionId,
    );

    return hasConnection ? preselectedConnectionId : null;
  }, [connections, preselectedConnectionId, selectedConnection]);

  // Schema browser state
  const [schema, setSchema] = useState<DatabaseSchema | null>(null);
  const [isLoadingSchema, setIsLoadingSchema] = useState(false);
  const [schemaError, setSchemaError] = useState<string | null>(null);

  // Load schema when connection changes
  useEffect(() => {
    if (!effectiveSelectedConnection) {
      setSchema(null);
      return;
    }

    const loadSchema = async () => {
      setIsLoadingSchema(true);
      setSchemaError(null);
      try {
        const result = await getSchema(effectiveSelectedConnection);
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
  }, [effectiveSelectedConnection, getSchema]);

  const handleRefreshSchema = async () => {
    if (!effectiveSelectedConnection) return;
    setIsLoadingSchema(true);
    setSchemaError(null);
    try {
      const result = await getSchema(effectiveSelectedConnection);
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
            selectedConnection={effectiveSelectedConnection}
            onSelectConnection={setSelectedConnection}
            executeQuery={executeQuery}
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
