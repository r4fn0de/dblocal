import { History, Plus, Star } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useSqlWorkspace } from "@/hooks/useSqlWorkspace";
import type { SqlHistoryEntry, SqlSavedQuery } from "@/lib/types";

interface SqlWorkspaceSidebarProps {
  connectionId: null | string;
  connectionName: string;
  onLoadFromSaved: (entry: SqlSavedQuery) => void;
  onLoadFromHistory: (entry: SqlHistoryEntry) => void;
  onNewQuery: () => void;
}

const MAX_HISTORY_PREVIEW = 120;

function previewSql(sql: string): string {
  const normalized = sql.replace(/\s+/g, " ").trim();
  if (normalized.length <= MAX_HISTORY_PREVIEW) return normalized;
  return `${normalized.slice(0, MAX_HISTORY_PREVIEW)}...`;
}

export function SqlWorkspaceSidebar({
  connectionId,
  connectionName,
  onLoadFromSaved,
  onLoadFromHistory,
  onNewQuery,
}: SqlWorkspaceSidebarProps) {
  const { savedQueries, history } = useSqlWorkspace(connectionId);
  const [activeTab, setActiveTab] = useState<"saved" | "history">("history");

  const sortedSaved = useMemo(
    () =>
      [...savedQueries].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [savedQueries],
  );

  const sortedHistory = useMemo(
    () => [...history].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [history],
  );

  return (
    <aside className="w-72 border-y border-r bg-background/95 min-h-0 flex flex-col">
      <div className="px-3 py-2 border-b flex items-center justify-between gap-2">
        <p className="text-sm font-medium truncate">{connectionName}</p>
        <Button variant="ghost" size="icon-xs" onClick={onNewQuery}>
          <Plus className="h-3.5 w-3.5" />
        </Button>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as "saved" | "history")}
        className="flex-1 min-h-0 px-3 pb-3"
      >
        <TabsList className="mt-3">
          <TabsTrigger value="saved">Saved</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>

        <TabsContent
          value="saved"
          className="min-h-0 overflow-auto overscroll-y-contain mt-3"
        >
          <div className="space-y-1">
            {sortedSaved.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="w-full border rounded-md p-2 text-left hover:bg-muted/40"
                onClick={() => onLoadFromSaved(entry)}
              >
                <p className="text-sm font-medium truncate">{entry.title}</p>
                <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                  {previewSql(entry.sql)}
                </p>
              </button>
            ))}

            {sortedSaved.length === 0 && (
              <div className="h-[55vh] flex flex-col items-center justify-center text-center text-muted-foreground">
                <Star className="h-10 w-10 mb-3 opacity-60" />
                <p className="text-sm">No saved queries</p>
              </div>
            )}
          </div>
        </TabsContent>

        <TabsContent
          value="history"
          className="min-h-0 overflow-auto overscroll-y-contain mt-3"
        >
          <div className="space-y-1">
            {sortedHistory.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="w-full border rounded-md p-2 text-left hover:bg-muted/40"
                onClick={() => onLoadFromHistory(entry)}
              >
                <p className="text-xs text-muted-foreground truncate">
                  {new Date(entry.createdAt).toLocaleString()}
                </p>
                <p className="text-sm truncate mt-0.5">{entry.sqlPreview}</p>
              </button>
            ))}

            {sortedHistory.length === 0 && (
              <div className="h-[55vh] flex flex-col items-center justify-center text-center text-muted-foreground">
                <History className="h-10 w-10 mb-3 opacity-60" />
                <p className="text-sm">Your history is empty</p>
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </aside>
  );
}
