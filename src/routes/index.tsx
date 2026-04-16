import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Database, Plus, Terminal } from "lucide-react";
import { useState } from "react";
import { ConnectionForm } from "@/components/ConnectionForm";
import { ConnectionList } from "@/components/ConnectionList";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { useConnections } from "@/hooks/useConnections";
import type { Connection, ConnectionInput } from "@/lib/types";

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
  const navigate = useNavigate();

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

  const handleSelectConnection = (connection: Connection) => {
    navigate({
      to: "/database/$connectionId",
      params: { connectionId: connection.id },
    });
  };

  return (
    <div className="h-full bg-background/60 px-2 pb-3 pt-0 flex flex-col">
      <div className="border rounded-lg p-4 flex-1 flex flex-col bg-background">
        {/* Actions */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-lg font-medium">Connections</h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              {connections.length}{" "}
              {connections.length === 1 ? "database" : "databases"}
            </p>
          </div>
          <div className="flex gap-2">
            <Link to="/query">
              <Button variant="outline">
                <Terminal className="h-4 w-4 mr-2" />
                Editor
              </Button>
            </Link>
            <Link to="/local">
              <Button variant="outline">
                <Database className="h-4 w-4 mr-2" />
                Local
              </Button>
            </Link>
            <Button onClick={handleAdd}>
              <Plus className="h-4 w-4 mr-2" />
              Add
            </Button>
            <ThemeToggle />
          </div>
        </div>

        <div className="flex-1">
          <ConnectionList
            connections={connections}
            isLoading={isLoading}
            onAdd={handleAdd}
            onEdit={handleEdit}
            onDelete={deleteConnection}
            onSelect={handleSelectConnection}
          />
        </div>
      </div>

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
  );
}

export const Route = createFileRoute("/")({
  component: Home,
});
