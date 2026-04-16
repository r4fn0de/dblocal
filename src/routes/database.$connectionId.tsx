import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ChevronLeft,
  Database,
  Settings,
  Table2,
  Terminal,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useConnections } from "@/hooks/useConnections";
import { motion } from "motion/react";

export const Route = createFileRoute("/database/$connectionId")({
  component: DatabaseConnectionPage,
});

type SidebarSection = "overview" | "tables" | "sql-editor" | "settings";

export function DatabaseConnectionPage() {
  const { connectionId } = Route.useParams();
  const { connections } = useConnections();
  const [activeSection, setActiveSection] =
    useState<SidebarSection>("overview");

  const selectedConnection = useMemo(
    () => connections.find((connection) => connection.id === connectionId),
    [connectionId, connections],
  );

  const sectionTitle: Record<SidebarSection, string> = {
    overview: "Overview",
    tables: "Tables",
    "sql-editor": "SQL Editor",
    settings: "Settings",
  };

  const sectionDescription: Record<SidebarSection, string> = {
    overview: "Connection summary and quick diagnostics will live here.",
    tables: "Table explorer will be added here in the next iteration.",
    "sql-editor":
      "SQL workspace entrypoint. Use New Query to open /query with this connection selected.",
    settings: "Connection-specific settings will be managed here.",
  };

  return (
    <div className="h-full bg-background/60 px-2 pb-3 pt-0 flex flex-col">
      <div className="flex-1 flex min-h-0">
        <aside className="w-60 bg-background border rounded-l-lg p-2 flex flex-col gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              className={`relative h-7 w-7 rounded-md transition-all duration-300 ease-out flex items-center justify-center ${
                activeSection === "overview"
                  ? "bg-muted w-auto px-2"
                  : "hover:bg-muted/50"
              }`}
              onClick={() => setActiveSection("overview")}
              title="Overview"
            >
              <Database className="h-4 w-4 shrink-0" />
              {activeSection === "overview" && (
                <motion.span
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="text-sm font-medium whitespace-nowrap ml-1.5"
                >
                  Overview
                </motion.span>
              )}
            </button>
            <button
              type="button"
              className={`relative h-7 w-7 rounded-md transition-all duration-300 ease-out flex items-center justify-center ${
                activeSection === "tables"
                  ? "bg-muted w-auto px-2"
                  : "hover:bg-muted/50"
              }`}
              onClick={() => setActiveSection("tables")}
              title="Tables"
            >
              <Table2 className="h-4 w-4 shrink-0" />
              {activeSection === "tables" && (
                <motion.span
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="text-sm font-medium whitespace-nowrap ml-1.5"
                >
                  Tables
                </motion.span>
              )}
            </button>
            <button
              type="button"
              className={`relative h-7 w-7 rounded-md transition-all duration-300 ease-out flex items-center justify-center ${
                activeSection === "sql-editor"
                  ? "bg-muted w-auto px-2"
                  : "hover:bg-muted/50"
              }`}
              onClick={() => setActiveSection("sql-editor")}
              title="SQL Editor"
            >
              <Terminal className="h-4 w-4 shrink-0" />
              {activeSection === "sql-editor" && (
                <motion.span
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="text-sm font-medium whitespace-nowrap ml-1.5"
                >
                  SQL Editor
                </motion.span>
              )}
            </button>
            <button
              type="button"
              className={`relative h-7 w-7 rounded-md transition-all duration-300 ease-out flex items-center justify-center ${
                activeSection === "settings"
                  ? "bg-muted w-auto px-2"
                  : "hover:bg-muted/50"
              }`}
              onClick={() => setActiveSection("settings")}
              title="Settings"
            >
              <Settings className="h-4 w-4 shrink-0" />
              {activeSection === "settings" && (
                <motion.span
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.2, ease: "easeOut" }}
                  className="text-sm font-medium whitespace-nowrap ml-1.5"
                >
                  Settings
                </motion.span>
              )}
            </button>
          </div>

          <div className="mt-auto flex justify-center">
            <Link to="/">
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                title="Back"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </aside>

        <main className="flex-1 min-w-0 flex items-center justify-center bg-background border rounded-r-lg">
          <div className="text-center px-4 max-w-md">
            <p className="text-sm text-muted-foreground">
              {sectionDescription[activeSection]}
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
