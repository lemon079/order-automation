# WhatsApp Order Automation Platform — Full Product Plan

> An end-to-end system that replaces the phone/manual order-taking workflow of small businesses (cloud kitchens, pharmacies, grocery stores) with an automated WhatsApp channel — orders are taken by a LangGraph AI agent, appear on a live dashboard, and are auto-assigned to delivery workers.

---

## Table of Contents

1. [Product Vision](#1-product-vision)
2. [Target Customers](#2-target-customers)
3. [Problem & Solution](#3-problem--solution)
4. [User Personas](#4-user-personas)
5. [Feature Scope](#5-feature-scope)
6. [System Architecture](#6-system-architecture)
7. [Database Schema](#7-database-schema)
8. [API Design](#8-api-design)
9. [LangGraph Agent Design](#9-langgraph-agent-design)
10. [Driver Assignment Logic](#10-driver-assignment-logic)
11. [Real-Time Layer](#11-real-time-layer)
12. [Frontend Screens](#12-frontend-screens)
13. [WhatsApp Call Handling](#13-whatsapp-call-handling)
14. [Tech Stack](#14-tech-stack)
15. [Project Structure](#15-project-structure)
16. [Development Phases & Milestones](#16-development-phases--milestones)
17. [Environment & Configuration](#17-environment--configuration)
18. [Security & Compliance](#18-security--compliance)
19. [Error Handling & Edge Cases](#19-error-handling--edge-cases)
20. [Testing Strategy](#20-testing-strategy)
21. [Deployment & Infrastructure](#21-deployment--infrastructure)
22. [Cost Estimate](#22-cost-estimate)
23. [Future Roadmap](#23-future-roadmap)
24. [Open Questions & Decisions](#24-open-questions--decisions)

---

## 1. Product Vision

Small businesses — cloud kitchens, pharmacies, grocery stores — are still taking orders over WhatsApp manually. A human receptionist reads every message, re-types the order somewhere, calls a driver, and relays the address. This workflow does not scale, is error-prone, and costs labour hours every day.

This platform automates the entire loop:

- Customer sends a free-form WhatsApp message → LangGraph agent extracts a structured order → order appears on the owner's dashboard → best available driver is auto-notified → driver delivers and confirms → customer gets a confirmation.

The business owner keeps full visibility and control. No order is lost. No driver is ever unaware of their next job.

---

## 2. Target Customers

| Business type | Order structure | Typical order fields |
|---|---|---|
| Cloud kitchen / food | Menu items with options | Name, items, qty, address, special instructions |
| Pharmacy / medicine | Medicine names + doses | Name, medicines, qty, address, prescription notes |
| Grocery / general retail | Product names + quantities | Name, items, qty, address |
| Flower / gift shop | Products + delivery time | Name, item, occasion, delivery time, address |

The system is multi-tenant: one deployment serves many business accounts. Each business has its own Twilio number, its own dashboard, and its own driver pool.

---

## 3. Problem & Solution

### Current (manual) workflow

```
Customer calls/messages → Receptionist picks up → Writes order on paper or WhatsApp
→ Calls or messages driver → Driver goes → (No tracking, no confirmation)
```

Pain points:
- Missed orders when receptionist is busy
- No record of orders — disputes with customers
- No visibility into which driver has which job
- No delivery confirmation — owner doesn't know if order arrived
- Cannot scale past one receptionist

### Automated workflow

```
Customer WhatsApp message
  → Twilio webhook
    → LangGraph agent extracts fields, asks for missing info
      → Order saved to DB
        → Dashboard notified (real-time)
          → Driver auto-assigned (fewest active orders)
            → Driver app shows order + map link
              → Driver marks delivered
                → Customer confirmation sent
```

Every step is auditable, time-stamped, and visible to the business owner.

---

## 4. User Personas

### Persona A — Business Owner / Manager
- Checks the dashboard on a tablet or desktop
- Wants to see all active orders in one glance
- Needs to manually override driver assignments when needed
- Wants a daily summary of orders and revenue

### Persona B — Delivery Driver / Worker
- Works from a mobile phone
- Needs to see: what to deliver, where to go, customer contact
- Marks jobs as picked up and delivered
- Minimal tech-savviness assumed — UI must be dead simple

### Persona C — End Customer
- Uses WhatsApp exactly as they do today — just types their order
- Gets confirmation messages back
- Does not need to install anything

---

## 5. Feature Scope

### MVP (Phase 1)

- **WhatsApp message intake** via Twilio webhook
- **LangGraph AI agent** — stateful multi-turn conversation, extracts name, items, quantity, delivery address
- **Clarification flow** — agent asks for missing fields one at a time via graph conditional edges
- **Order persistence** in PostgreSQL
- **Owner dashboard** — live order list, status badges, driver info
- **Driver auto-assignment** — fewest active orders algorithm
- **Driver WhatsApp notification** on new assignment
- **Driver app (mobile web)** — order card, address link, mark delivered
- **Customer delivery confirmation** WhatsApp message
- **Multi-business tenancy** — isolated data per business account

### Phase 2

- WhatsApp voice call intake (Twilio Voice → transcription → same LangGraph agent)
- LangGraph persistence via PostgreSQL checkpointer (replace in-memory state)
- Order history & search on dashboard
- Daily/weekly revenue summary per business
- Driver earnings tracker
- Manual reassignment on dashboard (drag & drop or dropdown)
- Customer order tracking link (static status page)

### Phase 3

- Native driver mobile app (React Native / Flutter)
- Menu/catalogue management — owner uploads items, AI maps to canonical names
- Repeat order shortcut — "same as last time"
- Multi-language support (Urdu, Arabic, etc.)
- Integrations — POS systems, inventory management

### Out of scope (permanently)

- Payment processing (use existing cash-on-delivery or separate payment link)
- Route optimisation (Google Maps link is sufficient for Phase 1)
- In-app chat between driver and customer

---

## 6. System Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                        External Layer                               │
│  Customer WhatsApp ──► Twilio ──► POST /webhook/whatsapp            │
│  Driver WhatsApp  ◄──  Twilio ◄── assignOrder()                     │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
┌──────────────────────────────▼──────────────────────────────────────┐
│                     Backend (Python / Node.js)                      │
│                                                                     │
│   WebhookRouter                                                     │
│     └── validateTwilioSignature()                                   │
│     └── isDriverReply? → handleDeliveryConfirmation()               │
│     └── else → orderGraph.invoke(state)                             │
│                                                                     │
│   LangGraph — OrderGraph                                            │
│     ├── Node: extract_order   (Claude LLM + save_order tool)        │
│     ├── Node: ask_clarification  (generate clarifying question)     │
│     ├── Node: save_to_db      (write order + items to Postgres)     │
│     ├── Node: assign_driver   (fewest-orders query + notify)        │
│     ├── Node: send_confirmation  (TwiML reply to customer)          │
│     └── State: OrderState (messages, extracted_order, phone, ...)   │
│                                                                     │
│   AssignmentService                                                 │
│     └── db.getDriverWithFewestOrders()                              │
│     └── db.updateOrderStatus('assigned')                            │
│     └── ws.notifyDriver()                                           │
│     └── twilio.sendDriverWhatsApp()                                 │
│                                                                     │
│   WebSocket Server                                                  │
│     └── /ws?type=dashboard                                          │
│     └── /ws?type=driver&driverId=<id>                               │
│                                                                     │
│   REST API                                                          │
│     └── GET  /api/orders             (dashboard)                    │
│     └── GET  /api/drivers            (dashboard)                    │
│     └── PATCH /api/orders/:id/status (driver app)                   │
│     └── GET  /api/driver/:id/orders  (driver app)                   │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
┌──────────────────────────────▼──────────────────────────────────────┐
│                        Data Layer                                   │
│   PostgreSQL                                                        │
│   businesses | customers | orders | order_items | drivers |         │
│   assignments | langgraph_checkpoints (Phase 2)                     │
└─────────────────────────────────────────────────────────────────────┘
                               │
          ┌────────────────────┴─────────────────────┐
          │                                          │
┌─────────▼──────────┐                   ┌──────────▼──────────┐
│  Owner Dashboard   │                   │   Driver App        │
│  (React SPA)       │                   │   (Mobile Web /     │
│  WebSocket client  │                   │    React Native)    │
└────────────────────┘                   └─────────────────────┘
```

### Key design decisions

| Decision | Choice | Reason |
|---|---|---|
| Agent framework | LangGraph | Stateful graph model, clean conditional edges for clarification loop, built-in checkpointing |
| Conversation state | LangGraph `StateGraph` with `MemorySaver` (Phase 1) → `PostgresSaver` (Phase 2) | Phase 1: simple; Phase 2: survives restarts, scales across workers |
| LangGraph language | Python | Python LangGraph SDK is significantly more mature than the JS version |
| Backend language | Python (FastAPI) | Matches LangGraph ecosystem; avoids cross-language bridge |
| Real-time | WebSocket (`websockets` library) | Simple, no third-party dependency |
| Driver notification | WhatsApp + WebSocket push | WhatsApp is the fallback if driver app is closed |
| Assignment algorithm | Fewest active orders | Balanced load; no GPS complexity required |
| Multi-tenancy | `business_id` FK on every table + LangGraph `thread_id` = `{business_id}:{phone}` | Row-level isolation, single DB |

---

## 7. Database Schema

### Tables

```sql
-- One row per registered business (cloud kitchen, pharmacy, etc.)
CREATE TABLE businesses (
  id               SERIAL PRIMARY KEY,
  name             VARCHAR(255) NOT NULL,
  twilio_number    VARCHAR(50)  NOT NULL UNIQUE,
  twilio_sid       VARCHAR(100),
  twilio_token     VARCHAR(100),
  business_type    VARCHAR(50)  NOT NULL DEFAULT 'general',
    -- general | pharmacy | food | grocery
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Customers are scoped to a business
CREATE TABLE customers (
  id            SERIAL PRIMARY KEY,
  business_id   INTEGER      NOT NULL REFERENCES businesses(id),
  phone_number  VARCHAR(50)  NOT NULL,
  name          VARCHAR(255),
  order_count   INTEGER      NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  UNIQUE (business_id, phone_number)
);

-- Drivers belong to a business
CREATE TABLE drivers (
  id                 SERIAL PRIMARY KEY,
  business_id        INTEGER      NOT NULL REFERENCES businesses(id),
  name               VARCHAR(255) NOT NULL,
  phone_number       VARCHAR(50)  NOT NULL,
  whatsapp_number    VARCHAR(50)  NOT NULL,
  is_active          BOOLEAN      NOT NULL DEFAULT TRUE,
  active_order_count INTEGER      NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Orders
CREATE TABLE orders (
  id                 SERIAL PRIMARY KEY,
  business_id        INTEGER      NOT NULL REFERENCES businesses(id),
  customer_id        INTEGER      NOT NULL REFERENCES customers(id),
  assigned_driver_id INTEGER      REFERENCES drivers(id),
  status             VARCHAR(30)  NOT NULL DEFAULT 'pending',
    -- pending | assigned | in_transit | delivered | cancelled
  delivery_address   TEXT         NOT NULL,
  notes              TEXT,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Line items (medicines / food items / products)
CREATE TABLE order_items (
  id            SERIAL PRIMARY KEY,
  order_id      INTEGER      NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  item_name     VARCHAR(255) NOT NULL,
  quantity      INTEGER      NOT NULL CHECK (quantity > 0),
  unit_notes    TEXT,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- Assignment audit log
CREATE TABLE assignments (
  id           SERIAL PRIMARY KEY,
  order_id     INTEGER      NOT NULL REFERENCES orders(id),
  driver_id    INTEGER      NOT NULL REFERENCES drivers(id),
  assigned_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  picked_up_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ
);

-- Phase 2: LangGraph conversation checkpoints (replaces in-memory MemorySaver)
-- Created automatically by langgraph-checkpoint-postgres — do not hand-edit
-- CREATE TABLE checkpoints ( ... );
-- CREATE TABLE checkpoint_blobs ( ... );
-- CREATE TABLE checkpoint_writes ( ... );
```

### Status state machine

```
pending
  └──► assigned    (driver auto-assigned)
         └──► in_transit  (driver taps "Picked up")
                └──► delivered  (driver taps "Delivered" or texts DONE <id>)
  └──► cancelled   (owner cancels from dashboard)
```

---

## 8. API Design

All endpoints are prefixed `/api/v1`. All responses are JSON. Auth uses a simple bearer token per business account (JWT in Phase 2).

### Orders

| Method | Path | Who | Description |
|---|---|---|---|
| `GET` | `/orders` | Dashboard | All active orders for this business |
| `GET` | `/orders/:id` | Dashboard / Driver | Single order with items |
| `PATCH` | `/orders/:id/status` | Driver app | Update status (`in_transit`, `delivered`) |
| `PATCH` | `/orders/:id/assign` | Dashboard | Manually reassign driver |
| `DELETE` | `/orders/:id` | Dashboard | Cancel order |

### Drivers

| Method | Path | Who | Description |
|---|---|---|---|
| `GET` | `/drivers` | Dashboard | All drivers + active order count |
| `GET` | `/drivers/:id/orders` | Driver app | Orders assigned to this driver |
| `PATCH` | `/drivers/:id` | Dashboard | Toggle is_active, update details |
| `POST` | `/drivers` | Dashboard | Add a new driver |

### Webhooks (not authenticated — Twilio-signature validated)

| Method | Path | Description |
|---|---|---|
| `POST` | `/webhook/whatsapp` | Incoming WhatsApp message |
| `POST` | `/webhook/voice` | Incoming WhatsApp/Twilio call (Phase 2) |

### WebSocket connection

```
ws://yourserver.com/ws?type=dashboard&token=<businessToken>
ws://yourserver.com/ws?type=driver&driverId=<id>&token=<driverToken>
```

### WebSocket event catalogue

| Event | Direction | Payload |
|---|---|---|
| `order:new` | Server → dashboard | Full order object |
| `order:assigned` | Server → dashboard | `{ orderId, driverId, driverName }` |
| `order:status_changed` | Server → dashboard + driver | `{ orderId, status }` |
| `order:delivered` | Server → dashboard | `{ orderId, driverId }` |
| `assignment:new` | Server → driver | Full order object |
| `driver:status` | Server → dashboard | `{ driverId, activeOrderCount }` |

---

## 9. LangGraph Agent Design

### Why LangGraph for this problem

The order-taking flow is a loop with a clear exit condition — it is a textbook LangGraph use case:

- Each turn is a **node** with a single responsibility
- The "do we have all the info?" check is a **conditional edge** — not scattered if/else logic
- Conversation history is managed by LangGraph's **state**, not a hand-rolled Map
- In Phase 2, swapping `MemorySaver` for `PostgresSaver` gives persistence with zero logic changes
- The same graph handles both the happy path (1 message → order saved) and the clarification loop (N messages) without branching in application code

### Graph definition

```python
from langgraph.graph import StateGraph, END
from langgraph.checkpoint.memory import MemorySaver

graph = StateGraph(OrderState)

graph.add_node("extract_order",      extract_order_node)
graph.add_node("ask_clarification",  ask_clarification_node)
graph.add_node("save_to_db",         save_to_db_node)
graph.add_node("assign_driver",      assign_driver_node)
graph.add_node("send_confirmation",  send_confirmation_node)

graph.set_entry_point("extract_order")

graph.add_conditional_edges(
    "extract_order",
    route_after_extraction,          # returns "save_to_db" | "ask_clarification"
    {
        "save_to_db":        "save_to_db",
        "ask_clarification": "ask_clarification",
    }
)

graph.add_edge("ask_clarification", END)   # reply sent; wait for next message
graph.add_edge("save_to_db",        "assign_driver")
graph.add_edge("assign_driver",     "send_confirmation")
graph.add_edge("send_confirmation", END)

checkpointer = MemorySaver()   # swap for PostgresSaver in Phase 2
app = graph.compile(checkpointer=checkpointer)
```

### State schema

```python
from typing import TypedDict, Optional
from langchain_core.messages import BaseMessage

class ExtractedOrder(TypedDict):
    customer_name:    Optional[str]
    delivery_address: Optional[str]
    items:            list[dict]     # [{ item_name, quantity, unit_notes? }]
    notes:            Optional[str]

class OrderState(TypedDict):
    # LangGraph manages message history automatically when using add_messages reducer
    messages:          list[BaseMessage]
    phone_number:      str
    business_id:       int
    extracted_order:   Optional[ExtractedOrder]
    missing_fields:    list[str]     # e.g. ["customer_name", "delivery_address"]
    order_id:          Optional[int] # set after save_to_db
    reply_text:        Optional[str] # the TwiML response to send back
```

### Node implementations

```python
# ── Node 1: extract_order ─────────────────────────────────────────────────────
# Runs on every incoming message.
# Calls Claude with the save_order tool. If the tool fires, order is complete.
# If Claude replies with text, fields are still missing.

def extract_order_node(state: OrderState) -> dict:
    llm = ChatAnthropic(model="claude-sonnet-4-20250514")
    llm_with_tools = llm.bind_tools([save_order_tool])

    response = llm_with_tools.invoke([
        SystemMessage(content=build_system_prompt(state["business_id"])),
        *state["messages"]
    ])

    # Did Claude call the tool?
    tool_calls = [b for b in response.content if hasattr(b, "type") and b.type == "tool_use"]

    if tool_calls:
        extracted = tool_calls[0].input
        return {
            "messages": [response],
            "extracted_order": extracted,
            "missing_fields": [],
        }
    else:
        # Claude replied with a question — parse which fields are still missing
        missing = detect_missing_fields(state["extracted_order"], response.content)
        return {
            "messages": [response],
            "missing_fields": missing,
        }


# ── Conditional edge router ───────────────────────────────────────────────────
def route_after_extraction(state: OrderState) -> str:
    if state.get("extracted_order") and not state.get("missing_fields"):
        return "save_to_db"
    return "ask_clarification"


# ── Node 2: ask_clarification ─────────────────────────────────────────────────
# The last assistant message IS the clarifying question (set by extract_order).
# This node just surfaces it as the reply_text so the webhook can send it.

def ask_clarification_node(state: OrderState) -> dict:
    last_ai_message = next(
        m for m in reversed(state["messages"]) if m.type == "ai"
    )
    return { "reply_text": last_ai_message.content }


# ── Node 3: save_to_db ────────────────────────────────────────────────────────
async def save_to_db_node(state: OrderState) -> dict:
    order = state["extracted_order"]
    customer = await db.upsert_customer(state["phone_number"], order["customer_name"], state["business_id"])
    saved   = await db.create_order(customer["id"], order, state["business_id"])
    ws.notify_dashboard("order:new", await db.get_order_with_items(saved["id"]))
    return { "order_id": saved["id"] }


# ── Node 4: assign_driver ─────────────────────────────────────────────────────
async def assign_driver_node(state: OrderState) -> dict:
    await assignment_service.assign_order(state["order_id"], state["business_id"])
    return {}


# ── Node 5: send_confirmation ─────────────────────────────────────────────────
async def send_confirmation_node(state: OrderState) -> dict:
    order = await db.get_order_with_items(state["order_id"])
    item_list = ", ".join(f"{i['item_name']} x{i['quantity']}" for i in order["items"])
    reply = (
        f"Order #{order['id']} confirmed!\n"
        f"Items: {item_list}\n"
        f"Delivering to: {order['delivery_address']}\n"
        f"Your driver will be on the way shortly."
    )
    return { "reply_text": reply }
```

### Invoking the graph per webhook call

```python
# thread_id ties all messages from one phone to one graph thread
thread_id = f"{business_id}:{from_phone}"
config    = { "configurable": { "thread_id": thread_id } }

# Append incoming message to state and run
result = await app.ainvoke(
    { "messages": [HumanMessage(content=message_body)] },
    config=config
)

reply = result["reply_text"]
```

LangGraph automatically loads the existing thread state (conversation history, partially extracted order) from the checkpointer on each invocation. No manual history management required.

### System prompt (template — customised per business type)

```
You are the order-taking assistant for {business_name}, a {business_type}.

Rules:
1. Extract from the customer message: name, delivery address, items and quantities.
2. If ALL fields are present, call save_order immediately.
3. If a field is missing, ask ONLY for that one missing field. Never ask multiple questions at once.
4. Keep replies short — this is WhatsApp.
5. After saving, the system will send a confirmation automatically.
6. Never invent information the customer did not provide.
7. Be polite and warm. If a customer seems confused, gently guide them.

Business-specific context: {business_context}
```

### Tool definition

```python
from langchain_core.tools import tool

@tool
def save_order(
    customer_name: str,
    delivery_address: str,
    items: list[dict],        # [{ "item_name": str, "quantity": int, "unit_notes"?: str }]
    notes: str | None = None
) -> dict:
    """
    Call this only when ALL required fields are confirmed.
    Required: customer_name, delivery_address, at least one item with quantity.
    """
    # Tool body is intentionally empty — the graph node handles actual persistence.
    # Returning the input signals to the router that extraction is complete.
    return { "status": "ready_to_save", "data": { "customer_name": customer_name, "delivery_address": delivery_address, "items": items, "notes": notes } }
```

### Handling ambiguity

| Situation | Agent behaviour |
|---|---|
| Customer says "same as yesterday" | Ask for the specific items — no order history lookup in Phase 1 |
| Multiple items mentioned unclearly | Confirm each item back: "Just to confirm: Panadol x2 and Brufen x1?" |
| Address is vague ("near Packages Mall") | Ask: "Could you give the full street address?" |
| Customer writes in Urdu/mixed language | Claude handles this natively — no special handling required |
| Customer sends a voice note | Twilio transcribes it; treat transcript as the message body |
| LangGraph thread TTL exceeded | Thread state expired; agent starts fresh and re-asks for all fields |

### Conversation state persistence

| Phase | Checkpointer | Behaviour |
|---|---|---|
| Phase 1 | `MemorySaver` (in-memory) | Lost on server restart; fine for MVP |
| Phase 2 | `PostgresSaver` (langgraph-checkpoint-postgres) | Survives restarts, scales to multiple workers |

Switching from `MemorySaver` to `PostgresSaver` requires changing one line and running the checkpoint schema migration. No graph logic changes.

```python
# Phase 1
from langgraph.checkpoint.memory import MemorySaver
checkpointer = MemorySaver()

# Phase 2 — drop-in replacement
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
checkpointer = await AsyncPostgresSaver.from_conn_string(os.environ["DATABASE_URL"])
await checkpointer.setup()   # creates checkpoint tables if not exist
```

---

## 10. Driver Assignment Logic

### Algorithm: fewest active orders

```sql
SELECT * FROM drivers
WHERE business_id = $1
  AND is_active = TRUE
ORDER BY active_order_count ASC, id ASC
LIMIT 1;
```

- `active_order_count` increments when an order is assigned
- Decrements when an order reaches `delivered` or `cancelled`
- Tie-break: lowest `id` (i.e., first-registered driver)
- If no active drivers: order stays `pending`, dashboard shows an alert

### Manual override

The owner can drag an order to a different driver on the dashboard. This triggers:
1. Decrement old driver's count
2. Increment new driver's count
3. Update `orders.assigned_driver_id`
4. Push new `assignment:new` WebSocket event to new driver
5. Notify new driver via WhatsApp

### Driver availability toggle

Owner can mark a driver as unavailable (sick, off-shift) from the dashboard. Unavailable drivers are excluded from auto-assignment. Their active orders are not automatically reassigned — the owner handles that manually.

---

## 11. Real-Time Layer

### WebSocket server

Built with the `websockets` Python library (matches the FastAPI/Python backend).

```
/ws?type=dashboard&token=<token>  → receives all events for this business
/ws?type=driver&driverId=<id>     → receives only events for this driver
```

Clients are tagged on connect with `clientType` and `driverId`. Heartbeat ping/pong every 30 seconds drops dead connections.

### Event flow for a new order

```
1. LangGraph save_to_db node runs
2. db.create_order() completes
3. ws.notify_dashboard('order:new', full_order)     ← dashboard updates live
4. assign_driver node runs
5. db.update_order_status('assigned')
6. ws.notify_dashboard('order:assigned', {...})     ← dashboard shows driver name
7. ws.notify_driver(driver_id, 'assignment:new', full_order)  ← driver card appears
8. twilio.send_whatsapp(driver, ...)                ← fallback message to driver
```

### Reconnection

Clients implement exponential backoff reconnect (1s → 2s → 4s → max 30s). On reconnect, client calls `GET /api/orders` to resync state — WebSocket only carries deltas.

---

## 12. Frontend Screens

### Owner Dashboard (React SPA)

**Screen 1 — Live Orders Board**

```
┌─────────────────────────────────────────────────────────────┐
│  [Logo]  MediQuick Dashboard        ● 3 active  [Drivers ▼] │
├──────────────┬──────────────┬───────────────┬───────────────┤
│   PENDING    │   ASSIGNED   │  IN TRANSIT   │   DELIVERED   │
│  ┌────────┐  │  ┌────────┐  │  ┌─────────┐  │  ┌─────────┐ │
│  │ #1042  │  │  │ #1041  │  │  │  #1039  │  │  │  #1038  │ │
│  │ Ali    │  │  │ Sara   │  │  │  Khalid │  │  │  Amna   │ │
│  │ 3 meds │  │  │ 1 item │  │  │  2 meds │  │  │  Done ✓ │ │
│  │ 2min   │  │  │ Ahmed  │  │  │  Bilal  │  │  └─────────┘ │
│  └────────┘  │  └────────┘  │  └─────────┘  │               │
└──────────────┴──────────────┴───────────────┴───────────────┘
```

- Kanban columns for each order status
- Cards show: order ID, customer name, item count, time since order, assigned driver
- Cards update in real-time via WebSocket — no page refresh needed
- Click a card → slide-in detail panel (full order, customer phone, address + map link)
- Drag card to reassign driver (Phase 2) or use dropdown reassign

**Screen 2 — Drivers Panel (slide-out)**

```
┌──────────────────────────────────┐
│ Drivers                     [×]  │
│                                  │
│ ● Ahmed     2 active   [Off duty]│
│ ● Bilal     1 active   [Off duty]│
│ ○ Usman     0 active   [On duty] │
│                                  │
│            [+ Add driver]        │
└──────────────────────────────────┘
```

**Screen 3 — Order History (Phase 2)**
- Date range filter, search by customer name/phone
- CSV export
- Order detail view

### Driver App (Mobile-first web app)

**Screen 1 — Active Jobs**

```
┌────────────────────────┐
│  Your deliveries (2)   │
│                        │
│ ┌────────────────────┐ │
│ │ Order #1041        │ │
│ │ Sara Malik         │ │
│ │ House 5, DHA Ph 6  │ │
│ │ ─────────────────  │ │
│ │ • Panadol x2       │ │
│ │ • Brufen 400mg x1  │ │
│ │                    │ │
│ │ [📍 Open in Maps]  │ │
│ │ [☑ Mark Delivered] │ │
│ └────────────────────┘ │
└────────────────────────┘
```

- One screen, no navigation complexity
- "Open in Maps" generates a `https://maps.google.com/?q=<address>` link
- "Mark Delivered" calls `PATCH /api/orders/:id/status` with `{ status: "delivered" }`
- New assignment pops as a push notification banner (WebSocket)
- Driver login is PIN-based (4 digits) — no email/password friction

---

## 13. WhatsApp Call Handling

> Phase 2 feature. Documented here for planning purposes.

When a customer calls the WhatsApp number:
1. Twilio answers the call with a TwiML `<Say>` greeting
2. Twilio records the message (`<Record>`)
3. Twilio POSTs the recording URL to `/webhook/voice`
4. Backend downloads the audio and sends it to Whisper API for speech-to-text
5. The transcript is injected as a `HumanMessage` into the same LangGraph thread for that phone number
6. Graph runs identically to text — no separate voice handling path
7. If clarification is needed, Twilio Voice TTS reads the reply back

This requires a Twilio Voice-capable number, not just the WhatsApp sandbox.

---

## 14. Tech Stack

### Backend

| Layer | Choice | Why |
|---|---|---|
| Language | Python 3.11+ | Native LangGraph/LangChain ecosystem; most mature SDK |
| Framework | FastAPI | Async-first, matches LangGraph's `ainvoke`, automatic OpenAPI docs |
| Agent framework | LangGraph + LangChain | Stateful graph, built-in checkpointing, clean conditional edges |
| LLM | Anthropic Claude via `langchain-anthropic` (`claude-sonnet-4-20250514`) | Best tool-use accuracy, handles Urdu/mixed-language |
| Database | PostgreSQL 15 | Orders + LangGraph checkpoints in same DB |
| DB driver | `asyncpg` | Async Postgres, matches FastAPI's async model |
| Real-time | `websockets` | Lightweight Python WebSocket server |
| WhatsApp | Twilio (`twilio` Python SDK) | WhatsApp Business API, webhook support |
| Auth | API key (Phase 1) → JWT (Phase 2) | Simple bearer token per business |
| Env | `python-dotenv` | Standard |

### LangGraph-specific packages

| Package | Purpose |
|---|---|
| `langgraph` | Core graph engine |
| `langchain-anthropic` | Claude LLM integration |
| `langchain-core` | Messages, tools, base types |
| `langgraph-checkpoint-postgres` | Phase 2: persistent state in Postgres |

### Frontend (Dashboard)

| Layer | Choice |
|---|---|
| Framework | React 18 |
| Build | Vite |
| Styling | Tailwind CSS |
| State | Zustand (lightweight) |
| Real-time | Native WebSocket API |
| HTTP | Axios |

### Driver App

| Layer | Choice |
|---|---|
| Phase 1 | Mobile-optimised React web app (same Vite build, different route) |
| Phase 2 | React Native (Expo) |

### Infrastructure

| Service | Choice | Notes |
|---|---|---|
| Hosting | Railway or Render | Easy Python deploy, free tier available |
| Database | Supabase (managed Postgres) | Free tier = 500MB, also hosts LangGraph checkpoints |
| Webhook tunnel (dev) | ngrok | Required for Twilio local dev |
| CI/CD | GitHub Actions | Auto-deploy on push to main |

---

## 15. Project Structure

```
/
├── backend/
│   ├── src/
│   │   ├── routes/
│   │   │   ├── webhook.py          # POST /webhook/whatsapp
│   │   │   ├── orders.py           # REST /api/orders
│   │   │   └── drivers.py          # REST /api/drivers
│   │   ├── graph/
│   │   │   ├── state.py            # OrderState TypedDict
│   │   │   ├── nodes.py            # All 5 node functions
│   │   │   ├── tools.py            # save_order tool definition
│   │   │   ├── router.py           # route_after_extraction conditional edge
│   │   │   └── graph.py            # StateGraph assembly + compile
│   │   ├── services/
│   │   │   └── assignment.py       # Driver assignment + WhatsApp notification
│   │   ├── db/
│   │   │   └── queries.py          # All async SQL queries (asyncpg)
│   │   └── realtime/
│   │       └── ws.py               # WebSocket server + typed broadcasts
│   ├── main.py                     # FastAPI app entry point
│   └── requirements.txt
│
├── frontend/
│   ├── src/
│   │   ├── pages/
│   │   │   ├── Dashboard.jsx       # Owner order board
│   │   │   ├── DriverApp.jsx       # Driver job list
│   │   │   └── Login.jsx           # PIN login for drivers
│   │   ├── components/
│   │   │   ├── OrderCard.jsx
│   │   │   ├── OrderDetail.jsx
│   │   │   └── DriverPanel.jsx
│   │   ├── store/
│   │   │   └── orders.js           # Zustand store
│   │   └── lib/
│   │       └── socket.js           # WebSocket client + reconnect logic
│   └── package.json
│
├── schema.sql                      # Full DB schema
├── .env.example                    # All required env vars
└── README.md
```

---

## 16. Development Phases & Milestones

### Phase 1 — Core MVP (6 weeks)

**Week 1 — Foundation**
- [ ] Set up PostgreSQL schema (all 6 tables)
- [ ] Set up FastAPI server with basic routing
- [ ] Connect Twilio WhatsApp sandbox
- [ ] Validate Twilio webhook signature
- [ ] Echo basic TwiML reply to confirm webhook is working
- [ ] Install and verify LangGraph, langchain-anthropic, asyncpg

**Week 2 — LangGraph Agent**
- [ ] Define `OrderState` TypedDict
- [ ] Implement `save_order` tool with LangChain `@tool` decorator
- [ ] Implement `extract_order_node` — Claude with tool binding
- [ ] Implement `route_after_extraction` conditional edge logic
- [ ] Implement `ask_clarification_node`
- [ ] Compile graph with `MemorySaver` checkpointer
- [ ] Test graph in isolation: missing name → ask → missing address → ask → complete → tool fires
- [ ] Test: complete first message → tool fires immediately, no clarification

**Week 3 — Order Pipeline Nodes + DB**
- [ ] Implement `save_to_db_node` — asyncpg upsert customer + create order
- [ ] Implement `assign_driver_node` — fewest active orders query
- [ ] Implement `send_confirmation_node` — build confirmation text
- [ ] Wire webhook route to `app.ainvoke()` with `thread_id`
- [ ] Send WhatsApp message to driver on assignment
- [ ] Handle driver "DONE <id>" reply → mark delivered → notify customer

**Week 4 — Real-Time + REST API**
- [ ] Set up WebSocket server
- [ ] Wire `notify_dashboard()` and `notify_driver()` to graph nodes
- [ ] Implement REST endpoints: `GET /orders`, `GET /orders/:id`, `PATCH /orders/:id/status`
- [ ] Implement REST endpoints: `GET /drivers`, `PATCH /drivers/:id`, `POST /drivers`
- [ ] Basic API key auth middleware

**Week 5 — Frontend**
- [ ] Owner dashboard: Kanban board with 4 status columns
- [ ] Real-time WebSocket client (auto-reconnect)
- [ ] Order detail slide-in panel
- [ ] Driver panel (toggle active/inactive)
- [ ] Driver mobile app: job list, mark delivered, Maps link

**Week 6 — QA & Launch Prep**
- [ ] End-to-end test: customer message → order on board → driver notified → delivered
- [ ] Edge case testing (all scenarios in section 19)
- [ ] Error handling audit
- [ ] Seed at least 2 real business accounts
- [ ] Deploy to Railway/Render
- [ ] Point Twilio webhook to production URL
- [ ] Smoke test on real WhatsApp number

### Phase 2 — Growth (weeks 7–12)

- [ ] Swap `MemorySaver` for `AsyncPostgresSaver` (langgraph-checkpoint-postgres)
- [ ] Multi-business onboarding flow (self-serve signup)
- [ ] WhatsApp Voice call intake → Whisper → same LangGraph graph
- [ ] Order history with search and CSV export
- [ ] Manual driver reassignment on dashboard
- [ ] Customer order tracking link (public status page)
- [ ] JWT-based auth (login for business owner, driver PIN)

### Phase 3 — Scale (month 4+)

- [ ] Native React Native driver app
- [ ] Menu / catalogue management — map free-text to canonical item names
- [ ] Analytics dashboard
- [ ] Multi-language system prompts (Urdu, Arabic)
- [ ] Repeat order shortcut

---

## 17. Environment & Configuration

### Required environment variables

```bash
# ─── Anthropic ────────────────────────────────────────
ANTHROPIC_API_KEY=sk-ant-...

# ─── Twilio ───────────────────────────────────────────
TWILIO_ACCOUNT_SID=ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
TWILIO_AUTH_TOKEN=your_auth_token
TWILIO_WHATSAPP_NUMBER=whatsapp:+14155238886

# ─── Your server ──────────────────────────────────────
# Must be publicly reachable by Twilio
# Use ngrok in development: https://abc123.ngrok.io/webhook/whatsapp
WEBHOOK_URL=https://yourdomain.com/webhook/whatsapp
PORT=8000

# ─── Database ─────────────────────────────────────────
DATABASE_URL=postgresql+asyncpg://user:password@localhost:5432/whatsapp_orders
# Note: asyncpg requires postgresql+asyncpg:// scheme (not postgres://)

# ─── Auth (Phase 2) ───────────────────────────────────
JWT_SECRET=a_very_long_random_secret_here
API_KEY=your_business_api_key
```

### ngrok setup for local development

```bash
# Install ngrok, then:
ngrok http 8000

# Copy the https forwarding URL, e.g.:
# https://abc123.ngrok.io

# Set in .env:
WEBHOOK_URL=https://abc123.ngrok.io/webhook/whatsapp

# In Twilio console → Messaging → WhatsApp Sandbox:
# "When a message comes in": https://abc123.ngrok.io/webhook/whatsapp
# Method: POST
```

### Python environment setup

```bash
python -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate

pip install fastapi uvicorn asyncpg python-dotenv twilio \
            langgraph langchain-anthropic langchain-core \
            langgraph-checkpoint-postgres
```

---

## 18. Security & Compliance

### Twilio signature validation

Every webhook request must have its `X-Twilio-Signature` header verified before processing. Requests that fail validation return HTTP 403 immediately.

```python
from twilio.request_validator import RequestValidator

validator = RequestValidator(os.environ["TWILIO_AUTH_TOKEN"])
is_valid  = validator.validate(
    os.environ["WEBHOOK_URL"],
    form_data,
    request.headers.get("X-Twilio-Signature", "")
)
if not is_valid:
    raise HTTPException(status_code=403, detail="Invalid Twilio signature")
```

### Data sensitivity

- Customer phone numbers and addresses are PII — store only what is necessary
- Do not log message body content to stdout in production
- Database credentials must never be in source code — env vars only
- Use SSL connections to Postgres in production

### LangGraph state security

- LangGraph thread IDs are `{business_id}:{phone}` — never expose raw phone numbers as public identifiers
- `MemorySaver` state lives in process memory — no persistence risk in Phase 1
- In Phase 2, `PostgresSaver` stores full message history in checkpoint tables — treat these tables as sensitive PII and restrict access accordingly

### API security

- All dashboard and driver API endpoints require a bearer token
- Phase 2: JWT with short expiry (1 hour) + refresh token
- Rate limiting: 100 requests per minute per IP
- CORS: whitelist only your frontend domain

---

## 19. Error Handling & Edge Cases

### Webhook errors

| Situation | Handling |
|---|---|
| Twilio sends duplicate webhook (retry) | LangGraph thread_id is idempotent — same message appended twice just adds a duplicate human message; Claude will see it and not re-save |
| Claude / Anthropic API is down | Catch exception, return TwiML: "We're experiencing a brief issue. Please try again." |
| Database write fails in save_to_db node | Raise exception, LangGraph marks node as failed, webhook returns TwiML error. Log full state for debugging. |
| Message body is empty or non-text | Return 200 with empty TwiML — do not invoke graph |
| LangGraph graph error in any node | Catch at webhook level, return generic TwiML error, log graph state dump |

### Assignment errors

| Situation | Handling |
|---|---|
| No active drivers | Order stays `pending`, dashboard shows "Unassigned" badge in red |
| Driver WhatsApp notification fails | Log error, order is still assigned — driver sees it in app |
| Driver does not confirm delivery | Order stays `in_transit`, dashboard shows elapsed time, owner follows up |

### LangGraph-specific edge cases

| Situation | Handling |
|---|---|
| `MemorySaver` lost on server restart (Phase 1) | Customer's next message starts a fresh thread — they may need to re-state their order. Acceptable for MVP. |
| Thread accumulates too many messages (very long conversation) | Add a max-messages guard in `extract_order_node`: if `len(state["messages"]) > 20`, reset thread and reply "Let's start over — what would you like to order?" |
| Two simultaneous messages from same phone | LangGraph's checkpointer uses optimistic locking — second invocation will retry. Acceptable at this scale. |
| Graph compiled with wrong tool schema | Will surface as a tool-call parsing error from Claude. Write a startup test that invokes the graph with a known message and asserts correct tool fire. |

### Conversation edge cases

| Situation | Handling |
|---|---|
| Customer sends second message while awaiting info | LangGraph appends to thread — agent sees full context and continues naturally |
| Customer writes in Urdu/Arabic/mixed | Claude handles multi-language natively |
| Customer sends a voice note | Phase 1: reply asking them to type. Phase 2: Whisper transcription → same graph |
| Customer sends duplicate order quickly | Second message on cleared thread = new order. Owner cancels duplicate from dashboard. |

### Driver app edge cases

| Situation | Handling |
|---|---|
| Driver marks wrong order as delivered | Owner reverts status from dashboard |
| Driver texts "DONE 9999" for nonexistent order | Silently ignored |
| Two drivers text DONE for same order | First wins (idempotent DB update), second gets generic reply |

---

## 20. Testing Strategy

### Unit tests

- `route_after_extraction()` — given various `OrderState` shapes, assert correct routing
- `extract_order_node()` — mock `ChatAnthropic`, test tool-call vs text-reply paths
- `assign_order()` — mock DB, verify correct driver selected across various `active_order_count` distributions
- Twilio signature validation — test with known good and bad signatures

### Graph integration tests

```python
# Test the compiled graph directly — no HTTP, no DB
from src.graph.graph import app as order_graph
from langgraph.checkpoint.memory import MemorySaver

def test_complete_order_in_one_message():
    config = { "configurable": { "thread_id": "test:+923001234567" } }
    result = order_graph.invoke(
        { "messages": [HumanMessage("Panadol x2 for Ali, House 5 DHA Phase 6")],
          "phone_number": "+923001234567", "business_id": 1 },
        config=config
    )
    assert result["extracted_order"]["customer_name"] == "Ali"
    assert result["order_id"] is not None

def test_missing_name_triggers_clarification():
    config = { "configurable": { "thread_id": "test:+923009999999" } }
    result = order_graph.invoke(
        { "messages": [HumanMessage("I want Panadol x2 delivered to House 5 DHA")],
          "phone_number": "+923009999999", "business_id": 1 },
        config=config
    )
    assert result["order_id"] is None
    assert "name" in result["reply_text"].lower()
```

### End-to-end tests (manual for Phase 1)

1. Send "I want Panadol x2 to house 5 DHA" — verify order extracted, driver assigned
2. Send "I want medicine" — verify 3-step clarification flow
3. Send "DONE 42" from driver number — verify order closed, customer notified
4. Toggle driver to inactive — verify next order goes to remaining driver
5. Mark second driver inactive — verify order stays pending, dashboard shows alert
6. Cancel from dashboard — verify status updated, driver notified

---

## 21. Deployment & Infrastructure

### Recommended stack (low cost, production-ready)

| Service | Tier | Monthly cost |
|---|---|---|
| Railway (backend — Python/FastAPI) | Starter | ~$5 |
| Supabase (Postgres — orders + checkpoints) | Free | $0 |
| Vercel (frontend — React) | Hobby | $0 |
| Twilio WhatsApp | Pay-as-go | ~$0.005/message |
| Anthropic API | Pay-as-go | ~$0.003/order |

Total: approximately **$5–10/month** plus usage.

### Deployment checklist

```bash
# 1. Run schema migration
psql $DATABASE_URL < schema.sql

# 2. Phase 2 only: run LangGraph checkpoint migration
python -c "
import asyncio
from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
async def setup():
    cp = await AsyncPostgresSaver.from_conn_string(os.environ['DATABASE_URL'])
    await cp.setup()
asyncio.run(setup())
"

# 3. Set all environment variables on Railway

# 4. Deploy backend
git push railway main

# 5. Update Twilio webhook URL to production
# Twilio Console → Messaging → WhatsApp → Sandbox settings
# "When a message comes in": https://yourapp.railway.app/webhook/whatsapp

# 6. Deploy frontend
vercel --prod

# 7. Smoke test with a real WhatsApp message
```

### CI/CD (GitHub Actions)

```yaml
on:
  push:
    branches: [main]
jobs:
  test-and-deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-python@v4
        with: { python-version: "3.11" }
      - run: pip install -r backend/requirements.txt
      - run: pytest backend/tests/
      - run: railway up
```

### Monitoring

- Railway captures all stdout/stderr logs
- Add a `GET /health` endpoint that checks DB connectivity and returns `{ "status": "ok", "graph": "compiled" }`
- Set up free UptimeRobot monitor on `/health`
- Log all unhandled exceptions with full LangGraph state dump for debugging

---

## 22. Cost Estimate

### Per-message costs (Anthropic + Twilio)

| Scenario | Claude tokens | Twilio messages | Total cost |
|---|---|---|---|
| Complete order (1 message) | ~500 tokens | 2 (receive + reply) | ~$0.004 |
| Order needing 2 clarifications | ~1,200 tokens | 6 messages | ~$0.010 |
| Driver assignment notification | — | 1 message | ~$0.003 |
| Delivery confirmation to customer | — | 1 message | ~$0.001 |

**Rough cost per completed order: $0.01–0.02**

### Monthly estimate for a small pharmacy (50 orders/day)

| Item | Monthly cost |
|---|---|
| Server (Railway) | $5 |
| Database (Supabase free) | $0 |
| Claude API (50 × 30 × $0.015) | $22 |
| Twilio (50 × 30 × 8 messages × $0.005) | $60 |
| **Total** | **~$87/month** |

A business doing 50 orders/day paying ~$90/month to replace a manual receptionist workflow is a strong value proposition.

---

## 23. Future Roadmap

| Feature | Phase | Notes |
|---|---|---|
| Voice call intake | 2 | Twilio Voice + Whisper → injected into same LangGraph thread |
| PostgresSaver checkpoints | 2 | One-line swap from MemorySaver, enables multi-worker deploys |
| Customer tracking link | 2 | Public `yourbiz.com/track/1042` status page |
| Menu / catalogue upload | 3 | Owner uploads menu; agent maps free-text to canonical names |
| Repeat order | 3 | "Same as last time" — query last order for this phone |
| Revenue analytics | 3 | Orders/day, average value, busiest hours |
| Driver earnings | 3 | Deliveries per driver, payout calculator |
| Inventory alerts | 3 | Trigger alert if item ordered > N times today |
| Multi-language prompts | 3 | Business-level language setting (Urdu, Arabic) |
| Native driver app | 3 | React Native (Expo) — push notifications, maps SDK |
| LangGraph human-in-the-loop | 3 | Owner can intercept and edit an extracted order before it saves |
| POS integration | 4 | Sync orders to Square, Shopify, etc. |

---

## 24. Open Questions & Decisions

| Question | Current decision | Revisit when |
|---|---|---|
| JS vs Python for backend? | **Python** — LangGraph Python SDK is significantly more mature than JS | If team is JS-only and cannot use Python |
| MemorySaver vs PostgresSaver? | MemorySaver (Phase 1) | Phase 2 launch — swap before going multi-tenant at scale |
| Should LangGraph thread TTL be enforced? | Not enforced (MemorySaver clears on restart naturally) | Phase 2 — add explicit TTL key in Postgres checkpointer |
| Should drivers authenticate? | PIN (4 digits) | Phase 2 — move to phone-number OTP |
| How to onboard multiple businesses? | Manual seed in DB | Phase 2 — self-serve signup page |
| WhatsApp Business API approval? | Twilio sandbox (test only) | Pre-launch — must apply for WhatsApp Business API through Twilio |
| What if a customer sends a prescription photo? | Not handled in Phase 1 | Phase 3 — pass image URL to Claude vision via LangChain `HumanMessage` with image content |
| Should cancelled orders be deletable? | Soft delete (status = 'cancelled') | Never hard-delete; keep for audit |
| Multi-driver businesses (10+ drivers)? | Works as-is | >10 drivers → consider zone-based routing |
| Should owner get WhatsApp alert when no driver available? | Dashboard badge only | Phase 2 — add Twilio message to owner |

---

*Last updated: June 2026*
*Stack: Python · FastAPI · LangGraph · LangChain · Claude · PostgreSQL · React · Twilio*
*Status: Ready for development*
