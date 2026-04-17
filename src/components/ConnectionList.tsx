import {
  Database,
  Globe,
  Pencil,
  Plus,
  Server,
  Trash2,
} from "lucide-react";
import { Neon } from "@/components/icons/Neon";
import { Supabase } from "@/components/icons/Supabase";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Connection } from "@/lib/types";

interface ConnectionListProps {
  connections: Connection[];
  isLoading: boolean;
  onAdd: () => void;
  onEdit: (connection: Connection) => void;
  onDelete: (id: string) => void;
  onSelect: (connection: Connection) => void;
}

type ConnectionProvider = "neon" | "supabase" | "url" | "direct";

function resolveProviderHost(connection: Connection): string {
  if (connection.url) {
    try {
      return new URL(connection.url).hostname.toLowerCase();
    } catch {
      // fall back to parsed host from backend when URL cannot be parsed.
    }
  }

  return connection.host.toLowerCase();
}

function detectConnectionProvider(connection: Connection): ConnectionProvider {
  const host = resolveProviderHost(connection);

  if (host.includes("neon.tech")) {
    return "neon";
  }

  if (
    host.includes("supabase.co") ||
    host.includes("supabase.com") ||
    host.includes("supabase.in")
  ) {
    return "supabase";
  }

  return connection.url ? "url" : "direct";
}

function ConnectionCard({
  connection,
  onEdit,
  onDelete,
  onSelect,
}: {
  connection: Connection;
  onEdit: (c: Connection) => void;
  onDelete: (id: string) => void;
  onSelect: (connection: Connection) => void;
}) {
  const isUrl = !!connection.url;
  const provider = detectConnectionProvider(connection);
  const displayInfo = isUrl
    ? (connection.url ?? "").replace(/:[^:]*@/, ":****@")
    : `${connection.username}@${connection.host}:${connection.port}/${connection.database}`;

  return (
    <div className="group flex items-center gap-3 py-2.5 px-2.5 -mx-2.5 rounded-md border-b border-border/40 last:border-0 hover:bg-muted/50 transition-colors duration-150">
      {/* Provider icon */}
      <div className="flex items-center justify-center h-8 w-8 rounded-md bg-muted/60 shrink-0 transition-colors duration-150 group-hover:bg-muted">
        {provider === "neon" ? (
          <Neon className="h-4 w-4" />
        ) : provider === "supabase" ? (
          <Supabase className="h-4 w-4" />
        ) : isUrl ? (
          <Globe className="h-4 w-4 text-muted-foreground" />
        ) : (
          <Server className="h-4 w-4 text-muted-foreground" />
        )}
      </div>

      {/* Main clickable area */}
      <button
        type="button"
        className="flex-1 min-w-0 text-left outline-none
          focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 rounded-sm
          active:scale-[0.985] transition-transform duration-100"
        onClick={() => onSelect(connection)}
      >
        <div className="flex items-center gap-2">
          <span className="font-medium text-sm truncate">
            {connection.name}
          </span>
          {isUrl && (
            <Badge
              variant="secondary"
              className="text-[10px] leading-none h-4 px-1.5 font-mono"
            >
              URL
            </Badge>
          )}
        </div>
        <p className="text-xs text-muted-foreground truncate font-mono mt-0.5">
          {displayInfo}
        </p>
      </button>

      {/* Action buttons — appear on hover */}
      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 active:scale-[0.97] transition-transform duration-100"
          onClick={() => onEdit(connection)}
          aria-label={`Edit ${connection.name}`}
        >
          <Pencil className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-destructive hover:text-destructive active:scale-[0.97] transition-transform duration-100"
          onClick={() => onDelete(connection.id)}
          aria-label={`Delete ${connection.name}`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

function ConnectionCardSkeleton() {
  return (
    <div className="flex items-center gap-3 py-2.5 px-2.5 -mx-2.5">
      <Skeleton className="h-8 w-8 rounded-md shrink-0" />
      <div className="flex-1 min-w-0 space-y-1.5">
        <Skeleton className="h-4 w-2/5" />
        <Skeleton className="h-3 w-3/4" />
      </div>
    </div>
  );
}

export function ConnectionList({
  connections,
  isLoading,
  onAdd,
  onEdit,
  onDelete,
  onSelect,
}: ConnectionListProps) {
  if (isLoading) {
    return (
      <div className="space-y-1">
        {Array.from({ length: 3 }).map((_, i) => (
          <ConnectionCardSkeleton key={i} />
        ))}
      </div>
    );
  }

  if (connections.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <div className="flex items-center justify-center h-10 w-10 rounded-xl bg-muted/60 mb-4">
          <Database className="h-5 w-5 text-muted-foreground" />
        </div>
        <p className="text-sm font-medium mb-1">No connections yet</p>
        <p className="text-xs text-muted-foreground mb-4">
          Add a database to get started
        </p>
        <Button size="sm" onClick={onAdd}>
          <Plus className="h-3.5 w-3.5 mr-1.5" />
          Add Connection
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-0.5">
      {connections.map((conn) => (
        <ConnectionCard
          key={conn.id}
          connection={conn}
          onEdit={onEdit}
          onDelete={onDelete}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}
