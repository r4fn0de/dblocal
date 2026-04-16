import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Columns3,
  Filter,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { QueryResult, SchemaTable } from "@/lib/types";

interface TableDataEditorProps {
  connectionId: string;
  table: SchemaTable;
  executeQuery: (connectionId: string, sql: string) => Promise<QueryResult>;
}

type RowRecord = Record<string, unknown>;

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function quoteTableName(schema: string, tableName: string): string {
  return `${quoteIdentifier(schema)}.${quoteIdentifier(tableName)}`;
}

function sqlLiteralFromUnknown(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? `${value}` : "NULL";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "object") {
    return `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;
  }
  return `'${String(value).replaceAll("'", "''")}'`;
}

function sqlLiteralFromInput(rawValue: string, dataType: string): string {
  const trimmed = rawValue.trim();
  if (trimmed.length === 0) return "NULL";
  if (trimmed.toUpperCase() === "NULL") return "NULL";
  if (trimmed.toUpperCase() === "DEFAULT") return "DEFAULT";

  const type = dataType.toLowerCase();
  if (
    /(int|numeric|decimal|double|real|serial|float)/.test(type) &&
    Number.isFinite(Number(trimmed))
  ) {
    return `${Number(trimmed)}`;
  }

  if (/bool/.test(type)) {
    if (trimmed.toLowerCase() === "true") return "TRUE";
    if (trimmed.toLowerCase() === "false") return "FALSE";
  }

  return `'${rawValue.replaceAll("'", "''")}'`;
}

function cellToDisplay(cell: unknown): string {
  if (cell === null || cell === undefined) return "NULL";
  if (typeof cell === "object") return JSON.stringify(cell);
  return String(cell);
}

