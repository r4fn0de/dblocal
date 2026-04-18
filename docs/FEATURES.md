# dblocal — Features & Roadmap

> Guia completo de funcionalidades atuais e planejamento futuro.

---

## Índice

1. [Conexões](#conexões)
2. [Banco Local Embarcado](#banco-local-embarcado)
3. [Workspace da Conexão](#workspace-da-conexão)
4. [Editor SQL](#editor-sql)
5. [Edição de Dados (Grid)](#edição-de-dados-grid)
6. [Settings](#settings)
7. [UI/UX](#uiux)
8. [Atalhos de Teclado](#atalhos-de-teclado)
9. [APIs Tauri](#apis-tauri)
10. [Roadmap de Features Futuras](#roadmap-de-features-futuras)
11. [Limitações Conhecidas](#limitações-conhecidas)

---

## Conexões

### Criar Conexão Remota

Conecta a qualquer PostgreSQL: Supabase, Neon, RDS, local externo.

- **Modo campos**: host, port, database, username, password, SSL mode
- **Modo URL**: cola direta de connection strings (Neon, Supabase, etc.)
- Auto-detecção de database name a partir da URL
- Provider icons: Neon, Supabase

### Modos SSL

| Modo | Descrição |
|------|-----------|
| `disable` | Sem SSL (somente desenvolvimento local) |
| `prefer` | Tenta SSL, fallback para não-SSL |
| `require` | Exige SSL |
| `verify_ca` | Exige SSL + verifica certificado |
| `verify_full` | Exige SSL + verifica certificado + hostname |

### Testar Conexão

Teste rápido antes de salvar. Cria pool temporário com timeout de 10s e executa `SELECT 1`.

### Connection Pool

- `sqlx::PgPool` com max 5 conexões, 30s acquire timeout
- Pools gerenciados por `connection_id` com cache em memória
- Fechamento automático ao deletar conexão

---

## Banco Local Embarcado

> Implementação via `postgresql_embedded` (Rust crate) — **real PostgreSQL**, não WASM.

### Criar Banco Local

- Nome, database name, username, versão do PostgreSQL (semver: `17`, `17.2`, `latest`)
- Gerador de senha segura (20 chars)
- Porta customizável ou alocação automática
- Opção auto-start
- Tags e cores para identificação visual

### Lifecycle

| Operação | Descrição |
|----------|-----------|
| `create_local_db` | Setup + start + CREATE DATABASE + role com GRANTs |
| `start_local_db` | Inicia instância parada (com probe de reachability) |
| `stop_local_db` | Para graciosamente (handles orphaned pg_ctl) |
| `delete_local_db` | Stop + remove diretório `AppData/pg-instances/{id}/` |
| `rename_local_db` | Atualiza display name |
| `set_local_db_password` | Rotaciona password do role + atualiza connection string |
| `get_local_db_status` | Status, porta, version, external reachability |

### Conexão Externa

Cada instância local é acessível via `localhost:{port}` com tools externos:
- psql, DBeaver, TablePlus, DataGrip
- ORMs: Prisma, Drizzle, TypeORM

### Armazenamento

- Data dir: `{AppData}/pg-instances/{id}/data/`
- Binários compartilhados: `.postgresql/{version}/bin/`
- Hydration on boot: recria settings sem reinstalar

---

## Workspace da Conexão

Rota: `/database/$connectionId`

### Sidebar de navegação (4 seções)

| Ícone | Seção | Descrição |
|-------|-------|-----------|
| Database | **Overview** | Info da conexão, versão PG, encoding, timezone, tamanho, status local |
| Table2 | **Tables** | Lista virtualizada de tabelas com schema picker, filtro, RLS badges e menu rápido de criação |
| Terminal | **SQL Editor** | Editor Monaco inline com sidebar de queries salvas/histórico |
| Settings | **Settings** | Edição de identidade, credenciais, lifecycle local, danger zone |

### Overview

- Database version, encoding, timezone, size
- Connection string com botão copy
- Status do DB local (running/stopped) com start/pause
- Quick actions: New Query, Test Connection, View Tables

### Schema Browser

- Schemas agrupados com selector
- Tabelas com contagem por schema
- Badge de RLS (lock icon) por tabela
- Prefetch on hover/focus (dados + primeiras 50 rows)
- Busca debounced (150ms)

### Menu rápido no botão `+` (Tables)

No header da sidebar de tabelas, o botão `+` abre um menu com ações rápidas:

- `Create schema`
- `Create table`
- `Create index`
- `Import CSV`

Essas ações abrem dialogs dedicados e fazem refresh automático do schema após sucesso.

### Schema Summary (otimizado)

- 2 queries paralelas (vs 6 do full schema) para carregamento rápido da sidebar
- Detalhes da tabela (colunas, índices, FKs, RLS) carregados on-demand

---

## Editor SQL

### Monaco Editor

- Syntax highlight PostgreSQL
- Autocomplete: keywords, tabelas, colunas, funções
- Multi-cursor, Find & Replace, Code Folding, Minimap

### Execução

- `Cmd+Enter` / `Ctrl+Enter` → executar
- Resultados em grid com colunas tipadas
- Log de execução com duração e row count

### Workspace

- Queries salvas (per-connection, localStorage)
- Histórico de execução (200 entradas, per-connection)
- Sincronização cross-tab via CustomEvent
- Load from saved/history/new

---

## Edição de Dados (Grid)

### Operações CRUD

- **INSERT**: linhas novas com valores default
- **UPDATE**: edição inline de células, tracked changes
- **DELETE**: remoção com confirmação
- **TRUNCATE**: limpeza total da tabela

### DDL de Tabela (implementado)

- **Create table** por dialog (nome, colunas, tipos, nullable, PK, unique, default)
- **Drop table** com opção `CASCADE`
- **Rename table** por dialog
- **Add column** por dialog (tipo, nullable, unique, default)
- **Drop column** com opção `CASCADE`
- **Rename column** por dialog
- **Alter column type** com `USING` opcional
- **Set/Drop default** por dialog
- **Set/Drop NOT NULL** por dialog
- **Create index** por dialog (nome opcional, colunas, unique)
- **Create schema** por dialog
- **Import CSV** por dialog (parse no frontend + insert em lotes)

### Transacional

Todas as mudanças (inserts/updates/deletes) são aplicadas em uma transação única.

### Tipos Suportados

| Tipo PostgreSQL | Tratamento |
|----------------|------------|
| boolean | Toggle |
| integer/bigint/serial | Numérico |
| numeric/decimal | Numérico (string precision) |
| varchar/text | Texto |
| timestamp/timestamptz | DateTime |
| date | Date |
| uuid | UUID string |
| json/jsonb | JSON editor/viewer |
| arrays (`_int4`, `_text`, etc.) | `'{1,2}'::tipo[]` cast |
| enum | Text cast via `udt_name` |
| bytea | Hex display |

### Paginação & Filtros

- Páginas: 10, 25, 50, 100 rows
- 10 operadores de filtro: `eq`, `neq`, `contains`, `starts_with`, `ends_with`, `gt`, `gte`, `lt`, `lte`, `is_null`, `is_not_null`
- Multi-column sort (fallback para PK)
- Lookahead (+1 row) para detecção de `hasMore`

### Foreign Key Lookup

- Combobox com busca paginada
- Auto-detecção de label column: `name` → `title` → `email` → `slug`
- Navegação para tabela relacionada

---

## Settings

> Implementado em `src/components/DatabaseSettings.tsx`

### Identity

- **Nome**: editável (para locais, sincroniza com `rename_local_db`)
- **Tag**: agrupamento visual opcional (ex: "staging", "prod")
- **Color**: 9 swatches pré-definidos + clear

### Connection (remote)

- Edição de host, port, database, username, password, SSL mode
- Toggle show/hide password + copy
- Test Connection integrado
- Campos disabled para DBs locais (gerenciados pelo embedded instance)

### Local Database

- **Auto-start toggle**: otimista com rollback em erro
- **Rotate password**: dialog com gerador seguro, sincroniza password + connection_string
- Info: status (running/stopped), port, versão, external reachability

### Danger Zone

- **Delete connection**: AlertDialog de confirmação
- Para locais: checkbox "Also delete local data" (stop + remove data dir)
- Navega para home após sucesso

---

## UI/UX

### Temas

- Light, Dark, System (via `next-themes`)

### Layout

- Sidebar compacta (44px) com icon navigation
- Painéis resizáveis (tables ↔ data grid)
- Title bar customizado por plataforma (macOS traffic lights, Windows blur)
- Window vibrancy (macOS) / blur (Windows)

### Animações

- Page transitions via `motion` (Framer Motion successor)
- Cards interativos na lista de conexões
- Micro-interactions em botões e estados

### Design System

- shadcn/ui estilo `base-nova` (zinc base)
- ~55 componentes UI instalados
- Fontes: Geist, Geist Mono, Inter, JetBrains Mono, Manrope (variable)
- Icons: HugeIcons (primary), Lucide, Phosphor, Tabler

### Toast Notifications

- Sonner para feedback: loading → success/error
- Posicionamento e timing consistentes

---

## Atalhos de Teclado

### Editor SQL

| Atalho | Ação |
|--------|------|
| `Cmd+Enter` / `Ctrl+Enter` | Executar query |
| `Shift+Enter` | Nova linha |
| `Cmd+/` / `Ctrl+/` | Comentar linha |
| `Cmd+D` / `Ctrl+D` | Duplicar linha |
| `Alt+↑/↓` | Mover linha |

---

## APIs Tauri

### Comandos de Conexão

| Comando | Descrição |
|---------|-----------|
| `test_connection` | Testa conexão (campos ou URL) |
| `save_connection_command` | Salva/atualiza conexão (upsert por ID) |
| `list_connections_command` | Lista todas as conexões |
| `get_connection_command` | Busca conexão por ID |
| `delete_connection_command` | Remove conexão + fecha pool |
| `execute_query` | SQL arbitrário → `QueryResult` tipado |
| `get_database_info` | Versão, encoding, timezone, size |

### Comandos de Schema

| Comando | Descrição |
|---------|-----------|
| `get_schema_command` | Schema completo (6 queries paralelas via `tokio::try_join!`) |
| `get_schema_summary_command` | Schema leve para sidebar (2 queries) |
| `get_table_details_command` | Detalhes de 1 tabela (4 queries paralelas) |

### Comandos de Tabela

| Comando | Descrição |
|---------|-----------|
| `table_list_rows` | Rows paginados com sort/filter |
| `table_save_changes` | Insert/update/delete transacional |
| `table_truncate` | TRUNCATE TABLE |
| `table_fk_lookup` | Lookup de FK com auto-label |

### Comandos DDL

| Comando | Descrição |
|---------|-----------|
| `create_schema` | CREATE SCHEMA (`IF NOT EXISTS`) |
| `create_table` | CREATE TABLE com colunas/PK |
| `drop_table` | DROP TABLE (opção CASCADE) |
| `rename_table` | ALTER TABLE ... RENAME TO |
| `add_column` | ALTER TABLE ... ADD COLUMN |
| `drop_column` | ALTER TABLE ... DROP COLUMN |
| `rename_column` | ALTER TABLE ... RENAME COLUMN |
| `alter_column_type` | ALTER TABLE ... ALTER COLUMN TYPE |
| `set_column_nullable` | SET/DROP NOT NULL |
| `set_column_default` | SET/DROP DEFAULT |
| `create_index` | CREATE INDEX (opção UNIQUE) |
| `drop_index` | DROP INDEX |

### Comandos de Local DB

| Comando | Descrição |
|---------|-----------|
| `create_local_db` | Setup + start + CREATE DATABASE + role |
| `start_local_db` | Inicia instância |
| `stop_local_db` | Para instância |
| `delete_local_db` | Stop + remove data dir |
| `rename_local_db` | Renomeia display name |
| `get_local_db_status` | Status + porta + reachability |
| `set_local_db_password` | Rotaciona password |
| `list_local_dbs` | Lista instâncias com TCP probe |
| `execute_local_query` | SQL em instância local |

### Plugins Tauri

- `tauri-plugin-store` — persistência de conexões
- `tauri-plugin-fs` — acesso a arquivos
- `tauri-plugin-opener` — abrir URLs externas
- `tauri-plugin-os` — detecção de plataforma

---

## Roadmap de Features Futuras

### Prioridade Alta

#### Command Palette (⌘K)
- Navegação global: pular para tabela, rodar query salva, trocar conexão, toggle seção
- `cmdk` já instalado como dependência
- **Esforço**: médio | **Impacto**: alto (produtividade)

#### Atalhos de Teclado Globais
- `⌘1/2/3/4` para seções do workspace
- `⌘R` refresh, `⌘N` new query, `⌘F` focus table search
- Breadcrumb no header (connection > schema > table)
- **Esforço**: baixo | **Impacto**: alto (polish)

#### Export CSV/JSON/SQL
- Exportar dados de tabela (via `tableListRows` paginado)
- Exportar resultados de queries
- Importar CSV para tabela (já implementado no menu `+`; falta evoluir mapeamento avançado de tipos)
- **Esforço**: médio | **Impacto**: alto (feature essencial)

#### Table DDL (Create/Alter/Drop) — em progresso
- ✅ Create schema / table / index
- ✅ Drop / rename table
- ✅ Add column
- ⚠️ UI pendente para drop/rename column e alterações avançadas de coluna
- ❌ Editor de foreign keys/constraints
- **Esforço restante**: médio-alto | **Impacto**: alto (fecha ciclo DML → DDL)

### Prioridade Média

#### Monitoring Tab (nova seção)
- `pg_stat_activity`: sessões ativas
- Kill query / cancel backend
- `pg_locks` viewer
- Slow query log
- Cache hit ratio, connection count
- **Esforço**: alto (2-3 Rust commands novos) | **Impacto**: médio-alto

#### EXPLAIN / Query Plan Viewer
- Botão EXPLAIN ANALYZE no editor SQL
- Visualização em árvore do query plan
- Timing por nó
- **Esforço**: médio | **Impacto**: médio

#### ERD Visual (Diagrama de Schema)
- Tabelas como nós, FKs como edges
- Dados já existem no schema summary
- Zoom/pan, highlight, click para navegar
- Usar `react-flow` ou custom SVG
- **Esforço**: médio | **Impacto**: médio (visual, diferencial)

#### Schema-Level Actions
- Create / drop schema
- Create role / grant privileges
- Estende `ensure_role_and_grants` já existente
- **Esforço**: médio | **Impacto**: médio

#### RLS Policy Editor
- Já lê policies (read-only)
- Enable / disable RLS por tabela
- Create / edit / drop policies
- **Esforço**: médio | **Impacto**: médio

### Prioridade Baixa (Nice to Have)

#### Table Insights
- Row count (exact vs. estimated via `pg_class.reltuples`)
- Table size (`pg_total_relation_size`)
- Last vacuum / analyze
- Column statistics (distinct, null %, min/max)
- **Esforço**: baixo-médio | **Impacto**: baixo-médio

#### pg_dump / Restore (SPEC.md Fase 3)
- Export full database ou tabela via `pg_dump`
- Import via `pg_restore`
- Para local e remote
- **Esforço**: alto (FFI com pg_dump binary) | **Impacto**: alto

#### Extensions Manager (SPEC.md Fase 3)
- Listar `pg_available_extensions`
- Install/drop via `CREATE EXTENSION`
- **Esforço**: baixo | **Impacto**: médio

#### Backup / Snapshot (local DBs)
- Snapshot do data dir
- Restore para ponto anterior
- Export/import full instance
- **Esforço**: alto | **Impacto**: médio

#### Schema Diff / Migration
- Comparar schema entre duas conexões (local ↔ Supabase)
- Gerar migration SQL a partir do diff
- Aplicar migration
- **Esforço**: muito alto | **Impacto**: alto (diferencial)

#### Pinned / Favorite Tables
- Marcar tabelas como favoritas por conexão
- Lista rápida acima do schema browser
- **Esforço**: baixo | **Impacto**: baixo

#### Multi-tab SQL Editor
- Múltiplas tabs no editor (atualmente single doc inline)
- Cada tab com conexão independente
- **Esforço**: médio | **Impacto**: médio

#### Query Parameterization
- Placeholders `:param` com formulário de input
- Rerun com valores diferentes
- **Esforço**: médio | **Impacto**: baixo

#### UI Polish
- Connection status indicator (live ping, reconnect)
- Locale/timezone display toggle para timestamps
- Compact / comfortable row density toggle
- Dark table theme sync
- **Esforço**: baixo | **Impacto**: baixo (polish incremental)

#### SSH Tunnel
- Conectar via SSH tunnel para DBs em redes privadas
- **Esforço**: alto | **Impacto**: médio-alto

---

## Limitações Conhecidas

| Feature | Status | Notas |
|---------|--------|-------|
| SSH Tunnel | ❌ | Não implementado |
| pg_dump / restore | ❌ | Fase 3 do SPEC |
| Extensions manager | ❌ | Fase 3 do SPEC |
| Branching (copy-on-write) | ❌ | Não planejado atualmente |
| Table DDL (create/alter/drop) | ⚠️ | Parcial: create schema/table/index, rename/drop table, add column; faltam fluxos avançados |
| Autocomplete avançado | ⚠️ | Básico (tabelas/colunas/keywords) |
| Rota `/local` (PGlite) | ⚠️ | Legacy, slated for removal |
