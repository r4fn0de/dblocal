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
}

export type ConnectionInput = Omit<Connection, "id"> & {
  id?: string;
};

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
  referenced_table: string;
  referenced_column: string;
}

export interface SchemaTable {
  name: string;
  schema: string;
  columns: SchemaColumn[];
  indexes: SchemaIndex[];
  foreign_keys: SchemaForeignKey[];
}

export interface DatabaseSchema {
  schemas: string[];
  tables: SchemaTable[];
}
