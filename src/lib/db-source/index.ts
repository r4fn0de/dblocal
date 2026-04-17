export { LocalDbSource, type LocalDbSourceConfig } from "./local-source";

export { RemoteDbSource, type RemoteDbSourceConfig } from "./remote-source";
export {
  type DbSource,
  type DbSourceIdentity,
  type DbSourceKind,
  DbSourceUnsupportedError,
} from "./types";

import type { PGlite } from "@electric-sql/pglite";
import { LocalDbSource } from "./local-source";
import { RemoteDbSource } from "./remote-source";
import type { DbSource } from "./types";

export type CreateDbSourceInput =
  | { kind: "remote"; connectionId: string; label: string }
  | {
      kind: "local";
      dbId: string;
      label: string;
      getDb: () => Promise<PGlite>;
    };

export function createDbSource(input: CreateDbSourceInput): DbSource {
  if (input.kind === "remote") {
    return new RemoteDbSource({
      connectionId: input.connectionId,
      label: input.label,
    });
  }
  return new LocalDbSource({
    dbId: input.dbId,
    label: input.label,
    getDb: input.getDb,
  });
}
