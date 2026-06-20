# STRUCTURE.md — Directory Layout

## Root

```
order-automation/
├── .env.local                    ← Root env vars (Supabase, Twilio, etc.)
├── .gitignore
├── package.json                  ← npm workspaces root
├── turbo.json                    ← Turborepo pipeline config
├── components.json               ← Shadcn UI config
├── next-env.d.ts
├── move.js                       ← Utility script
├── product-plan.md               ← Full product specification
├── README.md                     ← Simple auth setup docs (outdated)
├── TODO.md                       ← Technical debt + future items
├── supabase/
│   ├── schema.sql                ← Base schema (profiles table only)
│   └── migrations/
│       └── 20260119_create_orders_table.sql   ← Orders table migration
├── apps/
│   ├── web/                      ← Owner dashboard (Next.js 15)
│   └── driver/                   ← Driver mobile app (Expo)
└── packages/
    ├── langgraph/                 ← AI agent package
    ├── shared/                    ← Shared utilities
    └── ui/                        ← Shared UI components
```

## `apps/web/src/`

```
apps/web/src/
├── app/
│   ├── layout.tsx                  ← Root layout (fonts, providers)
│   ├── page.tsx                    ← Landing page (portal links)
│   ├── globals.css                 ← Global styles + Tailwind tokens
│   ├── providers.tsx               ← React Query + auth providers
│   ├── error.tsx                   ← Root error boundary
│   ├── loading.tsx                 ← Root loading
│   ├── favicon.ico
│   ├── (auth)/                     ← Auth route group (no shared layout)
│   │   ├── signin/page.tsx
│   │   ├── signup/page.tsx
│   │   ├── forgot-password/page.tsx
│   │   ├── reset-password/page.tsx
│   │   ├── signout/
│   │   └── callback/               ← Supabase auth callback handler
│   ├── (root)/                     ← Protected app routes
│   │   ├── layout.tsx              ← Root layout wrapper
│   │   └── org/[orgId]/            ← Org-scoped pages
│   │       ├── layout.tsx          ← Org nav/sidebar
│   │       ├── dashboard/page.tsx  ← Main dashboard (metrics)
│   │       ├── orders/             ← Order management
│   │       │   ├── page.tsx        ← Orders list (kanban/table)
│   │       │   └── new/page.tsx    ← Create order form
│   │       ├── drafts/page.tsx     ← AI-extracted draft orders
│   │       ├── drivers/page.tsx    ← Driver management
│   │       ├── customers/page.tsx  ← Customer list
│   │       └── settings/           ← Org settings
│   ├── dashboard/route.ts          ← Redirect → /org/[orgId]/dashboard
│   ├── onboarding/page.tsx         ← New business onboarding wizard
│   └── api/
│       ├── orders/                 ← REST: orders CRUD
│       ├── process-calls/          ← REST: process call transcripts
│       └── twilio/
│           ├── whatsapp/route.ts   ← Twilio WhatsApp webhook ✅
│           ├── voice/              ← Twilio Voice webhook
│           ├── recording/          ← Recording callback
│           └── transcription/      ← Transcription callback
│   └── actions/
│       ├── drafts.ts               ← Server actions: getPendingDrafts, approveDraft, rejectDraft
│       └── organizations.ts        ← Server actions: org management
├── components/
│   ├── theme-toggle.tsx
│   └── drafts/
│       └── draft-card.tsx          ← Draft order review card
├── contexts/
├── hooks/
├── lib/
│   ├── constants.ts                ← PORTAL_ITEMS, FEATURE_ITEMS, ROUTES
│   ├── content.json                ← All UI text strings
│   ├── errors.ts                   ← Error types
│   └── utils.ts                    ← cn() utility
└── providers/
```

## `apps/driver/`

```
apps/driver/
├── app/
│   ├── _layout.tsx                 ← Root Expo layout
│   ├── index.tsx                   ← Entry redirect
│   ├── (auth)/                     ← Auth screens (PIN login)
│   └── (protected)/                ← Protected driver screens
│       ├── index.tsx               ← Active jobs list
│       └── ...                     ← Order detail, mark delivered
├── lib/
│   └── supabase.ts                 ← Driver Supabase client
├── assets/
└── index.tsx                       ← App entry point
```

## `packages/langgraph/src/`

```
packages/langgraph/src/
├── index.ts                        ← Exports: executeCallIntake, types
├── graph.ts                        ← StateGraph definition + compile
├── model.ts                        ← LLM model configuration (Gemini)
├── state.ts                        ← OrderState TypedDict (Annotation.Root)
└── nodes/
    ├── extract-order.ts            ← extractOrderNode (Gemini extraction)
    └── validate-order.ts           ← validateOrderNode (Gemini validation)
```

## `packages/shared/src/`

```
packages/shared/src/
├── index.ts                        ← Main exports
├── auth-context.tsx                ← AuthContext (useAuth hook)
├── api/
│   ├── api-client.ts               ← Axios-based API client class
│   ├── api-types.ts                ← API response types
│   ├── query-client.ts             ← TanStack Query client factory
│   ├── query-keys.ts               ← Query key factories
│   └── hooks/                      ← React Query hooks (useOrders, etc.)
├── schemas/
│   ├── index.ts
│   ├── auth.ts                     ← Auth schemas (signup, signin)
│   └── order.ts                    ← Order/OrderItem/OrderDraft Zod schemas
└── supabase/
    ├── client.ts                   ← Browser Supabase client
    ├── server.ts                   ← Server-side Supabase client (SSR)
    ├── middleware.ts               ← Auth middleware (route protection)
    └── index.ts
```

## Key File Paths Reference

| What | Path |
|------|------|
| WhatsApp webhook | `apps/web/src/app/api/twilio/whatsapp/route.ts` |
| LangGraph graph | `packages/langgraph/src/graph.ts` |
| Order state | `packages/langgraph/src/state.ts` |
| Order schemas | `packages/shared/src/schemas/order.ts` |
| Dashboard page | `apps/web/src/app/(root)/org/[orgId]/dashboard/page.tsx` |
| Drafts page | `apps/web/src/app/(root)/org/[orgId]/drafts/page.tsx` |
| Onboarding wizard | `apps/web/src/app/onboarding/page.tsx` |
| Supabase middleware | `packages/shared/src/supabase/middleware.ts` |
| DB migrations | `supabase/migrations/` |
