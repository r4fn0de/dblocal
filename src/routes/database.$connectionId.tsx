import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ChevronLeft,
  Copy,
  Database,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  RefreshCw,
  Settings,
  Table2,
  Terminal,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { DatabaseOverview } from "@/components/DatabaseOverview";
import { DatabaseSettings } from "@/components/DatabaseSettings";
import { SqlEditor } from "@/components/SqlEditor";
import { SqlWorkspaceSidebar } from "@/components/SqlWorkspaceSidebar";
import { TableDataEditor } from "@/components/TableDataEditor";
import {
  AddColumnDialog,
  AlterColumnTypeDialog,
  CreateIndexDialog,
  CreateSchemaDialog,
  CreateTableDialog,
  DropColumnDialog,
  DropTableDialog,
  ImportCsvDialog,
  RenameColumnDialog,
  RenameTableDialog,
  SetColumnDefaultDialog,
  SetColumnNullableDialog,
} from "@/components/TableDdlDialogs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useConnections } from "@/hooks/useConnections";
import { useLocalDatabases } from "@/hooks/useLocalDatabases";
import { useConnectionTabsStore } from "@/lib/stores/connection-tabs";
import type { SidebarSection } from "@/lib/stores/connection-tabs";
import type {
  Connection,
  LocalDbInfo,
  SchemaTable,
  SchemaTableSummary,
  SqlHistoryEntry,
  SqlSavedQuery,
} from "@/lib/types";

export const Route = createFileRoute("/database/$connectionId")({
  component: DatabaseConnectionPage,
});

/** Item da sidebar com o `nameLower` pré-computado para buscas rápidas. */
interface SidebarTable extends SchemaTableSummary {
  nameLower: string;
}

function buildConnectionString(connection: Connection): string {
  if (connection.connection_string) return connection.connection_string;
  if (connection.url) return connection.url;
  return `postgres://${connection.username}:${connection.password}@${connection.host}:${connection.port}/${connection.database}?sslmode=${connection.ssl_mode}`;
}

/** Debounce simples para evitar refiltrar a lista a cada keystroke. */
function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(id);
  }, [value, delayMs]);
  return debounced;
}

export function DatabaseConnectionPage() {
  const { connectionId } = Route.useParams();
  return <DatabaseConnectionPageContent key={connectionId} />;
}

