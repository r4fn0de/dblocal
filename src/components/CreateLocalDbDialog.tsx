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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface CreateLocalDbInput {
  name: string;
  postgresVersion: string;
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
  const [postgresVersion, setPostgresVersion] = useState("latest");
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

    if (tag.length > 32) {
      setError("Tag must be up to 32 characters");
      return;
    }

    setError(null);
    try {
      await onCreate({
        name: trimmed,
        postgresVersion,
        tag: tag.trim() || undefined,
        color,
      });
      setDbName("");
      setPostgresVersion("latest");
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
      setPostgresVersion("latest");
      setTag("");
      setColor("#22c55e");
      setError(null);
      onClose();
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent>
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
          <div className="mt-4 grid grid-cols-[1fr_auto] gap-3">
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
            <div className="grid gap-2">
              <Label htmlFor="db-color">Color</Label>
              <Input
                id="db-color"
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="h-9 w-12 p-1"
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
