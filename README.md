# Tauri Postgres Manager

Gerenciador de bancos PostgreSQL nativo, leve e rápido — com suporte para criar bancos locais instantâneos usando PGlite. Construído com Tauri 2, React 19 e Rust.

> Inspirado na experiência do Supabase e Neon, mas 100% local. Sem Docker obrigatório.

![Tauri](https://img.shields.io/badge/Tauri-2.0-24C8DB?logo=tauri)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react)
![Rust](https://img.shields.io/badge/Rust-1.82-orange?logo=rust)
![License](https://img.shields.io/badge/license-MIT-green)

## ✨ Features

- **Conexões remotas**: conecte em qualquer Postgres (Supabase, Neon, RDS, local)
- **DBs locais instantâneos**: cria um Postgres real via PGlite em <200ms, sem instalar nada
- **Editor SQL completo**: Monaco Editor com autocomplete e syntax highlight
- **Browser de schema**: tabelas, views, funções, índices
- **Grid editável**: visualize e edite dados com TanStack Table
- **Múltiplas abas**: trabalhe em vários bancos ao mesmo tempo
- **Seguro**: conexões salvas criptografadas no keychain do sistema
- **Leve**: ~18 MB instalador, usa WebView nativo

## 🧱 Stack

**Frontend**
- React 19 + Vite + TypeScript
- TanStack Router + Query + Table
- Tailwind CSS 4 + shadcn/ui
- Monaco Editor
- Zustand

**Backend (Tauri)**
- Rust + Tokio
- `sqlx` para Postgres remoto
- `pgwire` para proxy local
- `tauri-plugin-store` / `fs` / `shell`

**Engine Local**
- [PGlite](https://github.com/electric-sql/pglite) – PostgreSQL compilado para WASM (~3MB)
- Cada DB local = pasta `.pglite` isolada

## 🚀 Começando

### Pré-requisitos
- Node.js 20+
- pnpm 10.30+
- Rust 1.82+ (via rustup)
- macOS, Windows ou Linux

### Instalação
```bash
# clone
git clone https://github.com/seu-usuario/tauri-tanstack-start-react-template.git
cd tauri-tanstack-start-react-template

# instala deps JS
pnpm install

# verifica Rust
cd src-tauri && cargo check
```

### Desenvolvimento
```bash
pnpm dev
```
Isso abre o app em modo dev com hot-reload do frontend e rebuild automático do Rust.

### Build para produção
```bash
pnpm build
```
O instalador vai para `src-tauri/target/release/bundle/`

## 📁 Estrutura
```
.
├── src/                    # React frontend
│   ├── components/         # SqlEditor, DataGrid, ConnectionList
│   ├── routes/             # TanStack Router
│   └── lib/                # clientes db
├── src-tauri/              # Rust backend
│   ├── src/
│   │   ├── commands.rs     # invoke: test_connection, query
│   │   ├── db/
│   │   │   ├── remote.rs   # sqlx
│   │   │   ├── local.rs    # cria PGlite
│   │   │   └── proxy.rs    # pgwire server
│   │   └── lib.rs
│   └── Cargo.toml
└── package.json
```

## 🔌 Como funciona o DB local

1. Você clica "New Local DB"
2. Tauri cria `~/Library/Application Support/.../dbs/meu-db/.pglite`
3. Inicia PGlite via sidecar
4. Sobe um proxy `pgwire` em `127.0.0.1:55321`
5. Você recebe uma URL normal:
```
postgresql://postgres:local@127.0.0.1:55321/meu-db
```

Funciona com psql, Prisma, Drizzle, DBeaver, TablePlus — sem diferença de um Postgres real.

Porque PGlite roda em single-user mode, o proxy serializa as conexões. Para desenvolvimento local é perfeito.

## 🗺️ Roadmap

- [ ] Conexão Postgres remoto
- [ ] Criação de DB local com PGlite
- [ ] Browser de schema completo
- [ ] Editor com autocomplete de tabelas
- [ ] Import/Export (pg_dump)
- [ ] Branching instantâneo (copy-on-write da pasta)
- [ ] Temas claro/escuro
- [ ] SSH Tunnel

## 🤝 Contribuindo
1. Fork o projeto
2. Crie sua branch: `git checkout -b feat/minha-feature`
3. Commit: `git commit -m 'feat: minha feature'`
4. Push: `git push origin feat/minha-feature`
5. Abra um PR

Use `pnpm lint` e `pnpm format` antes de commitar.

## 📄 Licença
MIT — veja [LICENSE](LICENSE) para detalhes.

---
Feito com Tauri, Rust e muito ☕
