import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function generateStrongPassword(length = 20): string {
  const alphabet =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*()-_=+";
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

export interface CreateLocalDbInput {
  name: string;
  databaseName?: string;
  username: string;
  postgresVersion: string;
  password?: string;
  port?: number;
  autoStart: boolean;
  tag?: string;
  color?: string;
}

interface CreateLocalDbDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (input: CreateLocalDbInput) => Promise<void>;
  isCreating: boolean;
}

export function CreateLocalDbDialog({
  isOpen,
  onClose,
  onCreate,
  isCreating,
}: CreateLocalDbDialogProps) {
  const [dbName, setDbName] = useState("");
  const [databaseName, setDatabaseName] = useState("");
  const [username, setUsername] = useState("postgres");
  const [postgresVersion, setPostgresVersion] = useState("latest");
  const [password, setPassword] = useState("");
  const [port, setPort] = useState("");
  const [autoStart, setAutoStart] = useState(true);
  const [tag, setTag] = useState("");
  const [color, setColor] = useState("#22c55e");
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async () => {
    const trimmed = dbName.trim();
    if (!trimmed) {
      setError("Database name is required");
      return;
    }

    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(trimmed)) {
      setError(
        "Invalid name. Must start with a letter or underscore, and contain only letters, numbers, and underscores.",
      );
      return;
    }
    const trimmedDatabaseName = databaseName.trim();
    if (
      trimmedDatabaseName &&
      !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(trimmedDatabaseName)
    ) {
      setError(
        "Invalid database name. Must start with a letter or underscore, and contain only letters, numbers, and underscores.",
      );
      return;
    }
    const trimmedUsername = username.trim();
    if (!trimmedUsername) {
      setError("Username is required");
      return;
    }
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(trimmedUsername)) {
      setError(
        "Invalid username. Must start with a letter or underscore, and contain only letters, numbers, and underscores.",
      );
      return;
    }

    if (tag.length > 32) {
      setError("Tag must be up to 32 characters");
      return;
    }

    const trimmedPort = port.trim();
    if (trimmedPort) {
      const parsed = Number.parseInt(trimmedPort, 10);
      if (Number.isNaN(parsed) || parsed < 1 || parsed > 65535) {
        setError("Port must be a number between 1 and 65535");
        return;
      }
    }

    setError(null);
    try {
      await onCreate({
        name: trimmed,
        databaseName: trimmedDatabaseName || undefined,
        username: trimmedUsername,
        postgresVersion,
        password: password || undefined,
        port: trimmedPort ? Number.parseInt(trimmedPort, 10) : undefined,
        autoStart,
        tag: tag.trim() || undefined,
        color,
      });
      setDbName("");
      setDatabaseName("");
      setUsername("postgres");
      setPostgresVersion("latest");
      setPassword("");
      setPort("");
      setAutoStart(true);
      setTag("");
      setColor("#22c55e");
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create database");
    }
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setDbName("");
      setDatabaseName("");
      setUsername("postgres");
      setPostgresVersion("latest");
      setPassword("");
      setPort("");
      setAutoStart(true);
      setTag("");
      setColor("#22c55e");
      setError(null);
      onClose();
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Create Local Database</DialogTitle>
          <DialogDescription>
            Create a new PostgreSQL database that runs locally on your machine.
          </DialogDescription>
        </DialogHeader>

        <div className="py-4">
          <Label htmlFor="db-name">Database Name</Label>
          <Input
            id="db-name"
            value={dbName}
            onChange={(e) => {
              setDbName(e.target.value);
              setError(null);
            }}
            placeholder="my_database"
            className="mt-2"
            disabled={isCreating}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !isCreating) {
                handleCreate();
              }
            }}
          />
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="database-name">DB Identifier</Label>
              <Input
                id="database-name"
                value={databaseName}
                onChange={(e) => {
                  setDatabaseName(e.target.value);
                  setError(null);
                }}
                placeholder="defaults to display name"
                disabled={isCreating}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="db-username">Username</Label>
              <Input
                id="db-username"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value);
                  setError(null);
                }}
                placeholder="postgres"
                disabled={isCreating}
              />
            </div>
          </div>
          <div className="mt-4 grid gap-2">
            <Label>PostgreSQL Version</Label>
            <Select
              value={postgresVersion}
              onValueChange={(value) => {
                setPostgresVersion(value ?? "latest");
              }}
              disabled={isCreating}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="latest">Latest stable</SelectItem>
                <SelectItem value="17">17.x</SelectItem>
                <SelectItem value="16">16.x</SelectItem>
                <SelectItem value="15">15.x</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <div className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
                <Label htmlFor="db-password">Password (optional)</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-[10px] sm:text-[11px] whitespace-nowrap"
                  onClick={() => {
                    setPassword(generateStrongPassword());
                    setError(null);
                  }}
                  disabled={isCreating}
                >
                  Generate password
                </Button>
              </div>
              <Input
                id="db-password"
                type="password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError(null);
                }}
                placeholder="Leave empty to auto-generate"
                disabled={isCreating}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="db-port">Port (optional)</Label>
              <Input
                id="db-port"
                type="number"
                min={1}
                max={65535}
                value={port}
                onChange={(e) => {
                  setPort(e.target.value);
                  setError(null);
                }}
                placeholder="Auto"
                disabled={isCreating}
              />
            </div>
          </div>
          <div className="mt-4 flex items-center gap-2 rounded-md border border-border/60 p-2">
            <Checkbox
              checked={autoStart}
              onCheckedChange={(checked) => {
                setAutoStart(checked === true);
              }}
              disabled={isCreating}
            />
            <Label className="text-sm leading-none">Start database after creation</Label>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
            <div className="grid gap-2">
              <Label htmlFor="db-tag">Tag (optional)</Label>
              <Input
                id="db-tag"
                value={tag}
                onChange={(e) => {
                  setTag(e.target.value);
                  setError(null);
                }}
                placeholder="backend, local-dev..."
                maxLength={32}
                disabled={isCreating}
              />
            </div>
            <div className="grid gap-2 sm:justify-self-end">
              <Label htmlFor="db-color">Color</Label>
              <Input
                id="db-color"
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="h-9 w-full p-1 sm:w-12"
                disabled={isCreating}
              />
            </div>
          </div>
          {error && (
            <p className="text-sm text-destructive mt-2">{error}</p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={isCreating}>
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={isCreating || !dbName.trim()}>
            {isCreating ? "Creating..." : "Create Database"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
