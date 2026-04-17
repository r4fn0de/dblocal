import Editor from "@monaco-editor/react";
import { Check, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Kbd } from "@/components/ui/kbd";
import type { SchemaColumn } from "@/lib/types";

interface CellExpandPopoverProps {
  /** Trigger element (normalmente um botão pequeno no canto da célula). */
  trigger: React.ReactNode;
  /** Nome da coluna sendo editada — usado no header do popover. */
  columnName: string;
  /** Definição da coluna — usada para detectar JSON e habilitar Monaco. */
  column: SchemaColumn | undefined;
  /** Valor atual (cru). O popover converte para string via `formatValue`. */
  initialValue: unknown;
  /** Chamado quando o usuário confirma com Save ou Cmd/Ctrl+Enter. */
  onSave: (rawText: string) => void;
  /** Desabilita edição (ex.: sem primary key). O popover ainda abre em read-only. */
  readOnly?: boolean;
}

function valueToEditableText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") {
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function isJsonColumn(column: SchemaColumn | undefined): boolean {
  if (!column) return false;
  return column.data_type.toLowerCase().includes("json");
}

/**
 * Popover para edição expandida de uma célula.
 *
 * - Textarea para valores normais.
 * - Monaco (JSON) quando a coluna for json/jsonb.
 * - Salva com botão "Save" ou atalho Cmd/Ctrl+Enter.
 * - Descarta com Esc ou botão Cancel.
 */
export function CellExpandPopover({
  trigger,
  columnName,
  column,
  initialValue,
  onSave,
  readOnly = false,
}: CellExpandPopoverProps) {
  const [open, setOpen] = useState(false);
  const initialText = useMemo(
    () => valueToEditableText(initialValue),
    [initialValue],
  );
  const [draft, setDraft] = useState(initialText);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Re-sincroniza o draft sempre que o popover abre com uma nova célula/valor.
  useEffect(() => {
    if (open) setDraft(initialText);
  }, [open, initialText]);

  // Autofocus + seleciona todo o conteúdo na abertura (textarea).
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.select();
    });
    return () => cancelAnimationFrame(id);
  }, [open]);

  const useMonaco = isJsonColumn(column);

  const commit = () => {
    if (readOnly) {
      setOpen(false);
      return;
    }
    onSave(draft);
    setOpen(false);
  };

  const cancel = () => {
    setDraft(initialText);
    setOpen(false);
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
    // Cmd/Ctrl+Enter salva, Esc cancela.
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      commit();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      cancel();
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger as React.ReactElement} />
      <PopoverContent
        side="bottom"
        align="start"
        sideOffset={4}
        className="w-[min(560px,90vw)] gap-0 p-0"
      >
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate font-mono text-xs font-medium">
                {columnName}
              </span>
              {column?.data_type && (
                <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                  {column.data_type}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <Kbd>⌘</Kbd>
              <Kbd>⏎</Kbd>
              <span>to save</span>
            </div>
          </div>

          <div className="px-3 pt-2">
            {useMonaco ? (
              <div className="overflow-hidden rounded-md border">
                <Editor
                  height="260px"
                  defaultLanguage="json"
                  value={draft}
                  onChange={(value) => setDraft(value ?? "")}
                  onMount={(editor) => {
                    // Cmd/Ctrl+Enter e Esc dentro do Monaco.
                    editor.onKeyDown((event) => {
                      const isCmdEnter =
                        (event.metaKey || event.ctrlKey) &&
                        event.keyCode === 3; /* Enter */
                      const isEsc = event.keyCode === 9; /* Escape */
                      if (isCmdEnter) {
                        event.preventDefault();
                        event.stopPropagation();
                        commit();
                      } else if (isEsc) {
                        event.preventDefault();
                        event.stopPropagation();
                        cancel();
                      }
                    });
                  }}
                  options={{
                    readOnly,
                    minimap: { enabled: false },
                    lineNumbers: "on",
                    scrollBeyondLastLine: false,
                    fontSize: 12,
                    tabSize: 2,
                    wordWrap: "on",
                    automaticLayout: true,
                  }}
                />
              </div>
            ) : (
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={handleKeyDown}
                readOnly={readOnly}
                spellCheck={false}
                className="h-[260px] w-full resize-none rounded-md border bg-background p-2 font-mono text-xs leading-5 outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40"
                placeholder="NULL"
              />
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t px-3 py-2">
            <span className="text-[10px] text-muted-foreground">
              {readOnly
                ? "Read-only (no primary key)"
                : draft === initialText
                  ? "No changes"
                  : "Unsaved changes"}
            </span>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" onClick={cancel}>
                <X className="h-3.5 w-3.5" />
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={commit}
                disabled={readOnly || draft === initialText}
              >
                <Check className="h-3.5 w-3.5" />
                Save
              </Button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
