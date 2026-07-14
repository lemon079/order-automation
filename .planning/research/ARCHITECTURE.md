# Architecture Research

## Component Boundaries
1. **Twilio Webhook Endpoint**: stateless, receives payloads, pushes to LangGraph thread.
2. **LangGraph State Engine**: manages context, calls external tools (catalog checker, payment generator).
3. **Database & Real-time (Supabase)**: Saves orders and triggers Postgres changes for dashboard listeners.
4. **Capacitor App**: Subscribes to Supabase real-time or polls, handles offline actions via local queues.

## Data Flow
WhatsApp -> Next.js API -> LangGraph/Gemini -> (Tool calls to Supabase) -> LangGraph Output -> Twilio API -> WhatsApp.
Simultaneously: Supabase Insert -> WebSocket trigger -> Web Dashboard & Capacitor App.
