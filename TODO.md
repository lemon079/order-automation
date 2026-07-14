# TODO

## ✅ Completed Work

1. **Phase 1: Foundation**
   - Webhook foundation setup.
   - Database schema created via Supabase migrations.
   - Initial monorepo and Next.js project structure setup.

2. **Phase 2: LangGraph Agent & Inventory**
   - Integrated LangGraph with Gemini 2.5 Flash for natural language processing.
   - Structured AgentState, Nodes, and conditional routing logic.
   - PostgresSaver implementation for persistence.
   - Supabase inventory checking tools.
   - TypeScript setup without any `@ts-expect-error` hacks.

3. **Phase 3: Live Business Dashboard**
   - Created real-time dashboard UI (Kanban board layout).
   - Configured Supabase Realtime WebSocket subscriptions for instant updates.
   - Included 30-second rate-limited manual refresh button.
   - Integrated driver assignment dropdown directly into Order Cards.
   - Built a complete Product Catalog CRUD page (`/dashboard/catalog`).

## ⏳ Remaining Work

1. **Phase 4: Driver App & Auto-Assignment**
   - Build a mobile-optimized Capacitor wrapper for a Next.js driver route.
   - Create a minimal one-screen design for drivers.
   - Show delivery details (what, where, customer contact).
   - Implement offline-first caching for "Mark Delivered" actions (syncs when signal returns).
   - Create auto-assignment logic based on "fewest active orders".

2. **Phase 5: Notifications & Polishing**
   - Implement WhatsApp/SMS notifications for customers (order out for delivery, etc.).
   - Send payment wallet links or COD instructions via AI.
   - Final deployment polish and end-to-end testing.

3. **Phase 13: Voice Call Intake**
   - Evaluate Twilio Voice + Whisper for voice-to-text intake.
   - Pass transcripts to the LangGraph AI agent.
