# Codebase Structure

**Analysis Date:** 2026-06-20

## Directory Layout

```
order-automation/
├── .env.local                    # Root env vars (Supabase, Twilio, Gemini, etc.) — gitignored
├── .gitignore
├── .next/                        # Stale Next.js build output from pre-monorepo layout (should not exist at root)
├── .planning/                    # GSD planning artifacts (roadmap, phases, codebase maps)
│   ├── ROADMAP.md
│   ├── STATE.md
│   ├── PROJECT.md
│   ├── config.json
│   ├── codebase/                 # Codebase analysis docs (this file)
│   └── phases/                   # Per-phase PLAN, RESEARCH, SUMMARY, VERIFICATION
├── apps/
│   ├── web/                      # Owner dashboard — Next.js 16 App Router
│   └── driver/                   # Driver mobile app — Expo Router
├── packages/
│   ├── langgraph/                # AI call-intake workflow (LangGraph)
│   ├── shared/                   # Shared schemas, Supabase clients, API hooks
│   └── ui/                       # Shared Shadcn/Radix UI components
├── supabase/
│   ├── config.toml               # Local Supabase CLI config
│   ├── schema.sql                # Legacy baseline (profiles only — superseded by migrations)
│   └── migrations/               # Ordered SQL migrations
├── components.json               # Stale Shadcn config (points to non-existent root src/)
├── move.js                       # One-time folder-move script (org route migration)
├── next-env.d.ts                 # Stale TypeScript refs at root (gitignored; web app has its own)
├── package.json                  # npm workspaces root (turbo scripts)
├── package-lock.json
├── product-plan.md               # Full product specification (root-level)
├── README.md                     # Outdated single-app auth README
├── TODO.md                       # Architecture improvement backlog (root-level)
└── turbo.json                    # Turborepo pipeline config
```

## Directory Purposes

**`apps/web/`:**
- Purpose: Next.js owner dashboard, API routes (orders, drivers, Twilio webhooks), server actions
- Contains: `src/app/` (routes), `src/components/`, `src/contexts/`, `src/hooks/`, `src/lib/`, `src/providers/`, `public/`
- Key files: `apps/web/package.json`, `apps/web/vitest.config.ts`, `apps/web/tsconfig.json`

**`apps/driver/`:**
- Purpose: Expo/React Native driver app (PIN auth, job list, order detail)
- Contains: `app/` (Expo Router screens), `lib/` (auth, supabase), `assets/`
- Key files: `apps/driver/package.json`, `apps/driver/app.json`, `apps/driver/index.tsx`

**`packages/shared/`:**
- Purpose: Cross-app types, Zod schemas, Supabase SSR/browser clients, React Query hooks
- Contains: `src/schemas/`, `src/supabase/`, `src/api/`, `src/auth-context.tsx`
- Key files: `packages/shared/src/index.ts`, `packages/shared/package.json`

**`packages/langgraph/`:**
- Purpose: LangGraph call-intake pipeline (extract → validate → save → assign → confirm)
- Contains: `src/nodes/`, `src/__tests/`, `src/graph.ts`, `src/state.ts`, `src/model.ts`
- Key files: `packages/langgraph/src/index.ts`, `packages/langgraph/package.json`

**`packages/ui/`:**
- Purpose: Shared UI primitives (Button, Card, Dialog, etc.) consumed via `@repo/ui`
- Contains: `src/components/`, `src/lib/utils.ts`, `components.json`
- Key files: `packages/ui/src/index.ts`, `packages/ui/package.json`

**`supabase/`:**
- Purpose: Database schema, migrations, local CLI config
- Contains: `migrations/*.sql`, `schema.sql`, `config.toml`
- Key files: See migration list in Key File Locations below

**`.planning/`:**
- Purpose: GSD project management (roadmap, phase plans, verification)
- Generated: No (hand-maintained)
- Committed: Yes

