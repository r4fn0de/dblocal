# Local Database — Specificação Técnica

## Visão Geral

A feature Local DB permite criar e gerenciar bancos de dados PostgreSQL locais diretamente no aplicativo, sem necessidade de conexão externa.

**Decisão Arquitetural:** Usa Postgres real (não PGlite) via crate `postgresql_embedded` para garantir 100% de paridade com bancos remotos.

## Por que Postgres Real?

| Feature | PGlite | Postgres Real |
|---------|--------|----------------|
| CREATE DATABASE múltiplos | ❌ | ✅ |
| Pool de conexões | ❌ | ✅ |
| Roles/GRANT/REVOKE | ⚠️ parcial | ✅ |
| Extensões (postgis, pgvector, etc) | ⚠️ | ✅ |
| pg_dump real | ❌ | ✅ |
| Conectar psql/DBeaver | ❌ | ✅ |
| Paridade com Supabase/Neon/RDS | ~95% | 100% |

PGlite tem gap de 5% que aparece justamente nos casos críticos — testar antes de produção.

## Arquitetura

### Stack

- **Rust:** `postgresql_embedded` (lazy download, ~10MB macOS, ~47MB Windows)
- **Frontend:** Abstração `DbSource` reusing camada remota
- **Storage:** Fileystem (`AppData/dblocal/pg-instances/{id}/`)

### Abstração DbSource

```ts
interface DbSource {
  kind: "local" | "remote";
  identity: DbSourceIdentity;
  executeQuery(sql: string): Promise<QueryResult>;
  // ...schema/table methods
}

function createDbSource(config: LocalDbConfig | RemoteDbConfig): DbSource;
```

`LocalDbSource` aponta pro localhost (Postgresinstance), reuse toda lógica da camada remote.

### Fluxo

```
User cria DB local
      ↓
Spawn Postgres instance (postgresql_embedded)
      ↓
Ephemeral port alocado automaticamente
      ↓
Connection URL -> LocalDbSource
      ↓
executeQuery() -> sqlx -> localhost:port
```

## Estrutura de Arquivos

### Rust Backend

```
src-tauri/src/
├── lib.rs
├── main.rs
├── commands/           # Tauri commands
│   ├── mod.rs
│   └── local_db.rs    # Spawn/kill/list/manage Postgres
├── pg_server/         # Postgres lifecycle
│   ├── mod.rs
│   ├── instance.rs    # One instance per DB local
│   └── download.rs   # Lazy binary download
└── error.rs          # AppError
```

### Frontend

```
src/
├── lib/
│   ├── db-source/
│   │   ├── types.ts         # DbSource interface
│   │   ├── remote-source.ts # Wrapper Tauri invoke
│   │   ├── local-source.ts  # Postgres local
│   │   └── index.ts        # Factory
│   └── local-db/
│       ├── types.ts         # LocalDbMeta
│       ├── registry.ts     # localStorage CRUD
│       └── manager.ts     # Instance cache
├── hooks/
│   ├── useLocalDb.ts       # Query executor (legacy - refactor)
│   └── useLocalDatabases.ts # CRUD hook
└── routes/
    └── local.tsx           # UI (Monaco + Run)
```

## Comandos Tauri

| Comando | Descrição |
|---------|----------|
| `create_local_db(id, name)` | Cria novo Postgres instance |
| `start_local_db(id)` | Inicia processo Postgres |
| `stop_local_db(id)` | Para processo |
| `list_local_dbs()` | Lista instâncias |
| `delete_local_db(id)` | Remove instance + data dir |
| `get_local_db_status(id)` | Running/stopped + port |
| `execute_local_query(id, sql)` | Executa query |
| `get_storage_estimate()` | Disk usage |

## Fases de Implementação

### Fase 1 — Foundation

1. **DbSource abstraction** ✅ (existente)
2. **Registry + multi-DB** (refatorar: filesystem, não IndexedDB)
3. **UI listagem DBs**
4. **Módulo pg_server** (Rust)

### Fase 2 — Postgres Real

1. Spawn/kill Postgres instances
2. Connection management (port binding)
3. Schema Browser (funciona automático)
4. TableDataEditor (funciona automático)
5. SqlEditor completo

### Fase 3 — Diferenciais

1. pg_dump/restore real
2. Extensões (postgis, pgvector)
3. Conectar psql/DBeaver externo

### Fase 4 — Cleanup

1. Remove `pgwire` do Cargo.toml
2. Remove `tauri-plugin-shell` do Cargo.toml
3. Remove PGlite do frontend
4. Corrige documentação

## Detalhes Técnicos

### postgresql_embedded

- **Versão:** 0.20.2 (Feb 2026)
- **Downloads:** 1.1M+ (crates.io)
- **Download location:** `~/.theseus/postgresql/`
- **Data dirs:** `AppData/dblocal/pg-instances/{id}/`
- **Port:** Ephemeral automático (evita conflito)

### Binary Sizes (theseus-rs 17.2.0)

| Plataforma | Download | Extraído |
|------------|----------|----------|
| macOS arm64 | 9.33 MB | ~23 MB |
| macOS x64 | 9.79 MB | ~25 MB |
| Linux x64 | 11 MB | ~28 MB |
| Windows x64 | 47.1 MB | ~120 MB |

### macOS Gatekeeper

Binários baixados em runtime têm quarantine xattr. Mitigação:

```rust
// Post-download
Command::new("xattr")
    .args(["-d", "com.apple.quarantine"])
    .arg(&binary_path)
    .output()?;
```

### Crash Recovery

Processos órfãos，留下 `postmaster.pid`. Mitigação:

```rust
// Em start, antes de iniciar
if postmaster_pid.exists() {
    // Processo órfão - limpar
    std::fs::remove_file(postmaster_pid)?;
}
```

## Riscos & Mitigações

| Risco | Mitigação |
|-------|----------|
| macOS Gatekeeper | xattr -d quarantine |
| Crash leaves orphan | Cleanup postmaster.pid |
| Primeira vez (~5s) | Progress UI |
| Port collision | Ephemeral port |
| Data survives updates | AppData (não temp) |

## Fora de Escopo

- ❌ Proxy pgwire / psql externo (v0.3+)
- ❌ Sidecar Rust
- ❌ Filesystem storage (`.pglite`)
- ❌ Replicação / sync com remoto

## Stack Existente Reaproveitado

- `sqlx` + `rustls` ✅
- `AppError` + `From<sqlx::Error>` ✅
- `Connection` model + `connection_string()` ✅
- `tauri-plugin-store` ✅
- DbSource abstraction (Fase 1.1) ✅

## Validações

- `lsp_diagnostics` clean
- `biome check` clean
- `tsc --noEmit` sem novos erros
- Teste smoke: criar DB local → query → verificar resultado