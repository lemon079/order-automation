# CONVENTIONS.md — Code Style & Patterns

## Language & TypeScript

- Strict TypeScript throughout (`"strict": true` in tsconfig)
- TypedDict-style interfaces for state objects (LangGraph Annotation)
- Zod for runtime validation at API boundaries
- `z.infer<typeof schema>` pattern for type derivation

## Naming Conventions

| Thing | Convention | Example |
|-------|-----------|---------|
| Files | `kebab-case.ts` | `extract-order.ts`, `draft-card.tsx` |
| Components | `PascalCase` | `DraftCard`, `OrderCard` |
| Functions | `camelCase` | `executeCallIntake`, `buildFollowUpMessage` |
| Constants | `UPPER_SNAKE_CASE` | `PORTAL_ITEMS`, `ROUTES` |
| Types/Interfaces | `PascalCase` | `OrderState`, `ValidationIssue` |
| DB columns | `snake_case` | `customer_name`, `order_number` |
| Next.js routes | `kebab-case` dirs + `page.tsx` | `(root)/org/[orgId]/drafts/page.tsx` |

## React / Next.js Patterns

### Server vs Client Components
- Default to Server Components (RSC) for data fetching
- `"use client"` only when needed (interactivity, hooks, browser APIs)
- Server Actions in `app/actions/` for mutations

### Data Fetching Pattern
```typescript
// Server Component
export default async function DraftsPage() {
  const drafts = await getPendingDrafts(); // Server Action
  return <DraftCard draft={draft} />;
}

// Server Action
export async function getPendingDrafts() {
  const supabase = await createServerClient();
  const { data } = await supabase.from("order_drafts").select("*");
  return data;
}
```

### Route Groups
- `(auth)/` — auth pages, no shared layout
- `(root)/` — protected app, shared layout with org nav
- `(protected)/` — Expo protected screens

### Error Handling
- `error.tsx` boundaries at app root
- `loading.tsx` for loading states
- `try/catch` in API routes, return TwiML on error
- `console.error()` for server-side logging (no structured logging yet)

## API Routes Pattern (Next.js Route Handlers)

```typescript
// Standard pattern from whatsapp/route.ts
export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const supabase = await createServerClient();
    // ...logic...
    return createTwiMLResponse(message); // or NextResponse.json()
  } catch (error) {
    console.error("[Webhook] Error:", error);
    return createTwiMLResponse("Error message");
  }
}
```

## LangGraph Pattern

```typescript
// State definition
export const CallIntakeState = Annotation.Root({
  transcriptId: Annotation<string>(),
  transcript: Annotation<string>(),
  currentStep: Annotation<string>({ reducer: (_, u) => u, default: () => "idle" }),
  extraction: Annotation<OrderExtraction | null>({ reducer: (_, u) => u, default: () => null }),
});

// Node function
async function extractOrderNode(state: CallIntakeStateType): Promise<Partial<CallIntakeStateType>> {
  return { currentStep: "extracted", extraction: {...} };
}

// Graph assembly
const workflow = new StateGraph(CallIntakeState)
  .addNode("extractOrder", extractOrderNode)
  .addEdge(START, "extractOrder")
  .addEdge("extractOrder", END);
```

## Supabase Client Pattern

```typescript
// Server: always await createServerClient()
import { createClient as createServerClient } from "@repo/shared/supabase/server";
const supabase = await createServerClient();

// Client (browser): createClient() (no await)
import { createClient } from "@repo/shared/supabase/client";
const supabase = createClient();
```

## Content / i18n Pattern

All UI text in `apps/web/src/lib/content.json` — accessed as:
```typescript
import content from "@/lib/content.json";
const c = content.drafts; // section
```

## Import Aliases

| Alias | Resolves To |
|-------|------------|
| `@/` | `apps/web/src/` |
| `@repo/ui` | `packages/ui/src/` |
| `@repo/shared` | `packages/shared/src/` |
| `@repo/langgraph` | `packages/langgraph/src/` |
