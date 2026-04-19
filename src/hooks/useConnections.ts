import { invoke } from "@tauri-apps/api/core";
import { useCallback, useEffect, useState } from "react";
import type {
  AddColumnInput,
  AlterColumnTypeInput,
  Connection,
  ConnectionInput,
  CreateIndexInput,
  CreateSchemaInput,
  CreateTableInput,
  DatabaseInfo,
  DatabaseSchema,
  DdlResult,
  DropColumnInput,
  DropIndexInput,
  DropTableInput,
  FkLookupInput,
  FkLookupResponse,
  ListRowsInput,
  QueryResult,
  RenameColumnInput,
  RenameTableInput,
  SaveChangesInput,
  SaveChangesResponse,
  SchemaSummary,
  SchemaTableDetails,
  SetColumnDefaultInput,
  SetColumnNullableInput,
  TableRef,
  TableRowsResponse,
} from "@/lib/types";

interface UseConnectionsReturn {
  connections: Connection[];
  isLoading: boolean;
  error: string | null;
  refetch: () => Promise<void>;
  saveConnection: (connection: ConnectionInput) => Promise<void>;
  deleteConnection: (
    id: string,
    options?: { refresh?: boolean },
  ) => Promise<void>;
  testConnection: (connection: ConnectionInput) => Promise<boolean>;
  getConnection: (id: string) => Promise<Connection | null>;
  executeQuery: (connectionId: string, sql: string) => Promise<QueryResult>;
  getSchema: (connectionId: string) => Promise<DatabaseSchema>;
  getSchemaSummary: (connectionId: string) => Promise<SchemaSummary>;
  getTableDetails: (
    connectionId: string,
    schema: string,
    table: string,
  ) => Promise<SchemaTableDetails>;
  tableListRows: (input: ListRowsInput) => Promise<TableRowsResponse>;
  tableSaveChanges: (input: SaveChangesInput) => Promise<SaveChangesResponse>;
  tableTruncate: (tableRef: TableRef) => Promise<void>;
  tableFkLookup: (input: FkLookupInput) => Promise<FkLookupResponse>;
  getDatabaseInfo: (connectionId: string) => Promise<DatabaseInfo>;
  // DDL
  createTable: (input: CreateTableInput) => Promise<DdlResult>;
  dropTable: (input: DropTableInput) => Promise<DdlResult>;
  renameTable: (input: RenameTableInput) => Promise<DdlResult>;
  addColumn: (input: AddColumnInput) => Promise<DdlResult>;
  dropColumn: (input: DropColumnInput) => Promise<DdlResult>;
  renameColumn: (input: RenameColumnInput) => Promise<DdlResult>;
  alterColumnType: (input: AlterColumnTypeInput) => Promise<DdlResult>;
  setColumnNullable: (input: SetColumnNullableInput) => Promise<DdlResult>;
  setColumnDefault: (input: SetColumnDefaultInput) => Promise<DdlResult>;
  createIndex: (input: CreateIndexInput) => Promise<DdlResult>;
  dropIndex: (input: DropIndexInput) => Promise<DdlResult>;
  createSchema: (input: CreateSchemaInput) => Promise<DdlResult>;
}

