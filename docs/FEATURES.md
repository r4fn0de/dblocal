# dblocal - Features & Functions

> Guia completo de todas as funcionalidades disponíveis no app.

---

## Índice

1. [Conexões](#conexões)
2. [Banco Local (PGlite)](#banco-local-pglite)
3. [Editor SQL](#editor-sql)
4. [Browser de Schema](#browser-de-schema)
5. [Edição de Dados](#edição-de-dados)
6. [Gerenciamento de Dados](#gerenciamento-de-dados)
7. [UI/UX](#uiux)
8. [Keyboard Shortcuts](#keyboard-shortcuts)

---

## Conexões

### Criar Conexão Remota

Conecta a qualquer banco PostgreSQL (Supabase, Neon, RDS, local).

```sql
-- Configuração necessária:
{
  host: string;        // ex: "localhost", "db.supabase.com"
  port: number;        // ex: 5432
  database: string;    // ex: "postgres"
  username: string;  // ex: "postgres"
  password: string;  // senha
  ssl_mode: SslMode;   // "disable" | "prefer" | "require" | "verify_ca" | "verify_full"
}
```

### Modos SSL

| Modo | Descrição |
|------|-----------|
| `disable` | Sem SSL (somente desenvolvimento local) |
| `prefer` | Tenta SSL, fallback para não-SSL |
| `require` | Exige SSL |
| `verify_ca` | Exige SSL + verifica certificado |
| `verify_full` | Exige SSL + verifica certificado + hostname |

---

## Banco Local (PGlite)

### Criar Banco Local

Cria um PostgreSQL local instantâneo via PGlite (WASM).

```typescript
// via hook
const { createDatabase } = useLocalDb();
await createDatabase("meu-banco");
```

- Tempo de criação: < 200ms
- Tamanho: ~3MB (WASM)
- Local: `~/Library/Application Support/dblocal/dbs/`

### Conexão Local

```typescript
// URL gerada automaticamente:
postgresql://postgres:local@127.0.0.1:55321/meu-db

// Credenciais fixas para PGlite:
// username: "postgres"
// password: "local"
```

### Proxy PGlite

O app sobe um proxy `pgwire` em `127.0.0.1:55321` para cada DB local.

Funciona com:
- `psql`
- Prisma
- Drizzle
- DBeaver
- TablePlus
- Qualquer cliente PostgreSQL

---

## Editor SQL

### Monaco Editor

Editor SQL completo com:

- Syntax highlight (PostgreSQL)
- Autocomplete de:
  - Palavras-chave SQL
  - Nomes de tabelas
  - Nomes de colunas
  - Funções (COUNT, SUM, etc.)
- Multi-cursor editing
- Find & Replace
- Code folding
- Minimap

### Executar Query

```typescript
// Executar query atual
SqlEditor.onExecute?.(sql: string)

// Atalhos:
// Cmd+Enter (macOS) / Ctrl+Enter (Windows) → Executar
// Shift+Enter → Nova linha
```

### Resultados

```typescript
// Retorno
{
  columns: [{ name: "id", type_name: "integer" }],
  rows: [[1], [2], [3]],
  row_count: 3
}
```

---

## Browser de Schema

### Estrutura Exibida

Para cada tabela:

```
├── Tabela: users
│   ├── Colunas
│   │   ├── id (integer, NOT NULL, PRIMARY KEY)
│   │   ├── email (varchar, NOT NULL)
│   │   ├── name (varchar, NULL)
│   │   └── created_at (timestamp, NOT NULL)
│   ├── Índices
│   │   ├── users_pkey (PRIMARY KEY, UNIQUE)
│   │   └── users_email_idx (UNIQUE)
│   └── Foreign Keys
│       ├── user_id → users.id
```

### Tipos de Objetos

| Tipo | Ícone | Descrição |
|------|-------|-----------|
| Table | `🗃️` | Tabela |
| View | `👁️` | View |
| Materialized View | `📦` | Materialized view |
| Function | `ƒ` | Função |
| Procedure | `⚙️` | Procedimento |
| Index | `🔑` | Índice |
| Trigger | `⚡` | Trigger |
| Sequence | `🔢` | Sequência |
| Type | `📋` | Tipo customizado |
| Policy | `🔒` | Política de Row Level Security (RLS) |

---

## Edição de Dados

### Grid Editável

Cada célula é editável. Mudanças são rastreadas.

### Operações Suportadas

```typescript
// Inserir nova linha
{
  inserts: [
    { name: "João", email: "joao@email.com" }
  ]
}

// Atualizar linha existente
{
  updates: [
    {
      primaryKey: { id: 1 },
      changes: { name: "João Atualizado" }
    }
  ]
}

// Deletar linha
{
  deletes: [
    { primaryKey: { id: 2 } }
  ]
}
```

### Tipos de Dados Suportados

| Tipo PostgreSQL | Editor |
|----------------|--------|
| integer/int | Input numérico |
| bigint | Input numérico |
| serial | Auto-increment (não editável) |
| varchar/text | Input texto |
| boolean | Checkbox |
| timestamp | Date picker |
| timestamptz | Date picker + timezone |
| date | Date picker |
| time | Time picker |
| numeric/decimal | Input numérico |
| uuid | Input UUID |
| json | Editor JSON |
| jsonb | Editor JSON |
| array | Editor de array |
| bytea | File upload |
| enum | Select dropdown |
| boolean | Toggle |

### Validações

- **NULL**: Permite valores nulos se `is_nullable: true`
- **PRIMARY KEY**: Não editável
- **FOREIGN KEY**: Lookup popup
- **UNIQUE**: Valida duplicata
- **CHECK**: Valida constraint

---

## Gerenciamento de Dados

### Paginação

```typescript
interface ListRowsInput {
  tableRef: TableRef;
  page: number;        // página atual (0-indexed)
  pageSize: number;    // linhas por página: 10, 25, 50, 100
  sort: TableSort[];   // ordenação
  filters: TableFilter[];  // filtros
}
```

### Ordenação

```typescript
// Ordenar por coluna
interface TableSort {
  column: "name" | "email" | "created_at";
  direction: "asc" | "desc";
}

// Múltiplas colunas
sort: [
  { column: "name", direction: "asc" },
  { column: "created_at", direction: "desc" }
]
```

### Filtros

```typescript
interface TableFilter {
  column: string;
  operator: Operator;
  value?: unknown;
}

type Operator =
  | "eq"              // equals
  | "neq"             // not equals
  | "contains"        // LIKE %value%
  | "starts_with"     // LIKE value%
  | "ends_with"      // LIKE %value
  | "gt"             // >
  | "gte"            // >=
  | "lt"             // <
  | "lte"            // <=
  | "is_null"        // IS NULL
  | "is_not_null";   // IS NOT NULL
```

### Foreign Key Lookup

```typescript
interface FkLookupInput {
  tableRef: TableRef;
  column: string;
  query: string;        // busca
  page: number;
  pageSize: number;
}

// Retorna opções para select
{
  options: [
    { value: 1, label: "João (joao@email.com)" }
  ],
  hasMore: boolean;
}
```

---

## UI/UX

### Temas

| Tema | Descrição |
|------|-----------|
| Light | Tema claro |
| Dark | Tema escuro |
| System | Segue preferência do SO |

### Animações

O app utiliza a biblioteca **Motion** (anteriormente Framer Motion) para transições e interações.

```typescript
// Exemplo de animação em componente
import { motion } from "motion/react";

<motion.div
  initial={{ opacity: 0, y: 20 }}
  animate={{ opacity: 1, y: 0 }}
  transition={{ duration: 0.3 }}
/>
```

Recursos implementados:

- **Sidebar animado**: Transições suaves na navegação da página de conexão
- **Cards interativos**: Efeito de seleção em cards de conexão
- **Page transitions**: Transições entre rotas
- **Micro-interactions**: Feedback visual em botões e elementos interativos

### Layout

- **Desktop**: Sidebar + conteúdo principal
- **Mobile**:Drawer responsivo

### Cores

O app usa design system custom baseado em shadcn/ui com:

- Cores semântica: `primary`, `secondary`, `destructive`, `muted`
- Cores de feedback: `success`, `warning`, `error`, `info`
- Tipografia: Geist + Inter + JetBrains Mono + Manrope (variable font)

---

## Keyboard Shortcuts

### Geral

| Atalho | Ação |
|--------|------|
| `Cmd+N` / `Ctrl+N` | Nova conexão |
| `Cmd+S` / `Ctrl+S` | Salvar |
| `Cmd+K` / `Ctrl+K` | Command palette |
| `Cmd+,` / `Ctrl+,` | Configurações |

### Editor SQL

| Atalho | Ação |
|--------|------|
| `Cmd+Enter` / `Ctrl+Enter` | Executar query |
| `Shift+Enter` | Nova linha |
| `Cmd+/` / `Ctrl+/` | Comentar linha |
| `Cmd+D` / `Ctrl+D` | Duplicar linha |
| `Alt+↑` / `Alt+↑` | Mover linha |
| `Alt+↓` / `Alt+↓` | Mover linha |

### Navegação

| Atalho | Ação |
|--------|------|
| `Cmd+1` | Aba 1 |
| `Cmd+2` | Aba 2 |
| `Cmd+Tab` | Próxima aba |
| `Cmd+Shift+Tab` | Aba anterior |

---

## APIs Tauri

### Comandos disponiveis

```rust
// test_connection - testa conexão
#[tauri::command]
async fn test_connection(config: ConnectionConfig) -> Result<bool, String>;

// query - executa query
#[tauri::command]
async fn query(connection_id: String, sql: String) -> Result<QueryResult, String>;

// get_schema - retorna schema
#[tauri::command]
async fn get_schema(connection_id: String) -> Result<DatabaseSchema, String>;

// create_local_db - cria PGlite
#[tauri::command]
async fn create_local_db(name: String) -> Result<String, String>;

// delete_local_db - deleta PGlite
#[tauri::command]
async fn delete_local_db(name: String) -> Result<(), String>;

// save_changes - salva edições
#[tauri::command]
async fn save_changes(input: SaveChangesInput) -> Result<SaveChangesResponse, String>;
```

### Plugins Tauri

- `@tauri-apps/plugin-store` - Storage seguro
- `@tauri-apps/plugin-fs` - Acesso a arquivos
- `@tauri-apps/plugin-shell` - Shell commands
- `@tauri-apps/plugin-opener` - Abrir URLs

---

## Fluxos de Trabalho

### 1. Conectar a Banco Externo

```
1. Abrir app → Home
2. Clicar "Add Connection"
3. Preencher dados (host, port, user, pass, db)
4. Testar conexão
5. Salvar
6. Clicar na conexão → Abre editor
```

### 2. Criar Banco Local

```
1. Home → "New Local DB"
2. Informar nome
3. Pronto (~200ms)
4. Conectar automaticamente
```

### 3. Editar Dados de Tabela

```
1. Conectar ao banco
2. Schema Browser → Clicar tabela
3. Grid abre com dados
4. Editar células
5. Toolbar → "Save Changes"
6. Confirmar popup
7. Sucesso toast
```

### 4. Query Personalizada

```
1. Query tab (ou /query)
2. Escrever SQL
3. Cmd+Enter para executar
4. Resultados em grid
5. Exportar (se necessário)
```

---

## Limitações Conhecidas

| Feature | Status | Notas |
|---------|--------|-------|
| PGlite single-user | ⚠️ | Não suporta múltiplas conexões simultâneas |
| SSH Tunnel | 🚧 | Não implementado |
| pg_dump | 🚧 | Import/Export não implementado |
| Branching | 🚧 | Copy-on-write não implementado |
| Autocomplete avançado | 🚧 | Básico (tabelas/colunas) |

---

## Roadmap

- [ ] Conexão com SSH Tunnel
- [ ] Import/Export (pg_dump)
- [ ] Branching (copy-on-write)
- [ ] Autocomplete avançado (funções UDF)
- [ ] Multi-usuário PGlite
- [ ] Replicação (logical replication)
- [ ] Backup automático
- [ ] Diff de schema