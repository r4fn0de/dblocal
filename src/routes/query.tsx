import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { SqlEditor } from "@/components/SqlEditor";
import { useConnections } from "@/hooks/useConnections";
import type { QueryResult } from "@/lib/types";

export function QueryPage() {
  const { connections, executeQuery } = useConnections();
  const [selectedConnection, setSelectedConnection] = useState<string | null>(
    null,
  );
  const [isExecuting, setIsExecuting] = useState(false);
  const [lastResult, setLastResult] = useState<QueryResult | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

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

  return (
    <div className="h-screen flex flex-col">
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
  );
}

export const Route = createFileRoute("/query")({
  component: QueryPage,
});
