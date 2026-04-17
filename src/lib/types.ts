export type SslMode =
  | "disable"
  | "prefer"
  | "require"
  | "verify_ca"
  | "verify_full";

export interface Connection {
  id: string;
  name: string;
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  ssl_mode: SslMode;
  url?: string;
  /** True for local databases created with postgresql_embedded */
  is_local?: boolean;
  /** Connection string for local DBs (not stored in secure storage) */
  connection_string?: string;
  /** Requested PostgreSQL version (for local DBs) */
  postgres_version?: string;
  /** Optional visual tag for quick grouping */
  tag?: string;
  /** Optional color (hex) to identify the connection */
  color?: string;
  /** Local DB creation preference to start automatically */
  local_auto_start?: boolean;
}

export type ConnectionInput = Omit<Connection, "id"> & {
  id?: string;
};

export interface LocalDbInfo {
  id: string;
  name: string;
  database_name: string;
  username: string;
  running: boolean;
  port: number | null;
  connection_string: string;
  postgres_version?: string;
  externally_connectable: boolean;
  external_host: string;
  external_port: number | null;
  auto_start: boolean;
}

// Tipos para resultado de query SQL
export interface ColumnMeta {
  name: string;
  type_name: string;
}

export interface QueryResult {
  columns: ColumnMeta[];
  rows: unknown[][];
  row_count: number;
}

// Tipos para Schema Browser
export interface SchemaColumn {
  name: string;
  data_type: string;
  /**
   * `udt_name` de `information_schema.columns`.
   * Útil para distinguir arrays (`_int4`, `_text`, …), enums (nome do enum)
   * e outros tipos que aparecem genéricos como `ARRAY`/`USER-DEFINED` em `data_type`.
   */
  udt_name?: string | null;
  is_nullable: boolean;
  column_default: string | null;
}

export interface SchemaIndex {
  name: string;
  is_unique: boolean;
  is_primary: boolean;
  column_names: string[];
}

export interface SchemaForeignKey {
  name: string;
  column_name: string;
  referenced_schema?: string;
  referenced_table: string;
  referenced_column: string;
}

export interface SchemaPolicy {
  name: string;
  kind: string;
  roles: string[];
  using_expr: string | null;
  with_check_expr: string | null;
}

export interface SchemaTable {
  name: string;
  schema: string;
  columns: SchemaColumn[];
  indexes: SchemaIndex[];
  foreign_keys: SchemaForeignKey[];
  has_rls: boolean;
  rls_policies: SchemaPolicy[];
}

export interface DatabaseSchema {
  schemas: string[];
  tables: SchemaTable[];
}

/** Tabela "leve" usada na sidebar — sem colunas/índices/FKs. */
export interface SchemaTableSummary {
  name: string;
  schema: string;
  has_rls: boolean;
}

/** Resumo de schema: apenas nomes de schemas e tabelas. */
export interface SchemaSummary {
  schemas: string[];
  tables: SchemaTableSummary[];
}

/** Detalhes de uma única tabela, buscados sob demanda. */
export interface SchemaTableDetails {
  name: string;
  schema: string;
  has_rls: boolean;
  columns: SchemaColumn[];
  indexes: SchemaIndex[];
  foreign_keys: SchemaForeignKey[];
  rls_policies: SchemaPolicy[];
}

export interface TableRef {
  connectionId: string;
  schema: string;
  table: string;
}

export interface TableSort {
  column: string;
  direction: "asc" | "desc";
}

export interface TableFilter {
  column: string;
  operator:
    | "eq"
    | "neq"
    | "contains"
    | "starts_with"
    | "ends_with"
    | "gt"
    | "gte"
    | "lt"
    | "lte"
    | "is_null"
    | "is_not_null";
  value?: unknown;
}

export interface ListRowsInput {
  tableRef: TableRef;
  page: number;
  pageSize: number;
  sort: TableSort[];
  filters: TableFilter[];
}

export interface TablePageInfo {
  page: number;
  pageSize: number;
}

export interface TableForeignKeyMeta {
  name: string;
  column_name: string;
  referenced_schema: string;
  referenced_table: string;
  referenced_column: string;
}

export interface TableRowsResponse {
  columns: ColumnMeta[];
  rows: Record<string, unknown>[];
  primaryKey: string[];
  foreignKeys: TableForeignKeyMeta[];
  pageInfo: TablePageInfo;
  totalEstimate: number;
}

export interface TableUpdateChange {
  primaryKey: Record<string, unknown>;
  changes: Record<string, unknown>;
}

export interface TableDeleteChange {
  primaryKey: Record<string, unknown>;
}

export interface SaveChangesInput {
  tableRef: TableRef;
  inserts: Record<string, unknown>[];
  updates: TableUpdateChange[];
  deletes: TableDeleteChange[];
}

export interface SaveChangesResponse {
  inserted: number;
  updated: number;
  deleted: number;
}

export interface FkLookupInput {
  tableRef: TableRef;
  column: string;
  query: string;
  page: number;
  pageSize: number;
}

export interface FkLookupOption {
  value: unknown;
  label: string;
}

export interface FkLookupResponse {
  options: FkLookupOption[];
  hasMore: boolean;
}

export interface SqlEditorDocument {
  id: string | null;
  title: string;
  sql: string;
  connectionId: string | null;
  updatedAt: string;
}

export interface SqlSavedQuery {
  id: string;
  title: string;
  sql: string;
  connectionId: string;
  updatedAt: string;
}

export interface SqlHistoryEntry {
  id: string;
  connectionId: string;
  sqlPreview: string;
  executedSql: string;
  status: "success" | "error";
  rowCount: number;
  durationMs: number;
  createdAt: string;
  errorMessage?: string;
}

export interface SqlExecutionLog {
  id: string;
  level: "info" | "success" | "error";
  message: string;
  createdAt: string;
  durationMs?: number;
  rowCount?: number;
}

export interface DatabaseInfo {
  version: string;
  encoding: string;
  timezone: string;
  size?: string;
}
