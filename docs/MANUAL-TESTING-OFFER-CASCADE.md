# Manual Testing Guide: Ranked Offer Cascade for Driver Assignment

This guide provides step-by-step instructions for testing the **Ranked Offer Cascade** feature manually.

---

## 📋 Prerequisites

Before running any test cases, ensure the following setup is complete:

### 1. Database Migrations Applied
Run the migrations against your local/staging Supabase instance:
```bash
npx supabase db push
# or run the SQL files directly in Supabase SQL Editor:
# 1. supabase/migrations/20260725000000_phase9_ranked_offer_cascade.sql
# 2. supabase/migrations/20260725010000_phase9_pg_cron_sweep.sql
```

### 2. Environment & Application
- Web app running: `npm run dev` (`http://localhost:3000`).
- Valid Organization & Business existing in Supabase.
- At least **2 active drivers** created for the business:
  - **Driver A:** Active (`is_active = true`), PIN `1234`.
  - **Driver B:** Active (`is_active = true`), PIN `5678`.

### 3. Verification Tools
- **Business Dashboard:** Opened in Browser (`http://localhost:3000/org/<orgId>/business/<businessId>/dashboard`).
- **REST Client / Supabase SQL Editor:** To inspect `order_offers` and `orders` tables.

---

## 🧪 Test Cases

---

### Test Case 1: Normal Driver Acceptance Flow

**Goal:** Verify an offered order transitions to `assigned` only when the driver accepts the offer.

1. **Create an Order:**
   - In Supabase SQL Editor or agent chat, insert an order for your business:
     ```sql
     INSERT INTO orders (business_id, customer_name, customer_phone, dropoff_address, status, total_amount)
     VALUES ('<YOUR_BUSINESS_ID>', 'Test Customer 1', '+923001234567', '123 Main St', 'pending', 1500)
     RETURNING id, order_number;
     ```
2. **Initiate Offer Cascade:**
   - Call the RPC for the new order:
     ```sql
     SELECT offer_next_driver('<ORDER_ID>');
     ```
3. **Verify Offer Creation (Pending State):**
   - Check `order_offers`:
     ```sql
     SELECT * FROM order_offers WHERE order_id = '<ORDER_ID>';
     ```
   - **Expected Result:** An offer row exists for Driver A with `response IS NULL` and `expires_at` set 90s in the future.
   - **Check Order Status:** `SELECT status FROM orders WHERE id = '<ORDER_ID>';` -> Status is **still `pending`** (not `assigned` yet!).
4. **Driver Accepts Offer:**
   - Send PATCH request to `/api/driver/orders/<ORDER_ID>`:
     - **Header:** `Authorization: Bearer <DRIVER_A_JWT>`
     - **Body:** `{ "action": "accept" }`
5. **Verify Completion:**
   - Check `orders`: `status` is now `'assigned'` and `assigned_driver_id` is set to Driver A.
   - Check `assignments`: A new audit log row is created.
   - Check `order_offers`: `response` is `'accepted'` and `responded_at` is set.
   - **Dashboard:** Order appears in the **Assigned** column.

---

### Test Case 2: Driver Decline & Automatic Cascade

**Goal:** Verify declining an offer automatically advances to the next candidate without owner intervention.

1. **Create an Order & Initiate Cascade:**
   ```sql
   INSERT INTO orders (business_id, customer_name, customer_phone, dropoff_address, status, total_amount)
   VALUES ('<YOUR_BUSINESS_ID>', 'Test Customer 2', '+923001234568', '456 Market St', 'pending', 2000)
   RETURNING id;
   ```
   Execute: `SELECT offer_next_driver('<ORDER_ID>');`

2. **Driver A Declines Offer:**
   - Send PATCH request to `/api/driver/orders/<ORDER_ID>` with Driver A's token:
     - **Body:** `{ "action": "decline" }`

3. **Verify Automatic Advance:**
   - Query `order_offers`:
     ```sql
     SELECT driver_id, rank, response, responded_at FROM order_offers WHERE order_id = '<ORDER_ID>' ORDER BY rank ASC;
     ```
   - **Expected Result:**
     - Rank 1 (Driver A): `response = 'declined'`.
     - Rank 2 (Driver B): A **new open offer** (`response IS NULL`) was automatically created for Driver B!
   - Order status remains `pending`.

4. **Driver B Accepts:**
   - Send PATCH with Driver B's token: `{ "action": "accept" }`.
   - **Result:** Order status becomes `assigned` to Driver B.

---

### Test Case 3: Expiration Timeout Sweep (`pg_cron`)

**Goal:** Verify unresponded offers expire after 90 seconds and automatically offer the next candidate.

1. **Create an Order & Initiate Cascade:**
   ```sql
   SELECT offer_next_driver('<ORDER_ID>');
   ```
2. **Simulate/Wait for Expiration:**
   - **Option A (Natural):** Wait 90 seconds.
   - **Option B (Fast SQL simulation):** Manually expire the offer:
     ```sql
     UPDATE order_offers SET expires_at = NOW() - INTERVAL '5 seconds' WHERE order_id = '<ORDER_ID>' AND responded_at IS NULL;
     ```
3. **Trigger Sweep:**
   - **Option A (`pg_cron`):** `pg_cron` automatically runs every minute.
   - **Option B (Manual API Call):** Call `GET /api/cron/sweep-offers`.
4. **Verify Result:**
   - Check `order_offers`: First offer has `response = 'timed_out'`, and a new offer row for Driver B is created (`rank = 2`).

---

### Test Case 4: Cascade Exhaustion & `needs_attention` Escalation

**Goal:** Verify that when all active drivers decline or time out, the order status escalates to `needs_attention`.

1. **Set Up Conditions:**
   - Have an order where both Driver A and Driver B decline or time out.
2. **Trigger Final Decline:**
   - Driver B declines the offer (`action: "decline"`).
3. **Verify Escalation:**
   - Query `orders`:
     ```sql
     SELECT status, escalation_reason FROM orders WHERE id = '<ORDER_ID>';
     ```
   - **Expected Result:**
     - `status`: `'needs_attention'`
     - `escalation_reason`: `'all_declined'` (or `'no_active_drivers'` if 0 active drivers existed).
4. **Verify Dashboard Surfacing:**
   - Open Dashboard (`/org/<orgId>/business/<businessId>/dashboard`).
   - **Expected Result:** The order card displays a **pulsing orange alert badge**:  
     `🚨 All Drivers Declined` or `🚨 No Active Drivers`.

---

### Test Case 5: Owner Manual Override Superseding

**Goal:** Verify owner manual driver assignment supersedes in-flight offers and prevents race conditions.

1. **Create Order & Initiate Cascade:**
   ```sql
   SELECT offer_next_driver('<ORDER_ID>');
   ```
   - Driver A has an open offer (`response IS NULL`).

2. **Owner Manually Assigns Driver B from Dashboard:**
   - On the Dashboard, select the order card, pick Driver B from the dropdown, and click **Confirm Driver Assignment**.

3. **Verify Superseding:**
   - Query `order_offers`:
     ```sql
     SELECT * FROM order_offers WHERE order_id = '<ORDER_ID>';
     ```
   - **Expected Result:** Driver A's open offer now has `response = 'superseded'` and `responded_at` stamped.
   - `orders.assigned_driver_id` is Driver B, `status = 'assigned'`.

4. **Test Delayed Driver Response (Race Condition Prevention):**
   - Attempt to send `{ "action": "accept" }` using Driver A's token for this order.
   - **Expected Result:** API returns HTTP `404` / `400` ("No open offer found for this order" or "Offer already expired/superseded"). Order remains assigned to Driver B.
