import { useState } from "react";
import Editor from "@monaco-editor/react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Play, Database, Loader2 } from "lucide-react";
import type { Connection, QueryResult } from "@/lib/types";
import { QueryResults } from "./QueryResults";

interface SqlEditorProps {
  connections: Connection[];
  selectedConnection: string | null;
  onSelectConnection: (id: string) => void;
  onExecute: (sql: string) => Promise<void>;
  isExecuting: boolean;
  lastResult: QueryResult | null;
  lastError: string | null;
}

const DEFAULT_SQL = `-- Write your SQL query here
SELECT * FROM information_schema.tables
LIMIT 10;`;

export function SqlEditor({
  connections,
  selectedConnection,
  onSelectConnection,
  onExecute,
  isExecuting,
  lastResult,
  lastError,
}: SqlEditorProps) {
  const [sql, setSql] = useState(DEFAULT_SQL);

  const handleExecute = async () => {
    if (!selectedConnection || !sql.trim()) return;
    await onExecute(sql);
  };

  return (
    <div className="flex flex-col h-full gap-4">
      {/* Header com seletor de conexão */}
      <div className="flex items-center gap-4 p-4 border-b bg-card">
        <Database className="h-5 w-5 text-muted-foreground" />
        <Select
          value={selectedConnection || undefined}
          onValueChange={(value) => value && onSelectConnection(value)}
        >
          <SelectTrigger className="w-[280px]">
            <SelectValue placeholder="Select a connection" />
          </SelectTrigger>
          <SelectContent>
            {connections.map((conn) => (
              <SelectItem key={conn.id} value={conn.id}>
                {conn.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          onClick={handleExecute}
          disabled={!selectedConnection || isExecuting || !sql.trim()}
          className="gap-2"
        >
          {isExecuting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Play className="h-4 w-4" />
          )}
          Run Query
        </Button>
      </div>

      {/* Editor Monaco */}
      <div className="flex-1 min-h-[300px] border rounded-md overflow-hidden">
        <Editor
          height="100%"
          defaultLanguage="sql"
          value={sql}
          onChange={(value) => setSql(value || "")}
          theme="vs-dark"
          options={{
            minimap: { enabled: false },
            fontSize: 14,
            lineNumbers: "on",
            roundedSelection: false,
            scrollBeyondLastLine: false,
            automaticLayout: true,
            padding: { top: 16 },
          }}
        />
      </div>

      {/* Resultados */}
      <QueryResults result={lastResult} error={lastError} />
    </div>
  );
}
