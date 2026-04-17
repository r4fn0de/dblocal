import {
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Pause,
  Play,
  RefreshCw,
  Table2,
  Terminal,
} from "lucide-react";
import { useMemo, useState } from "react";
import type {
  Connection,
  DatabaseInfo,
  LocalDbInfo,
  SchemaSummary,
} from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

interface DatabaseOverviewProps {
  connection: Connection;
  schemaSummary: SchemaSummary | null;
  databaseInfo: DatabaseInfo | null;
  isLoadingDatabaseInfo: boolean;
  localDbStatus: LocalDbInfo | null;
  isLoadingLocalDbStatus: boolean;
  isTogglingLocalDbStatus: boolean;
  onNewQuery: () => void;
  onTestConnection: () => void;
  onViewTables: () => void;
  onStartLocalDb: () => Promise<void>;
  onPauseLocalDb: () => Promise<void>;
  connectionString?: string;
  copyConnectionStringFeedback: null | "copied" | "failed";
  onCopyConnectionString: () => Promise<void> | void;
}

export function DatabaseOverview({
  connection,
  schemaSummary,
  databaseInfo,
  isLoadingDatabaseInfo,
  localDbStatus,
  isLoadingLocalDbStatus,
  isTogglingLocalDbStatus,
  onNewQuery,
  onTestConnection,
  onViewTables,
  onStartLocalDb,
  onPauseLocalDb,
  connectionString,
  copyConnectionStringFeedback,
  onCopyConnectionString,
}: DatabaseOverviewProps) {
  const [showConnectionString, setShowConnectionString] = useState(false);
  const totalSchemas = schemaSummary?.schemas.length ?? 0;
  const totalTables = schemaSummary?.tables.length ?? 0;
  const tablesWithRls =
    schemaSummary?.tables.filter((t) => t.has_rls).length ?? 0;

  const schemasWithCounts = schemaSummary
    ? schemaSummary.schemas.map((schema) => ({
        name: schema,
        count: schemaSummary.tables.filter((t) => t.schema === schema).length,
        rlsCount: schemaSummary.tables.filter(
          (t) => t.schema === schema && t.has_rls,
        ).length,
      }))
    : [];

  const shortVersion = databaseInfo?.version?.split(" on ")?.[0] ?? null;
  const colorBadge =
    connection.color && /^#[0-9a-fA-F]{6}$/.test(connection.color)
      ? connection.color
      : null;
  const isLocal = connection.is_local === true;
  const isRunning = localDbStatus?.running ?? false;
  const externalEndpoint =
    localDbStatus?.external_host && localDbStatus?.external_port
      ? `${localDbStatus.external_host}:${localDbStatus.external_port}`
      : null;
  const maskedConnectionString = useMemo(() => {
    if (!connectionString) return null;
    return connectionString.replace(/(\/\/[^:/?#]+:)([^@]*)(@)/, "$1****$3");
  }, [connectionString]);

  return (
    <div className="h-full overflow-auto">
      <div className="max-w-2xl mx-auto px-6 py-6 space-y-6">
        {/* Header */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 min-w-0">
              {colorBadge && (
                <span
                  className="inline-block h-3 w-3 rounded-full shrink-0"
                  style={{ backgroundColor: colorBadge }}
                />
              )}
              <h1 className="text-lg font-heading font-semibold tracking-tight truncate">
                {connection.name}
              </h1>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
              {connection.is_local && (
                <Badge variant="outline" className="font-mono text-[10px] h-4.5 px-1.5">
                  LOCAL
                </Badge>
              )}
              {connection.tag && (
                <Badge variant="secondary" className="text-[10px] h-4.5 px-1.5">
                  {connection.tag}
                </Badge>
              )}
              {connection.postgres_version && (
                <Badge variant="secondary" className="font-mono text-[10px] h-4.5 px-1.5">
                  PG {connection.postgres_version}
                </Badge>
              )}
              <Badge variant="outline" className="font-mono text-[10px] h-4.5 px-1.5">
                {connection.ssl_mode}
              </Badge>
            </div>
          </div>
          <p className="font-mono text-xs text-muted-foreground truncate">
            {connection.username}@{connection.host}:{connection.port}/{connection.database}
          </p>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="ghost" onClick={onNewQuery} className="gap-1.5 h-7 text-xs">
              <Terminal className="h-3 w-3" />
              Query
            </Button>
            <Button size="sm" variant="ghost" onClick={onViewTables} className="gap-1.5 h-7 text-xs">
              <Table2 className="h-3 w-3" />
              Tables
            </Button>
            <Button size="sm" variant="ghost" onClick={onTestConnection} className="gap-1.5 h-7 text-xs text-muted-foreground">
              <RefreshCw className="h-3 w-3" />
            </Button>
            {isLocal && (
              <Button
                size="sm"
                variant="ghost"
                onClick={isRunning ? onPauseLocalDb : onStartLocalDb}
                className="gap-1.5 h-7 text-xs"
                disabled={isLoadingLocalDbStatus || isTogglingLocalDbStatus}
              >
                {isRunning ? (
                  <>
                    <Pause className="h-3 w-3" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3" />
                    Start
                  </>
                )}
              </Button>
            )}
          </div>
        </div>

        {isLocal && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
              <span>
                <span className="text-muted-foreground">status</span>{" "}
                <span className={isRunning ? "text-emerald-500" : "text-amber-500"}>
                  {isLoadingLocalDbStatus ? "Loading..." : isRunning ? "Running" : "Paused"}
                </span>
              </span>
              <span>
                <span className="text-muted-foreground">externo</span>{" "}
                <span>
                  {isLoadingLocalDbStatus
                    ? "Loading..."
                    : localDbStatus?.externally_connectable
                      ? "Conectável"
                      : "Indisponível"}
                </span>
              </span>
              {externalEndpoint && (
                <span className="font-mono text-muted-foreground">{externalEndpoint}</span>
              )}
            </div>

            {connectionString && (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">Connection string</p>
                <div className="flex items-center gap-2">
                  <p className="flex-1 min-w-0 truncate rounded-md border bg-muted/30 px-2 py-1 font-mono text-xs">
                    {showConnectionString
                      ? connectionString
                      : (maskedConnectionString ?? connectionString)}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 px-2"
                    onClick={() => setShowConnectionString((value) => !value)}
                  >
                    {showConnectionString ? (
                      <EyeOff className="h-3 w-3" />
                    ) : (
                      <Eye className="h-3 w-3" />
                    )}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 px-2"
                    onClick={onCopyConnectionString}
                  >
                    <Copy className="h-3 w-3" />
                  </Button>
                </div>
                {copyConnectionStringFeedback && (
                  <p className="text-[11px] text-muted-foreground">
                    {copyConnectionStringFeedback === "copied"
                      ? "Connection string copied."
                      : "Failed to copy connection string."}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Stats — single row, no boxes */}
        <div className="flex items-baseline gap-5 text-sm">
          <span>
            <span className="font-semibold tabular-nums">{totalSchemas}</span>{" "}
            <span className="text-muted-foreground">schemas</span>
          </span>
          <span>
            <span className="font-semibold tabular-nums">{totalTables}</span>{" "}
            <span className="text-muted-foreground">tables</span>
          </span>
          {tablesWithRls > 0 && (
            <span>
              <span className="font-semibold tabular-nums">{tablesWithRls}</span>{" "}
              <span className="text-muted-foreground">rls</span>
            </span>
          )}
          <span>
            {isLoadingDatabaseInfo ? (
              <Skeleton className="h-4 w-12 inline-block" />
            ) : (
              <>
                <span className="font-semibold">{databaseInfo?.size ?? "—"}</span>{" "}
                <span className="text-muted-foreground">size</span>
              </>
            )}
          </span>
        </div>

        {/* Server info — inline key:value pairs */}
        {isLoadingDatabaseInfo ? (
          <div className="flex gap-4">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-3 w-28" />
          </div>
        ) : databaseInfo ? (
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
            <span>
              <span className="text-foreground/60">version</span>{" "}
              <span className="font-mono text-foreground">{shortVersion ?? databaseInfo.version}</span>
            </span>
            <span>
              <span className="text-foreground/60">encoding</span>{" "}
              <span className="font-mono text-foreground">{databaseInfo.encoding}</span>
            </span>
            <span>
              <span className="text-foreground/60">tz</span>{" "}
              <span className="font-mono text-foreground">{databaseInfo.timezone}</span>
            </span>
          </div>
        ) : null}

        {/* Schema list */}
        {schemasWithCounts.length > 0 && (
          <div className="space-y-0.5">
            {schemasWithCounts.map((schema) => (
              <button
                key={schema.name}
                type="button"
                onClick={() => onViewTables()}
                className="group w-full flex items-center gap-2 py-1.5 px-2 -mx-2 rounded-md hover:bg-muted/40 transition-colors text-left text-sm"
              >
                <span className="flex-1 truncate font-medium">{schema.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{schema.count}</span>
                {schema.rlsCount > 0 && (
                  <Lock className="h-2.5 w-2.5 text-cyan-500/60" />
                )}
                <ChevronRight className="h-3 w-3 text-muted-foreground/30 group-hover:text-muted-foreground transition-colors" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
