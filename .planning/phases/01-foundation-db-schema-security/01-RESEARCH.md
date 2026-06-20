# 01-RESEARCH.md — Phase 1: Foundation — DB Schema & Security

## Summary

Phase 1 requires creating all missing database tables and securing the Twilio webhook. Research reveals the current state of the schema, exact table structures needed, and how the new tables integrate with existing code.

## Current Schema State (Audit)

### Tables That EXIST in Migrations
| Table | File | Status |
|-------|------|--------|
| `profiles` | `supabase/schema.sql` | ✅ Exists |
| `orders` | `20260119_create_orders_table.sql` | ✅ Exists (needs updates) |

### Tables Referenced in Code But NO MIGRATION EXISTS
| Table | Referenced In | Missing Action |
|-------|--------------|----------------|
| `call_transcripts` | `whatsapp/route.ts`, `transcription/route.ts`, `process-calls/route.ts` | Need migration |
| `order_drafts` | `whatsapp/route.ts`, `process-calls/route.ts`, `actions/drafts.ts` | Need migration |
| `order_items` | `actions/drafts.ts` | Need migration |
| `organization_members` | `dashboard/route.ts`, `actions/organizations.ts` | Need migration |
| `organizations` | `actions/organizations.ts` | Need migration |

### Tables Needed Per Product Plan But Completely Missing
| Table | Purpose |
|-------|---------|
| `businesses` | Link organization to Twilio number + business type |
| `customers` | Track customer per business |
| `drivers` | Driver pool per business with active_order_count |
| `assignments` | Assignment audit log |

## Existing `orders` Table Issues

The existing `orders` migration has these problems that need fixing:
1. **No `business_id` / `organization_id` FK** — orders are not scoped to any business
2. **`assigned_driver_id` references `auth.users`** — should reference `drivers` table
3. **Pickup/dropoff address model** — uses pickup/dropoff for delivery logistics but product plan uses just `delivery_address` (single destination). Current model is actually better for the general delivery use case, keep it.
4. **`order_items` not in migration** — the items are stored as JSONB in `orders.items` currently, but `actions/drafts.ts` tries to insert into a separate `order_items` table. Need to decide: JSONB or separate table.

**Decision:** Use separate `order_items` table (matches product plan, more queryable, `drafts.ts` already expects it).

## `order_drafts` Table Structure Needed

From `whatsapp/route.ts` insert:
```typescript
{
  call_transcript_id: string,
  customer_name: string | null,
  customer_phone: string,
  pickup_address: string | null,
  dropoff_address: string | null,
  items: JSONB,                    // Array of {name, quantity, notes}
  special_instructions: string | null,
  confidence_score: number,
  status: 'pending' | 'pending_review' | 'approved' | 'rejected',
  is_valid: boolean,
  validation_issues: JSONB,
  priority: 'urgent' | 'normal' | 'low',
  validation_summary: string | null,
}
```

## `call_transcripts` Table Structure Needed

From `whatsapp/route.ts`:
```typescript
{
  id: uuid,
  call_sid: string,               // Twilio MessageSid or CallSid
  recording_sid: string | null,
  audio_url: string | null,
  transcript: text,               // The full conversation text
  customer_phone: string,
  processed: boolean,
  awaiting_response: boolean,     // True when waiting for follow-up
  created_at: timestamptz,
}
```

## `organizations` + `organization_members` Table Structure Needed

From `actions/organizations.ts`:
```typescript
// organizations
{ id: uuid, name: text, slug: text UNIQUE, logo_url: text | null, created_at: timestamptz }

// organization_members  
{ organization_id: uuid FK organizations, user_id: uuid FK auth.users, role: 'owner' | 'admin' | 'member', created_at: timestamptz }
```

## `businesses` Table Design