## `apps/web/src/` Layout

```
apps/web/src/
├── proxy.ts                        # Next.js 16 session middleware (auth route protection)
├── app/
│   ├── layout.tsx                  # Root layout — fonts, AppProviders
│   ├── page.tsx                    # Landing page
│   ├── globals.css                 # Tailwind v4 tokens + global styles
│   ├── providers.tsx               # DEAD CODE — duplicate QueryClient wrapper (unused)
│   ├── error.tsx                   # Root error boundary
│   ├── loading.tsx                 # Root loading skeleton
│   ├── (auth)/                     # Auth route group (no shared layout file)
│   │   ├── signin/page.tsx
│   │   ├── signup/page.tsx
│   │   ├── forgot-password/page.tsx
│   │   ├── reset-password/page.tsx
│   │   ├── loading.tsx
│   │   ├── signout/route.ts
│   │   └── callback/route.ts
│   ├── (root)/                     # Protected app shell
│   │   ├── layout.tsx
│   │   └── org/[orgId]/            # Multi-tenant org-scoped routes
│   │       ├── layout.tsx          # Sidebar + OrganizationProvider
│   │       ├── dashboard/
│   │       │   ├── page.tsx
│   │       │   ├── dashboard-client.tsx
│   │       │   ├── dashboard-helpers.ts
│   │       │   └── __tests__/dashboard-helpers.test.ts
│   │       ├── orders/
│   │       │   ├── page.tsx
│   │       │   ├── loading.tsx
│   │       │   └── new/page.tsx
│   │       ├── drafts/page.tsx
│   │       ├── drivers/page.tsx
│   │       ├── customers/page.tsx
│   │       └── settings/page.tsx
│   ├── dashboard/route.ts          # Redirect → /org/[orgId]/dashboard
│   ├── onboarding/
│   │   ├── page.tsx
│   │   └── loading.tsx
│   ├── actions/                    # Next.js server actions
│   │   ├── drafts.ts
│   │   └── organizations.ts
│   └── api/
│       ├── health/route.ts
│       ├── orders/
│       │   ├── route.ts
│       │   └── [id]/route.ts
│       ├── drivers/route.ts
│       ├── process-calls/route.ts
│       └── twilio/
│           ├── whatsapp/route.ts
│           ├── voice/route.ts
│           ├── recording/route.ts
│           └── transcription/route.ts
├── components/
│   ├── layout/Sidebar.tsx          # PascalCase filename (inconsistent)
│   ├── drafts/
│   │   ├── draft-card.tsx
│   │   └── review-dialog.tsx
│   ├── orders/
│   │   ├── workflow-stepper.tsx
│   │   └── order-resolution-modal.tsx
│   ├── phone-input.tsx
│   ├── role-gate.tsx
│   └── theme-toggle.tsx
├── contexts/
│   ├── auth-context.tsx            # Duplicate of packages/shared/src/auth-context.tsx
│   └── organization-context.tsx
├── hooks/
│   └── use-media-query.ts
├── lib/
│   ├── constants.ts                # ROUTES, nav items
│   ├── content.json                # UI copy strings
│   ├── errors.ts
│   ├── twilio-validate.ts
│   └── utils.ts                    # cn() — duplicate of packages/ui/src/lib/utils.ts
└── providers/
    ├── app-providers.tsx           # Active provider tree (Query, Theme, Auth, Toaster)
    └── theme-provider.tsx
```

## `apps/driver/` Layout

```
apps/driver/
├── index.tsx                       # Expo root registration
├── app.json
├── app/
│   ├── _layout.tsx                 # Root layout + AuthProvider
│   ├── index.tsx                   # Loading splash redirect
│   ├── (auth)/
│   │   ├── _layout.tsx
│   │   └── sign-in.tsx
│   └── (protected)/
│       ├── _layout.tsx
│       ├── home.tsx
│       ├── profile.tsx
│       └── orders/
│           ├── _layout.tsx
│           ├── index.tsx
│           └── [id].tsx
└── lib/
    ├── auth.tsx                    # Driver-specific auth (not @repo/shared)
    └── supabase.ts
```

