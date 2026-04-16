import { Database, Globe, Pencil, Plus, Server, Trash2 } from "lucide-react";
import { Neon } from "@/components/icons/Neon";
import { Supabase } from "@/components/icons/Supabase";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
    <div className="group flex items-center justify-between py-3 border-b last:border-0 hover:bg-muted/50 px-2 -mx-2 rounded-sm transition-colors">
      <button
        type="button"
        className="flex items-center gap-3 min-w-0 text-left flex-1"
        onClick={() => onSelect(connection)}
      >
        <div className="text-muted-foreground shrink-0">
          {provider === "neon" ? (
            <Neon className="h-4 w-4" />
          ) : provider === "supabase" ? (
            <Supabase className="h-4 w-4" />
          ) : isUrl ? (
            <Globe className="h-4 w-4" />
          ) : (
            <Server className="h-4 w-4" />
          )}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-medium text-sm truncate">
              {connection.name}
            </span>
            {isUrl && (
              <Badge variant="secondary" className="text-[10px] h-4 px-1">
                URL
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground truncate font-mono mt-0.5">
            {displayInfo}
          </p>
        </div>
      </button>

      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={() => onEdit(connection)}
        >
          <Pencil className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-destructive hover:text-destructive"
          onClick={() => onDelete(connection.id)}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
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
      <div className="text-center py-12 text-muted-foreground text-sm">
        Loading...
      </div>
    );
  }

  if (connections.length === 0) {
    return (
      <div className="text-center py-12">
        <Database className="h-8 w-8 text-muted-foreground/50 mx-auto mb-4" />
        <p className="text-muted-foreground text-sm mb-4">
          No connections configured
        </p>
        <Button onClick={onAdd}>
          <Plus className="h-4 w-4 mr-2" />
          Add Connection
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-1">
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
