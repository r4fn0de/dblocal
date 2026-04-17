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

export type DbSourceKind = "remote" | "local";

export interface DbSourceIdentity {
  readonly kind: DbSourceKind;
  readonly id: string;
  readonly label: string;
}

/**
 * Contract invariants not expressible in TypeScript:
 * - All methods throw `Error` with human-readable messages (shown in UI toasts).
 * - Null values are `null`, never `undefined` (matches Rust JSON boundary).
 * - `tableSaveChanges` is transactional: all-or-nothing.
 * - `QueryResult.rows[i]` order must align with `QueryResult.columns` order.
 */
export interface DbSource {
  readonly identity: DbSourceIdentity;

  executeQuery(sql: string): Promise<QueryResult>;

  getSchema(): Promise<DatabaseSchema>;
  getSchemaSummary(): Promise<SchemaSummary>;
  getTableDetails(schema: string, table: string): Promise<SchemaTableDetails>;

  tableListRows(input: ListRowsInput): Promise<TableRowsResponse>;
  tableSaveChanges(input: SaveChangesInput): Promise<SaveChangesResponse>;
  tableTruncate(tableRef: TableRef): Promise<void>;
  tableFkLookup(input: FkLookupInput): Promise<FkLookupResponse>;
}

export class DbSourceUnsupportedError extends Error {
  constructor(
    public readonly kind: DbSourceKind,
    public readonly method: string,
  ) {
    super(`Operation "${method}" is not supported by ${kind} database source`);
    this.name = "DbSourceUnsupportedError";
  }
}