function DatabaseConnectionPageContent() {
  const { connectionId } = Route.useParams();
  const {
    connections,
    refetch,
    getSchemaSummary,
    getTableDetails,
    executeQuery,
    tableListRows,
    tableSaveChanges,
    tableTruncate,
    tableFkLookup,
    getDatabaseInfo,
    createTable,
    dropTable,
    renameTable,
    addColumn,
    createSchema,
    createIndex,
    dropColumn,
    renameColumn,
    alterColumnType,
    setColumnDefault,
    setColumnNullable,
  } = useConnections();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const {
    start: startLocalDb,
    pause: pauseLocalDb,
    getStatus: getLocalDbStatus,
  } = useLocalDatabases();
  const { tabs, setTabSection } = useConnectionTabsStore();
  const storedSection = tabs.find((t) => t.id === connectionId)?.lastSection;
  const [activeSection, _setActiveSection] = useState<SidebarSection>(
    storedSection ?? "overview",
  );
  const setActiveSection = useCallback(
    (section: SidebarSection) => {
      _setActiveSection(section);
      setTabSection(connectionId, section);
    },
    [connectionId, setTabSection],
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<null | "copied" | "failed">(
    null,
  );
  const [selectedTableKey, setSelectedTableKey] = useState<string | null>(null);
  const [tableSearch, setTableSearch] = useState("");
  const debouncedTableSearch = useDebouncedValue(tableSearch, 150);
  const [selectedSchema, setSelectedSchema] = useState<string | null>(() => {
    try {
      const stored = localStorage.getItem(`schema:${connectionId}`);
      return stored || null;
    } catch {
      return null;
    }
  });
  const [sqlLoadRequest, setSqlLoadRequest] = useState<null | {
    key: string;
    title: string;
    sql: string;
    connectionId: null | string;
  }>(null);
  const [isTogglingLocalDbStatus, setIsTogglingLocalDbStatus] = useState(false);
  const [copyConnectionStringFeedback, setCopyConnectionStringFeedback] =
    useState<null | "copied" | "failed">(null);

  // DDL dialog state
  const [isCreateTableOpen, setIsCreateTableOpen] = useState(false);
  const [ddlDropTarget, setDdlDropTarget] = useState<{
    schema: string;
    name: string;
  } | null>(null);
  const [ddlRenameTarget, setDdlRenameTarget] = useState<{
    schema: string;
    name: string;
  } | null>(null);
  const [ddlAddColumnTarget, setDdlAddColumnTarget] = useState<{
    schema: string;
    name: string;
  } | null>(null);
  const [isCreateSchemaOpen, setIsCreateSchemaOpen] = useState(false);
  const [isCreateIndexOpen, setIsCreateIndexOpen] = useState(false);
  const [isImportCsvOpen, setIsImportCsvOpen] = useState(false);
  const [ddlDropColumnTarget, setDdlDropColumnTarget] = useState<{
    schema: string;
    table: string;
    column: string;
  } | null>(null);
  const [ddlRenameColumnTarget, setDdlRenameColumnTarget] = useState<{
    schema: string;
    table: string;
    column: string;
  } | null>(null);
  const [ddlAlterColumnTypeTarget, setDdlAlterColumnTypeTarget] = useState<{
    schema: string;
    table: string;
    column: string;
    currentType: string;
  } | null>(null);
  const [ddlSetColumnDefaultTarget, setDdlSetColumnDefaultTarget] = useState<{
    schema: string;
    table: string;
    column: string;
    currentDefault: null | string;
  } | null>(null);
  const [ddlSetColumnNullableTarget, setDdlSetColumnNullableTarget] = useState<{
    schema: string;
    table: string;
    column: string;
    isNullable: boolean;
  } | null>(null);

  const selectedConnection = useMemo(
    () => connections.find((connection) => connection.id === connectionId),
    [connectionId, connections],
  );

  const quickActionsDisabled = !selectedConnection;
  const isTablesSection = activeSection === "tables";
  const isSqlEditorSection = activeSection === "sql-editor";
  const isOverviewSection = activeSection === "overview";
  const isSettingsSection = activeSection === "settings";
  const isSelectedLocalConnection = selectedConnection?.is_local === true;

  // Summary: apenas nomes de schemas/tabelas (carregamento rápido).
  const {
    data: schemaSummary = null,
    isLoading: isLoadingSchema,
    error: schemaQueryError,
    refetch: refetchSchemaSummary,
  } = useQuery({
    queryKey: ["schema-summary", selectedConnection?.id],
    queryFn: () => {
      if (!selectedConnection) throw new Error("No connection selected");
      return getSchemaSummary(selectedConnection.id);
    },
    enabled: Boolean(
      selectedConnection && (isTablesSection || isOverviewSection),
    ),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
  });

  // Database info: versão, encoding, timezone, tamanho
  const { data: databaseInfo = null, isLoading: isLoadingDatabaseInfo } =
    useQuery({
      queryKey: ["database-info", selectedConnection?.id],
      queryFn: () => {
        if (!selectedConnection) throw new Error("No connection selected");
        return getDatabaseInfo(selectedConnection.id);
      },
      enabled: Boolean(selectedConnection && isOverviewSection),
      staleTime: 10 * 60_000,
      gcTime: 30 * 60_000,
    });

  const {
    data: localDbStatus = null,
    isLoading: isLoadingLocalDbStatus,
    refetch: refetchLocalDbStatus,
  } = useQuery<LocalDbInfo | null>({
    queryKey: ["local-db-status", selectedConnection?.id],
    queryFn: async () => {
      if (!selectedConnection || !selectedConnection.is_local) return null;
      return await getLocalDbStatus(selectedConnection.id);
    },
    enabled: Boolean(selectedConnection && selectedConnection.is_local),
    staleTime: 2_000,
    gcTime: 5 * 60_000,
  });

  const schemaError = schemaQueryError
    ? schemaQueryError instanceof Error
      ? schemaQueryError.message
      : "Failed to load tables"
    : null;

  // Quando o summary carrega, garante uma tabela selecionada válida.
  useEffect(() => {
    if (!schemaSummary) return;
    setSelectedTableKey((current) => {
      if (
        current &&
        schemaSummary.tables.some(
          (table) => `${table.schema}.${table.name}` === current,
        )
      ) {
        return current;
      }

      const defaultSchema = schemaSummary.schemas.includes("public")
        ? "public"
        : schemaSummary.schemas[0];
      if (!defaultSchema) return null;

      const firstTable = schemaSummary.tables
        .filter((table) => table.schema === defaultSchema)
        .sort((a, b) => a.name.localeCompare(b.name))[0];

      return firstTable ? `${firstTable.schema}.${firstTable.name}` : null;
    });
  }, [schemaSummary]);

  // Default schema persistido em localStorage.
  useEffect(() => {
    if (!schemaSummary || schemaSummary.schemas.length === 0) return;
    if (selectedSchema && schemaSummary.schemas.includes(selectedSchema)) {
      try {
        localStorage.setItem(`schema:${connectionId}`, selectedSchema);
      } catch {}
      return;
    }
    const defaultSchema = schemaSummary.schemas.includes("public")
      ? "public"
      : schemaSummary.schemas[0];
    setSelectedSchema(defaultSchema);
    try {
      localStorage.setItem(`schema:${connectionId}`, defaultSchema);
    } catch {}
  }, [schemaSummary, selectedSchema, connectionId]);

  // Agrupa tabelas do summary por schema, já pré-computando nameLower
  // uma única vez para busca eficiente.
  const tablesBySchema = useMemo(() => {
    if (!schemaSummary) return [] as Array<[string, SidebarTable[]]>;

    const grouped = new Map<string, SidebarTable[]>();
    for (const table of schemaSummary.tables) {
      const current = grouped.get(table.schema) ?? [];
      current.push({ ...table, nameLower: table.name.toLowerCase() });
      grouped.set(table.schema, current);
    }
    for (const arr of grouped.values()) {
      arr.sort((a, b) => a.nameLower.localeCompare(b.nameLower));
    }

    return Array.from(grouped.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [schemaSummary]);

  const selectedSchemaTableCount = useMemo(() => {
    if (!selectedSchema) return 0;
    return tablesBySchema.find(([s]) => s === selectedSchema)?.[1].length ?? 0;
  }, [selectedSchema, tablesBySchema]);

  const filteredTablesForSchema = useMemo<SidebarTable[]>(() => {
    if (!selectedSchema) return [];
    const group = tablesBySchema.find(([s]) => s === selectedSchema);
    if (!group) return [];
    const needle = debouncedTableSearch.trim().toLowerCase();
    if (!needle) return group[1];
    return group[1].filter((table) => table.nameLower.includes(needle));
  }, [selectedSchema, tablesBySchema, debouncedTableSearch]);

  // Parse do selectedTableKey ("schema.name") — evita splits repetidos.
  const selectedTableRef = useMemo(() => {
    if (!selectedTableKey) return null;
    const dotIdx = selectedTableKey.indexOf(".");
    if (dotIdx <= 0) return null;
    return {
      schema: selectedTableKey.slice(0, dotIdx),
      name: selectedTableKey.slice(dotIdx + 1),
    };
  }, [selectedTableKey]);

  // Detalhes da tabela selecionada — LAZY, só busca quando necessário.
  // Cache por (connection, schema, table) mantém navegação entre tabelas rápida.
  const {
    data: selectedTableDetails = null,
    isLoading: isLoadingTableDetails,
    error: tableDetailsError,
  } = useQuery({
    queryKey: [
      "table-details",
      selectedConnection?.id,
      selectedTableRef?.schema,
      selectedTableRef?.name,
    ],
    queryFn: () => {
      if (!selectedConnection || !selectedTableRef) {
        throw new Error("No table selected");
      }
      return getTableDetails(
        selectedConnection.id,
        selectedTableRef.schema,
        selectedTableRef.name,
      );
    },
    enabled: Boolean(selectedConnection && selectedTableRef && isTablesSection),
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
  });

  const selectedTable = useMemo<SchemaTable | null>(() => {
    if (!selectedTableDetails) return null;
    return {
      name: selectedTableDetails.name,
      schema: selectedTableDetails.schema,
      columns: selectedTableDetails.columns,
      indexes: selectedTableDetails.indexes,
      foreign_keys: selectedTableDetails.foreign_keys,
      has_rls: selectedTableDetails.has_rls,
      rls_policies: selectedTableDetails.rls_policies,
    };
  }, [selectedTableDetails]);

  const lastRenderedTableRef = useRef<SchemaTable | null>(null);
  if (selectedTable) {
    lastRenderedTableRef.current = selectedTable;
  }
  const tableForEditor = selectedTable ?? lastRenderedTableRef.current;

  const prefetchTable = useCallback(
    (schema: string, tableName: string) => {
      if (!selectedConnection) return;
      const connId = selectedConnection.id;
      queryClient.prefetchQuery({
        queryKey: ["table-details", connId, schema, tableName],
        queryFn: () => getTableDetails(connId, schema, tableName),
        staleTime: 5 * 60_000,
      });
      queryClient.prefetchQuery({
        queryKey: ["table-rows", connId, schema, tableName, 0, 50, [], []],
        queryFn: () =>
          tableListRows({
            tableRef: { connectionId: connId, schema, table: tableName },
            page: 0,
            pageSize: 50,
            sort: [],
            filters: [],
          }),
      });
    },
    [selectedConnection, queryClient, getTableDetails, tableListRows],
  );

  const handleNewQuery = () => {
    if (!selectedConnection) return;
    navigate({
      to: "/query",
      search: { connectionId: selectedConnection.id },
    });
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await Promise.all([refetch(), refetchSchemaSummary()]);
    } finally {
      setIsRefreshing(false);
    }
  };

  /**
   * Invalida caches de schema após uma mudança DDL bem sucedida.
   * Chamado pelos dialogs de create/drop/rename table.
   */
  const handleDdlSuccess = useCallback(async () => {
    await Promise.all([
      refetchSchemaSummary(),
      queryClient.invalidateQueries({
        queryKey: ["table-details", selectedConnection?.id],
      }),
      queryClient.invalidateQueries({
        queryKey: ["table-rows", selectedConnection?.id],
      }),
    ]);
  }, [refetchSchemaSummary, queryClient, selectedConnection?.id]);

  /**
   * Handler chamado quando uma tabela é dropada via dialog.
   * Além de invalidar o cache, precisamos mover a seleção para outra tabela
   * se a dropada era a atualmente selecionada.
   */
  const handleDropTableSuccess = useCallback(
    async (droppedKey: string) => {
      await handleDdlSuccess();
      if (selectedTableKey === droppedKey) {
        setSelectedTableKey(null);
      }
    },
    [handleDdlSuccess, selectedTableKey],
  );

  /**
   * Handler chamado quando uma tabela é renomeada.
   * Ajusta a seleção para apontar para o novo nome.
   */
  const handleRenameTableSuccess = useCallback(
    async (oldKey: string, newKey: string) => {
      await handleDdlSuccess();
      if (selectedTableKey === oldKey) {
        setSelectedTableKey(newKey);
      }
    },
    [handleDdlSuccess, selectedTableKey],
  );

  const handleCopyConnection = async () => {
    if (!selectedConnection) return;

    try {
      await navigator.clipboard.writeText(
        buildConnectionString(selectedConnection),
      );
      setCopyFeedback("copied");
    } catch {
      setCopyFeedback("failed");
    }

    setTimeout(() => setCopyFeedback(null), 1500);
  };

  const handleCopyConnectionString = async () => {
    if (!selectedConnection) return;
    try {
      await navigator.clipboard.writeText(
        buildConnectionString(selectedConnection),
      );
      setCopyConnectionStringFeedback("copied");
    } catch {
      setCopyConnectionStringFeedback("failed");
    }
    setTimeout(() => setCopyConnectionStringFeedback(null), 1500);
  };

  const handleLoadSaved = (entry: SqlSavedQuery) => {
    setSqlLoadRequest({
      key: `saved:${entry.id}:${entry.updatedAt}`,
      title: entry.title,
      sql: entry.sql,
      connectionId: entry.connectionId,
    });
  };

  const handleLoadHistory = (entry: SqlHistoryEntry) => {
    setSqlLoadRequest({
      key: `history:${entry.id}:${entry.createdAt}`,
      title: "Untitled",
      sql: entry.executedSql,
      connectionId: entry.connectionId,
    });
  };

  const handleNewSql = () => {
    setSqlLoadRequest({
      key: `new:${Date.now()}`,
      title: "Untitled",
      sql: "SELECT now() as server_time;",
      connectionId: selectedConnection?.id ?? connectionId,
    });
  };

  const handleTestConnection = async () => {
    if (!selectedConnection) return;
    setIsRefreshing(true);
    try {
      await refetch();
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleViewTables = () => {
    setActiveSection("tables");
  };

  const handleStartLocalDb = async () => {
    if (!selectedConnection || !selectedConnection.is_local) return;
    setIsTogglingLocalDbStatus(true);
    const toastId = toast.loading("Starting local database...");
    try {
      await startLocalDb(selectedConnection.id);
      await Promise.all([refetchLocalDbStatus(), refetchSchemaSummary()]);
      toast.success("Database started successfully", { id: toastId });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to start database";
      toast.error(message, { id: toastId });
    } finally {
      setIsTogglingLocalDbStatus(false);
    }
  };

  const handlePauseLocalDb = async () => {
    if (!selectedConnection || !selectedConnection.is_local) return;
    setIsTogglingLocalDbStatus(true);
    const toastId = toast.loading("Stopping local database...");
    try {
      await pauseLocalDb(selectedConnection.id);
      await refetchLocalDbStatus();
      toast.success("Database stopped successfully", { id: toastId });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to stop database";
      toast.error(message, { id: toastId });
    } finally {
      setIsTogglingLocalDbStatus(false);
    }
  };

  const sectionDescription: Record<SidebarSection, string> = {
    overview: "Connection summary and quick diagnostics will live here.",
    tables: "Select a table to browse and edit rows.",
    "sql-editor":
      "SQL workspace entrypoint. Use New Query to open /query with this connection selected.",
    settings: "Connection-specific settings will be managed here.",
  };

  // Virtualização da lista de tabelas: renderiza apenas as linhas visíveis.
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const rowVirtualizer = useVirtualizer({
    count: filteredTablesForSchema.length,
    getScrollElement: () => listScrollRef.current,
    estimateSize: () => 32,
    overscan: 10,
  });

  const mainContent =
    isOverviewSection && selectedConnection ? (
      <DatabaseOverview
        connection={selectedConnection}
        schemaSummary={schemaSummary}
        databaseInfo={databaseInfo}
        isLoadingDatabaseInfo={isLoadingDatabaseInfo}
        localDbStatus={isSelectedLocalConnection ? localDbStatus : null}
        isLoadingLocalDbStatus={
          isSelectedLocalConnection ? isLoadingLocalDbStatus : false
        }
        isTogglingLocalDbStatus={
          isSelectedLocalConnection ? isTogglingLocalDbStatus : false
        }
        onNewQuery={handleNewQuery}
        onTestConnection={handleTestConnection}
        onViewTables={handleViewTables}
        onStartLocalDb={handleStartLocalDb}
        onPauseLocalDb={handlePauseLocalDb}
        connectionString={buildConnectionString(selectedConnection)}
        copyConnectionStringFeedback={copyConnectionStringFeedback}
        onCopyConnectionString={handleCopyConnectionString}
      />
    ) : isTablesSection && tableForEditor && selectedConnection ? (
      <TableDataEditor
        connectionId={selectedConnection.id}
        table={tableForEditor}
        tableListRows={tableListRows}
        tableSaveChanges={tableSaveChanges}
        tableTruncate={tableTruncate}
        tableFkLookup={tableFkLookup}
        isSwitchingTable={
          isLoadingTableDetails &&
          selectedTableRef !== null &&
          (selectedTableRef.schema !== tableForEditor.schema ||
            selectedTableRef.name !== tableForEditor.name)
        }
        onOpenRelatedTable={(schemaName, tableName) =>
          setSelectedTableKey(`${schemaName}.${tableName}`)
        }
        onRequestAddColumn={() =>
          setDdlAddColumnTarget({
            schema: tableForEditor.schema,
            name: tableForEditor.name,
          })
        }
        onRequestDropColumn={(columnName) =>
          setDdlDropColumnTarget({
            schema: tableForEditor.schema,
            table: tableForEditor.name,
            column: columnName,
          })
        }
        onRequestRenameColumn={(columnName) =>
          setDdlRenameColumnTarget({
            schema: tableForEditor.schema,
            table: tableForEditor.name,
            column: columnName,
          })
        }
        onRequestAlterColumnType={(column) =>
          setDdlAlterColumnTypeTarget({
            schema: tableForEditor.schema,
            table: tableForEditor.name,
            column: column.name,
            currentType: column.data_type,
          })
        }
        onRequestSetColumnDefault={(column) =>
          setDdlSetColumnDefaultTarget({
            schema: tableForEditor.schema,
            table: tableForEditor.name,
            column: column.name,
            currentDefault: column.column_default,
          })
        }
        onRequestSetColumnNullable={(column) =>
          setDdlSetColumnNullableTarget({
            schema: tableForEditor.schema,
            table: tableForEditor.name,
            column: column.name,
            isNullable: column.is_nullable,
          })
        }
      />
    ) : isTablesSection && selectedConnection && selectedTableRef ? (
      <div className="h-full flex items-center justify-center px-4">
        {isLoadingTableDetails ? (
          <RefreshCw className="h-5 w-5 animate-spin text-muted-foreground" />
        ) : tableDetailsError ? (
          <p className="text-sm text-destructive">
            {tableDetailsError instanceof Error
              ? tableDetailsError.message
              : "Failed to load table details"}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            Loading table details…
          </p>
        )}
      </div>
    ) : isSqlEditorSection && selectedConnection ? (
      <SqlEditor
        connections={connections}
        selectedConnection={selectedConnection.id}
        onSelectConnection={(nextConnectionId) =>
          navigate({
            to: "/database/$connectionId",
            params: { connectionId: nextConnectionId },
          })
        }
        executeQuery={executeQuery}
        showWorkspaceSidebar={false}
        loadRequest={sqlLoadRequest}
      />
    ) : isSettingsSection && selectedConnection ? (
      <DatabaseSettings
        connection={selectedConnection}
        localDb={isSelectedLocalConnection ? (localDbStatus ?? null) : null}
      />
    ) : (
      <div className="h-full flex items-center justify-center px-4">
        <div className="text-center max-w-md">
          <p className="text-sm text-muted-foreground">
            {sectionDescription[activeSection]}
          </p>
        </div>
      </div>
    );

  return (
    <div className="h-full flex flex-col">
      <div className="flex-1 flex min-h-0">
        <aside className="w-11 min-h-0 bg-background border-x border-b rounded-l-lg py-3 px-2 flex flex-col items-center gap-1">
          <Tooltip>
            <TooltipTrigger
              render={
                <Link
                  to="/"
                  className="inline-flex items-center justify-center h-7 w-7 rounded-md hover:bg-muted/60 transition-colors"
                />
              }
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
                  activeSection === "overview"
                    ? "bg-muted"
                    : "hover:bg-muted/60"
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
                  activeSection === "sql-editor"
                    ? "bg-muted"
                    : "hover:bg-muted/60"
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
                  activeSection === "settings"
                    ? "bg-muted"
                    : "hover:bg-muted/60"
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
                render={
                  <Button variant="ghost" size="icon" className="h-7 w-7" />
                }
                onClick={handleNewQuery}
                disabled={quickActionsDisabled}
              >
                <Terminal className="h-4 w-4" />
              </TooltipTrigger>
              <TooltipContent side="right">New Query</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button variant="ghost" size="icon" className="h-7 w-7" />
                }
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
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    className={`h-7 w-7 ${copyFeedback === "copied" ? "text-muted-foreground" : ""}`}
                  />
                }
                onClick={handleCopyConnection}
                disabled={quickActionsDisabled}
              >
                <Copy className="h-4 w-4" />
              </TooltipTrigger>
              <TooltipContent side="right">
                {copyFeedback === "copied"
                  ? "Copied!"
                  : copyFeedback === "failed"
                    ? "Copy failed"
                    : "Copy Connection"}
              </TooltipContent>
            </Tooltip>
          </div>
        </aside>

        {isTablesSection ? (
          <ResizablePanelGroup className="min-w-0 flex-1">
            <ResizablePanel
              defaultSize={230}
              minSize={230}
              maxSize={380}
              className="min-w-0"
            >
              <aside className="h-full min-h-0 border-x border-b bg-background/95 px-3 py-3 overflow-hidden flex flex-col">
                <div className="flex items-center justify-between mb-3">
                  <p className="text-sm font-medium">Tables</p>
                  <div className="flex items-center gap-1">
                    {isLoadingSchema && (
                      <RefreshCw className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                    )}
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6"
                            disabled={!selectedSchema}
                          />
                        }
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" side="bottom">
                        <DropdownMenuItem
                          onClick={() => setIsCreateSchemaOpen(true)}
                        >
                          <Database className="h-3.5 w-3.5" />
                          Create schema
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => setIsCreateTableOpen(true)}
                        >
                          <Table2 className="h-3.5 w-3.5" />
                          Create table
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => setIsCreateIndexOpen(true)}
                          disabled={!selectedTableRef}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          Create index
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          onClick={() => setIsImportCsvOpen(true)}
                          disabled={!selectedTableRef}
                        >
                          <Terminal className="h-3.5 w-3.5" />
                          Import CSV
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>

                {schemaSummary &&
                  schemaSummary.schemas.length > 0 &&
                  selectedSchema && (
                    <Select
                      value={selectedSchema}
                      onValueChange={(value) => {
                        if (value) {
                          setSelectedSchema(value);
                          const firstTable = tablesBySchema.find(
                            ([s]) => s === value,
                          )?.[1][0];
                          setSelectedTableKey(
                            firstTable
                              ? `${firstTable.schema}.${firstTable.name}`
                              : null,
                          );
                          try {
                            localStorage.setItem(
                              `schema:${connectionId}`,
                              value,
                            );
                          } catch {}
                        }
                      }}
                    >
                      <SelectTrigger className="w-full mb-3" size="sm">
                        <SelectValue placeholder="Select schema..." />
                        {selectedSchema && selectedSchemaTableCount > 0 && (
                          <Badge
                            variant="secondary"
                            className="ml-1.5 mr-0.5 h-4 min-w-4 px-1 text-[10px] tabular-nums"
                          >
                            {selectedSchemaTableCount}
                          </Badge>
                        )}
                      </SelectTrigger>
                      <SelectContent>
                        {schemaSummary.schemas.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}

                <Input
                  value={tableSearch}
                  onChange={(event) => setTableSearch(event.target.value)}
                  placeholder="Search table..."
                  className="mb-3"
                />

                {schemaError && (
                  <p className="text-xs text-destructive mb-2">{schemaError}</p>
                )}

                {!isLoadingSchema &&
                  filteredTablesForSchema.length === 0 &&
                  !schemaError && (
                    <p className="text-xs text-muted-foreground">
                      {selectedSchema
                        ? `No tables in ${selectedSchema}.`
                        : "No schema selected."}
                    </p>
                  )}

                <div
                  ref={listScrollRef}
                  className="flex-1 overflow-auto overscroll-y-contain -mx-1 px-1"
                >
                  <div
                    style={{
                      height: `${rowVirtualizer.getTotalSize()}px`,
                      width: "100%",
                      position: "relative",
                    }}
                  >
                    {rowVirtualizer.getVirtualItems().map((virtualRow) => {
                      const table = filteredTablesForSchema[virtualRow.index];
                      if (!table) return null;
                      const key = `${table.schema}.${table.name}`;
                      const isSelected = selectedTableKey === key;
                      return (
                        <ContextMenu key={key}>
                          <ContextMenuTrigger
                            render={
                              <button
                                type="button"
                                onClick={() => setSelectedTableKey(key)}
                                onMouseEnter={() =>
                                  prefetchTable(table.schema, table.name)
                                }
                                onFocus={() =>
                                  prefetchTable(table.schema, table.name)
                                }
                                className={`absolute top-0 left-0 w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors ${
                                  isSelected ? "bg-muted" : "hover:bg-muted/60"
                                }`}
                                style={{
                                  height: `${virtualRow.size}px`,
                                  transform: `translateY(${virtualRow.start}px)`,
                                }}
                              >
                                <Table2 className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                                <span className="flex-1 truncate">
                                  {table.name}
                                </span>
                                {table.has_rls ? (
                                  <Lock className="h-3 w-3 text-cyan-500" />
                                ) : (
                                  <LockOpen className="h-3 w-3 text-muted-foreground/30" />
                                )}
                              </button>
                            }
                          />
                          <ContextMenuContent>
                            <ContextMenuItem
                              onClick={() =>
                                setDdlRenameTarget({
                                  schema: table.schema,
                                  name: table.name,
                                })
                              }
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Rename table
                            </ContextMenuItem>
                            <ContextMenuSeparator />
                            <ContextMenuItem
                              variant="destructive"
                              onClick={() =>
                                setDdlDropTarget({
                                  schema: table.schema,
                                  name: table.name,
                                })
                              }
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Drop table
                            </ContextMenuItem>
                          </ContextMenuContent>
                        </ContextMenu>
                      );
                    })}
                  </div>
                </div>
              </aside>
            </ResizablePanel>

            <ResizableHandle withHandle />

            <ResizablePanel defaultSize={76} minSize={35} className="min-w-0">
              <main className="h-full min-w-0 min-h-0 bg-background border-x border-b rounded-r-lg overflow-hidden">
                {mainContent}
              </main>
            </ResizablePanel>
          </ResizablePanelGroup>
        ) : (
          <>
            {isSqlEditorSection && (
              <SqlWorkspaceSidebar
                connectionId={selectedConnection?.id ?? null}
                connectionName={selectedConnection?.name ?? "main"}
                onLoadFromSaved={handleLoadSaved}
                onLoadFromHistory={handleLoadHistory}
                onNewQuery={handleNewSql}
              />
            )}

            <main className="flex-1 min-w-0 min-h-0 bg-background border-x border-b rounded-r-lg overflow-hidden">
              {mainContent}
            </main>
          </>
        )}
      </div>

      {/* DDL dialogs — renderizados fora do layout flex pra não afetar o grid */}
      {selectedConnection && selectedSchema && (
        <CreateTableDialog
          isOpen={isCreateTableOpen}
          onClose={() => setIsCreateTableOpen(false)}
          connectionId={selectedConnection.id}
          schema={selectedSchema}
          createTable={createTable}
          onSuccess={() => {
            void handleDdlSuccess();
          }}
        />
      )}
      {selectedConnection && ddlDropTarget && (
        <DropTableDialog
          isOpen
          onClose={() => setDdlDropTarget(null)}
          connectionId={selectedConnection.id}
          schema={ddlDropTarget.schema}
          tableName={ddlDropTarget.name}
          dropTable={dropTable}
          onSuccess={() => {
            void handleDropTableSuccess(
              `${ddlDropTarget.schema}.${ddlDropTarget.name}`,
            );
          }}
        />
      )}
      {selectedConnection && ddlRenameTarget && (
        <RenameTableDialog
          isOpen
          onClose={() => setDdlRenameTarget(null)}
          connectionId={selectedConnection.id}
          schema={ddlRenameTarget.schema}
          currentName={ddlRenameTarget.name}
          renameTable={renameTable}
          onSuccess={() => {
            // Nome novo é capturado dentro do dialog via setState local; aqui
            // só conseguimos o antigo. Após o refetch, o listener do schema
            // summary vai sincronizar a sidebar. Mantemos a seleção antiga
            // invalidada implicitamente pelo handleDdlSuccess; se o usuário
            // quiser ver a nova tabela, basta clicar nela.
            void handleRenameTableSuccess(
              `${ddlRenameTarget.schema}.${ddlRenameTarget.name}`,
              `${ddlRenameTarget.schema}.${ddlRenameTarget.name}`,
            );
          }}
        />
      )}
      {selectedConnection && ddlAddColumnTarget && (
        <AddColumnDialog
          isOpen
          onClose={() => setDdlAddColumnTarget(null)}
          connectionId={selectedConnection.id}
          schema={ddlAddColumnTarget.schema}
          tableName={ddlAddColumnTarget.name}
          addColumn={addColumn}
          onSuccess={() => {
            void handleDdlSuccess();
          }}
        />
      )}
      {selectedConnection && ddlDropColumnTarget && (
        <DropColumnDialog
          isOpen
          onClose={() => setDdlDropColumnTarget(null)}
          connectionId={selectedConnection.id}
          schema={ddlDropColumnTarget.schema}
          tableName={ddlDropColumnTarget.table}
          columnName={ddlDropColumnTarget.column}
          dropColumn={dropColumn}
          onSuccess={() => {
            void handleDdlSuccess();
          }}
        />
      )}
      {selectedConnection && ddlRenameColumnTarget && (
        <RenameColumnDialog
          isOpen
          onClose={() => setDdlRenameColumnTarget(null)}
          connectionId={selectedConnection.id}
          schema={ddlRenameColumnTarget.schema}
          tableName={ddlRenameColumnTarget.table}
          currentName={ddlRenameColumnTarget.column}
          renameColumn={renameColumn}
          onSuccess={() => {
            void handleDdlSuccess();
          }}
        />
      )}
      {selectedConnection && ddlAlterColumnTypeTarget && (
        <AlterColumnTypeDialog
          isOpen
          onClose={() => setDdlAlterColumnTypeTarget(null)}
          connectionId={selectedConnection.id}
          schema={ddlAlterColumnTypeTarget.schema}
          tableName={ddlAlterColumnTypeTarget.table}
          columnName={ddlAlterColumnTypeTarget.column}
          currentType={ddlAlterColumnTypeTarget.currentType}
          alterColumnType={alterColumnType}
          onSuccess={() => {
            void handleDdlSuccess();
          }}
        />
      )}
      {selectedConnection && ddlSetColumnDefaultTarget && (
        <SetColumnDefaultDialog
          isOpen
          onClose={() => setDdlSetColumnDefaultTarget(null)}
          connectionId={selectedConnection.id}
          schema={ddlSetColumnDefaultTarget.schema}
          tableName={ddlSetColumnDefaultTarget.table}
          columnName={ddlSetColumnDefaultTarget.column}
          currentDefault={ddlSetColumnDefaultTarget.currentDefault}
          setColumnDefault={setColumnDefault}
          onSuccess={() => {
            void handleDdlSuccess();
          }}
        />
      )}
      {selectedConnection && ddlSetColumnNullableTarget && (
        <SetColumnNullableDialog
          isOpen
          onClose={() => setDdlSetColumnNullableTarget(null)}
          connectionId={selectedConnection.id}
          schema={ddlSetColumnNullableTarget.schema}
          tableName={ddlSetColumnNullableTarget.table}
          columnName={ddlSetColumnNullableTarget.column}
          isCurrentlyNullable={ddlSetColumnNullableTarget.isNullable}
          setColumnNullable={setColumnNullable}
          onSuccess={() => {
            void handleDdlSuccess();
          }}
        />
      )}
      {selectedConnection && selectedSchema && (
        <CreateSchemaDialog
          isOpen={isCreateSchemaOpen}
          onClose={() => setIsCreateSchemaOpen(false)}
          connectionId={selectedConnection.id}
          createSchema={createSchema}
          onSuccess={() => {
            void handleDdlSuccess();
          }}
        />
      )}
      {selectedConnection && selectedSchema && (
        <CreateIndexDialog
          isOpen={isCreateIndexOpen}
          onClose={() => setIsCreateIndexOpen(false)}
          connectionId={selectedConnection.id}
          schema={selectedSchema}
          defaultTableName={selectedTableRef?.name ?? ""}
          createIndex={createIndex}
          onSuccess={() => {
            void handleDdlSuccess();
          }}
        />
      )}
      {selectedConnection && selectedSchema && (
        <ImportCsvDialog
          isOpen={isImportCsvOpen}
          onClose={() => setIsImportCsvOpen(false)}
          connectionId={selectedConnection.id}
          schema={selectedSchema}
          defaultTableName={selectedTableRef?.name ?? ""}
          tableSaveChanges={tableSaveChanges}
          onSuccess={() => {
            void handleDdlSuccess();
          }}
        />
      )}
    </div>
  );
}
