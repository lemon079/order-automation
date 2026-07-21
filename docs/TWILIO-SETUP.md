# Twilio WhatsApp setup

The code path is complete. What remains is configuration — none of it can be
done from the codebase.

## 1. Environment variables (root `.env.local`)

```
TWILIO_ACCOUNT_SID=AC...
TWILIO_AUTH_TOKEN=...
TWILIO_WHATSAPP_NUMBER=whatsapp:+14155238886
```

Optional:

```
# Set when the public URL differs from what the app sees (ngrok, proxy, LB).
# The signature is computed over the exact URL Twilio called.
TWILIO_WEBHOOK_URL=https://<your-ngrok-subdomain>.ngrok-free.app/api/v1/webhook/whatsapp

# Local development only — never set in production; it is ignored there.
TWILIO_SKIP_SIGNATURE_VALIDATION=true
```

`TWILIO_WHATSAPP_NUMBER` is the fallback sender. When it is unset, each
business sends from its own `twilio_number`.

## 2. Point Twilio at the webhook

In the Twilio console → Messaging → your WhatsApp sender → "When a message
comes in":

```
POST  https://<your-host>/api/v1/webhook/whatsapp
```

For local testing, run `ngrok http 3000` and use the HTTPS URL. Set
`TWILIO_WEBHOOK_URL` to the same value or signature validation will reject
every request.

## 3. Bind the number to a business (required)

Settings → Business & Payment → **WhatsApp Number**. Enter the same number
Twilio delivers to, e.g. `+14155238886`; the `whatsapp:` prefix is added
automatically.

This is not optional. The webhook matches Twilio's `To` field against
`businesses.twilio_number` and **ignores messages it cannot map to a
business** — there is deliberately no default-business fallback, because
routing an unknown number to some default would leak one tenant's catalog and
write orders into their account.

Both existing businesses currently hold placeholder values
(`whatsapp:+pending-…`, `whatsapp:+test-…`) that will never match.

## 4. What works once configured

**Customers** message the business number and talk to the ordering agent.
Threads are keyed `businessId:phone`, so the same customer messaging two
businesses gets two independent conversations.

**Drivers** close deliveries by replying from their registered WhatsApp
number:

```
DONE 44
```

The driver is matched on `drivers.whatsapp_number` or `phone_number` within
that business. The order must be assigned to them, and the transition is
checked against the shared lifecycle map. On success the driver gets a
confirmation, `assignments.delivered_at` is stamped, and the customer is
notified. Any other message from a driver number gets usage help rather than
being fed to the ordering agent.

## Security notes

- Signature validation is **always on**. It previously ran only when
  `NODE_ENV === 'production'`, so preview and staging deploys accepted
  unsigned requests that drive the order agent (audit finding H7).
- A missing `TWILIO_AUTH_TOKEN` now returns 500 rather than validating
  against an empty string.
- `TWILIO_SKIP_SIGNATURE_VALIDATION` cannot take effect in production.

## Known gap

The delivery-notification logic exists twice: here and in
`apps/web/src/app/api/driver/orders/[id]/route.ts` (used by the driver app).
They agree today but should be extracted into one helper.
