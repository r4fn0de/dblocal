import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { SchemaBrowser } from "@/components/SchemaBrowser";
import { SqlEditor } from "@/components/SqlEditor";
import { useConnections } from "@/hooks/useConnections";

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

  // Schema via TanStack Query — cache compartilhado com a página de tabelas,
  // evitando recarregar ao navegar entre rotas.
  const {
    data: schema = null,
    isLoading: isLoadingSchema,
    error: schemaQueryError,
    refetch: refetchSchema,
  } = useQuery({
    queryKey: ["schema", effectiveSelectedConnection],
    queryFn: () => {
      if (!effectiveSelectedConnection)
        throw new Error("No connection selected");
      return getSchema(effectiveSelectedConnection);
    },
    enabled: Boolean(effectiveSelectedConnection),
  });

  const schemaError = schemaQueryError
    ? schemaQueryError instanceof Error
      ? schemaQueryError.message
      : "Failed to load schema"
    : null;

  const handleRefreshSchema = async () => {
    if (!effectiveSelectedConnection) return;
    await refetchSchema();
  };

  return (
    <div className="h-full flex flex-col">
      <div className="border rounded-lg flex-1 flex flex-col bg-background overflow-hidden">
        <div className="flex-1 flex min-h-0">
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
