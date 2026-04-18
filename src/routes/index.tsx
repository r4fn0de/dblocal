import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Database, HardDrive, Loader2, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ConnectionForm } from "@/components/ConnectionForm";
import { ConnectionList } from "@/components/ConnectionList";
import {
  CreateLocalDbDialog,
  type CreateLocalDbInput,
} from "@/components/CreateLocalDbDialog";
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
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { useConnections } from "@/hooks/useConnections";
import { useLocalDatabases } from "@/hooks/useLocalDatabases";
import { useConnectionTabsStore } from "@/lib/stores/connection-tabs";
import type { Connection, ConnectionInput } from "@/lib/types";

export function Home() {
  const {
    connections,
    isLoading: isLoadingConnections,
    saveConnection,
    deleteConnection,
    testConnection,
  } = useConnections();
  const {
    databases: localDatabases,
    create: createLocalDb,
    remove: removeLocalDb,
    start: startLocalDb,
    pause: pauseLocalDb,
  } = useLocalDatabases();

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isLocalDbDialogOpen, setIsLocalDbDialogOpen] = useState(false);
  const [editingConnection, setEditingConnection] = useState<Connection | null>(
    null,
  );
  const [isSaving, setIsSaving] = useState(false);
  const [isCreatingLocalDb, setIsCreatingLocalDb] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const navigate = useNavigate();

  const filteredConnections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return connections;
    return connections.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.host.toLowerCase().includes(q) ||
        c.database.toLowerCase().includes(q) ||
        (c.url ?? "").toLowerCase().includes(q),
    );
  }, [connections, searchQuery]);

  const localDbById = useMemo(
    () => Object.fromEntries(localDatabases.map((db) => [db.id, db])),
    [localDatabases],
  );

  const handleAdd = () => {
    setEditingConnection(null);
    setIsFormOpen(true);
  };

  const handleAddLocalDb = () => {
    setIsLocalDbDialogOpen(true);
  };

  const handleCreateLocalDb = async (input: CreateLocalDbInput) => {
    setIsCreatingLocalDb(true);
    let createdDbId: string | null = null;
    try {
      const db = await createLocalDb({
        name: input.name,
        databaseName: input.databaseName,
        username: input.username,
        postgresVersion: input.postgresVersion,
        password: input.password,
        port: input.port,
        autoStart: input.autoStart,
      });
      createdDbId = db.id;
      const parsed = new URL(db.connection_string);
      const database =
        parsed.pathname.replace(/^\//, "") ||
        db.database_name ||
        input.databaseName ||
        input.name;
      const port = Number(parsed.port || "5432");
      const username = decodeURIComponent(
        parsed.username || db.username || input.username || "postgres",
      );
      const password = decodeURIComponent(parsed.password || "");

      const localConnection: ConnectionInput = {
        id: db.id,
        name: db.name,
        host: parsed.hostname || "localhost",
        port,
        database,
        username,
        password,
        ssl_mode: "disable",
        url: db.connection_string,
        is_local: true,
        connection_string: db.connection_string,
        postgres_version: db.postgres_version ?? input.postgresVersion,
        tag: input.tag,
        color: input.color,
        local_auto_start: db.auto_start,
      };

      await saveConnection(localConnection);
      navigate({
        to: "/database/$connectionId",
        params: { connectionId: db.id },
      });
    } catch (error) {
      // Tenta evitar órfãos quando criação de DB local passou, mas persistência da conexão falhou.
      if (createdDbId) {
        await removeLocalDb(createdDbId).catch(() => undefined);
      }
      throw error;
    } finally {
      setIsCreatingLocalDb(false);
    }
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

  const handleStartLocalDb = async (id: string) => {
    await startLocalDb(id);
  };

  const handlePauseLocalDb = async (id: string) => {
    await pauseLocalDb(id);
  };

  const handleRequestDelete = (id: string) => {
    setPendingDeleteId(id);
  };

  const handleConfirmDelete = async () => {
    if (!pendingDeleteId || isDeleting) return;
    const connectionToDelete =
      connections.find((c) => c.id === pendingDeleteId) ?? null;

    setIsDeleting(true);
    try {
      if (connectionToDelete?.is_local) {
        await removeLocalDb(pendingDeleteId);
      }
      await deleteConnection(pendingDeleteId);
      useConnectionTabsStore.getState().removeTab(pendingDeleteId);
      toast.success(
        connectionToDelete?.is_local
          ? "Local database deleted successfully"
          : "Connection removed successfully",
      );
      setPendingDeleteId(null);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : "Failed to delete. Please try again.",
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const pendingDeleteName = pendingDeleteId
    ? (connections.find((c) => c.id === pendingDeleteId)?.name ?? null)
    : null;
  const pendingDeleteConnection = pendingDeleteId
    ? (connections.find((c) => c.id === pendingDeleteId) ?? null)
    : null;
  const isPendingDeleteLocal = pendingDeleteConnection?.is_local === true;

  return (
    <div className="h-full flex flex-col">
      <div className="border-x border-b rounded-lg p-4 flex-1 flex flex-col bg-background">
        <div className="flex items-center justify-between mb-4">
          <span className="text-sm font-medium text-muted-foreground">
            {filteredConnections.length}{" "}
            {filteredConnections.length === 1 ? "database" : "databases"}
            {searchQuery &&
              connections.length !== filteredConnections.length && (
                <> · {connections.length} total</>
              )}
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button />}>
              <Plus className="h-4 w-4 mr-2" />
              Add
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={handleAdd}>
                <Database className="mr-2 h-4 w-4" />
                Remote Connection
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleAddLocalDb}>
                <HardDrive className="mr-2 h-4 w-4" />
                New Local Database
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {connections.length > 0 && (
          <div className="relative mb-3">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search connections…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 h-8 text-sm"
            />
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain">
          <ConnectionList
            connections={filteredConnections}
            localDbById={localDbById}
            isLoading={isLoadingConnections}
            onAdd={handleAdd}
            onEdit={handleEdit}
            onDelete={handleRequestDelete}
            onSelect={handleSelectConnection}
            onStartLocal={handleStartLocalDb}
            onPauseLocal={handlePauseLocalDb}
          />
        </div>
      </div>

      <AlertDialog
        open={!!pendingDeleteId}
        onOpenChange={(open) => !open && setPendingDeleteId(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete connection?</AlertDialogTitle>
            <AlertDialogDescription>
              {isPendingDeleteLocal ? (
                <>
                  This will remove
                  {pendingDeleteName
                    ? ` "${pendingDeleteName}"`
                    : " this local database"}{" "}
                  from the list and permanently delete all local database data.
                  This action cannot be undone.
                </>
              ) : (
                <>
                  This will remove
                  {pendingDeleteName
                    ? ` "${pendingDeleteName}"`
                    : " this connection"}{" "}
                  from the list. This action cannot be undone.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              disabled={isDeleting}
              className="gap-2"
            >
              {isDeleting && <Loader2 className="h-4 w-4 animate-spin" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ConnectionForm
        connection={editingConnection}
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        onSave={handleSave}
        onTest={handleTest}
        isSaving={isSaving}
        isTesting={isTesting}
      />

      <CreateLocalDbDialog
        isOpen={isLocalDbDialogOpen}
        onClose={() => setIsLocalDbDialogOpen(false)}
        onCreate={handleCreateLocalDb}
        isCreating={isCreatingLocalDb}
      />
    </div>
  );
}

export const Route = createFileRoute("/")({
  component: Home,
});
