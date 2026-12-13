import type { NextConfig } from "next";
import { config } from "dotenv";
import { resolve } from "path";

// Load .env from monorepo root
config({ path: resolve(__dirname, "../../.env.local") });

/**
 * The driver app is deployed on its own origin, so its calls to /api/driver/*
 * are cross-origin and need CORS. Nothing else does — this header block is
 * scoped to that path prefix and must stay that way; widening it would expose
 * the session-authenticated admin API to any site.
 *
 * The origin is configuration rather than a literal because it differs per
 * environment: the deployed driver app in production, localhost:3001 in
 * development. It falls back to "*" when unset so a fresh clone still works,
 * but a deployment should always set it.
 */
const CONFIGURED_DRIVER_ORIGIN = process.env.DRIVER_APP_ORIGIN?.trim();
const DRIVER_ORIGIN =
  CONFIGURED_DRIVER_ORIGIN ||
  (process.env.NODE_ENV === "production" ? null : "*");

const nextConfig: NextConfig = {
  async headers() {
    if (!DRIVER_ORIGIN) {
      return [];
    }

    return [
      {
        // The driver app's API only. Never widen this source pattern.
        source: "/api/driver/:path*",
        headers: [
          { key: "Access-Control-Allow-Origin", value: DRIVER_ORIGIN },
          { key: "Access-Control-Allow-Methods", value: "GET,DELETE,PATCH,POST,PUT,OPTIONS" },
          { key: "Access-Control-Allow-Headers", value: "X-CSRF-Token, X-Requested-With, Accept, Accept-Version, Content-Length, Content-MD5, Content-Type, Date, X-Api-Version, Authorization" },
          // Vary on Origin so a CDN cannot serve one origin's CORS response to
          // another once DRIVER_APP_ORIGIN is set to a specific value.
          { key: "Vary", value: "Origin" },
        ]
      }
    ]
  }
};

// Access-Control-Allow-Credentials was dropped here deliberately. The driver
// app authenticates with a Bearer token, not a cookie, so credentialed
// requests are never made — and "credentials: true" paired with "*" is invalid
// per the CORS spec, which browsers reject outright.

export default nextConfig;