export function useConnections(): UseConnectionsReturn {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchConnections = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await invoke<Connection[]>("list_connections_command");
      setConnections(result);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to fetch connections",
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchConnections().catch((err: Error) => setError(err.message));
  }, [fetchConnections]);

  const saveConnection = useCallback(
    async (connection: ConnectionInput) => {
      try {
        await invoke("save_connection_command", { connection });
        await fetchConnections();
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to save connection",
        );
      }
    },
    [fetchConnections],
  );

  const deleteConnection = useCallback(
    async (id: string, options?: { refresh?: boolean }) => {
      try {
        await invoke("delete_connection_command", { id });
        if (options?.refresh ?? true) {
          await fetchConnections();
        }
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to delete connection",
        );
      }
    },
    [fetchConnections],
  );

  const testConnection = useCallback(
    async (connection: ConnectionInput): Promise<boolean> => {
      try {
        const result = await invoke<boolean>("test_connection", { connection });
        return result;
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Connection test failed",
        );
      }
    },
    [],
  );

  const getConnection = useCallback(
    async (id: string): Promise<Connection | null> => {
      try {
        const result = await invoke<Connection>("get_connection_command", {
          id,
        });
        return result;
      } catch {
        return null;
      }
    },
    [],
  );

  const executeQuery = useCallback(
    async (connectionId: string, sql: string): Promise<QueryResult> => {
      try {
        const result = await invoke<QueryResult>("execute_query", {
          connectionId,
          sql,
        });
        return result;
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Query execution failed",
        );
      }
    },
    [],
  );

  const getSchema = useCallback(
    async (connectionId: string): Promise<DatabaseSchema> => {
      try {
        const result = await invoke<DatabaseSchema>("get_schema_command", {
          connectionId,
        });
        return result;
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to fetch schema",
        );
      }
    },
    [],
  );

  const getSchemaSummary = useCallback(
    async (connectionId: string): Promise<SchemaSummary> => {
      try {
        return await invoke<SchemaSummary>("get_schema_summary_command", {
          connectionId,
        });
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to fetch schema summary",
        );
      }
    },
    [],
  );

  const getTableDetails = useCallback(
    async (
      connectionId: string,
      schema: string,
      table: string,
    ): Promise<SchemaTableDetails> => {
      try {
        return await invoke<SchemaTableDetails>("get_table_details_command", {
          connectionId,
          schema,
          table,
        });
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to fetch table details",
        );
      }
    },
    [],
  );

  const tableListRows = useCallback(
    async (input: ListRowsInput): Promise<TableRowsResponse> => {
      try {
        return await invoke<TableRowsResponse>("table_list_rows", { input });
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to list table rows",
        );
      }
    },
    [],
  );

  const tableSaveChanges = useCallback(
    async (input: SaveChangesInput): Promise<SaveChangesResponse> => {
      try {
        return await invoke<SaveChangesResponse>("table_save_changes", {
          input,
        });
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to save table changes",
        );
      }
    },
    [],
  );

  const tableTruncate = useCallback(
    async (tableRef: TableRef): Promise<void> => {
      try {
        await invoke("table_truncate", { tableRef });
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to truncate table",
        );
      }
    },
    [],
  );

  const tableFkLookup = useCallback(
    async (input: FkLookupInput): Promise<FkLookupResponse> => {
      try {
        return await invoke<FkLookupResponse>("table_fk_lookup", { input });
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to lookup foreign keys",
        );
      }
    },
    [],
  );

  const getDatabaseInfo = useCallback(
    async (connectionId: string): Promise<DatabaseInfo> => {
      try {
        return await invoke<DatabaseInfo>("get_database_info", {
          connectionId,
        });
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to fetch database info",
        );
      }
    },
    [],
  );

  // ============================================================
  // DDL wrappers
  //
  // Todos recebem `input` camelCase e são traduzidos pelo Tauri para
  // snake_case no Rust via serde `rename`. Erros do backend (prefixados com
  // `VALIDATION_ERROR:` ou `Database error:`) são propagados intactos para
  // a UI exibir em toasts.
  // ============================================================

  const createTable = useCallback(
    async (input: CreateTableInput): Promise<DdlResult> => {
      try {
        return await invoke<DdlResult>("create_table", { input });
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to create table",
        );
      }
    },
    [],
  );

  const dropTable = useCallback(
    async (input: DropTableInput): Promise<DdlResult> => {
      try {
        return await invoke<DdlResult>("drop_table", { input });
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to drop table",
        );
      }
    },
    [],
  );

  const renameTable = useCallback(
    async (input: RenameTableInput): Promise<DdlResult> => {
      try {
        return await invoke<DdlResult>("rename_table", { input });
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to rename table",
        );
      }
    },
    [],
  );

  const addColumn = useCallback(
    async (input: AddColumnInput): Promise<DdlResult> => {
      try {
        return await invoke<DdlResult>("add_column", { input });
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to add column",
        );
      }
    },
    [],
  );

  const dropColumn = useCallback(
    async (input: DropColumnInput): Promise<DdlResult> => {
      try {
        return await invoke<DdlResult>("drop_column", { input });
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to drop column",
        );
      }
    },
    [],
  );

  const renameColumn = useCallback(
    async (input: RenameColumnInput): Promise<DdlResult> => {
      try {
        return await invoke<DdlResult>("rename_column", { input });
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to rename column",
        );
      }
    },
    [],
  );

  const alterColumnType = useCallback(
    async (input: AlterColumnTypeInput): Promise<DdlResult> => {
      try {
        return await invoke<DdlResult>("alter_column_type", { input });
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to alter column type",
        );
      }
    },
    [],
  );

  const setColumnNullable = useCallback(
    async (input: SetColumnNullableInput): Promise<DdlResult> => {
      try {
        return await invoke<DdlResult>("set_column_nullable", { input });
      } catch (err) {
        throw new Error(
          err instanceof Error
            ? err.message
            : "Failed to update column nullable constraint",
        );
      }
    },
    [],
  );

  const setColumnDefault = useCallback(
    async (input: SetColumnDefaultInput): Promise<DdlResult> => {
      try {
        return await invoke<DdlResult>("set_column_default", { input });
      } catch (err) {
        throw new Error(
          err instanceof Error
            ? err.message
            : "Failed to update column default",
        );
      }
    },
    [],
  );

  const createIndex = useCallback(
    async (input: CreateIndexInput): Promise<DdlResult> => {
      try {
        return await invoke<DdlResult>("create_index", { input });
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to create index",
        );
      }
    },
    [],
  );

  const dropIndex = useCallback(
    async (input: DropIndexInput): Promise<DdlResult> => {
      try {
        return await invoke<DdlResult>("drop_index", { input });
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to drop index",
        );
      }
    },
    [],
  );

  const createSchema = useCallback(
    async (input: CreateSchemaInput): Promise<DdlResult> => {
      try {
        return await invoke<DdlResult>("create_schema", { input });
      } catch (err) {
        throw new Error(
          err instanceof Error ? err.message : "Failed to create schema",
        );
      }
    },
    [],
  );

  return {
    connections,
    isLoading,
    error,
    refetch: fetchConnections,
    saveConnection,
    deleteConnection,
    testConnection,
    getConnection,
    executeQuery,
    getSchema,
    getSchemaSummary,
    getTableDetails,
    tableListRows,
    tableSaveChanges,
    tableTruncate,
    tableFkLookup,
    getDatabaseInfo,
    createTable,
    dropTable,
    renameTable,
    addColumn,
    dropColumn,
    renameColumn,
    alterColumnType,
    setColumnNullable,
    setColumnDefault,
    createIndex,
    dropIndex,
    createSchema,
  };
}
