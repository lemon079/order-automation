# Order Automation Monorepo

A multi-workspace Turborepo coordinating AI-driven phone intake, live organization order dashboards, auto-assignment, and offline-first mobile driver deliveries.

---

## 🎯 Project Overview

This repository is structured as a monorepo consisting of backend libraries, shared packages, and two principal apps:
- **`apps/web`**: Next.js 16 organization dashboard (Kanban view, manual assign, agent log views) and public webhooks.
- **`apps/driver`**: Capacitor-wrapped Next.js 16 mobile-optimized driver delivery app with offline actions queue and realtime updates.
- **`packages/shared`**: Core database schema types (`Order`), client/server Supabase SSR wrappers, phone/date formatting, geolocation trust helpers, and standard hooks.
- **`packages/ui`**: Shared UI component library built on shadcn/ui primitives and styled with Tailwind CSS v4.

The WhatsApp ordering agent lives in **`apps/web/src/lib/agent`** — a LangGraph
state machine on Gemini, with a Postgres checkpointer keyed per
business-and-customer. It handles English and Roman Urdu, searches the catalog,
reserves stock, and escalates to a human when asked. (An earlier
`packages/langgraph` workspace held a separate batch call-transcript prototype;
it was removed on 2026-07-26 because nothing reached it.)

---

## 📁 Repository Structure

```
order-automation/
├── apps/
│   ├── web/               # Next.js web application & webhooks
│   │   └── src/lib/agent/ # LangGraph ordering agent (prompts, tools, STT)
│   └── driver/            # Next.js mobile app wrapped with Capacitor
├── packages/
│   ├── shared/            # Shared DB utilities, schemas, phone/date/geo helpers
│   └── ui/                # Shared shadcn/ui components (Tailwind v4)
├── supabase/
│   ├── migrations/        # SQL migration files
│   └── config.toml        # Local Supabase settings
├── scratch/               # Standalone verification scripts (not part of a build)
├── docs/                  # Test plan, TODO, audit, setup guides
├── package.json           # Monorepo workspaces definition
└── turbo.json             # Turborepo task pipeline configuration
```

---

## 🚀 Getting Started

Follow these steps to configure your environment and run the project locally.

### 📋 Prerequisites

- **Node.js**: `v18.0.0` or higher
- **npm**: `v10.0.0` or higher
- **Docker Desktop**: Required to run local Supabase services
- **Supabase CLI**: Recommended to manage migrations locally
- **Android Studio / Xcode**: Optional, required for native emulator builds of the driver app

---

### 🛠️ Step-by-Step Initialization

#### 1. Clone & Install Dependencies
Run from the root directory:
```bash
npm install
```

#### 2. Start Local Supabase services
Ensure Docker Desktop is running, then start the Supabase emulator:
```bash
npx supabase start
```
This boots up Postgres, Auth, Storage, and Studio locally. The terminal output will display local credentials and the Studio URL (typically `http://localhost:54323`).

#### 3. Run Schema Migrations
Apply migrations to prepare your local DB:
```bash
npx supabase db reset
```
This runs all migrations under `supabase/migrations/` sequentially, seeding the schema.

#### 4. Configure Environment Variables
You must set up environment variables in both applications.

- **For the Web Dashboard (`apps/web/.env.local`)**:
  ```env
  NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
  NEXT_PUBLIC_SUPABASE_ANON_KEY=your_local_anon_key
  SUPABASE_SERVICE_ROLE_KEY=your_local_service_role_key
  GOOGLE_API_KEY=your_gemini_api_key
  TWILIO_ACCOUNT_SID=your_twilio_sid
  TWILIO_AUTH_TOKEN=your_twilio_auth_token
  TWILIO_WHATSAPP_NUMBER=your_twilio_whatsapp_number
  ```

- **For the Driver Application (`apps/driver/.env.local`)**:
  ```env
  NEXT_PUBLIC_API_URL=http://localhost:3000
  NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
  NEXT_PUBLIC_SUPABASE_ANON_KEY=your_local_anon_key
  ```

#### 5. Launch Local Dev Servers
Boot all monorepo applications concurrently using Turbo:
```bash
npm run dev
```
- **Web App**: Launches on [http://localhost:3000](http://localhost:3000)
- **Driver App**: Launches on [http://localhost:3001](http://localhost:3001)

---

## 📱 Driver App Native Workflow (Capacitor)

The driver application runs as a static Next.js export packaged via Capacitor.

#### Synchronize Web Assets
Whenever you modify pages in the driver app, compile the static export and synchronize with the native platforms:
```bash
# Compile and sync
npm run build --workspace=@repo/driver
npx cap sync --project=apps/driver
```

#### Running on Native Platforms
Launch the native IDEs (Android Studio / Xcode) to run the app on emulators or real devices:
```bash
# Android
npx cap open android --project=apps/driver

# iOS (macOS required)
npx cap open ios --project=apps/driver
```

---

## 🧪 Testing

Run vitest across workspaces to verify correctness:
```bash
# Run all tests
npm run test

# Run a specific app's tests
npm run test --workspace=@repo/web
```
