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
