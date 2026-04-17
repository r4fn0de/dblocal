import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Database,
  Table2,
  Columns3,
  Key,
  Link2,
  Hash,
  Loader2,
  Lock,
  LockKeyhole,
  LockOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { DatabaseSchema, SchemaPolicy, SchemaTable } from "@/lib/types";

interface SchemaBrowserProps {
  schema: DatabaseSchema | null;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
}

type TreeNode =
  | { type: "schema"; name: string; tables: SchemaTable[] }
  | { type: "table"; table: SchemaTable }
  | { type: "columns"; columns: SchemaTable["columns"] }
  | { type: "indexes"; indexes: SchemaTable["indexes"] }
  | { type: "foreignKeys"; fks: SchemaTable["foreign_keys"] }
  | { type: "policies"; policies: SchemaPolicy[] };

function SchemaNode({
  node,
  expanded,
  onToggle,
  depth = 0,
}: {
  node: TreeNode;
  expanded: Set<string>;
  onToggle: (key: string) => void;
  depth?: number;
}) {
  const getKey = () => {
    switch (node.type) {
      case "schema":
        return `schema:${node.name}`;
      case "table":
        return `table:${node.table.schema}.${node.table.name}`;
      case "columns":
        return `columns:${node.columns[0]?.name || "empty"}`;
      case "indexes":
        return `indexes:${node.indexes[0]?.name || "empty"}`;
      case "foreignKeys":
        return `fks:${node.fks[0]?.name || "empty"}`;
      case "policies":
        return `policies:${node.policies[0]?.name || "empty"}`;
    }
  };

  const key = getKey();
  const isExpanded = expanded.has(key);

  const renderIcon = () => {
    switch (node.type) {
      case "schema":
        return <Database className="h-4 w-4 text-blue-500" />;
      case "table":
        return <Table2 className="h-4 w-4 text-amber-500" />;
      case "columns":
        return <Columns3 className="h-4 w-4 text-green-500" />;
      case "indexes":
        return <Hash className="h-4 w-4 text-purple-500" />;
      case "foreignKeys":
        return <Link2 className="h-4 w-4 text-orange-500" />;
      case "policies":
        return <LockKeyhole className="h-4 w-4 text-cyan-500" />;
    }
  };

  const renderLabel = () => {
    switch (node.type) {
      case "schema":
        return node.name;
      case "table":
        return node.table.name;
      case "columns":
        return `Columns (${node.columns.length})`;
      case "indexes":
        return `Indexes (${node.indexes.length})`;
      case "foreignKeys":
        return `Foreign Keys (${node.fks.length})`;
      case "policies":
        return `RLS Policies (${node.policies.length})`;
    }
  };

  const children: TreeNode[] = [];
  if (node.type === "schema" && isExpanded) {
    for (const t of node.tables) {
      children.push({ type: "table", table: t });
    }
  } else if (node.type === "table" && isExpanded) {
    if (node.table.columns.length > 0)
      children.push({ type: "columns", columns: node.table.columns });
    if (node.table.indexes.length > 0)
      children.push({ type: "indexes", indexes: node.table.indexes });
    if (node.table.foreign_keys.length > 0)
      children.push({ type: "foreignKeys", fks: node.table.foreign_keys });
    if (node.table.rls_policies.length > 0)
      children.push({ type: "policies", policies: node.table.rls_policies });
  }

  return (
    <div>
      <button
        type="button"
        onClick={() => onToggle(key)}
        className="flex items-center gap-1 w-full py-1 px-1 text-sm hover:bg-accent rounded-sm"
        style={{ paddingLeft: `${depth * 12 + 4}px` }}
      >
        {children.length > 0 && (
          <span className="w-4 h-4 flex items-center justify-center">
            {isExpanded ? (
              <ChevronDown className="h-3 w-3" />
            ) : (
              <ChevronRight className="h-3 w-3" />
            )}
          </span>
        )}
        {children.length === 0 && <span className="w-4" />}
        {renderIcon()}
        <span className="ml-1">{renderLabel()}</span>
        {node.type === "table" &&
          (node.table.has_rls ? (
            <Tooltip>
              <TooltipTrigger className="contents">
                <Lock className="h-3 w-3 text-cyan-500" />
              </TooltipTrigger>
              <TooltipContent side="top">RLS enabled</TooltipContent>
            </Tooltip>
          ) : (
            <Tooltip>
              <TooltipTrigger className="contents">
                <LockOpen className="h-3 w-3 text-muted-foreground/40" />
              </TooltipTrigger>
              <TooltipContent side="top">RLS disabled</TooltipContent>
            </Tooltip>
          ))}
      </button>

      {isExpanded && (
        <div>
          {node.type === "columns" && (
            <div className="pl-8">
              {node.columns.map((col) => (
                <div
                  key={col.name}
                  className="flex items-center gap-2 py-1 px-2 text-xs text-muted-foreground"
                >
                  <Key className="h-3 w-3" />
                  <span className="font-mono">{col.name}</span>
                  <span className="text-xs">({col.data_type})</span>
                  {col.is_nullable && <span className="text-xs">nullable</span>}
                  {col.column_default && (
                    <span className="text-xs">
                      default: {col.column_default}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          {node.type === "indexes" && (
            <div className="pl-8">
              {node.indexes.map((idx) => (
                <div
                  key={idx.name}
                  className="flex items-center gap-2 py-1 px-2 text-xs text-muted-foreground"
                >
                  <Hash className="h-3 w-3" />
                  <span>{idx.name}</span>
                  {idx.is_primary && (
                    <span className="text-xs bg-primary/20 px-1 rounded">
                      PK
                    </span>
                  )}
                  {idx.is_unique && (
                    <span className="text-xs bg-green-500/20 px-1 rounded">
                      UNIQUE
                    </span>
                  )}
                  <span className="text-xs">
                    ({idx.column_names.join(", ")})
                  </span>
                </div>
              ))}
            </div>
          )}

          {node.type === "foreignKeys" && (
            <div className="pl-8">
              {node.fks.map((fk) => (
                <div
                  key={fk.name}
                  className="flex items-center gap-2 py-1 px-2 text-xs text-muted-foreground"
                >
                  <Link2 className="h-3 w-3" />
                  <span>{fk.name}</span>
                  <span className="text-xs">
                    {fk.column_name} → {fk.referenced_table}.
                    {fk.referenced_column}
                  </span>
                </div>
              ))}
            </div>
          )}

          {node.type === "policies" && (
            <div className="pl-8">
              {node.policies.map((policy) => (
                <div
                  key={policy.name}
                  className="flex flex-col gap-0.5 py-1 px-2 text-xs text-muted-foreground"
                >
                  <div className="flex items-center gap-2">
                    <LockKeyhole className="h-3 w-3 text-cyan-500" />
                    <span className="font-medium text-foreground">
                      {policy.name}
                    </span>
                    <span className="text-[10px] bg-cyan-500/15 text-cyan-600 dark:text-cyan-400 px-1.5 rounded font-medium">
                      {policy.kind}
                    </span>
                    <span className="text-[10px] bg-muted px-1.5 rounded">
                      {policy.roles.join(", ")}
                    </span>
                  </div>
                  {policy.using_expr && (
                    <div className="pl-5 font-mono text-[10px] text-muted-foreground/80">
                      USING: {policy.using_expr}
                    </div>
                  )}
                  {policy.with_check_expr && (
                    <div className="pl-5 font-mono text-[10px] text-muted-foreground/80">
                      WITH CHECK: {policy.with_check_expr}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {children.map((child) => (
            <SchemaNode
              key={(() => {
                switch (child.type) {
                  case "schema":
                    return `schema:${child.name}`;
                  case "table":
                    return `table:${child.table.schema}.${child.table.name}`;
                  case "columns":
                    return `columns:${child.columns[0]?.name || "empty"}`;
                  case "indexes":
                    return `indexes:${child.indexes[0]?.name || "empty"}`;
                  case "foreignKeys":
                    return `fks:${child.fks[0]?.name || "empty"}`;
                  case "policies":
                    return `policies:${child.policies[0]?.name || "empty"}`;
                }
              })()}
              node={child}
              expanded={expanded}
              onToggle={onToggle}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function SchemaBrowser({
  schema,
  isLoading,
  error,
  onRefresh,
}: SchemaBrowserProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const toggleNode = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 text-sm text-destructive">
        <p>Failed to load schema</p>
        <p className="text-xs opacity-80">{error}</p>
        <Button
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={onRefresh}
        >
          Retry
        </Button>
      </div>
    );
  }

  if (!schema || schema.tables.length === 0) {
    return (
      <div className="p-8 text-center text-sm text-muted-foreground">
        <Database className="h-8 w-8 mx-auto mb-2 opacity-50" />
        <p>No schema loaded</p>
        <Button
          variant="outline"
          size="sm"
          className="mt-4"
          onClick={onRefresh}
          disabled={isLoading}
        >
          Load Schema
        </Button>
      </div>
    );
  }

  // Agrupa tabelas por schema
  const tablesBySchema = new Map<string, SchemaTable[]>();
  for (const table of schema.tables) {
    const existing = tablesBySchema.get(table.schema);
    if (existing) {
      existing.push(table);
    } else {
      tablesBySchema.set(table.schema, [table]);
    }
  }

  const rootNodes: Array<{
    type: "schema";
    name: string;
    tables: SchemaTable[];
  }> = Array.from(tablesBySchema.entries()).map(([name, tables]) => ({
    type: "schema",
    name,
    tables,
  }));

  return (
    <div className="h-full overflow-auto">
      <div className="flex items-center justify-between p-2 border-b">
        <span className="text-sm font-medium">Database Schema</span>
        <Button variant="ghost" size="sm" onClick={onRefresh}>
          Refresh
        </Button>
      </div>
      <div className="p-2">
        {rootNodes.map((node) => (
          <SchemaNode
            key={`schema:${node.name}`}
            node={{ type: "schema", name: node.name, tables: node.tables }}
            expanded={expanded}
            onToggle={toggleNode}
            depth={0}
          />
        ))}
      </div>
    </div>
  );
}
