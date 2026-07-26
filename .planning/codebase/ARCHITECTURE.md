# Architecture

- **Monorepo**: Packages and apps are separated for modularity.
- **Web App (`apps/web`)**: Serves as both the user-facing web interface and the backend API (Next.js App Router). Webhooks from Twilio are received here.
- **Driver App (`apps/driver`)**: Mobile interface for drivers.
- **Shared Packages**: 
  - `@repo/langgraph`: Contains the AI agent logic.
  - `@repo/shared`: Shared types, utilities, constants.
  - `@repo/ui`: Shared UI components.
w