## `packages/langgraph/src/` Layout

```
packages/langgraph/src/
├── index.ts                        # Public API: executeCallIntake, types
├── graph.ts                        # StateGraph compile + MemorySaver checkpointer
├── model.ts                        # Gemini LLM config
├── state.ts                        # CallIntakeState TypedDict
├── supabase.ts                     # Service-role Supabase client for nodes
├── nodes/
│   ├── extract-order.ts
│   ├── validate-order.ts
│   ├── ask-clarification.ts
│   ├── route-edges.ts
│   ├── save-to-db.ts
│   ├── assign-driver.ts
│   └── send-confirmation.ts
└── __tests/
    ├── graph.test.ts
    └── pipeline.test.ts
```

## `packages/shared/src/` Layout

```
packages/shared/src/
├── index.ts                        # Barrel: auth, supabase, schemas, api hooks
├── auth-context.tsx                # AuthProvider + useAuth (exported but web uses local copy)
├── schemas/
│   ├── index.ts
│   ├── auth.ts
│   └── order.ts
├── supabase/
│   ├── index.ts
│   ├── client.ts
│   ├── server.ts
│   └── middleware.ts               # updateSession — used by apps/web/src/proxy.ts
└── api/
    ├── api-client.ts
    ├── api-types.ts
    ├── query-client.ts
    ├── query-keys.ts
    └── hooks/
        └── use-orders.ts
```

## `packages/ui/src/` Layout

```
packages/ui/src/
├── index.ts                        # Re-exports all components + cn
├── lib/
│   └── utils.ts                    # cn() helper
└── components/
    ├── button.tsx
    ├── card.tsx
    ├── dialog.tsx
    ├── drawer.tsx
    ├── dropdown-menu.tsx
    ├── input.tsx
    ├── label.tsx
    ├── progress.tsx
    ├── select.tsx
    ├── separator.tsx
    ├── sheet.tsx
    ├── skeleton.tsx
    ├── sonner.tsx
    └── switch.tsx
```

## Key File Locations

**Entry Points:**
- `apps/web/src/app/layout.tsx`: Web app root layout
- `apps/web/src/proxy.ts`: Auth session middleware
- `apps/driver/index.tsx`: Expo app registration
- `packages/langgraph/src/index.ts`: AI pipeline public API

**Configuration:**
- `package.json`: Monorepo workspaces + turbo scripts
- `turbo.json`: Build/lint/type-check pipeline
- `apps/web/tsconfig.json`: `@/*` → `./src/*`
- `apps/web/vitest.config.ts`: Unit test config (web only)
- `packages/langgraph/package.json`: LangGraph vitest scripts
- `supabase/config.toml`: Local Supabase stack
- `components.json` (root): Stale — references non-existent `src/app/globals.css`
- `packages/ui/components.json`: Shadcn config for UI package

**Core Logic:**
- `apps/web/src/app/api/twilio/whatsapp/route.ts`: WhatsApp webhook
- `apps/web/src/app/(root)/org/[orgId]/dashboard/dashboard-client.tsx`: Real-time kanban dashboard
- `packages/langgraph/src/graph.ts`: AI workflow graph
- `packages/shared/src/schemas/order.ts`: Order Zod schemas

**Testing:**
- `apps/web/src/app/(root)/org/[orgId]/dashboard/__tests__/dashboard-helpers.test.ts`
- `packages/langgraph/src/__tests/graph.test.ts`
- `packages/langgraph/src/__tests/pipeline.test.ts`

