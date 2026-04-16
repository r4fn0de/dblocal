"use client";

import { useEffect, useMemo, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Button } from "@/components/ui/button";
import { ChevronDown, Database, Folder, Minus, Square, X } from "lucide-react";
import { useMatches } from "@tanstack/react-router";
import { useConnections } from "@/hooks/useConnections";
import { motion, AnimatePresence } from "motion/react";

type Platform = "macos" | "windows" | "linux" | "unknown";

export function TitleBar() {
  const [isMaximized, setIsMaximized] = useState(false);
  const [platform, setPlatform] = useState<Platform>("unknown");
  const [appWindow, setAppWindow] = useState<ReturnType<
    typeof getCurrentWindow
  > | null>(null);
  const matches = useMatches();
  const { connections } = useConnections();

  // Get current route path reactively
  const currentPath = matches[matches.length - 1]?.pathname || "";
  const isDatabasePage = currentPath.startsWith("/database/");
  const connectionId = isDatabasePage ? currentPath.split("/")[2] : null;

  const connectionName = useMemo(() => {
    if (!connectionId) return null;
    const conn = connections.find((c) => c.id === connectionId);
    return conn?.name || connectionId.slice(0, 8);
  }, [connectionId, connections]);

  useEffect(() => {
    // Detect platform
    const userAgent = navigator.userAgent.toLowerCase();
    if (userAgent.includes("mac") || userAgent.includes("darwin")) {
      setPlatform("macos");
    } else if (userAgent.includes("win")) {
      setPlatform("windows");
    } else if (userAgent.includes("linux")) {
      setPlatform("linux");
    }

    // Initialize window only on client side
    const win = getCurrentWindow();
    setAppWindow(win);
  }, []);

  const handleMinimize = () => {
    appWindow?.minimize();
  };

  const handleMaximize = () => {
    appWindow?.toggleMaximize();
    setIsMaximized(!isMaximized);
  };

  const handleClose = () => {
    appWindow?.close();
  };

  // On macOS with Overlay titlebar style, we use native controls
  // No custom titlebar needed - the system handles it
  if (platform === "macos") {
    return (
      <div
        className="h-9 bg-background/60 backdrop-blur-sm flex items-center select-none z-50 pr-3"
        data-tauri-drag-region
      >
        {/* Spacer for traffic lights on the left (macOS native controls) */}
        <div className="w-[80px] shrink-0 h-full" data-tauri-drag-region />
        {/* Left: Breadcrumb */}
        <AnimatePresence mode="wait">
          {isDatabasePage ? (
            <motion.div
              key="breadcrumb"
              initial={{ opacity: 0, y: -5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 5 }}
              transition={{ duration: 0.15 }}
              className="flex items-center gap-1 text-sm bg-background/80 px-2 py-0.5 rounded-md border"
            >
              <span className="text-muted-foreground">Connections</span>
              <span className="text-muted-foreground">/</span>
              <span className="font-medium max-w-[120px] truncate">
                {connectionName}
              </span>
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            </motion.div>
          ) : (
            <motion.span
              key="title"
              initial={{ opacity: 0, y: -5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 5 }}
              transition={{ duration: 0.15 }}
              className="text-sm text-muted-foreground font-medium leading-none"
            >
              DB Local
            </motion.span>
          )}
        </AnimatePresence>
      </div>
    );
  }

  // Windows and Linux get custom titlebar
  return (
    <div
      className="h-8 bg-background border-b flex items-center justify-between select-none z-50"
      data-tauri-drag-region
    >
      {/* App Icon and Title - Left side for Windows/Linux */}
      <div className="flex items-center gap-2 px-3" data-tauri-drag-region>
        <div className="w-4 h-4 rounded bg-primary/20 flex items-center justify-center">
          <span className="text-[10px] font-bold text-primary">DB</span>
        </div>
        {isDatabasePage ? (
          <div className="flex items-center gap-1 text-sm">
            <Folder className="h-3 w-3 text-muted-foreground" />
            <span className="text-muted-foreground">Connections</span>
            <span className="text-muted-foreground">/</span>
            <Database className="h-3 w-3 text-primary" />
            <span className="font-medium max-w-[120px] truncate">
              {connectionName}
            </span>
          </div>
        ) : (
          <span className="text-sm text-muted-foreground">DB Local</span>
        )}
      </div>

      {/* Window Controls - Right side */}
      <div className="flex items-center">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 rounded-none hover:bg-muted"
          onClick={handleMinimize}
        >
          <Minus className="h-4 w-4" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 rounded-none hover:bg-muted"
          onClick={handleMaximize}
        >
          <Square className="h-3 w-3" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 rounded-none hover:bg-destructive hover:text-destructive-foreground"
          onClick={handleClose}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