Links organization to Twilio credentials. Per product plan:
```sql
CREATE TABLE businesses (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  twilio_number   TEXT NOT NULL UNIQUE,  -- e.g., "+14155238886"
  twilio_sid      TEXT,
  twilio_token    TEXT,                  -- Encrypted in Vault ideally
  business_type   TEXT NOT NULL DEFAULT 'general', -- general|pharmacy|food|grocery
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

## `customers` Table Design

```sql
CREATE TABLE customers (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id    UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  phone_number   TEXT NOT NULL,
  name           TEXT,
  order_count    INTEGER NOT NULL DEFAULT 0,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, phone_number)
);
```

## `drivers` Table Design

```sql
CREATE TABLE drivers (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id         UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name                TEXT NOT NULL,
  phone_number        TEXT NOT NULL,
  whatsapp_number     TEXT NOT NULL,
  pin_hash            TEXT,           -- 4-digit PIN for mobile app login
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  active_order_count  INTEGER NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

## `assignments` Table Design

```sql
CREATE TABLE assignments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id     UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  driver_id    UUID NOT NULL REFERENCES drivers(id),
  assigned_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  picked_up_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ
);
```

## `orders` Table Changes Needed

1. Add `business_id UUID REFERENCES businesses(id)` column
2. Add `customer_id UUID REFERENCES customers(id)` column  
3. Change `assigned_driver_id` from `auth.users` ref → `drivers` ref
4. Add `order_number SERIAL` (already there ✅)
5. The items JSON column can stay for backward compat; `order_items` table is added for structured access

## `order_items` Table Design

```sql
CREATE TABLE order_items (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  item_name   TEXT NOT NULL,        -- Note: drafts.ts uses "name" field
  quantity    INTEGER NOT NULL CHECK (quantity > 0),
  unit_notes  TEXT,
  weight      NUMERIC,              -- From orderItemSchema
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

**Note:** `drafts.ts` inserts `{ order_id, name, quantity, weight }` — column name is `item_name` in product plan, `name` in schema. Need to align. Use `item_name` and update `drafts.ts`.

## Twilio Signature Validation

The `twilio` npm package provides `RequestValidator`:

```typescript
import twilio from 'twilio';

const validator = new twilio.validateRequest.RequestValidator(process.env.TWILIO_AUTH_TOKEN!);
const isValid = validator.validate(
  webhookUrl,        // Full URL of this webhook
  Object.fromEntries(formData), // The POST body
  request.headers.get('X-Twilio-Signature') || ''
);

if (!isValid) {
  return new NextResponse('Forbidden', { status: 403 });
}
```

**Note:** In local development, signature validation will always fail because:
- ngrok URL changes each time
- `WEBHOOK_URL` env var must be set to the exact URL Twilio is sending to
- Need a `SKIP_TWILIO_VALIDATION` env var for local dev

## `/health` Endpoint Design

```typescript
// GET /api/health
export async function GET() {
  const supabase = createServerClient(); // service role for health check
  const { error } = await supabase.from('orders').select('id').limit(1);
  
  return NextResponse.json({
    status: error ? 'error' : 'ok',
    db: error ? error.message : 'connected',
    timestamp: new Date().toISOString(),
  });
}
```

## RLS Strategy

All new tables should use organization/business scoped RLS:
- `organizations`: users can only see orgs they are members of
- `businesses`: authenticated users can see businesses for their orgs
- `customers`, `drivers`, `orders`, `order_drafts`: authenticated users can see records for their business
- `call_transcripts`: authenticated users can see transcripts for their business

Use service role in webhooks (unauthenticated webhook can't use RLS).

## Migration Naming Convention

Follow existing pattern: `{timestamp}_{description}.sql`
- `20260620_create_organizations_table.sql`
- `20260620_create_businesses_drivers_customers.sql`
- `20260620_update_orders_add_business_id.sql`
- `20260620_create_assignments_order_items.sql`

## Validation Architecture

| Check | Method | When |
|-------|--------|------|
| Tables exist | Supabase dashboard / migration idempotency | Post-deploy |
| RLS policies | Test with different user tokens | QA |
| Twilio signature | Unit test with known HMAC | CI |
| driver.active_order_count trigger | Insert/update test | Integration |
| /health returns 200 | Curl in CI | Post-deploy |
