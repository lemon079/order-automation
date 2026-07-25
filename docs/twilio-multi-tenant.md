# Multi-Tenant Twilio (WhatsApp)

_Last updated: 2026-07-25_

> **Status: not needed for dev.** The current setup is one organization + one
> business on the shared Twilio Sandbox number. This note is the plan for when
> multiple businesses each need their own WhatsApp line. No code changes are
> required to keep running single-tenant.

## The routing model (already implemented)

The codebase is already built for multi-tenant. The routing key is **which
number the customer messaged**:

```
Customer → Business A's number ─┐
Customer → Business B's number ─┼─→ /api/v1/webhook/whatsapp
                                ┘     resolveBusiness(To) → correct tenant
                                      agent + orders scoped to business_id
```

- `resolveBusiness(to)` in [`route.ts`](../apps/web/src/app/api/v1/webhook/whatsapp/route.ts)
  looks up `businesses.twilio_number` by the inbound `To` address. There is no
  default fallback — an unknown number is rejected rather than leaking one
  tenant's catalog into another's account.
- Threads are isolated with `thread_id = "${business.id}:${from}"`, so the same
  customer messaging two businesses never resumes the wrong conversation.
- Outbound replies use `business.twilio_number` as the `from`, so each business
  answers from its own identity.

So "supporting multiple businesses" is really just: **give each business its own
WhatsApp number, under one Twilio account.**

## Giving each business a number

| Approach | When to use |
| --- | --- |
| **One WhatsApp sender per business** (recommended) | Each business gets its own approved WhatsApp number; all point their webhook at the same route. This is exactly what `resolveBusiness` expects. |
| **Messaging Service per business** | Add at higher volume for deliverability / sender pools. |
| Shared number for all | Don't — you can't tell which business the customer wants. |

## Account structure

| Model | Meaning | Fit |
| --- | --- | --- |
| **A) One account, many numbers** (recommended) | The platform owns every number under one Twilio account; one auth token validates all webhooks. | SaaS onboarding. **Zero code change** — the single-credential `getTwilioClient()` already works. |
| B) Subaccounts per business | Each business is a Twilio subaccount; isolated usage/billing. | Needs per-business SID/token storage and a per-tenant Twilio client. |
| C) Twilio Connect (BYO) | Businesses authorize the app against their own Twilio account. | Businesses bring their own Twilio. |

## What changes when going multi-tenant

1. **Sandbox → approved senders.** The Sandbox is a single shared number
   (`+14155238886`), so it can only ever serve one business. Real multi-tenant
   needs an approved WhatsApp sender per number (Meta Business verification).
   **Production only.**
2. **Remove `TWILIO_WHATSAPP_NUMBER`.** In dev this env var forces every reply
   to come from one number (the Sandbox). With real senders, delete it so the
   `from` falls back to each `business.twilio_number` — otherwise all businesses
   reply from the same identity.
3. **Provisioning step in onboarding.** After the `businesses` row exists,
   register/assign that business's WhatsApp number and write it to
   `twilio_number` (replacing the `whatsapp:+pending-…` placeholder). Point that
   number's webhook at `/api/v1/webhook/whatsapp`.

Signature validation stays simple under Model A: one account = one auth token
for every business. Only subaccounts (Model B) would require per-number token
lookup in the webhook.
