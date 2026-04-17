# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [0.1.1] - 2026-04-16

### Added

- **Row Level Security (RLS) Display** (`src/components/SchemaBrowser.tsx`, `src/lib/types.ts`)
  - Added `SchemaPolicy` struct for RLS policy metadata
  - Query PostgreSQL system catalogs for RLS status and table policies
  - Extended `SchemaTable` with properly serialized RLS fields
  - Added policies tree node with dedicated lock icon in schema browser
  - Users can now inspect row-level security configuration per table

### Performance

- **Schema Fetch Optimization** (`src-tauri/src/commands/connection.rs`)
  - Replaced N+1 query pattern with parallel bulk queries using `tokio::try_join!`
  - 6 parallel aggregated database calls instead of sequential per-table queries
  - Drastically improves schema load performance for databases with many tables

### Refactored

- **Code Formatting & Import Organization** (`src-tauri/src/commands/connection.rs`, `src/components/TableDataEditor.tsx`)
  - Reordered Rust imports following standard language grouping conventions
  - Wrapped overlong single-line expressions to improve code readability
  - Original application logic and behavior remains fully unchanged
  - Style and formatting adjustments only

---

## [0.1.0] - 2026-04-16

### Added

- **Component Reference Documentation** (`docs/COMPONENTS.md`)
  - Comprehensive documentation covering all app routes, components, hooks, and types
  - Complete API reference for `ConnectionList`, `ConnectionForm`, `SqlEditor`, `QueryResults`, `SchemaBrowser`, `TableDataEditor`, `TitleBar`, `ThemeToggle`, `RoundedButton`
  - Detailed type definitions for all data structures

- **Table Operations** (`src/hooks/useConnections.ts`)
  - Added `listRows` - Fetch paginated table data with sorting and filtering
  - Added `saveChanges` - Insert, update, and delete table rows
  - Added `truncateTable` - Empty table data
  - Added `getForeignKeyLookup` - Foreign key reference lookup

- **Typed Postgres Row Decoding** (`src-tauri/src/commands/connection.rs`)
  - Implement type-aware Postgres row value decoder
  - Proper handling of nulls, timestamps, bytea, numeric, and json types
  - Type-safe decoding replacing generic JSON deserialization

- **TableDataEditor Component** (`src/components/TableDataEditor.tsx`)
  - Full-featured editable data grid for database tables
  - Column headers with type information
  - New record input controls
  - Support for insert, update, and delete operations
  - Loading states and error handling

- **Database Page Enhancements** (`src/routes/database.$connectionId.tsx`)
  - Refresh button to reload schema and data
  - Masked connection string copy (shows only host info for security)
  - Quick query actions for common operations

- **Animated Navigation Sidebar** (`src/routes/database.$connectionId.tsx`)
  - Interactive sidebar with smooth animations
  - Visual feedback on navigation interactions
  - Enhanced navigation experience for database connection pages

- **Motion Animation Library** (`package.json`)
  - Integrated `motion` library (v12.38.0)
  - Implemented selectable connection cards with animations

- **Provider Icons** (`src/components/ConnectionList.tsx`)
  - Added Neon and Supabase branded icons
  - Automatic provider detection based on connection URL
  - Visual differentiation for cloud database providers

### Fixed

- **macOS Window Traffic Light Position** (`src-tauri/tauri.conf.json`)
  - Corrected window control position for overlay title bar style
  - Set trafficLightPosition to { x: 14, y: 16 } for proper alignment

### Refactored

- **Button Component Usage** (`src/routes/index.tsx`)
  - Removed explicit `size="sm"` prop from home and connection list buttons
  - Simplified component usage following design system defaults

---

## [0.0.1] - 2026-04-15

### Added

- Initial project setup with Tauri 2, React 19, and TypeScript
- Basic connection management for PostgreSQL
- Local database support via PGlite (PostgreSQL WASM)
- Monaco Editor for SQL queries
- Schema browser for tables, views, functions, indexes
- TanStack Table for data grid display
- shadcn/ui component library
- Theme support (light/dark/system)
- Custom title bar with window controls