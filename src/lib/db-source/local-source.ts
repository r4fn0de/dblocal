import type { PGlite } from "@electric-sql/pglite";
import type {
  ColumnMeta,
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

export interface LocalDbSourceConfig {
  dbId: string;
  label: string;
  getDb: () => Promise<PGlite>;
}

export class LocalDbSource implements DbSource {
  readonly identity: DbSourceIdentity;
  private readonly getDb: () => Promise<PGlite>;

  constructor(config: LocalDbSourceConfig) {
    this.identity = { kind: "local", id: config.dbId, label: config.label };
    this.getDb = config.getDb;
  }

  async executeQuery(sql: string): Promise<QueryResult> {
    const db = await this.getDb();
    try {
      const result = await db.query(sql);
      const columns: ColumnMeta[] = result.fields.map((field) => ({
        name: field.name,
        type_name: String(field.dataTypeID),
      }));
      const rows = result.rows.map((row) =>
        result.fields.map((field) => {
          const typedRow = row as Record<string, unknown>;
          const value = typedRow[field.name];
          if (value === null || value === undefined) return null;
          if (value instanceof Date) return value.toISOString();
          if (typeof value === "bigint") return Number(value);
          return value;
        }),
      );
      return { columns, rows, row_count: rows.length };
    } catch (err) {
      throw new Error(err instanceof Error ? err.message : "Query failed");
    }
  }

  getSchema(): Promise<DatabaseSchema> {
    throw new DbSourceUnsupportedError("local", "getSchema");
  }

  getSchemaSummary(): Promise<SchemaSummary> {
    throw new DbSourceUnsupportedError("local", "getSchemaSummary");
  }

  getTableDetails(
    _schema: string,
    _table: string,
  ): Promise<SchemaTableDetails> {
    throw new DbSourceUnsupportedError("local", "getTableDetails");
  }

  tableListRows(_input: ListRowsInput): Promise<TableRowsResponse> {
    throw new DbSourceUnsupportedError("local", "tableListRows");
  }

  tableSaveChanges(_input: SaveChangesInput): Promise<SaveChangesResponse> {
    throw new DbSourceUnsupportedError("local", "tableSaveChanges");
  }

  tableTruncate(_tableRef: TableRef): Promise<void> {
    throw new DbSourceUnsupportedError("local", "tableTruncate");
  }

  tableFkLookup(_input: FkLookupInput): Promise<FkLookupResponse> {
    throw new DbSourceUnsupportedError("local", "tableFkLookup");
  }
}
