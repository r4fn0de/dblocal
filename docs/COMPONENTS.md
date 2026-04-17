# dblocal - Componente Reference

> Documentação completa de todos os componentes, tipos e funcionalidades disponíveis no app.

## Índice

- [Rotas](#rotas)
- [Componentes](#componentes)
- [Hooks](#hooks)
- [Tipos](#tipos)
- [UI Components](#ui-components)

---

## Rotas

| Rota | Arquivo | Descrição |
|------|--------|-----------|
| `/` | `src/routes/index.tsx` | Página inicial - lista conexões |
| `/local` | `src/routes/local.tsx` | Criação de DB local (PGlite) |
| `/query` | `src/routes/query.tsx` | Editor SQL global |
| `/database/:connectionId` | `src/routes/database.$connectionId.tsx` | Visualização/edição de DB |

---

## Componentes

### ConnectionList
Lista de conexões salvas. Permite selecionar e conectar a bancos remotos ou locais.

```tsx
import { ConnectionList } from "@/components/ConnectionList";

// usage
<ConnectionList />
```

### ConnectionForm
Formulário para adicionar/editar conexões PostgreSQL.

```tsx
import { ConnectionForm } from "@/components/ConnectionForm";

// props
interface Props {
  initialData?: Connection;
  onSubmit: (data: ConnectionInput) => void;
  onCancel?: () => void;
}
```

### SqlEditor
Editor SQL com Monaco Editor e autocomplete.

```tsx
import { SqlEditor } from "@/components/SqlEditor";

// props
interface Props {
  value: string;
  onChange: (value: string) => void;
  onExecute?: (sql: string) => void;
  connectionId?: string;
}
```

### QueryResults
Grid de resultados de query com TanStack Table.

```tsx
import { QueryResults } from "@/components/QueryResults";

// props
interface Props {
  columns: ColumnMeta[];
  rows: unknown[][];
  rowCount: number;
  onRowClick?: (row: unknown[]) => void;
}
```

### SchemaBrowser
Browser de schema (tabelas, views, funções, índices).

```tsx
import { SchemaBrowser } from "@/components/SchemaBrowser";

// props
interface Props {
  schema: DatabaseSchema;
  onTableClick: (table: SchemaTable) => void;
}
```

### TableDataEditor
Grid editável para dados de tabela.

```tsx
import { TableDataEditor } from "@/components/TableDataEditor";

// props
interface Props {
  data: TableRowsResponse;
  onPageChange: (page: number) => void;
  onSort: (sort: TableSort[]) => void;
  onFilter: (filters: TableFilter[]) => void;
  onSave: (changes: SaveChangesInput) => Promise<SaveChangesResponse>;
}
```

### TitleBar
Barra de título customizada para janela native.

```tsx
import { TitleBar } from "@/components/TitleBar";

// usage
<TitleBar />
```

### ThemeToggle
Toggle para alternar tema claro/escuro.

```tsx
import { ThemeToggle } from "@/components/ThemeToggle";

// usage
<ThemeToggle />
```

### RoundedButton
Botão com bordas arredondadas.

```tsx
import { RoundedButton } from "@/components/RoundedButton";

// props
interface Props {
  children: React.ReactNode;
  variant?: "default" | "destructive" | "outline" | "secondary" | "ghost" | "link";
  size?: "default" | "sm" | "lg" | "icon";
  onClick?: () => void;
}
```

---

## Hooks

### useConnections
Gerencia lista de conexõessalvas no storage.

```tsx
import { useConnections } from "@/hooks/useConnections";

const {
  connections,
  addConnection,
  updateConnection,
  removeConnection,
  getConnection,
} = useConnections();
```

### useLocalDb
Gerencia bancos locais PGlite.

```tsx
import { useLocalDb } from "@/hooks/useLocalDb";

const {
  databases,
  createDatabase,
  deleteDatabase,
  getConnectionString,
} = useLocalDb();
```

### useMobile
Detecta dispositivo móvel.

```tsx
import { useMobile } from "@/hooks/use-mobile";

const { isMobile } = useMobile();
```

---

## Tipos

### Connection
Configuração de conexão PostgreSQL.

```ts
interface Connection {
  id: string;
  name: string;
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  ssl_mode: SslMode;
  url?: string;
}

type SslMode = "disable" | "prefer" | "require" | "verify_ca" | "verify_full";
```

### QueryResult
Resultado de query SQL.

```ts
interface QueryResult {
  columns: ColumnMeta[];
  rows: unknown[][];
  row_count: number;
}

interface ColumnMeta {
  name: string;
  type_name: string;
}
```

### Schema
Meta-informações do banco de dados.

```ts
interface DatabaseSchema {
  schemas: string[];
  tables: SchemaTable[];
}

interface SchemaTable {
  name: string;
  schema: string;
  columns: SchemaColumn[];
  indexes: SchemaIndex[];
  foreign_keys: SchemaForeignKey[];
  row_level_security: boolean;     // RLS enabled on table
  policies: SchemaPolicy[];          // RLS policies (available since v0.1.1)
}

interface SchemaColumn {
  name: string;
  data_type: string;
  is_nullable: boolean;
  column_default: string | null;
}

interface SchemaIndex {
  name: string;
  is_unique: boolean;
  is_primary: boolean;
  column_names: string[];
}

interface SchemaPolicy {               // Added in v0.1.1
  name: string;                        // Policy name
  cmd: string;                          // Command: SELECT, INSERT, UPDATE, DELETE
  permissive: boolean;                  // OR vs AND combining roles
  roles: string[];                     // Roles the policy applies to
  qual: string | null;                 // USING expression
  with_check: string | null;           // WITH CHECK expression
}
```

### Table Data Operations
Operações de edição de dados.

```ts
interface TableRef {
  connectionId: string;
  schema: string;
  table: string;
}

interface TableSort {
  column: string;
  direction: "asc" | "desc";
}

interface TableFilter {
  column: string;
  operator: "eq" | "neq" | "contains" | "starts_with" | "ends_with" | "gt" | "gte" | "lt" | "lte" | "is_null" | "is_not_null";
  value?: unknown;
}

interface TableRowsResponse {
  columns: ColumnMeta[];
  rows: Record<string, unknown>[];
  primaryKey: string[];
  foreignKeys: TableForeignKeyMeta[];
  pageInfo: TablePageInfo;
  totalEstimate: number;
}

interface SaveChangesInput {
  tableRef: TableRef;
  inserts: Record<string, unknown>[];
  updates: TableUpdateChange[];
  deletes: TableDeleteChange[];
}

interface SaveChangesResponse {
  inserted: number;
  updated: number;
  deleted: number;
}
```

---

## UI Components

Componentes shadcn/ui disponíveis em `src/components/ui/`:

| Componente | Arquivo | Descrição |
|------------|---------|-----------|
| Button | `button.tsx` | Botão |
| Input | `input.tsx` | Campo de texto |
| Select | `select.tsx` | Select dropdown |
| Checkbox | `checkbox.tsx` | Checkbox |
| Radio Group | `radio-group.tsx` | Radio buttons |
| Switch | `switch.tsx` | Toggle switch |
| Slider | `slider.tsx` | Slider |
| Toggle | `toggle.tsx` | Toggle button |
| Textarea | `textarea.tsx` | Textarea |
| Table | `table.tsx` | Tabela |
| Dialog | `dialog.tsx` | Modal dialog |
| Sheet | `sheet.tsx` | Side sheet |
| Drawer | `drawer.tsx` | Drawer |
| Popover | `popover.tsx` | Popover |
| Tooltip | `tooltip.tsx` | Tooltip |
| Alert | `alert.tsx` | Alerta |
| Badge | `badge.tsx` | Badge/label |
| Card | `card.tsx` | Card |
| Accordion | `accordion.tsx` | Accordion |
| Collapsible | `collapsible.tsx` | Collapsible |
| Tabs | `tabs.tsx` | Tabs |
| Command | `command.tsx` | Command palette |
| Combobox | `combobox.tsx` | Combobox |
| Input OTP | `input-otp.tsx` | OTP input |
| Calendar | `calendar.tsx` | Calendar |
| Date Picker | (built with calendar) | Date picker |
| Carousel | `carousel.tsx` | Carousel |
| Pagination | `pagination.tsx` | Pagination |
| Progress | `progress.tsx` | Progress bar |
| Skeleton | `skeleton.tsx` | Loading skeleton |
| Spinner | `spinner.tsx` | Spinner |
| Scroll Area | `scroll-area.tsx` | Scroll area |
| Resizable | `resizable.tsx` | Resizable panel |
| Hover Card | `hover-card.tsx` | Hover card |
| Context Menu | `context-menu.tsx` | Context menu |
| Dropdown Menu | `dropdown-menu.tsx` | Dropdown menu |
| Navigation Menu | `navigation-menu.tsx` | Navigation menu |
| Menubar | `menubar.tsx` | Menubar |
| Toggle Group | `toggle-group.tsx` | Toggle group |
| Breadcrumb | `breadcrumb.tsx` | Breadcrumb |
| Avatar | `avatar.tsx` | Avatar |
| Separator | `separator.tsx` | Separator |
| Label | `label.tsx` | Label |
| Kbd | `kbd.tsx` | Keyboard key |
| Alert Dialog | `alert-dialog.tsx` | Alert dialog |
| Sidebar | `sidebar.tsx` | Sidebar |
| Empty | `empty.tsx` | Empty state |
| Sonner | `sonner.tsx` | Toast notifications |
| Chart | `chart.tsx` | Charts (Recharts) |
| Direction | `direction.tsx` | Direction provider |
| Aspect Ratio | `aspect-ratio.tsx` | Aspect ratio |

---

## Utils

### lib/utils.ts
Funções utilitárias.

```ts
import { cn } from "@/lib/utils";

// cn(...classNames) - classname merger (clsx + tailwind-merge)
```

---

## Icons

Ícones disponíveis:

- `@phosphor-icons/react` - Phosphor Icons
- `@tabler/icons-react` - Tabler Icons
- `@hugeicons/react` - Huge Icons

---

## Stack

- **Frontend**: React 19 + Vite + TypeScript
- **Routing**: TanStack Router
- **Data**: TanStack Query + Table
- **UI**: Tailwind CSS 4 + shadcn/ui (custom)
- **Editor**: Monaco Editor
- **State**: Zustand
- **Forms**: React Hook Form + Zod
- **Backend**: Tauri 2 (Rust)
- **Local DB**: PGlite (PostgreSQL WASM)