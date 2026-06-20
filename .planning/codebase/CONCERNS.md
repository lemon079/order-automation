# Codebase Concerns

**Analysis Date:** 2026-06-20

## Structural & Readability Issues

### 1. Migration Filename Ordering Bug (Critical)

- **Issue:** `supabase/migrations/20260620_01_create_businesses_customers_drivers.sql` references `organizations(id)`, but `supabase/migrations/20260620_create_organizations.sql` sorts **after** all `_01`–`_05` files lexicographically. Fresh `supabase db reset` fails or produces inconsistent schema.
- **Files:** `supabase/migrations/20260620_create_organizations.sql`, `supabase/migrations/20260620_01_create_businesses_customers_drivers.sql`
- **Impact:** New environments cannot apply migrations reliably; onboarding docs referencing `schema.sql` diverge from real schema.
- **Fix approach:** Rename to `20260620_00_create_organizations.sql` (or merge org tables into `_01` and delete the orphan file).

### 2. Dual Source of Truth for Database Schema

- **Issue:** `supabase/schema.sql` contains only `profiles` (legacy bootstrap). `README.md` instructs contributors to run it in the SQL editor. Actual schema lives across seven migration files with different naming conventions (`20260119_*` vs `20260620_NN_*` vs `20260620_create_*`).
- **Files:** `supabase/schema.sql`, `README.md`, `supabase/migrations/`
- **Impact:** Contributors apply wrong schema; confusion about which tables exist.
- **Fix approach:** Add `supabase/README.md` stating "use `supabase db reset` / migrations only." Deprecate or delete `schema.sql`, or replace it with a generated snapshot.

### 3. Root-Level Monorepo Clutter (Pre-Migration Artifacts)

- **Issue:** Root still contains artifacts from when Next.js lived at repo root:
  - `components.json` — points to `src/app/globals.css` (does not exist at root)
  - `next-env.d.ts` — stale TypeScript refs (gitignored but present on disk)
  - `.next/` — build output at root (gitignored but present on disk)
  - `move.js` — one-time script that moved routes into `org/[orgId]/`; no longer needed
- **Files:** `components.json`, `next-env.d.ts`, `.next/`, `move.js`
- **Impact:** New contributors assume root is a Next.js app; Shadcn CLI invoked from root fails; clutter obscures monorepo layout.
- **Fix approach:** Delete `move.js`, root `components.json`, root `.next/`, root `next-env.d.ts`. Add `scripts/` only if future one-off scripts are needed.

### 4. Duplicate Auth Context (Web vs Shared)

- **Issue:** `apps/web/src/contexts/auth-context.tsx` is nearly identical to `packages/shared/src/auth-context.tsx`. Web imports the local copy; `@repo/shared` export is unused by web.
- **Files:** `apps/web/src/contexts/auth-context.tsx`, `packages/shared/src/auth-context.tsx`, `apps/web/src/providers/app-providers.tsx`
- **Impact:** Auth bugfixes must be applied twice; unclear which is canonical.
- **Fix approach:** Delete `apps/web/src/contexts/auth-context.tsx`; import `AuthProvider`/`useAuth` from `@repo/shared` everywhere in web.

### 5. Dead Provider File

- **Issue:** `apps/web/src/app/providers.tsx` exports a `Providers` component (QueryClient only) that is never imported. Active provider tree is `apps/web/src/providers/app-providers.tsx`.
- **Files:** `apps/web/src/app/providers.tsx`, `apps/web/src/providers/app-providers.tsx`
- **Impact:** Confusion about which provider file to extend when adding global context.
- **Fix approach:** Delete `apps/web/src/app/providers.tsx`.

### 6. Duplicate `cn()` Utility

- **Issue:** Identical `cn()` in `apps/web/src/lib/utils.ts` and `packages/ui/src/lib/utils.ts`. Some web files import from `@repo/ui/lib/utils`, others could use local copy.
- **Files:** `apps/web/src/lib/utils.ts`, `packages/ui/src/lib/utils.ts`
- **Impact:** Minor — two sources for the same one-liner; root `components.json` aliases `@/lib/utils` encouraging local copy.
- **Fix approach:** Delete `apps/web/src/lib/utils.ts`; standardize on `import { cn } from '@repo/ui'`. Remove root `components.json`.

### 7. Context Layer Depends on App Actions (Inverted Dependency)

- **Issue:** `apps/web/src/contexts/organization-context.tsx` imports `getUserOrganizations` from `@/app/actions/organizations`. Contexts should not depend on Next.js app-route server actions.
- **Files:** `apps/web/src/contexts/organization-context.tsx`, `apps/web/src/app/actions/organizations.ts`
- **Impact:** Hard to test organization context in isolation; tight coupling between infrastructure layer and route layer.
- **Fix approach:** Move org-fetch logic to `packages/shared/src/api/` or `apps/web/src/lib/organizations.ts`; have both context and actions import from there.

### 8. Inconsistent Component File Naming

