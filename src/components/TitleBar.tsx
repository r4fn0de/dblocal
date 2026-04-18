import { useNavigate } from "@tanstack/react-router";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { type as osType } from "@tauri-apps/plugin-os";
import { Copy, Minus, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import {
  ConnectionTabs,
  useConnectionTabSync,
} from "@/components/ConnectionTabs";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Button } from "@/components/ui/button";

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
  const [platform] = useState<Platform>(() => detectPlatform());
  const [appWindow, setAppWindow] = useState<AppWindow | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);
  const navigate = useNavigate();

  // Auto-add tabs when navigating to database pages
  useConnectionTabSync();

  // Detect platform + bind to window once
  useEffect(() => {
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

  const handleOpenConnections = () => {
    navigate({ to: "/" });
  };

  const tabsSlot = (
    <div
      className="min-w-0 flex-1 h-full flex items-end gap-1 pl-0"
      data-tauri-drag-region={false}
    >
      <ConnectionTabs />
      <button
        type="button"
        onClick={handleOpenConnections}
        className="shrink-0 h-[28px] px-2 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors mb-1"
        aria-label="Open connections"
        title="Open connections"
        data-tauri-drag-region={false}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );

  // macOS: native traffic lights (overlay), with tabs and browser-style "+"
  if (platform === "macos") {
    return (
      <div className="z-50 select-none">
        <div
          className="h-9 bg-background/60 backdrop-blur-sm flex items-center pr-3"
          data-tauri-drag-region
        >
          <div className="w-[80px] shrink-0 h-full" data-tauri-drag-region />
          {tabsSlot}
          <div className="ml-auto flex items-center">
            <ThemeToggle />
          </div>
        </div>
      </div>
    );
  }

  // Windows / Linux: custom window controls
  return (
    <div className="z-50 select-none">
      <div className="h-8 bg-background flex items-center justify-between">
        <div
          className="min-w-0 flex-1 flex items-center gap-2 px-3"
          data-tauri-drag-region
        >
          <div className="w-4 h-4 rounded bg-primary/20 flex items-center justify-center">
            <span className="text-[10px] font-bold text-primary">DB</span>
          </div>
          {tabsSlot}{" "}
        </div>

        <div className="flex items-center shrink-0">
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
    </div>
  );
}