**Database Migrations (lexicographic apply order):**
- `supabase/migrations/20260119_create_orders_table.sql`
- `supabase/migrations/20260620_01_create_businesses_customers_drivers.sql`
- `supabase/migrations/20260620_02_create_call_transcripts_order_drafts.sql`
- `supabase/migrations/20260620_03_create_assignments_order_items.sql`
- `supabase/migrations/20260620_04_update_orders_table.sql`
- `supabase/migrations/20260620_05_enable_realtime_orders_drivers.sql`
- `supabase/migrations/20260620_create_organizations.sql` ← runs last (naming bug)

## Naming Conventions

**Files:**
- Route files: `page.tsx`, `layout.tsx`, `route.ts`, `loading.tsx` (Next.js App Router)
- Components: mostly `kebab-case.tsx` — exception: `Sidebar.tsx` (PascalCase)
- Helpers/tests colocated with features: `dashboard-helpers.ts`, `__tests__/`
- Migrations: `YYYYMMDD_description.sql` or `YYYYMMDD_NN_description.sql` (inconsistent)

**Directories:**
- Next.js route groups: `(auth)`, `(root)`, `(protected)` — parentheses, no URL segment
- Dynamic segments: `[orgId]`, `[id]`
- Workspace packages: `@repo/web`, `@repo/shared`, `@repo/ui`, `@repo/langgraph`
- Driver app package name: `driver` (no `@repo/` prefix — inconsistent)

## Where to Add New Code

**New org-scoped page:**
- Route: `apps/web/src/app/(root)/org/[orgId]/<feature>/page.tsx`
- Loading state: `apps/web/src/app/(root)/org/[orgId]/<feature>/loading.tsx` (optional)
- Colocated client component: `apps/web/src/app/(root)/org/[orgId]/<feature>/<feature>-client.tsx`
- Colocated helpers: `apps/web/src/app/(root)/org/[orgId]/<feature>/<feature>-helpers.ts`
- Tests: `apps/web/src/app/(root)/org/[orgId]/<feature>/__tests__/`

**New shared UI component:**
- Implementation: `packages/ui/src/components/<name>.tsx`
- Export: add to `packages/ui/src/index.ts`

**New Zod schema or API type:**
- Schema: `packages/shared/src/schemas/<domain>.ts` → re-export from `packages/shared/src/schemas/index.ts`
- API type: `packages/shared/src/api/api-types.ts`
- React Query hook: `packages/shared/src/api/hooks/use-<resource>.ts` → re-export from `packages/shared/src/index.ts`

**New API route (web):**
- `apps/web/src/app/api/<resource>/route.ts`
- Use `createClient` from `@repo/shared/supabase/server`

**New LangGraph node:**
- Node: `packages/langgraph/src/nodes/<node-name>.ts`
- Wire in: `packages/langgraph/src/graph.ts`
- Test: `packages/langgraph/src/__tests/`

**New database table:**
- Migration: `supabase/migrations/YYYYMMDD_NN_<description>.sql` (use numbered prefix for ordering)
- Do not edit `supabase/schema.sql` — it is a legacy baseline only

**New driver screen:**
- Screen: `apps/driver/app/(protected)/<screen>.tsx` or nested under `orders/`
- Auth utilities: `apps/driver/lib/`

**Server actions:**
- `apps/web/src/app/actions/<domain>.ts`

**Reusable web-only component (not shared UI):**
- `apps/web/src/components/<domain>/<name>.tsx`

## Special Directories

**`.next/`, `node_modules/`, `.turbo/`:**
- Purpose: Build caches and dependencies
- Generated: Yes
- Committed: No (gitignored)

**`.planning/`:**
- Purpose: GSD orchestration docs — roadmap, phase plans, codebase maps
- Generated: Partially by GSD agents
- Committed: Yes

**`supabase/schema.sql`:**
- Purpose: Original profiles-only bootstrap script
- Generated: No
- Committed: Yes — but superseded by `supabase/migrations/`; do not treat as source of truth

---

*Structure analysis: 2026-06-20*
