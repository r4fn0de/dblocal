import Editor from "@monaco-editor/react";
import { Check, Dices, Minus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { SchemaColumn } from "@/lib/types";

interface CellExpandPopoverProps {
  /** Trigger element (normalmente um botão pequeno no canto da célula). */
  trigger: React.ReactNode;
  /** Nome da coluna sendo editada — usado no header do popover. */
  columnName: string;
  /** Definição da coluna — usada para detectar o tipo e montar o editor adequado. */
  column: SchemaColumn | undefined;
  /** Valor atual (cru, como veio do backend). */
  initialValue: unknown;
  /** Chamado ao confirmar. Emite texto cru (ou a string literal "NULL"). */
  onSave: (rawText: string) => void;
  /** Desabilita edição (ex.: sem primary key). O popover ainda abre em read-only. */
  readOnly?: boolean;
}

// --------------------------------------------------------------------------------------
// Classificação de tipos
// --------------------------------------------------------------------------------------

type ColumnKind =
  | "json"
  | "array"
  | "timestamptz"
  | "timestamp"
  | "date"
  | "time"
  | "bool"
  | "numeric"
  | "integer"
  | "uuid"
  | "bytea"
  | "text";

/** Classifica um `data_type` Postgres em um editor adequado. */
function classifyColumnKind(column: SchemaColumn | undefined): ColumnKind {
  if (!column) return "text";
  const t = column.data_type.toLowerCase();

  // `information_schema.columns.data_type` reporta arrays como "ARRAY".
  if (t === "array" || t.startsWith("_") || t.endsWith("[]")) return "array";
  if (t.includes("json")) return "json";

  // Ordem importa: checar timestamptz antes de timestamp.
  if (t.includes("timestamp with time zone") || t === "timestamptz") {
    return "timestamptz";
  }
  if (t.includes("timestamp")) return "timestamp";
  if (t === "date") return "date";
  // "time without time zone" / "time with time zone"
  if (t.startsWith("time ") || t === "time" || t.includes("time with")) {
    return "time";
  }

  if (t === "boolean" || t === "bool") return "bool";
  if (t === "uuid") return "uuid";
  if (t === "bytea") return "bytea";

  if (
    t.includes("int") ||
    t.includes("serial") ||
    t === "smallint" ||
    t === "bigint"
  ) {
    return "integer";
  }
  if (
    t.includes("numeric") ||
    t.includes("decimal") ||
    t.includes("real") ||
    t.includes("double") ||
    t.includes("float")
  ) {
    return "numeric";
  }

  return "text";
}

// --------------------------------------------------------------------------------------
// Helpers de valor <-> texto
// --------------------------------------------------------------------------------------

const NULL_SENTINEL = "NULL";

function valueToEditableText(value: unknown, kind: ColumnKind): string {
  if (value === null || value === undefined) return "";

  if (kind === "json" || kind === "array") {
    if (typeof value === "object") {
      try {
        return JSON.stringify(value, null, 2);
      } catch {
        return String(value);
      }
    }
    // String que já parece JSON — mantém.
    return String(value);
  }

  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

/** Converte valor inicial em ISO-8601 (com `Z`) para timestamptz. */
function initialToUtcIso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  if (!s) return null;
  const ms = Date.parse(s);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString();
}

/** ISO UTC -> string compatível com `<input type=datetime-local step=1>` em hora LOCAL. */
function utcIsoToDatetimeLocal(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  const yyyy = d.getFullYear();
  const mm = pad(d.getMonth() + 1);
  const dd = pad(d.getDate());
  const hh = pad(d.getHours());
  const mi = pad(d.getMinutes());
  const ss = pad(d.getSeconds());
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}`;
}

/** datetime-local (hora local) -> ISO UTC (`Z`). */
function datetimeLocalToUtcIso(local: string): string | null {
  if (!local) return null;
  const d = new Date(local);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

/** Timestamp sem TZ: extrai "YYYY-MM-DDTHH:MM:SS" cru (sem conversão). */
function timestampRawToDatetimeLocal(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value).trim();
  if (!s) return "";
  // Backend envia "YYYY-MM-DD HH:MM:SS[.fff]" para `NaiveDateTime`.
  const m = s.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)/);
  if (!m) return "";
  const datePart = m[1];
  const timePart = m[2].length === 5 ? `${m[2]}:00` : m[2];
  return `${datePart}T${timePart}`;
}

/** Volta um valor input type=datetime-local -> "YYYY-MM-DD HH:MM:SS" para `timestamp`. */
function datetimeLocalToTimestamp(local: string): string | null {
  if (!local) return null;
  const [d, t] = local.split("T");
  if (!d || !t) return null;
  const time = t.length === 5 ? `${t}:00` : t;
  return `${d} ${time}`;
}

function initialDate(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value).trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : "";
}

function initialTime(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = String(value).trim();
  const m = s.match(/^(\d{2}:\d{2}(?::\d{2})?)/);
  if (!m) return "";
  return m[1].length === 5 ? `${m[1]}:00` : m[1];
}

function initialBool(value: unknown): "true" | "false" | "null" {
  if (value === true) return "true";
  if (value === false) return "false";
  if (value === "true" || value === "t" || value === "TRUE") return "true";
  if (value === "false" || value === "f" || value === "FALSE") return "false";
  return "null";
}

function initialNumeric(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  return String(value).trim();
}

// --------------------------------------------------------------------------------------
// Componente
// --------------------------------------------------------------------------------------

export function CellExpandPopover({
  trigger,
  columnName,
  column,
  initialValue,
  onSave,
  readOnly = false,
}: CellExpandPopoverProps) {
  const kind = useMemo(() => classifyColumnKind(column), [column]);
  const nullable = column?.is_nullable ?? true;
  const isNullNow = initialValue === null || initialValue === undefined;

  const [open, setOpen] = useState(false);

  // `draft` guarda a representação textual que será devolvida ao grid.
  // Para a maioria dos tipos é exatamente o que o usuário vê;
  // para timestamptz, por exemplo, é sempre a string ISO UTC ("…Z").
  const initialDraft = useMemo(() => {
    if (isNullNow) return "";
    if (kind === "timestamptz") {
      return initialToUtcIso(initialValue) ?? "";
    }
    return valueToEditableText(initialValue, kind);
  }, [initialValue, kind, isNullNow]);

  const [draft, setDraft] = useState<string>(initialDraft);
  /** `true` quando o usuário explicitamente marcou "Set NULL". */
  const [isNullDraft, setIsNullDraft] = useState<boolean>(isNullNow);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Re-sincroniza o draft ao abrir.
  useEffect(() => {
    if (open) {
      setDraft(initialDraft);
      setIsNullDraft(isNullNow);
    }
  }, [open, initialDraft, isNullNow]);

  // Autofocus apenas no textarea.
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.select();
    });
    return () => cancelAnimationFrame(id);
  }, [open]);

  // --------------------------------------------------------------------------
  // Save / Cancel
  // --------------------------------------------------------------------------

  const hasChanges = useMemo(() => {
    if (isNullDraft !== isNullNow) return true;
    if (isNullDraft && isNullNow) return false;
    return draft !== initialDraft;
  }, [draft, initialDraft, isNullDraft, isNullNow]);

  const canSave = !readOnly && hasChanges;

  const commit = () => {
    if (!canSave) {
      setOpen(false);
      return;
    }
    const finalText = isNullDraft ? NULL_SENTINEL : draft;
    onSave(finalText);
    setOpen(false);
  };

  const cancel = () => {
    setDraft(initialDraft);
    setIsNullDraft(isNullNow);
    setOpen(false);
  };

  const setToNull = () => {
    if (!nullable || readOnly) return;
    setIsNullDraft(true);
    setDraft("");
  };

  const handleKeyDown = (event: React.KeyboardEvent) => {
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

  // Quando o usuário edita o draft, qualquer tipo: sair do modo NULL.
  const updateDraft = (next: string) => {
    setIsNullDraft(false);
    setDraft(next);
  };

  // --------------------------------------------------------------------------
  // Body: escolhe o editor baseado no `kind`
  // --------------------------------------------------------------------------

  const body = (() => {
    if (isNullDraft) {
      return (
        <div className="flex h-[260px] items-center justify-center rounded-md border border-dashed bg-muted/30 text-xs italic text-muted-foreground">
          NULL
        </div>
      );
    }

    switch (kind) {
      case "json":
      case "array":
        return (
          <div className="overflow-hidden rounded-md border">
            <Editor
              height="260px"
              defaultLanguage="json"
              value={draft}
              onChange={(value) => updateDraft(value ?? "")}
              onMount={(editor) => {
                editor.onKeyDown((event) => {
                  const isCmdEnter =
                    (event.metaKey || event.ctrlKey) && event.keyCode === 3;
                  const isEsc = event.keyCode === 9;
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
        );

      case "timestamptz": {
        const localValue = utcIsoToDatetimeLocal(draft || null);
        return (
          <div className="flex flex-col gap-2">
            <input
              type="datetime-local"
              step={1}
              value={localValue}
              onChange={(event) => {
                const iso = datetimeLocalToUtcIso(event.target.value);
                updateDraft(iso ?? "");
              }}
              onKeyDown={handleKeyDown}
              readOnly={readOnly}
              className="w-full rounded-md border bg-background px-2 py-1.5 font-mono text-xs outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40"
            />
            <p className="font-mono text-[10px] text-muted-foreground">
              UTC: {draft || "—"}
            </p>
          </div>
        );
      }

      case "timestamp": {
        const localValue = timestampRawToDatetimeLocal(draft);
        return (
          <input
            type="datetime-local"
            step={1}
            value={localValue}
            onChange={(event) => {
              const ts = datetimeLocalToTimestamp(event.target.value);
              updateDraft(ts ?? "");
            }}
            onKeyDown={handleKeyDown}
            readOnly={readOnly}
            className="w-full rounded-md border bg-background px-2 py-1.5 font-mono text-xs outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40"
          />
        );
      }

      case "date":
        return (
          <input
            type="date"
            value={initialDate(draft)}
            onChange={(event) => updateDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            readOnly={readOnly}
            className="w-full rounded-md border bg-background px-2 py-1.5 font-mono text-xs outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40"
          />
        );

      case "time":
        return (
          <input
            type="time"
            step={1}
            value={initialTime(draft)}
            onChange={(event) => updateDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            readOnly={readOnly}
            className="w-full rounded-md border bg-background px-2 py-1.5 font-mono text-xs outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40"
          />
        );

      case "bool": {
        const current = isNullDraft ? "null" : initialBool(draft);
        const options: Array<{ label: string; value: "true" | "false" }> = [
          { label: "TRUE", value: "true" },
          { label: "FALSE", value: "false" },
        ];
        return (
          <div
            role="radiogroup"
            aria-label={columnName}
            className="flex gap-2"
            onKeyDown={handleKeyDown}
          >
            {options.map((option) => {
              const selected = current === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={readOnly}
                  onClick={() => updateDraft(option.value)}
                  className={`flex-1 rounded-md border px-3 py-2 font-mono text-xs transition-colors ${
                    selected
                      ? "border-primary bg-primary/10 text-primary"
                      : "bg-background text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        );
      }

      case "integer":
      case "numeric":
        return (
          <input
            type="number"
            inputMode={kind === "integer" ? "numeric" : "decimal"}
            step={kind === "integer" ? 1 : "any"}
            value={initialNumeric(draft)}
            onChange={(event) => updateDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            readOnly={readOnly}
            className="w-full rounded-md border bg-background px-2 py-1.5 font-mono text-xs outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40"
          />
        );

      case "uuid":
        return (
          <div className="flex gap-2">
            <input
              type="text"
              value={draft}
              onChange={(event) => updateDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              readOnly={readOnly}
              placeholder="00000000-0000-0000-0000-000000000000"
              spellCheck={false}
              className="flex-1 rounded-md border bg-background px-2 py-1.5 font-mono text-xs outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={readOnly}
              onClick={() => {
                // `crypto.randomUUID` existe em todos os navegadores modernos.
                if (typeof crypto !== "undefined" && crypto.randomUUID) {
                  updateDraft(crypto.randomUUID());
                }
              }}
              title="Generate UUID v4"
            >
              <Dices className="h-3.5 w-3.5" />
              Generate
            </Button>
          </div>
        );

      case "bytea":
        return (
          <div className="flex flex-col gap-1">
            <textarea
              ref={textareaRef}
              value={draft}
              onChange={(event) => updateDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              readOnly={readOnly}
              spellCheck={false}
              placeholder="\x48656c6c6f"
              className="h-[260px] w-full resize-none rounded-md border bg-background p-2 font-mono text-xs leading-5 outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40"
            />
            <p className="font-mono text-[10px] text-muted-foreground">
              Hex string. Prefix with <code>\x</code>.
            </p>
          </div>
        );

      case "text":
      default:
        return (
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(event) => updateDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            readOnly={readOnly}
            spellCheck={false}
            className="h-[260px] w-full resize-none rounded-md border bg-background p-2 font-mono text-xs leading-5 outline-hidden focus-visible:ring-2 focus-visible:ring-primary/40"
            placeholder="empty string"
          />
        );
    }
  })();

  // --------------------------------------------------------------------------
  // Render
  // --------------------------------------------------------------------------

  const statusText = readOnly
    ? "Read-only (no primary key)"
    : !hasChanges
      ? "No changes"
      : isNullDraft
        ? "Will be set to NULL"
        : "Unsaved changes";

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
                  {!nullable && (
                    <span className="ml-1 text-destructive">NOT NULL</span>
                  )}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 text-[10px] text-muted-foreground">
              <Kbd>⌘</Kbd>
              <Kbd>⏎</Kbd>
              <span>to save</span>
            </div>
          </div>

          <div className="px-3 pt-2">{body}</div>

          <div className="flex items-center justify-between gap-2 border-t px-3 py-2">
            <span className="text-[10px] text-muted-foreground">
              {statusText}
            </span>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={setToNull}
                disabled={readOnly || !nullable || isNullDraft}
                title={
                  nullable ? "Set this value to NULL" : "Column is NOT NULL"
                }
              >
                <Minus className="h-3.5 w-3.5" />
                NULL
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={cancel}>
                <X className="h-3.5 w-3.5" />
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={commit}
                disabled={!canSave}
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
