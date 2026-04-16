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
import { useEffect, useMemo, useState } from "react";
import { TableDataEditor } from "@/components/TableDataEditor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useConnections } from "@/hooks/useConnections";
import type { Connection, DatabaseSchema } from "@/lib/types";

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
  const { connections, refetch, getSchema, executeQuery } = useConnections();
  const navigate = useNavigate();
  const [activeSection, setActiveSection] =
    useState<SidebarSection>("overview");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<null | "copied" | "failed">(null);
  const [schema, setSchema] = useState<DatabaseSchema | null>(null);
  const [isLoadingSchema, setIsLoadingSchema] = useState(false);
  const [schemaError, setSchemaError] = useState<string | null>(null);
  const [selectedTableKey, setSelectedTableKey] = useState<string | null>(null);
  const [tableSearch, setTableSearch] = useState("");

  const selectedConnection = useMemo(
    () => connections.find((connection) => connection.id === connectionId),
    [connectionId, connections],
  );

  const quickActionsDisabled = !selectedConnection;
  const isTablesSection = activeSection === "tables";

  useEffect(() => {
    if (!selectedConnection || !isTablesSection) return;

    const loadSchema = async () => {
      setIsLoadingSchema(true);
      setSchemaError(null);
      try {
        const result = await getSchema(selectedConnection.id);
        setSchema(result);
      } catch (err) {
        setSchemaError(
          err instanceof Error ? err.message : "Failed to load tables",
        );
      } finally {
        setIsLoadingSchema(false);
      }
    };

    loadSchema().catch((err) => {
      setSchemaError(err instanceof Error ? err.message : "Failed to load tables");
      setIsLoadingSchema(false);
    });
  }, [getSchema, isTablesSection, selectedConnection]);

  useEffect(() => {
    setSelectedTableKey(null);
  }, [connectionId]);

  useEffect(() => {
    if (!schema || schema.tables.length === 0) return;
    if (selectedTableKey) return;
    const firstTable = [...schema.tables].sort((a, b) => {
      if (a.schema === b.schema) return a.name.localeCompare(b.name);
      return a.schema.localeCompare(b.schema);
    })[0];
    if (firstTable) {
      setSelectedTableKey(`${firstTable.schema}.${firstTable.name}`);
    }
  }, [schema, selectedTableKey]);

  const tablesBySchema = useMemo(() => {
    if (!schema) return [];

    const grouped = new Map<string, typeof schema.tables>();
    for (const table of schema.tables) {
      const current = grouped.get(table.schema) ?? [];
      current.push(table);
      grouped.set(table.schema, current);
    }

    return Array.from(grouped.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [schema]);

  const selectedTable = useMemo(() => {
    if (!selectedTableKey || !schema) return null;
    return schema.tables.find(
      (table) => `${table.schema}.${table.name}` === selectedTableKey,
    ) ?? null;
  }, [schema, selectedTableKey]);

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
    tables: "Select a table to browse and edit rows.",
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

        {isTablesSection && (
          <aside className="w-72 border-y border-r bg-background/95 px-3 py-3 overflow-auto">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-medium">Tables</p>
              {isLoadingSchema && (
                <RefreshCw className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
              )}
            </div>

            <Input
              value={tableSearch}
              onChange={(event) => setTableSearch(event.target.value)}
              placeholder="Search table..."
              className="mb-3"
            />

            {schemaError && (
              <p className="text-xs text-destructive mb-2">{schemaError}</p>
            )}

            {!isLoadingSchema && tablesBySchema.length === 0 && !schemaError && (
              <p className="text-xs text-muted-foreground">No tables found for this connection.</p>
            )}

            <div className="space-y-3">
              {tablesBySchema.map(([schemaName, tables]) => (
                (() => {
                  const filteredTables = tables
                    .slice()
                    .filter((table) =>
                      table.name
                        .toLowerCase()
                        .includes(tableSearch.trim().toLowerCase()),
                    )
                    .sort((a, b) => a.name.localeCompare(b.name));

                  if (filteredTables.length === 0) return null;

                  return (
                    <div key={schemaName}>
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground mb-1">
                        {schemaName}
                      </p>
                      <div className="space-y-0.5">
                        {filteredTables.map((table) => {
                          const key = `${table.schema}.${table.name}`;
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => setSelectedTableKey(key)}
                              className={`w-full rounded-md px-2 py-1.5 text-left text-sm transition-colors ${
                                selectedTableKey === key
                                  ? "bg-muted"
                                  : "hover:bg-muted/60"
                              }`}
                            >
                              {table.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()
              ))}
            </div>
          </aside>
        )}

        <main className="flex-1 min-w-0 bg-background border rounded-r-lg overflow-hidden">
          {isTablesSection && selectedTable && selectedConnection ? (
            <TableDataEditor
              connectionId={selectedConnection.id}
              table={selectedTable}
              executeQuery={executeQuery}
            />
          ) : (
            <div className="h-full flex items-center justify-center px-4">
              <div className="text-center max-w-md">
                <p className="text-sm text-muted-foreground">
                  {sectionDescription[activeSection]}
                </p>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
