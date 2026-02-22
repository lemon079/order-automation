# TODO — Future Improvements

## 🏗️ Architecture: Offload AI to Supabase Edge Functions

Move the Twilio webhook + AI agent API out of Next.js and into Supabase Edge Functions so the frontend only serves the UI.

**Current flow:**
```
WhatsApp → Twilio → Next.js API Route → LangGraph Agent → Gemini → DB
```

**Target flow:**
```
WhatsApp → Twilio → Supabase Edge Function → LangGraph Agent → Gemini → DB
                                                                         ↓
                                    Next.js Dashboard ← Supabase Realtime
```

### Why?
- Next.js won't be blocked by long-running AI calls (3-10s each)
- Edge Functions auto-scale independently
- Dashboard stays fast even when AI is processing many orders

### Steps
- [ ] Create a Supabase Edge Function for the Twilio webhook
- [ ] Move the LangGraph agent invocation into the Edge Function
- [ ] Remove the Next.js `/api/twilio` route (or keep as fallback)
- [ ] Update Twilio webhook URL to point to the Edge Function

---

## ⚡ Supabase Realtime — Live Dashboard

Subscribe to database changes so the dashboard updates instantly without page refresh.

### Steps
- [ ] Enable Realtime on `orders`, `drafts`, and `drivers` tables
- [ ] Add Realtime subscriptions to the Orders page
- [ ] Add Realtime subscriptions to the Drafts page
- [ ] Show live status changes on the Dashboard (e.g., order created → processing → delivered)

---

## 🧠 pgvector — Smarter AI Product Matching

Use vector embeddings for semantic product search so the AI agent can match fuzzy WhatsApp messages to actual products.

### Steps
- [ ] Enable the `vector` extension in Supabase
- [ ] Add an `embedding` column to the `products` table
- [ ] Generate embeddings for all products using Gemini/OpenAI
- [ ] Use cosine similarity search in the AI agent for product matching

---

## 🔧 Other TODOs

- [ ] Implement actual team invite sending (Step 3 of onboarding)
- [ ] Add `pg_cron` for scheduled tasks (stale draft cleanup, daily summaries)
- [ ] Store API keys in Supabase Vault instead of `.env`
- [ ] Add Supabase Storage for order receipts/invoices
