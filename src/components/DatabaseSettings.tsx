import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  AlertTriangle,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  Shuffle,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useConnections } from "@/hooks/useConnections";
import { useLocalDatabases } from "@/hooks/useLocalDatabases";
import { useConnectionTabsStore } from "@/lib/stores/connection-tabs";
import type { Connection, LocalDbInfo, SslMode } from "@/lib/types";

const SSL_MODES: { value: SslMode; label: string }[] = [
  { value: "disable", label: "Disable" },
  { value: "prefer", label: "Prefer" },
  { value: "require", label: "Require" },
  { value: "verify_ca", label: "Verify CA" },
  { value: "verify_full", label: "Verify Full" },
];

const COLOR_SWATCHES = [
  "#64748b",
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
];

function generateStrongPassword(length = 20): string {
  const alphabet =
    "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*()-_=+";
  const bytes = new Uint32Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

interface DatabaseSettingsProps {
  connection: Connection;
  localDb: LocalDbInfo | null;
}

/**
 * Painel de configurações da conexão.
 *
 * Seções:
 * - Identity: nome, tag, cor (visual).
 * - Connection: host, port, database, user, password, SSL mode (só remote).
 * - Local DB: auto-start, rotação de senha, informações do instance.
 * - Danger Zone: delete connection (+ delete local data para locais).
 */
export function DatabaseSettings({
  connection,
  localDb,
}: DatabaseSettingsProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { saveConnection, deleteConnection, testConnection } = useConnections();
  const {
    rename: renameLocalDb,
    remove: removeLocalDb,
    rotatePassword: rotateLocalPassword,
  } = useLocalDatabases();

  const isLocal = connection.is_local === true;

  // ===== Identity (name, tag, color) =====
  const [name, setName] = useState(connection.name);
  const [tag, setTag] = useState(connection.tag ?? "");
  const [color, setColor] = useState(connection.color ?? "");
  const [isSavingIdentity, setIsSavingIdentity] = useState(false);

  // ===== Connection fields (remote) =====
  const [host, setHost] = useState(connection.host);
  const [port, setPort] = useState(connection.port);
  const [database, setDatabase] = useState(connection.database);
  const [username, setUsername] = useState(connection.username);
  const [password, setPassword] = useState(connection.password);
  const [sslMode, setSslMode] = useState<SslMode>(connection.ssl_mode);
  const [showPassword, setShowPassword] = useState(false);
  const [isSavingConnection, setIsSavingConnection] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  // ===== Local DB =====
  const [autoStart, setAutoStart] = useState(
    connection.local_auto_start ?? true,
  );
  const [isSavingAutoStart, setIsSavingAutoStart] = useState(false);
  const [newLocalPassword, setNewLocalPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [isRotating, setIsRotating] = useState(false);
  const [rotateDialogOpen, setRotateDialogOpen] = useState(false);

  // ===== Danger zone =====
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteLocalData, setDeleteLocalData] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);

  // Re-sync local state when connection id changes (e.g. switching DBs).
  useEffect(() => {
    setName(connection.name);
    setTag(connection.tag ?? "");
    setColor(connection.color ?? "");
    setHost(connection.host);
    setPort(connection.port);
    setDatabase(connection.database);
    setUsername(connection.username);
    setPassword(connection.password);
    setSslMode(connection.ssl_mode);
    setAutoStart(connection.local_auto_start ?? true);
  }, [connection]);

  const identityDirty = useMemo(
    () =>
      name.trim() !== connection.name ||
      (tag.trim() || undefined) !== connection.tag ||
      (color.trim() || undefined) !== connection.color,
    [name, tag, color, connection],
  );

  const connectionDirty = useMemo(
    () =>
      host !== connection.host ||
      port !== connection.port ||
      database !== connection.database ||
      username !== connection.username ||
      password !== connection.password ||
      sslMode !== connection.ssl_mode,
    [host, port, database, username, password, sslMode, connection],
  );

  const handleSaveIdentity = async () => {
    if (!identityDirty) return;
    if (!name.trim()) {
      toast.error("Name cannot be empty");
      return;
    }
    setIsSavingIdentity(true);
    try {
      // Para DBs locais, também renomeia o instance para manter sincronizado.
      if (isLocal && name.trim() !== connection.name) {
        await renameLocalDb(connection.id, name.trim());
      }
      await saveConnection({
        ...connection,
        name: name.trim(),
        tag: tag.trim() || undefined,
        color: color.trim() || undefined,
      });
      await queryClient.invalidateQueries({ queryKey: ["local-db-status"] });
      toast.success("Identity updated");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update identity",
      );
    } finally {
      setIsSavingIdentity(false);
    }
  };

  const handleSaveConnection = async () => {
    if (!connectionDirty) return;
    setIsSavingConnection(true);
    try {
      await saveConnection({
        ...connection,
        host,
        port,
        database,
        username,
        password,
        ssl_mode: sslMode,
        // Se a conexão tinha URL, o edit via campos invalida ela.
        url: undefined,
      });
      await queryClient.invalidateQueries({
        queryKey: ["database-info", connection.id],
      });
      toast.success("Connection updated");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update connection",
      );
    } finally {
      setIsSavingConnection(false);
    }
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    const toastId = toast.loading("Testing connection...");
    try {
      const ok = await testConnection({
        ...connection,
        host,
        port,
        database,
        username,
        password,
        ssl_mode: sslMode,
        url: undefined,
      });
      if (ok) {
        toast.success("Connection successful", { id: toastId });
      } else {
        toast.error("Connection failed", { id: toastId });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Test failed", {
        id: toastId,
      });
    } finally {
      setIsTesting(false);
    }
  };

  const handleToggleAutoStart = async (next: boolean) => {
    setAutoStart(next);
    setIsSavingAutoStart(true);
    try {
      await saveConnection({
        ...connection,
        local_auto_start: next,
      });
      toast.success(next ? "Auto-start enabled" : "Auto-start disabled");
    } catch (err) {
      // Rollback UI on failure.
      setAutoStart(!next);
      toast.error(
        err instanceof Error ? err.message : "Failed to update auto-start",
      );
    } finally {
      setIsSavingAutoStart(false);
    }
  };

  const handleRotatePassword = async () => {
    const pwd = newLocalPassword.trim();
    if (pwd.length < 8) {
      toast.error("Password must be at least 8 characters");
      return;
    }
    setIsRotating(true);
    const toastId = toast.loading("Rotating password...");
    try {
      const updated = await rotateLocalPassword(
        connection.id,
        connection.username,
        pwd,
      );
      // Sincroniza password/connection_string na store de conexões.
      await saveConnection({
        ...connection,
        password: pwd,
        connection_string: updated.connection_string,
      });
      setPassword(pwd);
      setNewLocalPassword("");
      setRotateDialogOpen(false);
      toast.success("Password rotated", { id: toastId });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to rotate password",
        { id: toastId },
      );
    } finally {
      setIsRotating(false);
    }
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    const toastId = toast.loading("Deleting connection...");
    try {
      await queryClient.cancelQueries({
        predicate: (query) =>
          query.queryKey.some((part) => part === connection.id),
      });

      if (isLocal && deleteLocalData) {
        // Apaga os arquivos do instance (para + delete).
        await removeLocalDb(connection.id, { refresh: false });
      }
      await deleteConnection(connection.id, { refresh: false });
      useConnectionTabsStore.getState().removeTab(connection.id);
      queryClient.removeQueries({
        predicate: (query) =>
          query.queryKey.some((part) => part === connection.id),
      });
      toast.success("Connection deleted", { id: toastId });
      navigate({ to: "/" });
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to delete connection",
        { id: toastId },
      );
      setIsDeleting(false);
    }
  };

  const copyToClipboard = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied`);
    } catch {
      toast.error("Failed to copy");
    }
  };

  return (
    <div className="h-full overflow-auto">
      <div className="mx-auto max-w-3xl px-6 py-6 space-y-6">
        <header className="space-y-1">
          <h1 className="text-xl font-medium">Settings</h1>
          <p className="text-sm text-muted-foreground">
            Manage this connection's configuration, credentials, and lifecycle.
          </p>
        </header>

        {/* ============ IDENTITY ============ */}
        <Section
          title="Identity"
          description="How this connection appears in the sidebar and breadcrumbs."
        >
          <Field label="Name">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Database"
            />
          </Field>

          <Field
            label="Tag"
            hint="Optional label to group related connections (e.g. 'staging', 'prod')."
          >
            <Input
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              placeholder="Optional"
            />
          </Field>

          <Field
            label="Color"
            hint="Visual accent used in the connection list."
          >
            <div className="flex flex-wrap items-center gap-2">
              {COLOR_SWATCHES.map((swatch) => {
                const isSelected = color === swatch;
                return (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setColor(isSelected ? "" : swatch)}
                    className={`h-6 w-6 rounded-full border-2 transition-transform ${
                      isSelected
                        ? "scale-110 border-foreground"
                        : "border-transparent hover:scale-105"
                    }`}
                    style={{ backgroundColor: swatch }}
                    aria-label={`Select color ${swatch}`}
                  />
                );
              })}
              {color && (
                <button
                  type="button"
                  onClick={() => setColor("")}
                  className="text-xs text-muted-foreground hover:text-foreground underline-offset-4 hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
          </Field>

          <div className="flex justify-end pt-1">
            <Button
              size="sm"
              onClick={handleSaveIdentity}
              disabled={!identityDirty || isSavingIdentity}
            >
              {isSavingIdentity && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              Save identity
            </Button>
          </div>
        </Section>

        {/* ============ CONNECTION ============ */}
        <Section
          title="Connection"
          description={
            isLocal
              ? "Credentials for the embedded PostgreSQL instance. Editing fields overrides any stored URL."
              : "Host, credentials and SSL mode for the remote database."
          }
        >
          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <Field label="Host">
                <Input
                  value={host}
                  onChange={(e) => setHost(e.target.value)}
                  disabled={isLocal}
                />
              </Field>
            </div>
            <Field label="Port">
              <Input
                type="number"
                min={1}
                max={65535}
                value={port}
                onChange={(e) =>
                  setPort(Number.parseInt(e.target.value, 10) || 5432)
                }
                disabled={isLocal}
              />
            </Field>
          </div>

          <Field label="Database">
            <Input
              value={database}
              onChange={(e) => setDatabase(e.target.value)}
              disabled={isLocal}
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Username">
              <Input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={isLocal}
              />
            </Field>
            <Field label="Password">
              <div className="relative">
                <Input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pr-16"
                  disabled={isLocal}
                />
                <div className="absolute inset-y-0 right-1 flex items-center gap-0.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    onClick={() => copyToClipboard(password, "Password")}
                    disabled={!password}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </Field>
          </div>

          <Field label="SSL Mode">
            <Select
              value={sslMode}
              onValueChange={(value) => setSslMode(value as SslMode)}
              disabled={isLocal}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {SSL_MODES.map((mode) => (
                  <SelectItem key={mode.value} value={mode.value}>
                    {mode.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          {isLocal && (
            <p className="text-xs text-muted-foreground">
              Host/port/database/user are managed by the embedded instance. Use
              the controls below to rotate the password.
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button
              variant="outline"
              size="sm"
              onClick={handleTestConnection}
              disabled={isTesting}
            >
              {isTesting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              Test connection
            </Button>
            <Button
              size="sm"
              onClick={handleSaveConnection}
              disabled={!connectionDirty || isSavingConnection || isLocal}
            >
              {isSavingConnection && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              Save connection
            </Button>
          </div>
        </Section>

        {/* ============ LOCAL DB ============ */}
        {isLocal && (
          <Section
            title="Local database"
            description="Manage this embedded PostgreSQL instance."
          >
            <div className="flex items-center justify-between rounded-md border p-3">
              <div className="space-y-0.5">
                <p className="text-sm font-medium">Auto-start on launch</p>
                <p className="text-xs text-muted-foreground">
                  When enabled, this instance boots automatically with the app.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {isSavingAutoStart && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                )}
                <Switch
                  checked={autoStart}
                  onCheckedChange={handleToggleAutoStart}
                  disabled={isSavingAutoStart}
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-md border p-3">
              <div className="space-y-0.5">
                <p className="text-sm font-medium">Rotate password</p>
                <p className="text-xs text-muted-foreground">
                  Updates the role password and the stored connection string.
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setNewLocalPassword(generateStrongPassword());
                  setRotateDialogOpen(true);
                }}
              >
                <KeyRound className="h-3.5 w-3.5" />
                Rotate
              </Button>
            </div>

            {localDb && (
              <div className="rounded-md border p-3 space-y-2 text-xs">
                <Row
                  label="Status"
                  value={
                    <Badge
                      variant={localDb.running ? "default" : "secondary"}
                      className="text-[10px]"
                    >
                      {localDb.running ? "Running" : "Stopped"}
                    </Badge>
                  }
                />
                <Row
                  label="Port"
                  value={
                    <code className="font-mono">{localDb.port ?? "—"}</code>
                  }
                />
                {localDb.postgres_version && (
                  <Row
                    label="Version"
                    value={
                      <code className="font-mono">
                        PostgreSQL {localDb.postgres_version}
                      </code>
                    }
                  />
                )}
                <Row
                  label="External"
                  value={
                    <span className="text-muted-foreground">
                      {localDb.externally_connectable
                        ? "Reachable"
                        : "Internal only"}
                    </span>
                  }
                />
              </div>
            )}
          </Section>
        )}

        {/* ============ DANGER ZONE ============ */}
        <Section
          title="Danger zone"
          description="Irreversible actions. Proceed with care."
          tone="danger"
        >
          <div className="flex items-center justify-between rounded-md border border-destructive/30 bg-destructive/5 p-3">
            <div className="space-y-0.5">
              <p className="text-sm font-medium">Delete connection</p>
              <p className="text-xs text-muted-foreground">
                {isLocal
                  ? "Removes this connection from the app. You can optionally also delete the embedded data directory."
                  : "Removes this connection from the app. The remote database is not affected."}
              </p>
            </div>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => setDeleteDialogOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </Button>
          </div>
        </Section>
      </div>

      {/* ==== Rotate password dialog ==== */}
      <AlertDialog
        open={rotateDialogOpen}
        onOpenChange={(open) => !isRotating && setRotateDialogOpen(open)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia>
              <KeyRound />
            </AlertDialogMedia>
            <AlertDialogTitle>Rotate database password</AlertDialogTitle>
            <AlertDialogDescription>
              The password for role{" "}
              <code className="font-mono text-foreground">
                {connection.username}
              </code>{" "}
              will be updated. Applications using the old password must be
              reconfigured.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">
              New password
            </Label>
            <div className="relative">
              <Input
                type={showNewPassword ? "text" : "password"}
                value={newLocalPassword}
                onChange={(e) => setNewLocalPassword(e.target.value)}
                className="pr-20 font-mono text-xs"
                autoFocus
              />
              <div className="absolute inset-y-0 right-1 flex items-center gap-0.5">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                >
                  {showNewPassword ? (
                    <EyeOff className="h-3.5 w-3.5" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" />
                  )}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => setNewLocalPassword(generateStrongPassword())}
                >
                  <Shuffle className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Must be at least 8 characters.
            </p>
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={isRotating}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleRotatePassword}
              disabled={isRotating || newLocalPassword.trim().length < 8}
            >
              {isRotating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              Rotate password
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ==== Delete connection dialog ==== */}
      <AlertDialog
        open={deleteDialogOpen}
        onOpenChange={(open) => !isDeleting && setDeleteDialogOpen(open)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <AlertTriangle />
            </AlertDialogMedia>
            <AlertDialogTitle>Delete "{connection.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              This will remove the connection from your workspace. This action
              cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>

          {isLocal && (
            <label className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={deleteLocalData}
                onChange={(e) => setDeleteLocalData(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <span className="font-medium text-foreground">
                  Also delete local data
                </span>
                <span className="block text-muted-foreground">
                  Stops and removes the embedded PostgreSQL data directory. All
                  data in this instance will be lost.
                </span>
              </span>
            </label>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleDelete}
              disabled={isDeleting}
            >
              {isDeleting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Trash2 className="h-3.5 w-3.5" />
              )}
              Delete connection
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ============================================================
// Small presentational helpers — kept in the same file to avoid
// polluting the component tree with trivial wrappers.
// ============================================================

interface SectionProps {
  title: string;
  description: string;
  tone?: "default" | "danger";
  children: React.ReactNode;
}

function Section({
  title,
  description,
  tone = "default",
  children,
}: SectionProps) {
  return (
    <section
      className={`rounded-lg border bg-background ${
        tone === "danger" ? "border-destructive/20" : ""
      }`}
    >
      <header className="border-b px-4 py-3">
        <h2
          className={`text-sm font-medium flex items-center gap-2 ${
            tone === "danger" ? "text-destructive" : ""
          }`}
        >
          {tone === "danger" && <AlertTriangle className="h-3.5 w-3.5" />}
          {title}
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
      </header>
      <div className="px-4 py-4 space-y-3">{children}</div>
    </section>
  );
}

interface FieldProps {
  label: string;
  hint?: string;
  children: React.ReactNode;
}

function Field({ label, hint, children }: FieldProps) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-medium text-muted-foreground">
        {label}
      </Label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

interface RowProps {
  label: string;
  value: React.ReactNode;
}

function Row({ label, value }: RowProps) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      {value}
    </div>
  );
}
