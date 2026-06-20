# STACK.md — Technology Stack

## Runtime & Language

| Layer | Choice | Version |
|-------|--------|---------|
| Language | TypeScript | ^5.x |
| Node.js | Node.js | >=18.0.0 |
| Package Manager | npm | 10.2.4 |
| Monorepo Tool | Turborepo | ^2.7.6 |

## Apps

### `apps/web` — Owner Dashboard (Next.js)
| Layer | Choice |
|-------|--------|
| Framework | Next.js 15 (App Router) |
| Styling | Tailwind CSS v4 |
| UI Components | Shadcn UI (via `@repo/ui`) |
| Icons | Lucide React |
| State | React Query (TanStack Query) — in `@repo/shared/api/hooks` |
| Auth | Supabase Auth (email/password + magic link) |
| HTTP Client | Axios — via `@repo/shared/api/api-client.ts` |
| Forms | react-hook-form (inferred from Shadcn usage) |
| Validation | Zod — `@repo/shared/schemas` |

### `apps/driver` — Driver Mobile App (Expo)
| Layer | Choice |
|-------|--------|
| Framework | Expo / React Native |
| Router | Expo Router (file-based, `app/` directory) |
| Styling | React Native StyleSheet |
| Auth | Supabase Auth (driver PIN) |

## Packages

### `packages/langgraph` — AI Agent Package
| Layer | Choice |
|-------|--------|
| Agent Framework | @langchain/langgraph |
| LLM | Google Gemini via @langchain/google-genai (note: product-plan.md says Claude/Anthropic but code uses Gemini) |
| State Management | LangGraph StateGraph with Annotation |

> **IMPORTANT discrepancy**: product-plan.md specifies Claude (Anthropic) but `packages/langgraph/src/model.ts` uses Gemini (`@langchain/google-genai`). Current graph is `extract → validate` only (not the full 5-node graph from product-plan.md).

### `packages/shared` — Shared Utilities
| Layer | Choice |
|-------|--------|
| DB Client | Supabase JS Client (`@supabase/supabase-js`, `@supabase/ssr`) |
| Validation | Zod |
| API | Custom axios-based client in `src/api/api-client.ts` |
| Auth Context | React Context in `src/auth-context.tsx` |

### `packages/ui` — Shared UI Components
- Shadcn UI component library (shared across apps)
- Tailwind CSS based

## Key Dependencies

```json
// apps/web key deps (from package.json)
"next": "15.x",
"@supabase/supabase-js": "latest",
"@supabase/ssr": "latest",
"tailwindcss": "v4",
"lucide-react": "latest",
"zod": "latest",
"@langchain/langgraph": "latest"

// packages/langgraph key deps
"@langchain/langgraph": "latest",
"@langchain/google-genai": "latest"
```

## Build & Dev

| Script | Command |
|--------|---------|
| Dev (all apps) | `turbo dev` from root |
| Build | `turbo build` |
| Lint | `turbo lint` |
| Type check | `turbo type-check` |

## Configuration Files

| File | Purpose |
|------|---------|
| `turbo.json` | Turborepo pipeline config |
| `apps/web/next.config.ts` | Next.js config |
| `apps/driver/app.json` | Expo config |
| `apps/web/postcss.config.mjs` | PostCSS (Tailwind) |
| `apps/web/eslint.config.mjs` | ESLint |
| `.env.local` | Root env (Supabase URL/keys, etc.) |
| `apps/web/.env.example` | Web app env template |

## Environment Variables (from `.env.local`)

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
TWILIO_ACCOUNT_SID=
TWILIO_AUTH_TOKEN=
TWILIO_WHATSAPP_NUMBER=
GOOGLE_API_KEY= (for LangGraph Gemini)
```