export function TableDataEditor({
  connectionId,
  table,
  executeQuery,
}: TableDataEditorProps) {
  const [result, setResult] = useState<QueryResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [searchText, setSearchText] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [lastRunMs, setLastRunMs] = useState<number | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [visibleColumns, setVisibleColumns] = useState<string[]>(
    table.columns.map((column) => column.name),
  );

  const [editingCell, setEditingCell] = useState<{
    column: string;
    rowKey: string;
  } | null>(null);
  const [editingValue, setEditingValue] = useState("");
  const [isSavingCell, setIsSavingCell] = useState(false);

  const [isAddingRecord, setIsAddingRecord] = useState(false);
  const [newRecordValues, setNewRecordValues] = useState<Record<string, string>>({});
  const [isSavingNewRecord, setIsSavingNewRecord] = useState(false);

  const primaryKeyColumns = useMemo(() => {
    const primaryIndex = table.indexes.find((index) => index.is_primary);
    return primaryIndex?.column_names ?? [];
  }, [table.indexes]);

  useEffect(() => {
    setVisibleColumns(table.columns.map((column) => column.name));
    setEditingCell(null);
    setEditingValue("");
    setIsAddingRecord(false);
    setNewRecordValues({});
    setPage(0);
    setSearchText("");
  }, [table.schema, table.name, table.columns]);

  useEffect(() => {
    const loadRows = async () => {
      setIsLoading(true);
      setError(null);
      const start = performance.now();

      try {
        const columnsSql = table.columns
          .map((column) => quoteIdentifier(column.name))
          .join(", ");
        const orderBySql =
          primaryKeyColumns.length > 0
            ? ` ORDER BY ${primaryKeyColumns.map(quoteIdentifier).join(", ")}`
            : "";
        const sql = `SELECT ${columnsSql} FROM ${quoteTableName(table.schema, table.name)}${orderBySql} LIMIT ${pageSize} OFFSET ${page * pageSize};`;
        const queryResult = await executeQuery(connectionId, sql);
        setResult(queryResult);
        setLastRunMs(performance.now() - start);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load rows");
      } finally {
        setIsLoading(false);
      }
    };

    loadRows().catch((err) => {
      setError(err instanceof Error ? err.message : "Failed to load rows");
      setIsLoading(false);
    });
  }, [
    connectionId,
    executeQuery,
    page,
    pageSize,
    primaryKeyColumns,
    refreshTick,
    table.columns,
    table.name,
    table.schema,
  ]);

  const rowRecords = useMemo<RowRecord[]>(() => {
    if (!result) return [];
    return result.rows.map((row) => {
      const record: RowRecord = {};
      result.columns.forEach((column, index) => {
        record[column.name] = row[index];
      });
      return record;
    });
  }, [result]);

  const filteredRecords = useMemo(() => {
    const search = searchText.trim().toLowerCase();
    if (!search) return rowRecords;

    return rowRecords.filter((record) =>
      visibleColumns.some((columnName) =>
        cellToDisplay(record[columnName]).toLowerCase().includes(search),
      ),
    );
  }, [rowRecords, searchText, visibleColumns]);

  const getRowKey = (record: RowRecord, rowIndex: number): string => {
    if (primaryKeyColumns.length === 0) return `row:${rowIndex}`;
    const keyParts = primaryKeyColumns.map((columnName) =>
      cellToDisplay(record[columnName]),
    );
    return `pk:${keyParts.join("|")}`;
  };

  const refreshData = () => setRefreshTick((current) => current + 1);

  const handleStartEdit = (record: RowRecord, rowIndex: number, columnName: string) => {
    if (primaryKeyColumns.length === 0) return;
    setEditingCell({ rowKey: getRowKey(record, rowIndex), column: columnName });
    setEditingValue(cellToDisplay(record[columnName]));
  };

  const saveEditedCell = async (record: RowRecord, columnName: string) => {
    if (primaryKeyColumns.length === 0 || !editingCell) return;

    const column = table.columns.find((item) => item.name === columnName);
    if (!column) return;

    const whereClauses = primaryKeyColumns.map((pkColumnName) => {
      const pkValue = record[pkColumnName];
      if (pkValue === null || pkValue === undefined) {
        return `${quoteIdentifier(pkColumnName)} IS NULL`;
      }
      return `${quoteIdentifier(pkColumnName)} = ${sqlLiteralFromUnknown(pkValue)}`;
    });

    const sql = `UPDATE ${quoteTableName(table.schema, table.name)} SET ${quoteIdentifier(columnName)} = ${sqlLiteralFromInput(editingValue, column.data_type)} WHERE ${whereClauses.join(" AND ")};`;

    setIsSavingCell(true);
    setError(null);
    try {
      await executeQuery(connectionId, sql);
      setEditingCell(null);
      setEditingValue("");
      refreshData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update row");
    } finally {
      setIsSavingCell(false);
    }
  };

  const saveNewRecord = async () => {
    setIsSavingNewRecord(true);
    setError(null);

    try {
      const filledColumns = table.columns.filter((column) => {
        const value = newRecordValues[column.name];
        return value !== undefined && value.trim().length > 0;
      });

      const sql =
        filledColumns.length === 0
          ? `INSERT INTO ${quoteTableName(table.schema, table.name)} DEFAULT VALUES;`
          : `INSERT INTO ${quoteTableName(table.schema, table.name)} (${filledColumns.map((column) => quoteIdentifier(column.name)).join(", ")}) VALUES (${filledColumns.map((column) => sqlLiteralFromInput(newRecordValues[column.name] ?? "", column.data_type)).join(", ")});`;

      await executeQuery(connectionId, sql);
      setIsAddingRecord(false);
      setNewRecordValues({});
      refreshData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to insert row");
    } finally {
      setIsSavingNewRecord(false);
    }
  };

  const pageStats =
    result?.row_count !== undefined
      ? `${result.row_count} ${result.row_count === 1 ? "row" : "rows"}`
      : "0 rows";

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="border-b px-3 py-2 flex flex-wrap items-center gap-2 justify-between">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowSearch((current) => !current)}
          >
            <Filter className="h-3.5 w-3.5" />
            Filters
          </Button>

          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
              <Columns3 className="h-3.5 w-3.5" />
              Columns
            </DropdownMenuTrigger>
            <DropdownMenuContent className="min-w-48">
              {table.columns.map((column) => (
                <DropdownMenuCheckboxItem
                  key={column.name}
                  checked={visibleColumns.includes(column.name)}
                  onCheckedChange={(checked) => {
                    setVisibleColumns((current) => {
                      if (checked) {
                        return current.includes(column.name)
                          ? current
                          : [...current, column.name];
                      }
                      if (current.length === 1) return current;
                      return current.filter((name) => name !== column.name);
                    });
                  }}
                >
                  {column.name}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          <Button
            variant="default"
            size="sm"
            onClick={() => setIsAddingRecord(true)}
            disabled={isAddingRecord}
          >
            <Plus className="h-3.5 w-3.5" />
            Add record
          </Button>
        </div>

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>
            {pageStats}
            {lastRunMs !== null ? ` • ${Math.round(lastRunMs)}ms` : ""}
          </span>
          <Button variant="outline" size="icon-sm" onClick={refreshData} disabled={isLoading}>
            <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
          </Button>
        </div>
      </div>

      {showSearch && (
        <div className="px-3 py-2 border-b">
          <Input
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Filter rows on visible columns..."
          />
        </div>
      )}

      {error && (
        <div className="px-3 py-2 text-xs text-destructive border-b">{error}</div>
      )}

      <div className="flex-1 min-h-0 overflow-auto">
        {isLoading ? (
          <div className="h-full flex items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <Table className="text-xs">
            <TableHeader className="sticky top-0 bg-background z-10">
              <TableRow>
                {visibleColumns.map((columnName) => {
                  const column = table.columns.find((item) => item.name === columnName);
                  return (
                    <TableHead key={columnName}>
                      {columnName}
                      <span className="ml-1 text-[10px] text-muted-foreground">
                        {column?.data_type ?? "text"}
                      </span>
                    </TableHead>
                  );
                })}
              </TableRow>
            </TableHeader>
            <TableBody>
              {isAddingRecord && (
                <TableRow className="bg-muted/40">
                  {visibleColumns.map((columnName) => (
                    <TableCell key={`new:${columnName}`}>
                      <Input
                        value={newRecordValues[columnName] ?? ""}
                        placeholder="value"
                        onChange={(event) =>
                          setNewRecordValues((current) => ({
                            ...current,
                            [columnName]: event.target.value,
                          }))
                        }
                        className="h-7 text-xs"
                      />
                    </TableCell>
                  ))}
                </TableRow>
              )}

              {filteredRecords.length === 0 && !isAddingRecord && (
                <TableRow>
                  <TableCell colSpan={Math.max(visibleColumns.length, 1)} className="text-center py-8 text-muted-foreground">
                    No rows on this page.
                  </TableCell>
                </TableRow>
              )}

              {filteredRecords.map((record, rowIndex) => {
                const rowKey = getRowKey(record, rowIndex);
                return (
                  <TableRow key={rowKey}>
                    {visibleColumns.map((columnName) => {
                      const isEditing =
                        editingCell?.rowKey === rowKey &&
                        editingCell.column === columnName;
                      const cellValue = record[columnName];

                      return (
                        <TableCell
                          key={`${rowKey}:${columnName}`}
                          className="max-w-[260px] truncate font-mono"
                          title={cellToDisplay(cellValue)}
                          onDoubleClick={() =>
                            handleStartEdit(record, rowIndex, columnName)
                          }
                        >
                          {isEditing ? (
                            <Input
                              autoFocus
                              value={editingValue}
                              onChange={(event) => setEditingValue(event.target.value)}
                              onBlur={() => void saveEditedCell(record, columnName)}
                              onKeyDown={(event) => {
                                if (event.key === "Enter") {
                                  event.preventDefault();
                                  void saveEditedCell(record, columnName);
                                }
                                if (event.key === "Escape") {
                                  setEditingCell(null);
                                  setEditingValue("");
                                }
                              }}
                              className="h-7 text-xs"
                              disabled={isSavingCell}
                            />
                          ) : (
                            <span className={cellValue === null ? "italic text-muted-foreground" : ""}>
                              {cellToDisplay(cellValue)}
                            </span>
                          )}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>

      <div className="border-t px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => setPage((current) => Math.max(current - 1, 0))}
            disabled={page === 0 || isLoading}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Button>
          <span className="text-xs text-muted-foreground px-1">Page {page + 1}</span>
          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => setPage((current) => current + 1)}
            disabled={isLoading || (result?.row_count ?? 0) < pageSize}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="flex items-center gap-1">
          {[25, 50, 100].map((size) => (
            <Button
              key={size}
              variant={pageSize === size ? "secondary" : "outline"}
              size="sm"
              onClick={() => {
                setPageSize(size);
                setPage(0);
              }}
              disabled={isLoading}
            >
              {size}
            </Button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          {isAddingRecord && (
            <>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setIsAddingRecord(false);
                  setNewRecordValues({});
                }}
                disabled={isSavingNewRecord}
              >
                <X className="h-3.5 w-3.5" />
                Cancel
              </Button>
              <Button
                variant="default"
                size="sm"
                onClick={() => void saveNewRecord()}
                disabled={isSavingNewRecord}
              >
                {isSavingNewRecord ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                Save row
              </Button>
            </>
          )}
          {primaryKeyColumns.length === 0 && (
            <span className="text-xs text-muted-foreground">
              Inline edit disabled (table without primary key)
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
