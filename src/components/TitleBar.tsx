"use client";

import { useEffect, useMemo, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Button } from "@/components/ui/button";
import { Check, ChevronDown, Database, Loader2, Minus, Square, X } from "lucide-react";
import { useMatches, useNavigate } from "@tanstack/react-router";
import { useConnections } from "@/hooks/useConnections";
import { ThemeToggle } from "@/components/ThemeToggle";
import { motion, AnimatePresence } from "motion/react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Platform = "macos" | "windows" | "linux" | "unknown";

export function TitleBar() {
  const [isMaximized, setIsMaximized] = useState(false);
  const [platform, setPlatform] = useState<Platform>("unknown");
  const [appWindow, setAppWindow] = useState<ReturnType<
    typeof getCurrentWindow
  > | null>(null);
  const matches = useMatches();
  const navigate = useNavigate();
  const { connections, isLoading: isLoadingConnections } = useConnections();

  // Get current route path reactively
  const currentPath = matches[matches.length - 1]?.pathname || "";
  const isDatabasePage = currentPath.startsWith("/database/");
  const connectionId = isDatabasePage ? currentPath.split("/")[2] : null;

  const connectionName = useMemo(() => {
    if (!connectionId) return null;
    const conn = connections.find((c) => c.id === connectionId);
    // Don't fall back to ID while connections are still loading
    if (!conn && isLoadingConnections) return null;
    return conn?.name || connectionId.slice(0, 8);
  }, [connectionId, connections, isLoadingConnections]);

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
            >
              <Breadcrumb className="bg-background/80 px-2 py-0.5 rounded-md border">
                <BreadcrumbList className="gap-1 text-sm">
                  <BreadcrumbItem>
                    <BreadcrumbLink
                      className="cursor-pointer"
                      onClick={() => navigate({ to: "/" })}
                    >
                      Connections
                    </BreadcrumbLink>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator />
                  <BreadcrumbItem>
                    <DropdownMenu>
                      <DropdownMenuTrigger className="flex items-center gap-1 font-medium max-w-[120px] truncate focus:outline-none">
                        {connectionName ?? <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
                        <ChevronDown className="h-3 w-3 text-muted-foreground" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="start">
                        {connections.map((conn) => (
                          <DropdownMenuItem
                            key={conn.id}
                            onClick={() =>
                              navigate({
                                to: "/database/$connectionId",
                                params: { connectionId: conn.id },
                              })
                            }
                          >
                            <Database className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
                            {conn.name || conn.id.slice(0, 8)}
                            {conn.id === connectionId && (
                              <Check className="ml-auto h-3.5 w-3.5 text-primary" />
                            )}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </BreadcrumbItem>
                </BreadcrumbList>
              </Breadcrumb>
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
        {/* Right side: Theme Toggle - aligned with page content (px-2) */}
        <div className="ml-auto flex items-center">
          <ThemeToggle />
        </div>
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
          <Breadcrumb>
            <BreadcrumbList className="gap-1 text-sm">
              <BreadcrumbItem>
                <BreadcrumbLink
                  className="cursor-pointer"
                  onClick={() => navigate({ to: "/" })}
                >
                  Connections
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <DropdownMenu>
                  <DropdownMenuTrigger className="flex items-center gap-1 font-medium max-w-[120px] truncate focus:outline-none">
                    <Database className="h-3 w-3 text-primary" />
                    {connectionName ?? <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
                    <ChevronDown className="h-3 w-3 text-muted-foreground" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {connections.map((conn) => (
                      <DropdownMenuItem
                        key={conn.id}
                        onClick={() =>
                          navigate({
                            to: "/database/$connectionId",
                            params: { connectionId: conn.id },
                          })
                        }
                      >
                        <Database className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
                        {conn.name || conn.id.slice(0, 8)}
                        {conn.id === connectionId && (
                          <Check className="ml-auto h-3.5 w-3.5 text-primary" />
                        )}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        ) : (
          <span className="text-sm text-muted-foreground">DB Local</span>
        )}
      </div>

      {/* Right side: Theme Toggle + Window Controls */}
      <div className="flex items-center">
        <div className="flex items-center px-2">
          <ThemeToggle />
        </div>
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