- **Issue:** `apps/web/src/components/layout/Sidebar.tsx` uses PascalCase; all other components use kebab-case (`draft-card.tsx`, `role-gate.tsx`, `theme-toggle.tsx`).
- **Files:** `apps/web/src/components/layout/Sidebar.tsx`
- **Impact:** Import path inconsistency; harder to grep/locate files.
- **Fix approach:** Rename to `sidebar.tsx`.

### 9. Driver App Outside Shared Package Conventions

- **Issue:** Driver app (`apps/driver/package.json` name: `driver`) does not use `@repo/shared`, `@repo/ui`, or workspace naming (`@repo/driver`). Has its own `lib/auth.tsx` and `lib/supabase.ts` duplicating patterns in shared.
- **Files:** `apps/driver/package.json`, `apps/driver/lib/auth.tsx`, `apps/driver/lib/supabase.ts`
- **Impact:** Schema/type changes require manual sync across three auth implementations (shared, web-local, driver-local).
- **Fix approach:** Rename package to `@repo/driver`; adopt `@repo/shared` for Supabase client and types. Keep driver-specific auth UI in `lib/` only if PIN flow differs.

### 10. Planning Docs Split Across Root and `.planning/`

- **Issue:** `product-plan.md` and `TODO.md` live at repo root while active GSD state lives in `.planning/ROADMAP.md`, `.planning/STATE.md`, and `.planning/phases/`.
- **Files:** `product-plan.md`, `TODO.md`, `.planning/`
- **Impact:** Contributors don't know which doc is current; README points to neither.
- **Fix approach:** Move `product-plan.md` → `.planning/PRODUCT.md`; move `TODO.md` → `.planning/BACKLOG.md` or merge into `STATE.md`.

### 11. Outdated README

- **Issue:** `README.md` describes a single-app Next.js auth starter with `src/` at repo root, references `@/lib/auth-context`, and instructs running `supabase/schema.sql`.
- **Files:** `README.md`
- **Impact:** First impression is wrong; onboarding friction for all new contributors.
- **Fix approach:** Rewrite for monorepo: workspaces, `npm run dev`, env setup, link to `.planning/`.

### 12. Broken Package Export Path

- **Issue:** `packages/shared/package.json` exports `"./schemas": "./src/schemas.ts"` but the file is `packages/shared/src/schemas/index.ts`.
- **Files:** `packages/shared/package.json`
- **Impact:** `@repo/shared/schemas` subpath import fails if used.
- **Fix approach:** Change export to `"./schemas": "./src/schemas/index.ts"`.

### 13. Stale Shadcn Config in UI Package

- **Issue:** `packages/ui/components.json` references `src/styles/globals.css` which does not exist. Actual global CSS is `apps/web/src/app/globals.css`.
- **Files:** `packages/ui/components.json`
- **Impact:** `npx shadcn add` from UI package may fail or write to wrong paths.
- **Fix approach:** Update CSS path or document that Shadcn commands run from `apps/web` with `@repo/ui` as target.

### 14. `proxy.ts` Naming Non-Obvious

- **Issue:** Auth middleware lives at `apps/web/src/proxy.ts` (Next.js 16 convention) rather than the widely recognized `middleware.ts`.
- **Files:** `apps/web/src/proxy.ts`, `packages/shared/src/supabase/middleware.ts`
- **Impact:** Contributors search for `middleware.ts` and find only the Supabase helper in shared.
- **Fix approach:** Add one-line comment at top of `proxy.ts` linking to Next.js 16 proxy docs. No rename needed (framework convention).

---

## Concrete Reorganization Plan

### Priority 1 — Fix Before Next Fresh Deploy

| Action | From | To / Change | Disruption |
|--------|------|-------------|------------|
| Rename migration | `supabase/migrations/20260620_create_organizations.sql` | `supabase/migrations/20260620_00_create_organizations.sql` | Low — only affects fresh installs; document for existing DBs |
| Delete one-time script | `move.js` | (delete) | None — already applied |
| Delete dead provider | `apps/web/src/app/providers.tsx` | (delete) | None — unused |
| Fix broken export | `packages/shared/package.json` `"./schemas"` path | `"./src/schemas/index.ts"` | None unless something imports broken path |

### Priority 2 — Reduce Duplication (Low Risk)

| Action | From | To / Change | Disruption |
|--------|------|-------------|------------|
| Consolidate auth | `apps/web/src/contexts/auth-context.tsx` | Use `@repo/shared` `AuthProvider`/`useAuth` | Low — update 3 import sites |
| Remove duplicate cn | `apps/web/src/lib/utils.ts` | Import from `@repo/ui` | Low — grep and update imports |
| Rename component | `components/layout/Sidebar.tsx` | `components/layout/sidebar.tsx` | Low — update imports in layout files |
| Remove root clutter | `components.json`, root `next-env.d.ts`, root `.next/` | (delete) | None |

### Priority 3 — Documentation & Discoverability

