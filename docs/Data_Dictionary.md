# Data Dictionary — Order Automation System

This document provides a detailed description of all data entities, attributes, data types, and constraints used in the Order Automation System. It serves as the **single source of truth** for database schema definitions.

**Database:** PostgreSQL 17 (hosted on Supabase)  
**Schema:** `public`  
**Total Entities:** 12

---

## Table of Contents

1. [profiles](#1-profiles)
2. [organizations](#2-organizations)
3. [organization_members](#3-organization_members)
4. [organization_settings](#4-organization_settings)
5. [invitations](#5-invitations)
6. [orders](#6-orders)
7. [order_items](#7-order_items)
8. [order_drafts](#8-order_drafts)
9. [drivers](#9-drivers)
10. [assignments](#10-assignments)
11. [events](#11-events)
12. [call_transcripts](#12-call_transcripts)

---

## 1. profiles

**Description:** Stores user profile information. A profile is automatically created via a database trigger (`handle_new_user`) whenever a new user signs up through Supabase Auth. Each profile maps 1:1 to a `auth.users` record.

**Row Level Security:** Enabled — users can only view and update their own profile.

| #   | Attribute              | Data Type     | Nullable | Default                  | Constraints                                 | Description                                                                  |
| --- | ---------------------- | ------------- | -------- | ------------------------ | ------------------------------------------- | ---------------------------------------------------------------------------- |
| 1   | `id`                   | `uuid`        | NO       | —                        | PK, FK → `auth.users(id)` ON DELETE CASCADE | Unique identifier, references the Supabase Auth user ID                      |
| 2   | `email`                | `text`        | NO       | —                        | UNIQUE                                      | User's email address, must be unique across all profiles                     |
| 3   | `full_name`            | `text`        | YES      | `NULL`                   | —                                           | User's full display name; defaults to email prefix if not provided at signup |
| 4   | `onboarding_completed` | `boolean`     | YES      | `false`                  | —                                           | Whether the user has completed the organization onboarding flow              |
| 5   | `created_at`           | `timestamptz` | NO       | `timezone('utc', now())` | —                                           | Timestamp when the profile was created (UTC)                                 |
| 6   | `updated_at`           | `timestamptz` | NO       | `timezone('utc', now())` | —                                           | Timestamp of the last profile update (UTC)                                   |

---

## 2. organizations

**Description:** Represents a business organization. Each organization has an owner, a unique slug for URL-friendly identification, and serves as the top-level tenant for multi-tenancy. All orders, drivers, and settings are scoped to an organization.

**Row Level Security:** Enabled.

| #   | Attribute    | Data Type     | Nullable | Default             | Constraints           | Description                                                |
| --- | ------------ | ------------- | -------- | ------------------- | --------------------- | ---------------------------------------------------------- |
| 1   | `id`         | `uuid`        | NO       | `gen_random_uuid()` | PK                    | Unique identifier for the organization                     |
| 2   | `name`       | `text`        | NO       | —                   | NOT NULL              | Display name of the organization (e.g., "Acme Deliveries") |
| 3   | `slug`       | `text`        | NO       | —                   | UNIQUE, NOT NULL      | URL-friendly unique identifier (e.g., "acme-deliveries")   |
| 4   | `owner_id`   | `uuid`        | YES      | —                   | FK → `auth.users(id)` | The user who owns/created this organization                |
| 5   | `created_at` | `timestamptz` | NO       | `now()`             | NOT NULL              | Timestamp when the organization was created                |
| 6   | `updated_at` | `timestamptz` | NO       | `now()`             | NOT NULL              | Timestamp of the last organization update                  |

---

## 3. organization_members

**Description:** Junction table that establishes the many-to-many relationship between users (profiles) and organizations. Each record represents a user's membership in an organization with a specific role.

**Row Level Security:** Enabled.

| #   | Attribute         | Data Type     | Nullable | Default             | Constraints                        | Description                                                                |
| --- | ----------------- | ------------- | -------- | ------------------- | ---------------------------------- | -------------------------------------------------------------------------- |
| 1   | `id`              | `uuid`        | NO       | `gen_random_uuid()` | PK                                 | Unique identifier for the membership record                                |
| 2   | `organization_id` | `uuid`        | NO       | —                   | FK → `organizations(id)`, NOT NULL | The organization this membership belongs to                                |
| 3   | `user_id`         | `uuid`        | NO       | —                   | FK → `auth.users(id)`, NOT NULL    | The user who is a member of the organization                               |
| 4   | `role`            | `text`        | NO       | `'member'`          | NOT NULL                           | The user's role within the organization (e.g., "owner", "admin", "member") |
| 5   | `created_at`      | `timestamptz` | YES      | `now()`             | —                                  | Timestamp when the membership was created                                  |

---

## 4. organization_settings

**Description:** Stores configuration settings for each organization as a flexible JSONB object. This allows different organizations to have custom behavior without schema changes. One settings record per organization.

**Row Level Security:** Enabled.

| #   | Attribute         | Data Type     | Nullable | Default             | Constraints                        | Description                                                                                                                        |
| --- | ----------------- | ------------- | -------- | ------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `id`              | `uuid`        | NO       | `gen_random_uuid()` | PK                                 | Unique identifier for the settings record                                                                                          |
| 2   | `organization_id` | `uuid`        | NO       | —                   | FK → `organizations(id)`, NOT NULL | The organization these settings belong to                                                                                          |
| 3   | `settings`        | `jsonb`       | YES      | `'{}'::jsonb`       | —                                  | Flexible JSON object storing organization-specific configuration (e.g., notification preferences, business hours, WhatsApp number) |
| 4   | `created_at`      | `timestamptz` | YES      | `now()`             | —                                  | Timestamp when the settings were created                                                                                           |
| 5   | `updated_at`      | `timestamptz` | YES      | `now()`             | —                                  | Timestamp of the last settings update                                                                                              |

---

## 5. invitations

**Description:** Manages team invitations sent by organization admins to invite new users. Tracks the invitation lifecycle from pending to accepted/expired.

**Row Level Security:** Enabled.

| #   | Attribute         | Data Type     | Nullable | Default             | Constraints                        | Description                                                               |
| --- | ----------------- | ------------- | -------- | ------------------- | ---------------------------------- | ------------------------------------------------------------------------- |
| 1   | `id`              | `uuid`        | NO       | `gen_random_uuid()` | PK                                 | Unique identifier for the invitation                                      |
| 2   | `organization_id` | `uuid`        | NO       | —                   | FK → `organizations(id)`, NOT NULL | The organization the user is being invited to                             |
| 3   | `email`           | `text`        | NO       | —                   | NOT NULL                           | Email address of the invited person                                       |
| 4   | `role`            | `text`        | YES      | `'member'`          | —                                  | The role assigned upon acceptance (e.g., "admin", "member")               |
| 5   | `status`          | `text`        | YES      | `'pending'`         | —                                  | Current status of the invitation (e.g., "pending", "accepted", "expired") |
| 6   | `invited_by`      | `uuid`        | YES      | —                   | FK → `auth.users(id)`              | The user who sent the invitation                                          |
| 7   | `created_at`      | `timestamptz` | YES      | `now()`             | —                                  | Timestamp when the invitation was created                                 |
| 8   | `expires_at`      | `timestamptz` | YES      | —                   | —                                  | Timestamp when the invitation expires and is no longer valid              |

---

## 6. orders

**Description:** The core entity of the system. Stores all delivery order information including customer details, pickup and drop-off locations with GPS coordinates, item manifest, time windows for scheduling, and delivery status. Uses a human-readable auto-incrementing `order_number` alongside the UUID primary key.

**Row Level Security:** Enabled — all authenticated users can read, create, and update orders.

**Triggers:**

- `update_orders_updated_at` — Automatically sets `updated_at` to `NOW()` on every update.

| #   | Attribute                   | Data Type       | Nullable | Default                              | Constraints                                                                                                 | Description                                                                    |
| --- | --------------------------- | --------------- | -------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| 1   | `id`                        | `uuid`          | NO       | `gen_random_uuid()`                  | PK                                                                                                          | Unique identifier for the order                                                |
| 2   | `order_number`              | `integer`       | NO       | `nextval('orders_order_number_seq')` | UNIQUE, NOT NULL                                                                                            | Human-readable sequential order number (auto-increment)                        |
| 3   | `status`                    | `text`          | NO       | `'pending'`                          | CHECK (status IN ('pending', 'confirmed', 'assigned', 'picked_up', 'in_transit', 'delivered', 'cancelled')) | Current delivery status of the order                                           |
| 4   | `customer_name`             | `text`          | NO       | —                                    | NOT NULL                                                                                                    | Full name of the customer who placed the order                                 |
| 5   | `customer_phone`            | `text`          | NO       | —                                    | NOT NULL                                                                                                    | Customer's phone number for contact/notifications                              |
| 6   | `customer_email`            | `text`          | YES      | `NULL`                               | —                                                                                                           | Customer's email address (optional)                                            |
| 7   | `pickup_address`            | `text`          | NO       | —                                    | NOT NULL                                                                                                    | Full text address for the pickup location                                      |
| 8   | `pickup_lat`                | `numeric(10,8)` | YES      | `NULL`                               | —                                                                                                           | Latitude coordinate of the pickup location                                     |
| 9   | `pickup_lng`                | `numeric(11,8)` | YES      | `NULL`                               | —                                                                                                           | Longitude coordinate of the pickup location                                    |
| 10  | `pickup_contact_name`       | `text`          | YES      | `NULL`                               | —                                                                                                           | Name of the contact person at the pickup location                              |
| 11  | `pickup_contact_phone`      | `text`          | YES      | `NULL`                               | —                                                                                                           | Phone number of the contact person at the pickup location                      |
| 12  | `dropoff_address`           | `text`          | NO       | —                                    | NOT NULL                                                                                                    | Full text address for the drop-off/delivery location                           |
| 13  | `dropoff_lat`               | `numeric(10,8)` | YES      | `NULL`                               | —                                                                                                           | Latitude coordinate of the drop-off location                                   |
| 14  | `dropoff_lng`               | `numeric(11,8)` | YES      | `NULL`                               | —                                                                                                           | Longitude coordinate of the drop-off location                                  |
| 15  | `dropoff_contact_name`      | `text`          | YES      | `NULL`                               | —                                                                                                           | Name of the contact person at the drop-off location                            |
| 16  | `dropoff_contact_phone`     | `text`          | YES      | `NULL`                               | —                                                                                                           | Phone number of the contact person at the drop-off location                    |
| 17  | `items`                     | `jsonb`         | NO       | `'[]'::jsonb`                        | NOT NULL                                                                                                    | Array of item objects stored as JSONB (e.g., `[{"name": "Widget", "qty": 2}]`) |
| 18  | `pickup_time_window_start`  | `timestamptz`   | YES      | `NULL`                               | —                                                                                                           | Earliest time for pickup                                                       |
| 19  | `pickup_time_window_end`    | `timestamptz`   | YES      | `NULL`                               | —                                                                                                           | Latest time for pickup                                                         |
| 20  | `dropoff_time_window_start` | `timestamptz`   | YES      | `NULL`                               | —                                                                                                           | Earliest time for delivery                                                     |
| 21  | `dropoff_time_window_end`   | `timestamptz`   | YES      | `NULL`                               | —                                                                                                           | Latest time for delivery                                                       |
| 22  | `special_instructions`      | `text`          | YES      | `NULL`                               | —                                                                                                           | Customer-facing special instructions for the delivery                          |
| 23  | `internal_notes`            | `text`          | YES      | `NULL`                               | —                                                                                                           | Internal notes visible only to staff/admins                                    |
| 24  | `assigned_driver_id`        | `uuid`          | YES      | `NULL`                               | FK → `auth.users(id)`                                                                                       | The driver currently assigned to this order                                    |
| 25  | `organization_id`           | `uuid`          | YES      | `NULL`                               | FK → `organizations(id)`                                                                                    | The organization this order belongs to                                         |
| 26  | `created_at`                | `timestamptz`   | NO       | `now()`                              | NOT NULL                                                                                                    | Timestamp when the order was created                                           |
| 27  | `updated_at`                | `timestamptz`   | NO       | `now()`                              | NOT NULL                                                                                                    | Timestamp of the last order update (auto-updated via trigger)                  |

**Indexes:**

| Index Name                   | Columns                      | Type   | Condition                                                                       |
| ---------------------------- | ---------------------------- | ------ | ------------------------------------------------------------------------------- |
| `idx_orders_status_created`  | `status, created_at DESC`    | B-tree | —                                                                               |
| `idx_orders_status`          | `status`                     | B-tree | WHERE status NOT IN ('delivered', 'cancelled')                                  |
| `idx_orders_created_at`      | `created_at DESC`            | B-tree | —                                                                               |
| `idx_orders_order_number`    | `order_number`               | B-tree | —                                                                               |
| `idx_orders_customer_phone`  | `customer_phone`             | B-tree | —                                                                               |
| `idx_orders_customer_name`   | `LOWER(customer_name)`       | B-tree | —                                                                               |
| `idx_orders_assigned_driver` | `assigned_driver_id, status` | B-tree | WHERE assigned_driver_id IS NOT NULL                                            |
| `idx_orders_pickup_time`     | `pickup_time_window_start`   | B-tree | WHERE pickup_time_window_start IS NOT NULL                                      |
| `idx_orders_items_gin`       | `items`                      | GIN    | —                                                                               |
| `idx_active_orders`          | `status, created_at DESC`    | B-tree | WHERE status IN ('pending', 'confirmed', 'assigned', 'picked_up', 'in_transit') |

---

## 7. order_items

**Description:** Stores individual line items within an order. While the `orders` table has a JSONB `items` field for quick access, this normalized table supports detailed item-level queries, reporting, and future features such as item-level pricing and tracking.

**Row Level Security:** Enabled.

| #   | Attribute         | Data Type     | Nullable | Default             | Constraints              | Description                                                     |
| --- | ----------------- | ------------- | -------- | ------------------- | ------------------------ | --------------------------------------------------------------- |
| 1   | `id`              | `uuid`        | NO       | `gen_random_uuid()` | PK                       | Unique identifier for the order item                            |
| 2   | `order_id`        | `uuid`        | YES      | —                   | FK → `orders(id)`        | The parent order this item belongs to                           |
| 3   | `name`            | `text`        | YES      | —                   | —                        | Name/description of the item                                    |
| 4   | `quantity`        | `integer`     | YES      | —                   | —                        | Number of units of this item                                    |
| 5   | `price`           | `numeric`     | YES      | —                   | —                        | Unit price of the item                                          |
| 6   | `notes`           | `text`        | YES      | —                   | —                        | Additional notes or special instructions for this specific item |
| 7   | `organization_id` | `uuid`        | YES      | —                   | FK → `organizations(id)` | The organization this item belongs to                           |
| 8   | `created_at`      | `timestamptz` | YES      | `now()`             | —                        | Timestamp when the item record was created                      |

---

## 8. order_drafts

**Description:** Stores draft orders received via WhatsApp (Twilio integration). When a customer sends a message via WhatsApp, the system parses it and creates a draft. An admin can then review, modify, and approve the draft, which converts it into a full order in the `orders` table.

**Row Level Security:** Enabled.

| #   | Attribute         | Data Type     | Nullable | Default             | Constraints              | Description                                                |
| --- | ----------------- | ------------- | -------- | ------------------- | ------------------------ | ---------------------------------------------------------- |
| 1   | `id`              | `uuid`        | NO       | `gen_random_uuid()` | PK                       | Unique identifier for the draft                            |
| 2   | `customer_phone`  | `text`        | YES      | —                   | —                        | Customer's phone number (from WhatsApp sender)             |
| 3   | `customer_name`   | `text`        | YES      | —                   | —                        | Customer's name (extracted or looked up from phone number) |
| 4   | `items`           | `jsonb`       | YES      | `'[]'::jsonb`       | —                        | Parsed items from the customer's message as a JSONB array  |
| 5   | `status`          | `text`        | YES      | `'pending'`         | —                        | Draft status: "pending", "approved", or "rejected"         |
| 6   | `raw_message`     | `text`        | YES      | —                   | —                        | The original unprocessed WhatsApp message text             |
| 7   | `organization_id` | `uuid`        | YES      | —                   | FK → `organizations(id)` | The organization this draft belongs to                     |
| 8   | `created_at`      | `timestamptz` | YES      | `now()`             | —                        | Timestamp when the draft was created                       |
| 9   | `updated_at`      | `timestamptz` | YES      | `now()`             | —                        | Timestamp of the last draft update                         |

---

## 9. drivers

**Description:** Stores driver information including contact details, vehicle information, and availability status. Each driver may optionally be linked to a Supabase Auth user account for login access via the Driver App.

**Row Level Security:** Enabled.

| #   | Attribute         | Data Type     | Nullable | Default             | Constraints              | Description                                                        |
| --- | ----------------- | ------------- | -------- | ------------------- | ------------------------ | ------------------------------------------------------------------ |
| 1   | `id`              | `uuid`        | NO       | `gen_random_uuid()` | PK                       | Unique identifier for the driver                                   |
| 2   | `user_id`         | `uuid`        | YES      | —                   | FK → `auth.users(id)`    | Associated auth user ID (for driver app login)                     |
| 3   | `name`            | `text`        | YES      | —                   | —                        | Driver's full name                                                 |
| 4   | `phone`           | `text`        | YES      | —                   | —                        | Driver's phone number                                              |
| 5   | `email`           | `text`        | YES      | —                   | —                        | Driver's email address                                             |
| 6   | `status`          | `text`        | YES      | `'available'`       | —                        | Current availability status (e.g., "available", "busy", "offline") |
| 7   | `vehicle_type`    | `text`        | YES      | —                   | —                        | Type of vehicle (e.g., "bike", "car", "van", "truck")              |
| 8   | `license_plate`   | `text`        | YES      | —                   | —                        | Vehicle license plate number                                       |
| 9   | `organization_id` | `uuid`        | YES      | —                   | FK → `organizations(id)` | The organization this driver belongs to                            |
| 10  | `created_at`      | `timestamptz` | YES      | `now()`             | —                        | Timestamp when the driver record was created                       |
| 11  | `updated_at`      | `timestamptz` | YES      | `now()`             | —                        | Timestamp of the last driver record update                         |

---

## 10. assignments

**Description:** Records the assignment of a driver to an order. Supports an approval workflow where a driver can accept or reject an assignment. Tracks who made the assignment and the reason for selection.

**Row Level Security:** Enabled.

| #   | Attribute         | Data Type     | Nullable | Default             | Constraints                                                        | Description                                                                         |
| --- | ----------------- | ------------- | -------- | ------------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| 1   | `id`              | `uuid`        | NO       | `gen_random_uuid()` | PK                                                                 | Unique identifier for the assignment                                                |
| 2   | `order_id`        | `uuid`        | YES      | —                   | FK → `orders(id)`                                                  | The order being assigned                                                            |
| 3   | `driver_id`       | `uuid`        | YES      | —                   | FK → `drivers(id)`                                                 | The driver being assigned to the order                                              |
| 4   | `assigned_by`     | `text`        | NO       | —                   | NOT NULL                                                           | Identifier of who made the assignment (admin name or "system")                      |
| 5   | `reason`          | `text`        | YES      | —                   | —                                                                  | Reason for selecting this driver (e.g., "nearest available", "customer preference") |
| 6   | `status`          | `text`        | YES      | `'pending'`         | CHECK (status IN ('pending', 'accepted', 'rejected', 'completed')) | Current status of the assignment                                                    |
| 7   | `organization_id` | `uuid`        | YES      | —                   | FK → `organizations(id)`                                           | The organization this assignment belongs to                                         |
| 8   | `created_at`      | `timestamptz` | YES      | `now()`             | —                                                                  | Timestamp when the assignment was created                                           |
| 9   | `updated_at`      | `timestamptz` | YES      | `now()`             | —                                                                  | Timestamp of the last assignment update                                             |

---

## 11. events

**Description:** An append-only event log that records all significant actions within the system. Used for audit trails, activity feeds, and order history timelines. Each event is linked to an order and captures the event type, who performed it, and additional metadata.

**Row Level Security:** Enabled.

| #   | Attribute         | Data Type     | Nullable | Default             | Constraints              | Description                                                                               |
| --- | ----------------- | ------------- | -------- | ------------------- | ------------------------ | ----------------------------------------------------------------------------------------- |
| 1   | `id`              | `uuid`        | NO       | `gen_random_uuid()` | PK                       | Unique identifier for the event                                                           |
| 2   | `order_id`        | `uuid`        | YES      | —                   | FK → `orders(id)`        | The order this event is associated with                                                   |
| 3   | `event_type`      | `text`        | NO       | —                   | NOT NULL                 | Type of event (e.g., "order_created", "status_changed", "driver_assigned", "delivered")   |
| 4   | `metadata`        | `jsonb`       | YES      | `'{}'::jsonb`       | —                        | Additional context as JSON (e.g., `{"from_status": "pending", "to_status": "confirmed"}`) |
| 5   | `performed_by`    | `text`        | YES      | —                   | —                        | Identifier of who triggered the event (user email, "system", "twilio")                    |
| 6   | `organization_id` | `uuid`        | YES      | —                   | FK → `organizations(id)` | The organization this event belongs to                                                    |
| 7   | `created_at`      | `timestamptz` | YES      | `now()`             | —                        | Timestamp when the event occurred                                                         |

---

## 12. call_transcripts

**Description:** Stores transcriptions of Twilio voice calls. When a customer calls the business, Twilio records and transcribes the call. The transcript is stored here for reference and can be used to create order drafts automatically.

**Row Level Security:** Enabled.

| #   | Attribute         | Data Type     | Nullable | Default             | Constraints              | Description                                                          |
| --- | ----------------- | ------------- | -------- | ------------------- | ------------------------ | -------------------------------------------------------------------- |
| 1   | `id`              | `uuid`        | NO       | `gen_random_uuid()` | PK                       | Unique identifier for the transcript record                          |
| 2   | `call_sid`        | `text`        | YES      | —                   | —                        | Twilio Call SID — unique identifier from Twilio for the call session |
| 3   | `from_number`     | `text`        | YES      | —                   | —                        | Caller's phone number (E.164 format, e.g., "+923001234567")          |
| 4   | `to_number`       | `text`        | YES      | —                   | —                        | Recipient's phone number (the business number)                       |
| 5   | `transcript`      | `text`        | YES      | —                   | —                        | Full text transcription of the call                                  |
| 6   | `status`          | `text`        | YES      | —                   | —                        | Processing status (e.g., "completed", "failed", "processing")        |
| 7   | `duration`        | `integer`     | YES      | —                   | —                        | Duration of the call in seconds                                      |
| 8   | `organization_id` | `uuid`        | YES      | —                   | FK → `organizations(id)` | The organization this call transcript belongs to                     |
| 9   | `created_at`      | `timestamptz` | YES      | `now()`             | —                        | Timestamp when the transcript was stored                             |

---

## Entity Relationship Summary

| Relationship                              | Type                 | Description                                                          |
| ----------------------------------------- | -------------------- | -------------------------------------------------------------------- |
| `profiles` → `organization_members`       | One-to-Many          | A user can be a member of multiple organizations                     |
| `organizations` → `organization_members`  | One-to-Many          | An organization has multiple members                                 |
| `organizations` → `organization_settings` | One-to-One           | Each organization has exactly one settings record                    |
| `organizations` → `invitations`           | One-to-Many          | An organization can have multiple pending invitations                |
| `profiles` → `invitations`                | One-to-Many          | A user can send multiple invitations                                 |
| `orders` → `order_items`                  | One-to-Many          | An order contains multiple line items                                |
| `orders` → `assignments`                  | One-to-Many          | An order can have multiple assignment records (reassignment history) |
| `orders` → `events`                       | One-to-Many          | An order generates multiple events over its lifecycle                |
| `drivers` → `assignments`                 | One-to-Many          | A driver can be assigned to multiple orders                          |
| `profiles` → `drivers`                    | One-to-Zero/One      | A user profile may optionally have a driver record                   |
| `order_drafts` → `orders`                 | Zero/One-to-Zero/One | An approved draft may become a full order                            |
| `call_transcripts` → `order_drafts`       | Zero/One-to-Zero/One | A call transcript may generate an order draft                        |

---

## Status Enumerations

### Order Status Flow

```
pending → confirmed → assigned → picked_up → in_transit → delivered
                                                          ↘ cancelled
```

| Status       | Description                                    |
| ------------ | ---------------------------------------------- |
| `pending`    | Order created, awaiting confirmation           |
| `confirmed`  | Order verified and ready for driver assignment |
| `assigned`   | Driver has been assigned to the order          |
| `picked_up`  | Driver has picked up the items                 |
| `in_transit` | Delivery is in progress                        |
| `delivered`  | Order successfully delivered                   |
| `cancelled`  | Order has been cancelled                       |

### Assignment Status

| Status      | Description                                     |
| ----------- | ----------------------------------------------- |
| `pending`   | Assignment created, waiting for driver response |
| `accepted`  | Driver has accepted the assignment              |
| `rejected`  | Driver has rejected the assignment              |
| `completed` | Delivery completed successfully                 |

### Driver Status

| Status      | Description                             |
| ----------- | --------------------------------------- |
| `available` | Driver is available for new assignments |
| `busy`      | Driver is currently on a delivery       |
| `offline`   | Driver is not active/available          |

### Order Draft Status

| Status     | Description                              |
| ---------- | ---------------------------------------- |
| `pending`  | Draft awaiting admin review              |
| `approved` | Draft approved and converted to an order |
| `rejected` | Draft rejected by admin                  |
