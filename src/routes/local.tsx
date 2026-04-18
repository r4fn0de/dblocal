import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useLocalDb } from "@/hooks/useLocalDb";
import { QueryResults } from "@/components/QueryResults";
import { Button } from "@/components/ui/button";
import Editor from "@monaco-editor/react";
import { ArrowLeft, Play, Loader2, Database, Trash2 } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const DEFAULT_SQL = `-- PGlite Local Database
-- Your data is persisted in the browser

-- Create a table
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) UNIQUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Insert sample data
INSERT INTO users (name, email) VALUES
  ('John Doe', 'john@example.com'),
  ('Jane Smith', 'jane@example.com')
ON CONFLICT DO NOTHING;

-- Query data
SELECT * FROM users;`;

export function LocalDbPage() {
  const { isLoading, error, isReady, execute } = useLocalDb();
  const [sql, setSql] = useState(DEFAULT_SQL);
  const [isExecuting, setIsExecuting] = useState(false);
  const [result, setResult] = useState<{
    columns: Array<{ name: string; type_name: string }>;
    rows: unknown[][];
    row_count: number;
  } | null>(null);
  const [queryError, setQueryError] = useState<string | null>(null);

  const handleExecute = async () => {
    if (!isReady || !sql.trim()) return;

    setIsExecuting(true);
    setQueryError(null);
    setResult(null);

    try {
      const queryResult = await execute(sql);
      setResult(queryResult);
    } catch (err) {
      setQueryError(err instanceof Error ? err.message : "Query failed");
    } finally {
      setIsExecuting(false);
    }
  };

  const handleClearData = async () => {
    if (!isReady) return;
    try {
      await execute("DROP TABLE IF EXISTS users;");
      setResult(null);
      setQueryError(null);
    } catch (err) {
      setQueryError(
        err instanceof Error ? err.message : "Failed to clear data",
      );
    }
  };

  if (isLoading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4 text-muted-foreground" />
          <p className="text-muted-foreground">Initializing PGlite...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="text-center max-w-md">
          <Database className="h-12 w-12 mx-auto mb-4 text-destructive" />
          <h2 className="text-lg font-semibold mb-2">Failed to initialize</h2>
          <p className="text-sm text-muted-foreground mb-4">{error}</p>
          <p className="text-xs text-muted-foreground">
            Try reloading the page or clearing browser storage.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="border-x border-b rounded-lg flex-1 flex flex-col bg-background overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b bg-card">
          <div className="flex items-center gap-4">
            <Link to="/">
              <Button variant="ghost" size="sm" className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
            </Link>
            <div className="flex items-center gap-2">
              <Database className="h-5 w-5 text-green-500" />
              <h1 className="font-semibold">Local Database (PGlite)</h1>
              <span className="text-xs bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200 px-2 py-0.5 rounded">
                {isReady ? "Ready" : "Loading"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <AlertDialog>
              <AlertDialogTrigger>
                <Button variant="outline" size="sm" className="gap-2">
                  <Trash2 className="h-4 w-4" />
                  Clear Data
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Clear all data?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will drop all tables and data in your local database.
                    This action cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction onClick={handleClearData}>
                    Clear
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>

            <Button
              onClick={handleExecute}
              disabled={!isReady || isExecuting || !sql.trim()}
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
        </div>

        {/* Main Content */}
        <div className="flex-1 flex flex-col p-4 gap-4 min-h-0">
          {/* Editor */}
          <div className="flex-1 min-h-[200px] border rounded-md overflow-hidden">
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

          {/* Results */}
          <div className="h-1/3 min-h-[150px]">
            <QueryResults result={result} error={queryError} />
          </div>
        </div>
      </div>
    </div>
  );
}

export const Route = createFileRoute("/local")({
  component: LocalDbPage,
});
