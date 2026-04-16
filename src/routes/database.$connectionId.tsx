import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronLeft, Database, Table2 } from "lucide-react";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { useConnections } from "@/hooks/useConnections";

export const Route = createFileRoute("/database/$connectionId")({
  component: DatabaseConnectionPage,
});

export function DatabaseConnectionPage() {
  const { connectionId } = Route.useParams();
  const { connections } = useConnections();

  const selectedConnection = useMemo(
    () => connections.find((connection) => connection.id === connectionId),
    [connectionId, connections],
  );

  return (
    <div className="h-full bg-background/60 px-2 pb-3 pt-0 flex flex-col">
      <div className="flex-1 flex min-h-0">
        <aside className="w-72 bg-background border rounded-l-lg p-4 flex flex-col gap-3">
          <Link to="/">
            <Button variant="ghost" className="justify-start -ml-2">
              <ChevronLeft className="h-4 w-4 mr-2" />
              Back
            </Button>
          </Link>

          <div className="px-2">
            <p className="text-xs text-muted-foreground">Connected</p>
            <p className="font-medium truncate">
              {selectedConnection?.name ?? "Connection"}
            </p>
          </div>

          <nav className="space-y-1">
            <button
              type="button"
              className="w-full flex items-center gap-2 rounded-md px-2 py-2 text-sm bg-muted"
            >
              <Database className="h-4 w-4" />
              Overview
            </button>
            <button
              type="button"
              className="w-full flex items-center gap-2 rounded-md px-2 py-2 text-sm hover:bg-muted/60"
            >
              <Table2 className="h-4 w-4" />
              Tables
            </button>
          </nav>
        </aside>

        <main className="flex-1 min-w-0 flex items-center justify-center bg-background border rounded-r-lg">
          <div className="text-center px-4">
            <h2 className="text-lg font-medium">Database Workspace</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Connected to {selectedConnection?.name ?? "connection"}
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
