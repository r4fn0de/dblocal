export interface LocalDbMeta {
  id: string;
  name: string;
  createdAt: string;
  lastOpenedAt: string | null;
}

export const LEGACY_DB_ID = "legacy-default";
export const LEGACY_DB_INDEXED_NAME = "dblocal";
