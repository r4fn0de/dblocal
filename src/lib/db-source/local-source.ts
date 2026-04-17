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
import {
  type DbSource,
  type DbSourceIdentity,
  DbSourceUnsupportedError,
} from "./types";

function rethrow(action: string, err: unknown): never {
  throw new Error(err instanceof Error ? err.message : `Failed to ${action}`);
}

export interface LocalDbSourceConfig {
  dbId: string;
  label: string;
}

export class LocalDbSource implements DbSource {
  readonly identity: DbSourceIdentity;

  constructor(config: LocalDbSourceConfig) {
    this.identity = { kind: "local", id: config.dbId, label: config.label };
  }

  async executeQuery(sql: string): Promise<QueryResult> {
    try {
      return await invoke<QueryResult>("execute_local_query", {
        id: this.identity.id,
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
      return await invoke<TableRowsResponse>("table_list_rows", {
        connectionId: this.identity.id,
        ...input,
      });
    } catch (err) {
      rethrow("list rows", err);
    }
  }

  async tableSaveChanges(input: SaveChangesInput): Promise<SaveChangesResponse> {
    try {
      return await invoke<SaveChangesResponse>("table_save_changes", {
        connectionId: this.identity.id,
        ...input,
      });
    } catch (err) {
      rethrow("save changes", err);
    }
  }

  async tableTruncate(tableRef: TableRef): Promise<void> {
    try {
      return await invoke<void>("table_truncate", {
        connectionId: this.identity.id,
        tableRef,
      });
    } catch (err) {
      rethrow("truncate table", err);
    }
  }

  async tableFkLookup(input: FkLookupInput): Promise<FkLookupResponse> {
    try {
      return await invoke<FkLookupResponse>("table_fk_lookup", {
        connectionId: this.identity.id,
        ...input,
      });
    } catch (err) {
      rethrow("fk lookup", err);
    }
  }
}