# Guide: Testing the Order Automation Workflow

This guide details how to verify the complete, end-to-end order flow—from AI customer intake via simulated WhatsApp messaging to dashboard approval, driver auto-assignment, and mobile delivery confirmation.

---

## 👥 Seeding Context

The database is pre-seeded with the following credentials and details:
- **Organization**: `Tasty Corp` (Slug: `tasty-corp`)
- **Business**: `Tasty Pizza Co.` (WhatsApp Twilio number: `+14155238886`, JazzCash number: `03001234567`)
- **Products Catalog**:
  - `Pepperoni Pizza` ($12.99, Stock: 100)
  - `Margherita Pizza` ($9.99, Stock: 150)
  - `Garlic Bread` ($4.99, Stock: 50)
- **Dashboard login**: `dev@tastycorp.com` / `password123`
- **Driver account**: `+15555555555` / PIN: `1234`

---

## 📈 Step-by-Step Testing Flow

### Step 1: Start Applications
Run from the root workspace directory to start the dev servers for both the web dashboard and the driver application:
```bash
npm run dev
```
- Web Dashboard: [http://localhost:3000](http://localhost:3000)
- Driver App: [http://localhost:3001](http://localhost:3001)

---

### Step 2: Simulate Incoming Order Intake (WhatsApp)
Since `SKIP_TWILIO_VALIDATION=true` is enabled in your `.env.local` file, we can bypass Twilio's request signature validation and simulate a client text message using `curl`. 

Execute this command in your terminal to send a mock order transcript to the business WhatsApp endpoint:

```bash
curl -X POST http://localhost:3000/api/twilio/whatsapp `
  -F "From=whatsapp:+923001234567" `
  -F "To=whatsapp:+14155238886" `
  -F "Body=Hi! I want to order 2 Pepperoni Pizza and 1 Garlic Bread to be delivered to House 15, Street 4, Sector F-7, Islamabad. My name is John." `
  -F "MessageSid=SM_TEST_INTAKE_001"
```

#### What happens behind the scenes:
1. The endpoint stores the message in `call_transcripts`.
2. The AI agent extracts the customer details, products, quantities, and delivery address.
3. It validates the products against the `products` catalog (verifying name and stock).
4. Because the extraction confidence is high and required details are present, it inserts the record into `order_drafts`.

---

### Step 3: Approve Order Draft on Web Dashboard
1. Open the Web Dashboard at [http://localhost:3000](http://localhost:3000).
2. Log in with:
   - **Email**: `dev@tastycorp.com`
   - **Password**: `password123`
3. Locate the new incoming order draft in your notifications or review queue.
4. **Approve** the order.

#### What happens behind the scenes:
1. Approving the draft promotes it to an active `order` in the database.
2. The Postgres advisory-locked `assign_least_loaded_driver` trigger function is executed.
3. Because **Fast Delivery Dan** is the only active driver, the order status changes automatically to `assigned` and Dan is selected as the delivery agent.

---

### Step 4: Access Mobile Driver Application
1. Open the Driver App on your browser at [http://localhost:3001](http://localhost:3001) (or in a mobile simulator).
2. Log in with:
   - **Phone number**: `+15555555555`
   - **PIN**: `1234`
3. You will immediately see the newly assigned order under your active deliveries list (refetched via Supabase Realtime).
4. Click on the order card to view the customer details, item quantities, and the drop-off address.

---

### Step 5: Execute Delivery Status updates (Online/Offline)
1. In the Driver App, click **🚗 Mark Picked Up**. The order state transitions to `in_transit`.
2. Open your Web Dashboard at [http://localhost:3000](http://localhost:3000) and verify that the Kanban board card moves to the **In Transit** column in realtime.
3. Test offline execution:
   - Disconnect your internet connection (or toggle offline mode in your browser's dev tools).
   - In the Driver App, click **✅ Mark Delivered**.
   - Notice the UI updates optimistically, showing a pulsing `⏳ 1 pending sync` badge.
   - Re-connect your internet connection.
   - The app detects connectivity and drains the action queue.
   - The Web Dashboard transitions the order to the **Delivered** column in realtime!
