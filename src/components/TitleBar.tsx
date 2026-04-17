import { useMatchRoute, useRouterState } from "@tanstack/react-router";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { type as osType } from "@tauri-apps/plugin-os";
import { Copy, Minus, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { ConnectionBreadcrumb } from "@/components/ConnectionBreadcrumb";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";
import { useConnections } from "@/hooks/useConnections";

type Platform = "macos" | "windows" | "linux" | "unknown";

type AppWindow = ReturnType<typeof getCurrentWindow>;

function detectPlatform(): Platform {
  try {
    const t = osType();
    if (t === "macos") return "macos";
    if (t === "windows") return "windows";
    if (t === "linux") return "linux";
    return "unknown";
  } catch {
    return "unknown";
  }
}

export function TitleBar() {
  const [platform, setPlatform] = useState<Platform>("unknown");
  const [appWindow, setAppWindow] = useState<AppWindow | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);

  const matchRoute = useMatchRoute();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const dbMatch = matchRoute({ to: "/database/$connectionId", fuzzy: true });
  const connectionId =
    dbMatch && typeof dbMatch === "object" && "connectionId" in dbMatch
      ? (dbMatch.connectionId as string)
      : null;
  const isDatabasePage = connectionId !== null;

  const { connections, isLoading: isLoadingConnections } = useConnections();

  const connectionName = useMemo(() => {
    if (!connectionId) return null;
    const conn = connections.find((c) => c.id === connectionId);
    if (!conn && isLoadingConnections) return null;
    return conn?.name ?? connectionId.slice(0, 8);
  }, [connectionId, connections, isLoadingConnections]);

  // Detect platform + bind to window once
  useEffect(() => {
    setPlatform(detectPlatform());
    const win = getCurrentWindow();
    setAppWindow(win);

    let disposed = false;
    let unlisten: (() => void) | undefined;

    void win.isMaximized().then((m) => {
      if (!disposed) setIsMaximized(m);
    });

    void win
      .onResized(() => {
        void win.isMaximized().then((m) => {
          if (!disposed) setIsMaximized(m);
        });
      })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      });

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, []);

  const handleMinimize = () => {
    void appWindow?.minimize();
  };

  const handleMaximize = () => {
    void appWindow?.toggleMaximize();
  };

  const handleClose = () => {
    void appWindow?.close();
  };

  // Shared label/breadcrumb block used by both layouts
  const titleSlot = (
    <AnimatePresence mode="wait" initial={false}>
      {isDatabasePage && connectionId ? (
        <motion.div
          key="breadcrumb"
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 4 }}
          transition={{ duration: 0.15 }}
        >
          <ConnectionBreadcrumb
            connectionId={connectionId}
            connectionName={connectionName}
            connections={connections}
            showIcon={platform !== "macos"}
            variant={platform === "macos" ? "chip" : "bare"}
          />
        </motion.div>
      ) : (
        <motion.span
          key={`title-${pathname}`}
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 4 }}
          transition={{ duration: 0.15 }}
          className="text-sm text-muted-foreground font-medium leading-none"
        >
          DB Local
        </motion.span>
      )}
    </AnimatePresence>
  );

  // macOS: native traffic lights (overlay), just fill the bar with drag region + breadcrumb
  if (platform === "macos") {
    return (
      <div
        className="h-9 bg-background/60 backdrop-blur-sm flex items-center select-none z-50 pr-3"
        data-tauri-drag-region
      >
        <div className="w-[80px] shrink-0 h-full" data-tauri-drag-region />
        {titleSlot}
        <div className="ml-auto flex items-center">
          <ThemeToggle />
        </div>
      </div>
    );
  }

  // Windows / Linux: custom window controls
  return (
    <div
      className="h-8 bg-background border-b flex items-center justify-between select-none z-50"
      data-tauri-drag-region
    >
      <div className="flex items-center gap-2 px-3" data-tauri-drag-region>
        <div className="w-4 h-4 rounded bg-primary/20 flex items-center justify-center">
          <span className="text-[10px] font-bold text-primary">DB</span>
        </div>
        {titleSlot}
      </div>

      <div className="flex items-center">
        <div className="flex items-center px-2">
          <ThemeToggle />
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 rounded-none hover:bg-muted"
          onClick={handleMinimize}
          aria-label="Minimize"
        >
          <Minus className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 rounded-none hover:bg-muted"
          onClick={handleMaximize}
          aria-label={isMaximized ? "Restore" : "Maximize"}
        >
          {isMaximized ? (
            <Copy className="h-3 w-3 rotate-90" />
          ) : (
            <span className="block h-3 w-3 border border-current" />
          )}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 rounded-none hover:bg-destructive hover:text-destructive-foreground"
          onClick={handleClose}
          aria-label="Close"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
