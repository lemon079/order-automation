# End-to-End Flow Inventory

_Last updated: 2026-07-25_

Every user-facing flow in the web app (`:3000`) and driver app (`:3001`), and the
Playwright spec that covers it. Specs live in `apps/web/tests/`.

## Auth (`tests/auth.spec.ts`)
1. Sign-in page renders (email, password, **Continue with Google**, links)
2. Sign in with valid credentials → lands signed-in (business picker / dashboard)
3. Sign in with invalid credentials → error toast, stays on `/signin`
4. Sign-in client validation (empty / bad email)
5. Google OAuth button initiates redirect to Google (assert navigation begins)
6. Sign-up page renders + client validation
7. Forgot-password page renders + submit accepts an email
8. Protected route while signed out → redirected to `/signin`
9. Sign out → session cleared, back to `/signin`

## Onboarding (`tests/onboarding.spec.ts`)
10. Fresh user with no org → redirected into `/onboarding`
11. Step 1 invalid phone → blocked
12. Step 1 valid → OTP panel (Twilio Verify; dev bypass accepts any 6 digits)
13. Verify code → org + business created (`phone_verified = true`)
14. Step 2 add a driver → finish → business picker / dashboard

## Business picker + navigation (`tests/navigation.spec.ts`)
15. `/businesses` lists the user's businesses
16. Selecting a business → its dashboard
17. Sidebar navigates to every page (dashboard, orders, drafts, products, drivers, settings, agent-test) without error

## Orders / dashboard (`tests/web-admin.spec.ts`)
18. Create order (items, customer, address) → success → orders list
19. Order creation validation (missing required fields)
20. Orders list renders the created order
21. Open order detail modal
22. Assign a driver to a pending order
23. Status transitions (assigned → in-transit → delivered) reflected in UI
24. Cancel an order

## Products (`tests/products.spec.ts`)
25. Products list renders
26. Create a product → appears in the table
27. Edit a product → change persists
28. Delete a product → removed from the table

## Drivers (`tests/drivers.spec.ts`)
29. Drivers list renders
30. Create a driver (name, phone, PIN) → appears
31. Delete a driver → removed

## Settings (`tests/settings.spec.ts`)
32. Settings page renders (business, profile sections)
33. Update WhatsApp / JazzCash number with a valid value → saved
34. Invalid phone value → rejected with validation error

## Drafts (covered opportunistically in `tests/navigation.spec.ts`)
35. Drafts page renders (agent-created drafts; approve/reject when present)

## Driver app — `:3001` (`tests/driver-app.spec.ts`, `tests/integration.spec.ts`)
36. Driver login (phone + PIN)
37. Delivery lifecycle (pick up → in transit → delivered)
38. Real-time dispatch: admin assigns → driver delivers → admin board updates live

---

## Bugs these tests caught (and fixed)

- **Order API 500 — invalid PostgREST join.** `api/orders/[id]` embedded
  `businesses → organization_members`, but they share no FK (both point at
  `organizations`), so every order fetch/update returned `PGRST200` → 500. This
  broke driver assignment, status transitions, and cancellation. Fixed by routing
  the embed through `organizations`.
- **Created products didn't appear until reload.** The products table held its
  rows in `useState(initialProducts)`; `handleAddProduct` only called
  `router.refresh()` (updates the prop, not the state). Fixed with a sync effect.
- **`support_requests` "permission denied" for owners.** A raw `CREATE TABLE`
  (vs. the Supabase dashboard flow) does not grant the `authenticated` API role,
  so RLS was never reached and the owner-facing read failed. Fixed by adding
  `grant select, update … to authenticated` to the migration.

### Notes on preconditions
- `tests/auth.setup.ts` seeds an **E2E Test Organization / Business / Driver** and
  saves an authenticated storage state, reused by all admin specs.
- Onboarding + Google specs rely on `SKIP_PHONE_VERIFICATION=true` and do **not**
  complete a real Google OAuth round-trip (that needs Google's consent screen).
- Driver-app specs require the driver server on `:3001`.
