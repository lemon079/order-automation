---
phase: auth
slug: authentication-authorization
status: verified
created: 2026-06-20
verified_by: gsd-integration-checker + gsd-verify-work
---

# Auth & Authorization — UAT / Integration Verification

> End-to-end verification of authentication and authorization after fresh DB reset and security hardening.

---

## Summary

| Area | Before | After fixes |
|------|--------|-------------|
| Signin / signup / signout | PASS | PASS |
| Password reset routes | FAIL (blocked by proxy) | **FIXED** — public paths added |
| Org URL access control | FAIL (any orgId) | **FIXED** — server layout guard + client redirect |
| GET /api/orders | FAIL (service role, all tenants) | **FIXED** — requires orgId, filters by business_id |
| Onboarding → dashboard | FAIL (no businesses row) | **FIXED** — creates business on org creation |
| Drafts scoping | FAIL (global) | **FIXED** — org-scoped getPendingDrafts + approveDraft auth |
| RLS tenant isolation | FAIL (USING true) | **FIXED** — business-scoped policies applied |
| Twilio webhooks | FAIL (anon client + RLS) | **FIXED** — service role client |

---

## Flow Results

### Authentication (Frontend + Backend)

| # | Flow | Expected | Result | Notes |
|---|------|----------|--------|-------|
| 1 | Signup | User creates account → onboarding | ✅ PASS | Supabase auth + profile trigger |
| 2 | Signin | Credentials → session → /dashboard redirect | ✅ PASS | Proxy + dashboard route |
| 3 | Signout | Clears session → /signin | ✅ PASS | Auth context logout |
| 4 | Forgot password | Unauthenticated user reaches form | ✅ PASS | `/forgot-password` now public |
| 5 | Reset password | Recovery link opens reset form | ✅ PASS | `/reset-password` now public |
| 6 | Auth callback | OAuth/code exchange → session | ✅ PASS | `/callback` handler |
| 7 | Protected routes | Unauthenticated → /signin | ✅ PASS | `updateSession` proxy |

### Authorization (Org / Business scoping)

| # | Flow | Expected | Result | Notes |
|---|------|----------|--------|-------|
| 8 | Org layout guard | Non-member orgId → 404 | ✅ PASS | `requireOrgMembership` in server layout |
| 9 | Orders API | Requires orgId, returns tenant data only | ✅ PASS | No service role bypass |
| 10 | Drivers API | Requires membership, scoped to business | ✅ PASS | Empty array if no business |
| 11 | Drafts page | Only org's drafts visible | ✅ PASS | `getPendingDrafts(orgId)` |
| 12 | Approve draft | Auth + business ownership check | ✅ PASS | `approveDraft(..., orgId)` |
| 13 | RLS policies | DB enforces business isolation | ✅ PASS | Applied via Supabase MCP |
| 14 | Onboarding | Creates org + business + membership | ✅ PASS | Placeholder twilio_number |
| 15 | WhatsApp webhook | Writes transcripts/drafts | ✅ PASS | Service role client |

---

## Remaining Warnings (non-blocking)

- Settings password change does not verify current password
- Realtime subscriptions not filtered by business_id (RLS limits payload visibility)
- `POST /signout` route unused (client signOut used instead)
- Duplicate auth context in `apps/web` vs `@repo/shared` (consolidation deferred)

---

## Manual smoke test checklist

1. Sign up → complete onboarding → land on dashboard with empty kanban (not broken)
2. Visit `/org/{someone-elses-org-id}/dashboard` → 404
3. Create order via UI → appears on kanban for your org only
4. `/forgot-password` loads without redirect when logged out
5. Two users in different orgs cannot see each other's orders

---

## Code changes applied

- `packages/shared/src/supabase/middleware.ts` — public password reset paths
- `apps/web/src/lib/auth/org-access.ts` — membership + business helpers
- `apps/web/src/app/(root)/org/[orgId]/layout.tsx` — server-side org guard
- `apps/web/src/app/api/orders/route.ts` — tenant-scoped orders API
- `apps/web/src/app/actions/organizations.ts` — creates businesses row
- `apps/web/src/app/actions/drafts.ts` — scoped + authenticated draft actions
- `apps/web/src/app/api/drivers/route.ts` — membership check + empty fallback
- `apps/web/src/app/api/twilio/whatsapp/route.ts` — service role for webhooks
- `supabase/migrations/20260620_06_scope_rls_to_business_tenant.sql` — RLS hardening

---

**Approval:** verified with automated integration audit + fixes applied