| Action | From | To / Change | Disruption |
|--------|------|-------------|------------|
| Rewrite README | `README.md` | Monorepo quick-start | None |
| Consolidate planning | `product-plan.md` | `.planning/PRODUCT.md` | Update any internal links |
| Consolidate backlog | `TODO.md` | `.planning/BACKLOG.md` | Update any internal links |
| Add supabase guide | (new) | `supabase/README.md` — migrations-only workflow | None |
| Deprecate schema.sql | `supabase/schema.sql` | Add header comment "superseded by migrations" or delete | Update README |

### Priority 4 — Structural Improvements (Higher Effort)

| Action | From | To / Change | Disruption |
|--------|------|-------------|------------|
| Decouple org context | Logic in `app/actions/organizations.ts` | `apps/web/src/lib/organizations.ts` or `packages/shared/src/api/` | Medium — refactor imports |
| Adopt shared in driver | `apps/driver/lib/supabase.ts` | `@repo/shared/supabase/client` | Medium — add workspace dep |
| Rename driver package | `"name": "driver"` | `"name": "@repo/driver"` | Low — internal only |
| Extract server actions by domain | `app/actions/*.ts` | Optional: `app/actions/<domain>/index.ts` if actions grow | Low — only when file count increases |

### Keep As-Is (Working Patterns)

| Pattern | Location | Rationale |
|---------|----------|-----------|
| Monorepo workspaces | `apps/*`, `packages/*` | Clean separation; turbo orchestration works |
| Org-scoped routing | `apps/web/src/app/(root)/org/[orgId]/` | Correct multi-tenant URL structure |
| Colocated dashboard files | `dashboard-client.tsx`, `dashboard-helpers.ts`, `__tests__/` | Good feature-local organization |
| API routes under `app/api/` | `orders/`, `drivers/`, `twilio/` | Standard Next.js App Router pattern |
| Shared UI package | `packages/ui/` consumed via `@repo/ui` | No local `components/ui/` duplication |
| LangGraph node directory | `packages/langgraph/src/nodes/` | Clear pipeline stages |
| Route groups | `(auth)`, `(root)`, `(protected)` | Correct Next/Expo conventions |
| Server actions at `app/actions/` | `drafts.ts`, `organizations.ts` | Valid Next.js pattern at current scale |
| `proxy.ts` for auth middleware | `apps/web/src/proxy.ts` | Next.js 16 convention — keep filename |
| GSD planning directory | `.planning/` | Well-organized phase artifacts |
| Supabase config | `supabase/config.toml` | Correct for local CLI workflow |
| Vitest at package level | `apps/web/vitest.config.ts`, langgraph tests | Appropriate — no need for root test config yet |

---

## Test Coverage Gaps (Structural)

**API routes untested:**
- What's not tested: All `apps/web/src/app/api/**` route handlers
- Files: `api/orders/`, `api/drivers/`, `api/twilio/`, `api/process-calls/`
- Risk: Webhook and CRUD regressions go unnoticed
- Priority: High for Twilio routes, Medium for CRUD

**Driver app:**
- What's not tested: Entire `apps/driver/` — no test runner configured
- Risk: Auth and order flows break silently
- Priority: Low until driver MVP

**Shared package hooks:**
- What's not tested: `packages/shared/src/api/hooks/use-orders.ts`
- Risk: React Query integration bugs
- Priority: Medium

---

## Fragile Areas

**Migration ordering:**
- Files: `supabase/migrations/*`
- Why fragile: Lexicographic sort is the only ordering mechanism; inconsistent prefixes cause FK failures
- Safe modification: Always use `YYYYMMDD_NN_` numbered prefix; never bare `YYYYMMDD_create_*` after numbered siblings

**Organization context ↔ actions coupling:**
- Files: `apps/web/src/contexts/organization-context.tsx`, `apps/web/src/app/actions/organizations.ts`
- Why fragile: Server action signature changes break context silently
- Safe modification: Extract shared fetch/types first, then change action signatures

**Three auth implementations:**
- Files: `packages/shared/src/auth-context.tsx`, `apps/web/src/contexts/auth-context.tsx`, `apps/driver/lib/auth.tsx`
- Why fragile: Session handling diverges across apps
- Safe modification: Consolidate web onto shared first; driver last (PIN flow differs)

---

## Scaling Limits

**Server actions in `app/actions/`:**
- Current capacity: 2 files, ~10 actions
- Limit: Becomes hard to navigate past ~8–10 action files without subfolders
- Scaling path: `app/actions/orders.ts`, `app/actions/organizations.ts` → `app/actions/orders/index.ts` pattern

**Dashboard route folder:**
- Current capacity: page + client + helpers + tests fits well
- Limit: If dashboard grows past ~500 lines client-side, split components into `apps/web/src/components/dashboard/`
- Scaling path: Extract kanban column/card components when adding drag-and-drop library

---

*Concerns audit: 2026-06-20*
