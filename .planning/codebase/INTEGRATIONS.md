# INTEGRATIONS.md — External Services & APIs

## Supabase (Primary Backend)

| Service | Usage | Status |
|---------|-------|--------|
| Supabase Auth | User authentication (email/password, magic link) | ✅ Working |
| Supabase Postgres | Primary database (all tables) | ✅ Working |
| Supabase Realtime | Planned for live dashboard updates | 🔧 TODO in TODO.md |
| Supabase Storage | Planned for order receipts | 🔧 TODO |
| Supabase Edge Functions | Planned to host Twilio webhook | 🔧 TODO in TODO.md |
| Supabase Vault | Planned for API key storage | 🔧 TODO |

**Client setup:**
- `packages/shared/src/supabase/client.ts` — browser client
- `packages/shared/src/supabase/server.ts` — server-side (SSR) client
- `packages/shared/src/supabase/middleware.ts` — auth middleware

## Twilio

| Service | Usage | Status |
|---------|-------|--------|
| Twilio WhatsApp Sandbox | Incoming customer messages → webhook | ✅ Integrated |
| Twilio Voice | Call recording + transcription | ✅ Route exists (`/api/twilio/voice`, `/api/twilio/recording`, `/api/twilio/transcription`) |

**Webhook endpoint:** `POST /api/twilio/whatsapp` (`apps/web/src/app/api/twilio/whatsapp/route.ts`)

**WhatsApp flow:**
1. Customer sends message → Twilio → Next.js webhook
2. Check `call_transcripts` for existing conversation (`awaiting_response = true`)
3. Run LangGraph extraction + validation
4. If errors: ask follow-up, set `awaiting_response = true`
5. If valid: insert `order_drafts`, respond with confirmation

**Driver notification (WhatsApp):** Not yet implemented — planned in product-plan.md.

## LangGraph / Gemini

| Service | Usage | Status |
|---------|-------|--------|
| Google Gemini (via @langchain/google-genai) | Order extraction + validation | ✅ Working |
| LangGraph StateGraph | Orchestration (extract → validate) | ✅ Working (simplified vs product plan) |

**Note:** Product plan specifies `claude-sonnet-4-20250514` via Anthropic. Current code uses Google Gemini. This is an **architecture deviation** that needs to be resolved.

**LangGraph graph topology (current):**
```
START → extractOrder → validateOrder → END
```

**LangGraph graph topology (per product plan):**
```
START → extract_order → [save_to_db | ask_clarification]
                         → assign_driver → send_confirmation → END
```

Current implementation is missing: save_to_db node, assign_driver node, send_confirmation node, and the stateful multi-turn loop.

## Database Tables (Supabase Postgres)

| Table | Status | Notes |
|-------|--------|-------|
| `profiles` | ✅ Exists | Supabase auth user profiles |
| `orders` | ✅ Exists | Full order schema with JSONB items |
| `order_drafts` | ✅ Referenced in code | AI-extracted pending orders |
| `call_transcripts` | ✅ Referenced in code | WhatsApp message history |
| `organization_members` | ✅ Referenced in dashboard route | Multi-tenant org membership |
| `businesses` | ❌ Missing | Per product-plan.md schema |
| `customers` | ❌ Missing | Per product-plan.md schema |
| `drivers` | ❌ Missing | Drivers not in migration yet |
| `assignments` | ❌ Missing | Assignment audit log |
| `checkpoints` | ❌ Missing | LangGraph Phase 2 persistence |

## Authentication

| Provider | Usage |
|----------|-------|
| Supabase Auth | Email/password + magic link for business owners |
| Driver PIN (planned) | 4-digit PIN for driver login (not implemented) |

Auth middleware: `packages/shared/src/supabase/middleware.ts`
Protected routes enforced via Next.js middleware at `apps/web` level.

## Planned (Not Yet Integrated)

| Service | Purpose |
|---------|---------|
| ngrok | Local webhook tunnel for Twilio dev |
| Railway/Render | Production hosting |
| GitHub Actions | CI/CD |
| UptimeRobot | Health monitoring |
