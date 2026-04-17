import { useNavigate } from "@tanstack/react-router";
import { Check, ChevronDown, Database, Loader2 } from "lucide-react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Connection } from "@/lib/types";
import { cn } from "@/lib/utils";

interface ConnectionBreadcrumbProps {
  connectionId: string;
  connectionName: string | null;
  connections: Connection[];
  /** When true, shows a Database icon on the trigger (used in Windows/Linux titlebar). */
  showIcon?: boolean;
  /** Visual container styling. `chip` wraps in a bordered pill (macOS style). */
  variant?: "chip" | "bare";
}

export function ConnectionBreadcrumb({
  connectionId,
  connectionName,
  connections,
  showIcon = false,
  variant = "bare",
}: ConnectionBreadcrumbProps) {
  const navigate = useNavigate();

  return (
    <Breadcrumb
      className={cn(
        variant === "chip" && "bg-background/80 px-2 py-0.5 rounded-md border",
      )}
    >
      <BreadcrumbList className="gap-1 text-sm">
        <BreadcrumbItem>
          <BreadcrumbLink
            className="cursor-pointer"
            onClick={() => navigate({ to: "/" })}
          >
            Connections
          </BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator />
        <BreadcrumbItem>
          <DropdownMenu>
            <DropdownMenuTrigger
              className="flex items-center gap-1 font-medium max-w-[160px] focus:outline-none"
              title={connectionName ?? undefined}
            >
              {showIcon && (
                <Database className="h-3 w-3 text-primary shrink-0" />
              )}
              <span className="truncate">
                {connectionName ?? (
                  <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
                )}
              </span>
              <ChevronDown className="h-3 w-3 text-muted-foreground shrink-0" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="min-w-[200px]">
              {connections.length === 0 ? (
                <div className="px-2 py-1.5 text-xs text-muted-foreground">
                  No connections
                </div>
              ) : (
                connections.map((conn) => (
                  <DropdownMenuItem
                    key={conn.id}
                    onClick={() =>
                      navigate({
                        to: "/database/$connectionId",
                        params: { connectionId: conn.id },
                      })
                    }
                  >
                    <Database className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
                    <span className="truncate">
                      {conn.name || conn.id.slice(0, 8)}
                    </span>
                    {conn.id === connectionId && (
                      <Check className="ml-auto h-3.5 w-3.5 text-primary" />
                    )}
                  </DropdownMenuItem>
                ))
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb>
  );
}
