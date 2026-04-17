import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Columns3,
  Database,
  Download,
  Filter,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Undo2,
  Wand,
} from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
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
import type {
  FkLookupResponse,
  ListRowsInput,
  SaveChangesInput,
  SaveChangesResponse,
  SchemaColumn,
  SchemaForeignKey,
  SchemaTable,
  TableFilter,
  TableRef,
  TableRowsResponse,
  TableSort,
} from "@/lib/types";

interface TableDataEditorProps {
  connectionId: string;
  table: SchemaTable;
  tableListRows: (input: ListRowsInput) => Promise<TableRowsResponse>;
  tableSaveChanges: (input: SaveChangesInput) => Promise<SaveChangesResponse>;
  tableTruncate: (tableRef: TableRef) => Promise<void>;
  tableFkLookup: (input: {
    tableRef: TableRef;
    column: string;
    query: string;
    page: number;
    pageSize: number;
  }) => Promise<FkLookupResponse>;
  onOpenRelatedTable?: (schema: string, table: string) => void;
}

type RowRecord = Record<string, unknown>;

type RowUpdateDraft = {
  primaryKey: RowRecord;
  changes: RowRecord;
};

type DeleteDraft = {
  rowKey: string;
  primaryKey: RowRecord;
  sqlPreview: string;
};

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function quoteValue(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? `${value}` : "NULL";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "object") {
    return `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;
  }
  return `'${String(value).replaceAll("'", "''")}'`;
}

function normalizeDisplay(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function parseByType(raw: string, column: SchemaColumn): unknown {
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.toUpperCase() === "NULL") return null;

  const dataType = column.data_type.toLowerCase();

  if (/bool/.test(dataType)) {
    if (trimmed.toLowerCase() === "true") return true;
    if (trimmed.toLowerCase() === "false") return false;
  }

  if (/(int|numeric|decimal|double|real|serial|float)/.test(dataType)) {
    const asNumber = Number(trimmed);
    if (Number.isFinite(asNumber)) return asNumber;
  }

  if (dataType.includes("json")) {
    try {
      return JSON.parse(raw);
    } catch {
      return raw;
    }
  }

  return raw;
}

function rowKeyFromPk(pkColumns: string[], row: RowRecord, fallback: string): string {
  if (pkColumns.length === 0) return fallback;
  const parts = pkColumns.map((column) => normalizeDisplay(row[column]));
  return `pk:${parts.join("|")}`;
}

