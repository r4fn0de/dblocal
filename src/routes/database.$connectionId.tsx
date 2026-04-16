import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  ChevronLeft,
  Copy,
  Database,
  RefreshCw,
  Settings,
  Table2,
  Terminal,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useConnections } from "@/hooks/useConnections";
import type { Connection } from "@/lib/types";

export const Route = createFileRoute("/database/$connectionId")({
  component: DatabaseConnectionPage,
});

type SidebarSection = "overview" | "tables" | "sql-editor" | "settings";

function maskConnectionString(connection: Connection): string {
  if (connection.url) {
    return connection.url.replace(/(\/\/[^:/?#]+:)([^@]*)(@)/, "$1****$3");
  }

  return `postgres://${connection.username}:****@${connection.host}:${connection.port}/${connection.database}?sslmode=${connection.ssl_mode}`;
}

export function DatabaseConnectionPage() {
  const { connectionId } = Route.useParams();
  const { connections, refetch } = useConnections();
  const navigate = useNavigate();
  const [activeSection, setActiveSection] =
    useState<SidebarSection>("overview");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<null | "copied" | "failed">(null);

  const selectedConnection = useMemo(
    () => connections.find((connection) => connection.id === connectionId),
    [connectionId, connections],
  );

  const quickActionsDisabled = !selectedConnection;

  const handleNewQuery = () => {
    if (!selectedConnection) return;
    navigate({
      to: "/query",
      search: { connectionId: selectedConnection.id },
    });
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refetch().finally(() => setIsRefreshing(false));
  };

  const handleCopyConnection = async () => {
    if (!selectedConnection) return;

    const maskedConnection = maskConnectionString(selectedConnection);
    try {
      await navigator.clipboard.writeText(maskedConnection);
      setCopyFeedback("copied");
    } catch {
      setCopyFeedback("failed");
    }

    setTimeout(() => setCopyFeedback(null), 1500);
  };

  const sectionDescription: Record<SidebarSection, string> = {
    overview: "Connection summary and quick diagnostics will live here.",
    tables: "Table explorer will be added here in the next iteration.",
    "sql-editor":
      "SQL workspace entrypoint. Use New Query to open /query with this connection selected.",
    settings: "Connection-specific settings will be managed here.",
  };

  return (
    <div className="h-full bg-background/60 px-2 pb-3 pt-0 flex flex-col">
      <div className="flex-1 flex min-h-0">
        <aside className="w-11 bg-background border rounded-l-lg py-3 px-2 flex flex-col items-center gap-1">
          <Tooltip>
            <TooltipTrigger
              render={<Link to="/" className="inline-flex items-center justify-center h-7 w-7 rounded-md hover:bg-muted/60 transition-colors" />}
            >
              <ChevronLeft className="h-4 w-4" />
            </TooltipTrigger>
            <TooltipContent side="right">Back</TooltipContent>
          </Tooltip>

          <div className="w-5 h-px bg-border my-1" />

          <nav className="flex flex-col gap-0.5">
            <Tooltip>
              <TooltipTrigger
                className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors ${
                  activeSection === "overview" ? "bg-muted" : "hover:bg-muted/60"
                }`}
                onClick={() => setActiveSection("overview")}
              >
                <Database className="h-4 w-4" />
              </TooltipTrigger>
              <TooltipContent side="right">Overview</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors ${
                  activeSection === "tables" ? "bg-muted" : "hover:bg-muted/60"
                }`}
                onClick={() => setActiveSection("tables")}
              >
                <Table2 className="h-4 w-4" />
              </TooltipTrigger>
              <TooltipContent side="right">Tables</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors ${
                  activeSection === "sql-editor" ? "bg-muted" : "hover:bg-muted/60"
                }`}
                onClick={() => setActiveSection("sql-editor")}
              >
                <Terminal className="h-4 w-4" />
              </TooltipTrigger>
              <TooltipContent side="right">SQL Editor</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                className={`h-7 w-7 rounded-md flex items-center justify-center transition-colors ${
                  activeSection === "settings" ? "bg-muted" : "hover:bg-muted/60"
                }`}
                onClick={() => setActiveSection("settings")}
              >
                <Settings className="h-4 w-4" />
              </TooltipTrigger>
              <TooltipContent side="right">Settings</TooltipContent>
            </Tooltip>
          </nav>

          <div className="flex-1" />

          <div className="flex flex-col gap-0.5">
            <Tooltip>
              <TooltipTrigger
                render={<Button variant="ghost" size="icon" className="h-7 w-7" />}
                onClick={handleNewQuery}
                disabled={quickActionsDisabled}
              >
                <Terminal className="h-4 w-4" />
              </TooltipTrigger>
              <TooltipContent side="right">New Query</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={<Button variant="ghost" size="icon" className="h-7 w-7" />}
                onClick={handleRefresh}
                disabled={isRefreshing}
              >
                <RefreshCw
                  className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`}
                />
              </TooltipTrigger>
              <TooltipContent side="right">Refresh</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={<Button variant="ghost" size="icon" className={`h-7 w-7 ${copyFeedback === "copied" ? "text-muted-foreground" : ""}`} />}
                onClick={handleCopyConnection}
                disabled={quickActionsDisabled}
              >
                <Copy className="h-4 w-4" />
              </TooltipTrigger>
              <TooltipContent side="right">
                {copyFeedback === "copied" ? "Copied!" : copyFeedback === "failed" ? "Copy failed" : "Copy Connection"}
              </TooltipContent>
            </Tooltip>
          </div>
        </aside>

        <main className="flex-1 min-w-0 flex items-center justify-center bg-background border rounded-r-lg">
          <div className="text-center px-4 max-w-md">
            <p className="text-sm text-muted-foreground">
              {sectionDescription[activeSection]}
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
