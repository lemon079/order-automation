# Project Overview & Handover

## 🎯 The Goal

The primary goal of this project is to build a **frictionless, zero-habit-change WhatsApp ordering system** for small businesses (e.g., cloud kitchens, pharmacies, grocery stores).

By integrating Twilio, Supabase, and a LangGraph AI agent powered by Gemini 2.5 Flash, customers can simply text their orders naturally. The AI extracts items, checks inventory, and syncs the finalized order directly to a live dashboard for the business owner. From there, it handles driver assignment so the business owner does not have to coordinate manually.

The golden rule for this project is **simplicity**:

- For the customer: No app downloads, no new habits. Just WhatsApp.
- For the owner: A clean Kanban dashboard to view and assign orders.
- For the driver: A single-screen app with offline support (Capacitor).

---

## ✅ What's Done So Far

We have completed **Phases 1, 2, and 3**. The foundation of the system is functional and ready for further integration.

### The Backend & AI Agent (Phases 1 & 2)

- **Monorepo setup**: Turborepo architecture containing `apps/web` (Next.js) and Supabase database.
- **Database Schema**: Fully deployed schemas for businesses, customers, orders, drivers, and products with Row Level Security (RLS) policies and triggers to automatically track driver workloads.
- **LangGraph AI Integration**: We moved away from complex monolithic agents and implemented a robust `StateGraph` workflow using `@langchain/google-genai`. It handles order processing, inventory checks via Supabase, and supports Human-In-The-Loop (`interrupt()`) for edge cases.

### The Live Dashboard (Phase 3)

- **Real-Time Kanban Board**: Implemented at `apps/web/src/app/(root)/org/[orgId]/dashboard`. It uses Supabase WebSockets (`supabase.channel`) to instantly move orders between `Pending`, `Assigned`, and `Delivered` columns without refreshing.
- **Smart Refresh Rate Limiter**: Added a manual fallback refresh button that automatically disables itself for 30 seconds to prevent DB spam.
- **In-Line Driver Assignment**: Implemented a dropdown on every order card, allowing the owner to instantly assign a driver.
- **Product Catalog CRUD**: Implemented at `apps/web/src/app/(root)/org/[orgId]/products` to let the business owner manage items available for AI inventory checks.
- **Orders & Details UI**: Implemented at `apps/web/src/app/(root)/org/[orgId]/orders` with robust date filtering and a responsive details modal (Shadcn Dialog on desktop, Drawer on mobile).
- **Modular Settings**: Fully typed and modularized Profile, Business, Security, and Danger Zone settings panels.

---

## ⏳ What's Remaining (Handover Tasks)

The focus now shifts to the delivery side and customer-facing notifications.

### 1. The Driver App (Phase 4)

- **Goal**: Create a Next.js web application wrapped in **Capacitor** specifically for the delivery drivers.
- **Requirements**:
  - Extremely simple, one-screen UI.
  - Needs to display active deliveries, addresses, and customer phone numbers.
  - **Crucial**: Implement offline-first caching for the "Mark Delivered" action. If a driver loses connection, the app should save the state and sync it to Supabase when they reconnect.
  - Implement an auto-assignment algorithm (currently manual dropdowns exist on the dashboard, but we want the system to assign drivers automatically based on whoever has the "fewest active orders").

### 2. Notifications & Polishing (Phase 5)

- **Goal**: Ensure the customer stays informed.
- **Requirements**:
  - The AI should send payment instructions (COD, or digital wallet links) once the order is finalized.
  - Automate Twilio WhatsApp/SMS pings to notify the customer when the order leaves the store and when it arrives.

### 3. Voice Call Intake (Phase 13 - Optional/Future)

- **Goal**: Allow customers to call the Twilio number instead of texting.
- **Requirements**: Connect Twilio Voice to Whisper (for TTS/Transcription) and pipe the text directly into our existing LangGraph AI agent.

---

_This document serves as the high-level roadmap and state description for anyone taking over the project repository._
