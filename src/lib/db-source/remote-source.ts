import { invoke } from "@tauri-apps/api/core";
import type {
  DatabaseSchema,
  FkLookupInput,
  FkLookupResponse,
  ListRowsInput,
  QueryResult,
  SaveChangesInput,
  SaveChangesResponse,
  SchemaSummary,
  SchemaTableDetails,
  TableRef,
  TableRowsResponse,
} from "@/lib/types";
import type { DbSource, DbSourceIdentity } from "./types";

function rethrow(action: string, err: unknown): never {
  throw new Error(err instanceof Error ? err.message : `Failed to ${action}`);
}

export interface RemoteDbSourceConfig {
  connectionId: string;
  label: string;
}

export class RemoteDbSource implements DbSource {
  readonly identity: DbSourceIdentity;

  constructor(config: RemoteDbSourceConfig) {
    this.identity = {
      kind: "remote",
      id: config.connectionId,
      label: config.label,
    };
  }

  async executeQuery(sql: string): Promise<QueryResult> {
    try {
      return await invoke<QueryResult>("execute_query", {
        connectionId: this.identity.id,
        sql,
      });
    } catch (err) {
      rethrow("execute query", err);
    }
  }

  async getSchema(): Promise<DatabaseSchema> {
    try {
      return await invoke<DatabaseSchema>("get_schema_command", {
        connectionId: this.identity.id,
      });
    } catch (err) {
      rethrow("fetch schema", err);
    }
  }

  async getSchemaSummary(): Promise<SchemaSummary> {
    try {
      return await invoke<SchemaSummary>("get_schema_summary_command", {
        connectionId: this.identity.id,
      });
    } catch (err) {
      rethrow("fetch schema summary", err);
    }
  }

  async getTableDetails(
    schema: string,
    table: string,
  ): Promise<SchemaTableDetails> {
    try {
      return await invoke<SchemaTableDetails>("get_table_details_command", {
        connectionId: this.identity.id,
        schema,
        table,
      });
    } catch (err) {
      rethrow("fetch table details", err);
    }
  }

  async tableListRows(input: ListRowsInput): Promise<TableRowsResponse> {
    try {
      return await invoke<TableRowsResponse>("table_list_rows", { input });
    } catch (err) {
      rethrow("list table rows", err);
    }
  }

  async tableSaveChanges(
    input: SaveChangesInput,
  ): Promise<SaveChangesResponse> {
    try {
      return await invoke<SaveChangesResponse>("table_save_changes", { input });
    } catch (err) {
      rethrow("save table changes", err);
    }
  }

  async tableTruncate(tableRef: TableRef): Promise<void> {
    try {
      await invoke("table_truncate", { tableRef });
    } catch (err) {
      rethrow("truncate table", err);
    }
  }

  async tableFkLookup(input: FkLookupInput): Promise<FkLookupResponse> {
    try {
      return await invoke<FkLookupResponse>("table_fk_lookup", { input });
    } catch (err) {
      rethrow("lookup foreign keys", err);
    }
  }
}
