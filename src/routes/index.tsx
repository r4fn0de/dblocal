import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { ConnectionForm } from "@/components/ConnectionForm";
import { ConnectionList } from "@/components/ConnectionList";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useConnections } from "@/hooks/useConnections";
import type { Connection, ConnectionInput } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Code, Database } from "lucide-react";

export function Home() {
  const {
    connections,
    isLoading,
    saveConnection,
    deleteConnection,
    testConnection,
  } = useConnections();

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingConnection, setEditingConnection] = useState<Connection | null>(
    null,
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  const handleAdd = () => {
    setEditingConnection(null);
    setIsFormOpen(true);
  };

  const handleEdit = (connection: Connection) => {
    setEditingConnection(connection);
    setIsFormOpen(true);
  };

  const handleSave = async (connection: ConnectionInput) => {
    setIsSaving(true);
    try {
      await saveConnection(connection);
      setIsFormOpen(false);
    } finally {
      setIsSaving(false);
    }
  };

  const handleTest = async (connection: ConnectionInput): Promise<boolean> => {
    setIsTesting(true);
    try {
      return await testConnection(connection);
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div className="min-h-screen p-6 bg-background">
      <div className="max-w-2xl mx-auto">
        <header className="mb-8 flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold mb-2">Tauri Postgres Manager</h1>
            <p className="text-muted-foreground">
              Manage your PostgreSQL connections
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link to="/local">
              <Button variant="outline" size="sm" className="gap-2">
                <Database className="h-4 w-4" />
                Local DB
              </Button>
            </Link>
            <Link to="/query">
              <Button variant="outline" size="sm" className="gap-2">
                <Code className="h-4 w-4" />
                SQL Editor
              </Button>
            </Link>
            <ThemeToggle />
          </div>
        </header>

        <ConnectionList
          connections={connections}
          isLoading={isLoading}
          onAdd={handleAdd}
          onEdit={handleEdit}
          onDelete={deleteConnection}
        />

        <ConnectionForm
          connection={editingConnection}
          isOpen={isFormOpen}
          onClose={() => setIsFormOpen(false)}
          onSave={handleSave}
          onTest={handleTest}
          isSaving={isSaving}
          isTesting={isTesting}
        />
      </div>
    </div>
  );
}

export const Route = createFileRoute("/")({
  component: Home,
});