export function TableDataEditor({
  connectionId,
  table,
  tableListRows,
  tableSaveChanges,
  tableTruncate,
  tableFkLookup,
  onOpenRelatedTable,
}: TableDataEditorProps) {
  const tableRef = useMemo<TableRef>(
    () => ({ connectionId, schema: table.schema, table: table.name }),
    [connectionId, table.name, table.schema],
  );

  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTruncating, setIsTruncating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [sort, setSort] = useState<TableSort[]>([]);
  const [filterColumn, setFilterColumn] = useState<string>(table.columns[0]?.name ?? "");
  const [filterValue, setFilterValue] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  const [rowsResponse, setRowsResponse] = useState<TableRowsResponse | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  const [visibleColumns, setVisibleColumns] = useState<string[]>(
    table.columns.map((column) => column.name),
  );

  const [draftInserts, setDraftInserts] = useState<RowRecord[]>([]);
  const [draftUpdates, setDraftUpdates] = useState<Record<string, RowUpdateDraft>>({});
  const [draftDeletes, setDraftDeletes] = useState<Record<string, DeleteDraft>>({});

  const [editingCell, setEditingCell] = useState<{
    rowKey: string;
    column: string;
    source: "existing" | "insert";
    insertIndex?: number;
  } | null>(null);
  const [editingValue, setEditingValue] = useState("");

  const [fkOptions, setFkOptions] = useState<FkLookupResponse | null>(null);
  const [isLoadingFk, setIsLoadingFk] = useState(false);

  const [pendingDelete, setPendingDelete] = useState<DeleteDraft | null>(null);
  const [pendingTruncate, setPendingTruncate] = useState(false);
  const [pendingBatchDelete, setPendingBatchDelete] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  // Row selection
  const [selectedRowKeys, setSelectedRowKeys] = useState<Set<string>>(new Set());
  const lastClickedRowRef = useRef<{ rowKey: string; index: number } | null>(null);

  // Column resizing
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>({});
  const resizeRef = useRef<{ column: string; startX: number; startWidth: number } | null>(null);

  // Keyboard navigation – focused cell
  const [focusedCell, setFocusedCell] = useState<{ rowKey: string; column: string } | null>(null);

  useEffect(() => {
    setVisibleColumns(table.columns.map((column) => column.name));
    setFilterColumn(table.columns[0]?.name ?? "");
    setFilterValue("");
    setSort([]);
    setPage(0);
    setDraftInserts([]);
    setDraftUpdates({});
    setDraftDeletes({});
    setError(null);
    setSelectedRowKeys(new Set());
    setFocusedCell(null);
    setColumnWidths({});
  }, [table.columns, table.name, table.schema]);

  const serverFilters = useMemo<TableFilter[]>(() => {
    if (!filterValue.trim() || !filterColumn) return [];
    return [{ column: filterColumn, operator: "contains", value: filterValue.trim() }];
  }, [filterColumn, filterValue]);

  useEffect(() => {
    const loadRows = async () => {
      setIsLoading(true);
      setError(null);
      try {
        const response = await tableListRows({
          tableRef,
          page,
          pageSize,
          sort,
          filters: serverFilters,
        });
        setRowsResponse(response);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load table rows");
      } finally {
        setIsLoading(false);
      }
    };

    loadRows().catch((err) => {
      setError(err instanceof Error ? err.message : "Failed to load table rows");
      setIsLoading(false);
    });
  }, [page, pageSize, refreshTick, serverFilters, sort, tableListRows, tableRef]);

  // Clear selection when page, sort, or filters change
  useEffect(() => {
    setSelectedRowKeys(new Set());
  }, [page, sort, serverFilters]);

  const primaryKey = rowsResponse?.primaryKey ?? [];
  const foreignKeys = rowsResponse?.foreignKeys ?? [];

  const rows = rowsResponse?.rows ?? [];

  const effectiveRows = useMemo(() => {
    return rows
      .map((row, index) => {
        const key = rowKeyFromPk(primaryKey, row, `row:${index}`);
        return { row, rowKey: key, index };
      })
      .filter((entry) => !draftDeletes[entry.rowKey]);
  }, [draftDeletes, primaryKey, rows]);

  const effectiveRowsRef = useRef(effectiveRows);
  effectiveRowsRef.current = effectiveRows;

  const dirtyCounts = useMemo(
    () => ({
      inserts: draftInserts.length,
      updates: Object.keys(draftUpdates).length,
      deletes: Object.keys(draftDeletes).length,
    }),
    [draftDeletes, draftInserts.length, draftUpdates],
  );

  const hasDraftChanges = dirtyCounts.inserts + dirtyCounts.updates + dirtyCounts.deletes > 0;

  const columnMap = useMemo(() => {
    const map: Record<string, SchemaColumn> = {};
    for (const column of table.columns) {
      map[column.name] = column;
    }
    return map;
  }, [table.columns]);

  const findFkForColumn = (column: string): SchemaForeignKey | undefined =>
    foreignKeys.find((fk) => fk.column_name === column);

  const loadFkOptions = async (columnName: string, query: string) => {
    const fk = findFkForColumn(columnName);
    if (!fk) {
      setFkOptions(null);
      return;
    }

    setIsLoadingFk(true);
    try {
      const response = await tableFkLookup({
        tableRef,
        column: columnName,
        query,
        page: 0,
        pageSize: 8,
      });
      setFkOptions(response);
    } catch {
      setFkOptions(null);
    } finally {
      setIsLoadingFk(false);
    }
  };

  const beginEditExistingCell = useCallback((rowKey: string, row: RowRecord, columnName: string) => {
    if (primaryKey.length === 0) return;

    const draftedValue = draftUpdates[rowKey]?.changes[columnName];
    const currentValue = draftedValue ?? row[columnName];
    setEditingCell({ rowKey, column: columnName, source: "existing" });
    setEditingValue(normalizeDisplay(currentValue));
    void loadFkOptions(columnName, normalizeDisplay(currentValue));
  }, [primaryKey, draftUpdates]);

  const beginEditInsertCell = (insertIndex: number, columnName: string) => {
    const value = draftInserts[insertIndex]?.[columnName];
    setEditingCell({
      rowKey: `insert:${insertIndex}`,
      column: columnName,
      source: "insert",
      insertIndex,
    });
    setEditingValue(normalizeDisplay(value ?? ""));
    void loadFkOptions(columnName, normalizeDisplay(value ?? ""));
  };

  const cancelEditing = () => {
    setEditingCell(null);
    setEditingValue("");
    setFkOptions(null);
  };

  const persistEditing = (baseRow?: RowRecord) => {
    if (!editingCell) return;
    const column = columnMap[editingCell.column];
    if (!column) return;

    const parsed = parseByType(editingValue, column);

    if (editingCell.source === "insert") {
      const insertIndex = editingCell.insertIndex ?? 0;
      setDraftInserts((current) => {
        const next = [...current];
        const row = { ...(next[insertIndex] ?? {}) };
        row[editingCell.column] = parsed;
        next[insertIndex] = row;
        return next;
      });
      cancelEditing();
      return;
    }

    if (!baseRow) return;

    const originalValue = baseRow[editingCell.column];
    const unchanged = JSON.stringify(originalValue) === JSON.stringify(parsed);

    setDraftUpdates((current) => {
      const next = { ...current };
      const existing = next[editingCell.rowKey] ?? {
        primaryKey: Object.fromEntries(primaryKey.map((pk) => [pk, baseRow[pk]])),
        changes: {},
      };

      const changes = { ...existing.changes };
      if (unchanged) {
        delete changes[editingCell.column];
      } else {
        changes[editingCell.column] = parsed;
      }

      if (Object.keys(changes).length === 0) {
        delete next[editingCell.rowKey];
      } else {
        next[editingCell.rowKey] = { ...existing, changes };
      }

      return next;
    });

    cancelEditing();
  };

  const handleAddDraftRecord = () => {
    const row: RowRecord = {};
    for (const column of table.columns) {
      row[column.name] = null;
    }
    setDraftInserts((current) => [...current, row]);
  };

  const handleStageDeleteRow = (rowKey: string, row: RowRecord) => {
    if (primaryKey.length === 0) return;
    const pk = Object.fromEntries(primaryKey.map((column) => [column, row[column]]));
    const whereSql = primaryKey
      .map((column) => {
        const value = pk[column];
        return value === null || value === undefined
          ? `${quoteIdentifier(column)} IS NULL`
          : `${quoteIdentifier(column)} = ${quoteValue(value)}`;
      })
      .join(" AND ");

    setPendingDelete({
      rowKey,
      primaryKey: pk,
      sqlPreview: `DELETE FROM ${quoteIdentifier(table.schema)}.${quoteIdentifier(table.name)} WHERE ${whereSql};`,
    });
    setConfirmText("");
  };

  const applyDeleteConfirmation = () => {
    if (!pendingDelete) return;
    setDraftDeletes((current) => ({
      ...current,
      [pendingDelete.rowKey]: pendingDelete,
    }));
    setPendingDelete(null);
    setConfirmText("");
  };

  const discardDrafts = () => {
    setDraftInserts([]);
    setDraftUpdates({});
    setDraftDeletes({});
    cancelEditing();
  };

  const saveAllChanges = async () => {
    if (!hasDraftChanges) return;

    setIsSaving(true);
    setError(null);
    try {
      const inserts = draftInserts.map((row) => {
        const clean: RowRecord = {};
        for (const [key, value] of Object.entries(row)) {
          if (value !== undefined) clean[key] = value;
        }
        return clean;
      });

      const updates = Object.values(draftUpdates).map((entry) => ({
        primaryKey: entry.primaryKey,
        changes: entry.changes,
      }));

      const deletes = Object.values(draftDeletes).map((entry) => ({
        primaryKey: entry.primaryKey,
      }));

      await tableSaveChanges({ tableRef, inserts, updates, deletes });
      discardDrafts();
      setRefreshTick((current) => current + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save changes");
    } finally {
      setIsSaving(false);
    }
  };

  const truncateSqlPreview = `TRUNCATE TABLE ${quoteIdentifier(table.schema)}.${quoteIdentifier(table.name)};`;

  const runTruncate = async () => {
    setIsTruncating(true);
    setError(null);
    try {
      await tableTruncate(tableRef);
      discardDrafts();
      setRefreshTick((current) => current + 1);
      setPendingTruncate(false);
      setConfirmText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to truncate table");
    } finally {
      setIsTruncating(false);
    }
  };

  const totalPages = useMemo(() => {
    const total = rowsResponse?.totalEstimate ?? 0;
    return Math.max(Math.ceil(total / pageSize), 1);
  }, [pageSize, rowsResponse?.totalEstimate]);

  // ── Row selection ──────────────────────────────────────────────
  const allVisibleRowKeys = useMemo(
    () => new Set(effectiveRows.map((r) => r.rowKey)),
    [effectiveRows],
  );

  const isAllSelected =
    allVisibleRowKeys.size > 0 &&
    [...allVisibleRowKeys].every((key) => selectedRowKeys.has(key));

  const isSomeSelected =
    !isAllSelected && [...allVisibleRowKeys].some((key) => selectedRowKeys.has(key));

  const toggleSelectAll = useCallback(() => {
    if (isAllSelected) {
      setSelectedRowKeys(new Set());
    } else {
      setSelectedRowKeys(new Set(allVisibleRowKeys));
    }
  }, [isAllSelected, allVisibleRowKeys]);

  const handleRowClick = useCallback(
    (rowKey: string, index: number, event: React.MouseEvent) => {
      if (event.shiftKey && lastClickedRowRef.current) {
        const start = Math.min(lastClickedRowRef.current.index, index);
        const end = Math.max(lastClickedRowRef.current.index, index);
        const rangeKeys = effectiveRows
          .slice(start, end + 1)
          .map((r) => r.rowKey);
        setSelectedRowKeys((prev) => {
          const next = new Set(prev);
          for (const key of rangeKeys) next.add(key);
          return next;
        });
      } else if (event.metaKey || event.ctrlKey) {
        setSelectedRowKeys((prev) => {
          const next = new Set(prev);
          if (next.has(rowKey)) next.delete(rowKey);
          else next.add(rowKey);
          return next;
        });
      } else {
        setSelectedRowKeys(new Set([rowKey]));
      }
      lastClickedRowRef.current = { rowKey, index };
    },
    [effectiveRows],
  );

  const batchDeleteSelected = useCallback(() => {
    if (primaryKey.length === 0) return;
    const toDelete: Record<string, DeleteDraft> = {};
    for (const rowKey of selectedRowKeys) {
      const entry = effectiveRows.find((r) => r.rowKey === rowKey);
      if (!entry) continue;
      const row = entry.row;
      const pk = Object.fromEntries(
        primaryKey.map((column) => [column, row[column]]),
      );
      const whereSql = primaryKey
        .map((column) => {
          const value = pk[column];
          return value === null || value === undefined
            ? `${quoteIdentifier(column)} IS NULL`
            : `${quoteIdentifier(column)} = ${quoteValue(value)}`;
        })
        .join(" AND ");
      toDelete[rowKey] = {
        rowKey,
        primaryKey: pk,
        sqlPreview: `DELETE FROM ${quoteIdentifier(table.schema)}.${quoteIdentifier(table.name)} WHERE ${whereSql};`,
      };
    }
    setDraftDeletes((current) => ({ ...current, ...toDelete }));
    setSelectedRowKeys(new Set());
  }, [primaryKey, selectedRowKeys, effectiveRows, table.schema, table.name]);

  // ── Column resizing ───────────────────────────────────────────
  const columnWidthsRef = useRef(columnWidths);
  columnWidthsRef.current = columnWidths;

  const handleResizeMouseDown = useCallback(
    (column: string, event: React.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const currentWidth = columnWidthsRef.current[column] ?? 120;
      resizeRef.current = { column, startX: event.clientX, startWidth: currentWidth };
      const handleMouseMove = (e: MouseEvent) => {
        if (!resizeRef.current) return;
        const delta = e.clientX - resizeRef.current.startX;
        const newWidth = Math.max(60, resizeRef.current.startWidth + delta);
        setColumnWidths((prev) => ({ ...prev, [resizeRef.current!.column]: newWidth }));
      };
      const handleMouseUp = () => {
        resizeRef.current = null;
        document.removeEventListener("mousemove", handleMouseMove);
        document.removeEventListener("mouseup", handleMouseUp);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      };
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    },
    [],
  );

  // ── Keyboard navigation ───────────────────────────────────────
  const allNavigableCells = useMemo(() => {
    const cells: Array<{ rowKey: string; column: string }> = [];
    for (const { rowKey } of effectiveRows) {
      for (const column of visibleColumns) {
        cells.push({ rowKey, column });
      }
    }
    return cells;
  }, [effectiveRows, visibleColumns]);

  const handleTableKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (editingCell) return; // let the Input handle its own keys
      if (!focusedCell) return;

      const currentIdx = allNavigableCells.findIndex(
        (c) => c.rowKey === focusedCell.rowKey && c.column === focusedCell.column,
      );
      if (currentIdx === -1) return;

      let nextIdx = currentIdx;
      const colsCount = visibleColumns.length;

      switch (event.key) {
        case "ArrowRight":
          event.preventDefault();
          nextIdx = Math.min(currentIdx + 1, allNavigableCells.length - 1);
          break;
        case "ArrowLeft":
          event.preventDefault();
          nextIdx = Math.max(currentIdx - 1, 0);
          break;
        case "ArrowDown":
          event.preventDefault();
          nextIdx = Math.min(currentIdx + colsCount, allNavigableCells.length - 1);
          break;
        case "ArrowUp":
          event.preventDefault();
          nextIdx = Math.max(currentIdx - colsCount, 0);
          break;
        case "Tab":
          event.preventDefault();
          if (event.shiftKey) {
            nextIdx = Math.max(currentIdx - 1, 0);
          } else {
            nextIdx = Math.min(currentIdx + 1, allNavigableCells.length - 1);
          }
          break;
        case "Enter": {
          event.preventDefault();
          // Enter on a focused cell starts editing
          const entry = effectiveRowsRef.current.find((r) => r.rowKey === focusedCell.rowKey);
          if (entry) beginEditExistingCell(focusedCell.rowKey, entry.row, focusedCell.column);
          return;
        }
        case "Escape":
          event.preventDefault();
          setFocusedCell(null);
          return;
        default:
          return;
      }

      const next = allNavigableCells[nextIdx];
      if (next) setFocusedCell(next);
    },
    [editingCell, focusedCell, allNavigableCells, visibleColumns.length, beginEditExistingCell],
  );

  // ── Export CSV / JSON ──────────────────────────────────────────
  const exportData = useCallback(
    (format: "csv" | "json") => {
      const dataRows = effectiveRows.map(({ row }) => {
        const obj: Record<string, unknown> = {};
        for (const col of visibleColumns) {
          obj[col] = row[col] ?? null;
        }
        return obj;
      });

      let content: string;
      let mimeType: string;
      let extension: string;

      if (format === "json") {
        content = JSON.stringify(dataRows, null, 2);
        mimeType = "application/json";
        extension = "json";
      } else {
        const csvEscape = (v: unknown): string => {
          const s = normalizeDisplay(v);
          if (s.includes(",") || s.includes('"') || s.includes("\n")) {
            return `"${s.replaceAll('"', '""')}"`;
          }
          return s;
        };
        const header = visibleColumns.join(",");
        const rows = dataRows.map((row) =>
          visibleColumns.map((col) => csvEscape(row[col])).join(","),
        );
        content = [header, ...rows].join("\n");
        mimeType = "text/csv";
        extension = "csv";
      }

      const blob = new Blob([content], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${table.schema}_${table.name}.${extension}`;
      a.click();
      URL.revokeObjectURL(url);
    },
    [effectiveRows, visibleColumns, table.schema, table.name],
  );

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="border-b px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowFilters((v) => !v)}>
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

          <Button variant="default" size="sm" onClick={handleAddDraftRecord}>
            <Plus className="h-3.5 w-3.5" />
            Add record
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setPendingTruncate(true);
              setConfirmText("");
            }}
          >
            <Wand className="h-3.5 w-3.5" />
            Truncate
          </Button>

          {selectedRowKeys.size > 0 && (
            <Button variant="destructive" size="sm" onClick={() => setPendingBatchDelete(true)} disabled={primaryKey.length === 0}>
              <Trash2 className="h-3.5 w-3.5" />
              Delete ({selectedRowKeys.size})
            </Button>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
              <Download className="h-3.5 w-3.5" />
              Export page
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuItem onClick={() => exportData("csv")}>
                Export page as CSV
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportData("json")}>
                Export page as JSON
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <Badge variant="outline">{rowsResponse?.totalEstimate ?? 0} rows</Badge>
          <Badge variant="outline">+{dirtyCounts.inserts}</Badge>
          <Badge variant="outline">~{dirtyCounts.updates}</Badge>
          <Badge variant="outline">-{dirtyCounts.deletes}</Badge>
          <Button variant="outline" size="icon-sm" onClick={() => setRefreshTick((v) => v + 1)}>
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {showFilters && (
        <div className="border-b px-3 py-2 grid grid-cols-[220px_1fr] gap-2">
          <select
            className="h-8 rounded-lg border bg-background px-2 text-sm"
            value={filterColumn}
            onChange={(event) => {
              setFilterColumn(event.target.value);
              setPage(0);
            }}
          >
            {table.columns.map((column) => (
              <option key={column.name} value={column.name}>
                {column.name}
              </option>
            ))}
          </select>
          <Input
            value={filterValue}
            onChange={(event) => {
              setFilterValue(event.target.value);
              setPage(0);
            }}
            placeholder="Contains..."
          />
        </div>
      )}

      {error && <div className="px-3 py-2 text-xs text-destructive border-b">{error}</div>}

      <div className="flex-1 min-h-0 overflow-auto">
        {isLoading ? (
          <div className="h-full flex items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <Table className="text-xs border-separate border-spacing-0 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px]" onKeyDown={handleTableKeyDown} tabIndex={0}>
            <TableHeader className="sticky top-0 z-10 bg-muted/40 backdrop-blur-sm border-b-2 border-border">
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-10 border-r border-border px-1">
                  {isAllSelected ? (
                    <Checkbox checked onCheckedChange={toggleSelectAll} />
                  ) : isSomeSelected ? (
                    <button
                      type="button"
                      onClick={toggleSelectAll}
                      className="flex size-4 items-center justify-center rounded-[4px] border border-input bg-primary"
                    >
                      <svg width="8" height="2"><rect width="8" height="2" fill="white" rx="1" /></svg>
                    </button>
                  ) : (
                    <Checkbox checked={false} onCheckedChange={toggleSelectAll} />
                  )}
                </TableHead>
                {visibleColumns.map((columnName) => {
                  const sorted = sort[0]?.column === columnName ? sort[0].direction : null;
                  const column = columnMap[columnName];
                  const width = columnWidths[columnName];
                  return (
                    <TableHead
                      key={columnName}
                      className="cursor-pointer border-r border-border last:border-r-0 select-none hover:bg-muted/60 transition-colors relative group"
                      style={width ? { width, minWidth: width } : undefined}
                      onClick={() => {
                        setSort((current) => {
                          if (current[0]?.column !== columnName) {
                            return [{ column: columnName, direction: "asc" }];
                          }
                          if (current[0]?.direction === "asc") {
                            return [{ column: columnName, direction: "desc" }];
                          }
                          return [];
                        });
                      }}
                    >
                      <span className="font-semibold text-foreground/90">{columnName}</span>
                      <span className="ml-1.5 text-[10px] font-normal text-muted-foreground/70">{column?.data_type}</span>
                      {sorted && <span className="ml-1 text-[10px] font-medium text-primary">{sorted === "asc" ? "↑" : "↓"}</span>}
                      {/* Resize handle */}
                      <div
                        className="absolute right-0 top-0 bottom-0 w-1.5 cursor-col-resize hover:bg-primary/30 active:bg-primary/50 transition-colors z-20"
                        onMouseDown={(e) => handleResizeMouseDown(columnName, e)}
                        onClick={(e) => e.stopPropagation()}
                      />
                    </TableHead>
                  );
                })}
              </TableRow>
            </TableHeader>
            <TableBody>
              {draftInserts.map((row, insertIndex) => (
                <TableRow key={`insert:${insertIndex}`} className="bg-emerald-500/5 hover:bg-emerald-500/10">
                  <TableCell className="text-muted-foreground border-r border-border px-1">N</TableCell>
                  {visibleColumns.map((columnName) => {
                    const isEditing =
                      editingCell?.source === "insert" &&
                      editingCell.insertIndex === insertIndex &&
                      editingCell.column === columnName;
                    const value = row[columnName];
                    const colWidth = columnWidths[columnName];
                    const isFocusedInsert =
                      focusedCell?.rowKey === `insert:${insertIndex}` &&
                      focusedCell?.column === columnName;
                    return (
                      <TableCell
                        key={`insert:${insertIndex}:${columnName}`}
                        className={`font-mono border-r border-border last:border-r-0 ${isFocusedInsert ? "ring-2 ring-primary/40 ring-inset bg-primary/5" : ""} ${!colWidth ? "max-w-[280px]" : ""}`}
                        style={colWidth ? { width: colWidth, minWidth: colWidth } : undefined}
                        onDoubleClick={() => beginEditInsertCell(insertIndex, columnName)}
                        onClick={() => setFocusedCell({ rowKey: `insert:${insertIndex}`, column: columnName })}
                      >
                        {isEditing ? (
                          <Input
                            autoFocus
                            value={editingValue}
                            onChange={(event) => {
                              setEditingValue(event.target.value);
                              void loadFkOptions(columnName, event.target.value);
                            }}
                            onBlur={() => persistEditing()}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") {
                                event.preventDefault();
                                persistEditing();
                                // Advance to next column in the same insert row
                                const colIdx = visibleColumns.indexOf(columnName);
                                if (colIdx >= 0 && colIdx < visibleColumns.length - 1) {
                                  setFocusedCell({ rowKey: `insert:${insertIndex}`, column: visibleColumns[colIdx + 1] });
                                }
                              }
                              if (event.key === "Escape") cancelEditing();
                            }}
                            className="h-7 text-xs"
                          />
                        ) : (
                          <span className={value === null || value === undefined ? "italic text-muted-foreground/60" : ""}>
                            {normalizeDisplay(value)}
                          </span>
                        )}
                      </TableCell>
                    );
                  })}
                </TableRow>
              ))}

              {effectiveRows.map(({ row, rowKey, index }) => {
                const isSelected = selectedRowKeys.has(rowKey);
                const isRowUpdated = !!draftUpdates[rowKey];
                return (
                <TableRow
                  key={rowKey}
                  className={`${isSelected ? "bg-primary/10" : isRowUpdated ? "bg-amber-500/5" : index % 2 === 1 ? "bg-muted/30" : ""}`}
                  onClick={(e) => handleRowClick(rowKey, index, e)}
                >
                  <TableCell className="border-r border-border px-1" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center gap-0.5">
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => {
                          setSelectedRowKeys((prev) => {
                            const next = new Set(prev);
                            if (next.has(rowKey)) next.delete(rowKey);
                            else next.add(rowKey);
                            return next;
                          });
                        }}
                      />
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        onClick={() => handleStageDeleteRow(rowKey, row)}
                        disabled={primaryKey.length === 0}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                  {visibleColumns.map((columnName) => {
                    const draftValue = draftUpdates[rowKey]?.changes[columnName];
                    const effectiveValue = draftValue ?? row[columnName];
                    const isEditing =
                      editingCell?.source === "existing" &&
                      editingCell.rowKey === rowKey &&
                      editingCell.column === columnName;
                    const isFocused =
                      focusedCell?.rowKey === rowKey &&
                      focusedCell?.column === columnName;
                    const fk = findFkForColumn(columnName);
                    const isNull = effectiveValue === null || effectiveValue === undefined;
                    const colWidth = columnWidths[columnName];

                    return (
                      <TableCell
                        key={`${rowKey}:${columnName}`}
                        className={`font-mono truncate border-r border-border last:border-r-0 ${!colWidth ? "max-w-[280px]" : ""} ${isFocused ? "ring-2 ring-primary/40 ring-inset bg-primary/5" : ""}`}
                        style={colWidth ? { width: colWidth, minWidth: colWidth } : undefined}
                        title={normalizeDisplay(effectiveValue)}
                        onDoubleClick={() => beginEditExistingCell(rowKey, row, columnName)}
                        onClick={(e) => {
                          e.stopPropagation();
                          setFocusedCell({ rowKey, column: columnName });
                        }}
                      >
                        {isEditing ? (
                          <div className="space-y-1">
                            <Input
                              autoFocus
                              value={editingValue}
                              onChange={(event) => {
                                setEditingValue(event.target.value);
                                void loadFkOptions(columnName, event.target.value);
                              }}
                              onBlur={() => persistEditing(row)}
                              onKeyDown={(event) => {
                                if (event.key === "Enter") {
                                  event.preventDefault();
                                  persistEditing(row);
                                  // Advance focus to next cell after saving
                                  const cellIdx = allNavigableCells.findIndex(
                                    (c) => c.rowKey === rowKey && c.column === columnName,
                                  );
                                  const next =
                                    cellIdx >= 0 && cellIdx < allNavigableCells.length - 1
                                      ? allNavigableCells[cellIdx + 1]
                                      : null;
                                  if (
                                    next &&
                                    effectiveRowsRef.current.some(
                                      (r) => r.rowKey === next.rowKey,
                                    )
                                  ) {
                                    setFocusedCell(next);
                                  }
                                }
                                if (event.key === "Escape") cancelEditing();
                              }}
                              className="h-7 text-xs"
                            />
                            {fk && (
                              <div className="max-h-24 overflow-auto border rounded-md bg-background">
                                {isLoadingFk && (
                                  <div className="p-1 text-[10px] text-muted-foreground">Loading...</div>
                                )}
                                {!isLoadingFk && fkOptions?.options.map((option, idx) => (
                                  <button
                                    key={`${idx}:${option.label}`}
                                    type="button"
                                    className="w-full text-left px-2 py-1 text-[10px] hover:bg-muted"
                                    onMouseDown={(event) => {
                                      event.preventDefault();
                                      setEditingValue(normalizeDisplay(option.value));
                                    }}
                                  >
                                    {option.label}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className={draftValue !== undefined ? "text-amber-700 dark:text-amber-400" : isNull ? "italic text-muted-foreground/60" : ""}>
                            {normalizeDisplay(effectiveValue)}
                            {fk ? (
                              <button
                                type="button"
                                className="ml-1 text-[10px] text-muted-foreground/60 underline-offset-2 hover:underline hover:text-muted-foreground"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  onOpenRelatedTable?.(
                                    fk.referenced_schema ?? table.schema,
                                    fk.referenced_table,
                                  );
                                }}
                              >
                                ({fk.referenced_table}.{fk.referenced_column})
                              </button>
                            ) : null}
                          </span>
                        )}
                      </TableCell>
                    );
                  })}
                </TableRow>
                );
              })}

              {effectiveRows.length === 0 && draftInserts.length === 0 && (
                <TableRow>
                  <TableCell colSpan={Math.max(visibleColumns.length + 1, 1)} className="text-center py-8 text-muted-foreground/70 border-r-0">
                    No rows found on this page.
                  </TableCell>
                </TableRow>
              )}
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
          <span className="text-xs text-muted-foreground">Page {page + 1} / {totalPages}</span>
          <Button
            variant="outline"
            size="icon-sm"
            onClick={() => setPage((current) => current + 1)}
            disabled={isLoading || page + 1 >= totalPages}
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
          <span className="text-xs text-muted-foreground ml-2">Rows per page</span>
          {[25, 50, 100].map((size) => (
            <Button
              key={size}
              variant={pageSize === size ? "secondary" : "outline"}
              size="sm"
              onClick={() => {
                setPageSize(size);
                setPage(0);
              }}
            >
              {size}
            </Button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={discardDrafts} disabled={!hasDraftChanges || isSaving}>
            <Undo2 className="h-3.5 w-3.5" />
            Discard
          </Button>
          <Button variant="default" size="sm" onClick={() => void saveAllChanges()} disabled={!hasDraftChanges || isSaving}>
            {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save Changes
          </Button>
        </div>
      </div>

      <AlertDialog open={pendingDelete !== null} onOpenChange={(open) => !open && setPendingDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm row delete</AlertDialogTitle>
            <AlertDialogDescription>
              This action is staged and will be persisted only when you click <strong>Save Changes</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">SQL preview</p>
            <pre className="text-[11px] bg-muted rounded-md p-2 overflow-auto">{pendingDelete?.sqlPreview}</pre>
            <Input
              value={confirmText}
              onChange={(event) => setConfirmText(event.target.value)}
              placeholder={`Type ${table.name} to confirm`}
            />
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={applyDeleteConfirmation}
              disabled={confirmText !== table.name}
            >
              Stage Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={pendingBatchDelete} onOpenChange={setPendingBatchDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm batch delete</AlertDialogTitle>
            <AlertDialogDescription>
              This will stage deletion of <strong>{selectedRowKeys.size} rows</strong>. Changes are persisted only when you click <strong>Save Changes</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Input
              value={confirmText}
              onChange={(event) => setConfirmText(event.target.value)}
              placeholder={`Type ${table.name} to confirm`}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                batchDeleteSelected();
                setPendingBatchDelete(false);
                setConfirmText("");
              }}
              disabled={confirmText !== table.name}
            >
              Stage Delete ({selectedRowKeys.size})
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={pendingTruncate} onOpenChange={setPendingTruncate}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Truncate table</AlertDialogTitle>
            <AlertDialogDescription>
              This operation is immediate and removes all rows from the table.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">SQL preview</p>
            <pre className="text-[11px] bg-muted rounded-md p-2 overflow-auto">{truncateSqlPreview}</pre>
            <Input
              value={confirmText}
              onChange={(event) => setConfirmText(event.target.value)}
              placeholder={`Type ${table.name} to confirm`}
            />
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void runTruncate()}
              disabled={confirmText !== table.name || isTruncating}
            >
              {isTruncating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Database className="h-3.5 w-3.5" />
              )}
              Truncate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
