"use client";

import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Button } from "@/components/ui/button";
import { Minus, Square, X } from "lucide-react";

type Platform = "macos" | "windows" | "linux" | "unknown";

export function TitleBar() {
  const [isMaximized, setIsMaximized] = useState(false);
  const [platform, setPlatform] = useState<Platform>("unknown");
  const [appWindow, setAppWindow] = useState<ReturnType<
    typeof getCurrentWindow
  > | null>(null);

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
        className="h-8 bg-background/80 backdrop-blur-sm flex items-center justify-center select-none z-50"
        data-tauri-drag-region
      >
        {/* On macOS with Overlay, traffic lights are handled by the system */}
        {/* We just add a draggable region and center the title */}
        <span className="text-sm text-muted-foreground font-medium">
          DB Local
        </span>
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
        <span className="text-sm text-muted-foreground">DB Local</span>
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
