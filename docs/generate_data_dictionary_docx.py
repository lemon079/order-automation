from docx import Document
from docx.shared import Inches, Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn, nsdecls
from docx.oxml import parse_xml

doc = Document()

# ---- Page margins ----
for section in doc.sections:
    section.top_margin = Cm(2.54)
    section.bottom_margin = Cm(2.54)
    section.left_margin = Cm(2.54)
    section.right_margin = Cm(2.54)

# ---- Styles ----
style = doc.styles["Normal"]
font = style.font
font.name = "Calibri"
font.size = Pt(11)


# ---- Helper functions ----
def add_heading(text, level=1):
    h = doc.add_heading(text, level=level)
    for run in h.runs:
        run.font.color.rgb = RGBColor(0x1A, 0x1A, 0x2E)
    return h


def add_para(text, bold=False, italic=False, size=11):
    p = doc.add_paragraph()
    run = p.add_run(text)
    run.bold = bold
    run.italic = italic
    run.font.size = Pt(size)
    return p


def set_cell_shading(cell, color):
    shading_elm = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{color}"/>')
    cell._tc.get_or_add_tcPr().append(shading_elm)


def add_table(headers, rows, col_widths=None):
    table = doc.add_table(rows=1, cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.style = "Table Grid"

    # Header row
    hdr_cells = table.rows[0].cells
    for i, header in enumerate(headers):
        hdr_cells[i].text = header
        for paragraph in hdr_cells[i].paragraphs:
            paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
            for run in paragraph.runs:
                run.bold = True
                run.font.size = Pt(9)
                run.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
        set_cell_shading(hdr_cells[i], "2C3E50")

    # Data rows
    for row_data in rows:
        row_cells = table.add_row().cells
        for i, cell_text in enumerate(row_data):
            row_cells[i].text = str(cell_text)
            for paragraph in row_cells[i].paragraphs:
                for run in paragraph.runs:
                    run.font.size = Pt(9)

    # Set column widths if provided
    if col_widths:
        for row in table.rows:
            for i, width in enumerate(col_widths):
                if i < len(row.cells):
                    row.cells[i].width = Cm(width)

    doc.add_paragraph()  # spacing
    return table


# ============================================================
# TITLE PAGE
# ============================================================
doc.add_paragraph()
doc.add_paragraph()
title = doc.add_paragraph()
title.alignment = WD_ALIGN_PARAGRAPH.CENTER
run = title.add_run("Data Dictionary")
run.bold = True
run.font.size = Pt(28)
run.font.color.rgb = RGBColor(0x1A, 0x1A, 0x2E)

subtitle = doc.add_paragraph()
subtitle.alignment = WD_ALIGN_PARAGRAPH.CENTER
run = subtitle.add_run("Order Automation System")
run.font.size = Pt(18)
run.font.color.rgb = RGBColor(0x2C, 0x3E, 0x50)

doc.add_paragraph()
meta = doc.add_paragraph()
meta.alignment = WD_ALIGN_PARAGRAPH.CENTER
run = meta.add_run(
    "Database: PostgreSQL 17 (Supabase)\nSchema: public\nTotal Entities: 12"
)
run.font.size = Pt(12)
run.font.color.rgb = RGBColor(0x7F, 0x8C, 0x8D)

doc.add_page_break()

# ============================================================
# INTRODUCTION
# ============================================================
add_heading("Introduction", 1)
add_para(
    "This document provides a detailed description of all data entities, attributes, data types, "
    "and constraints used in the Order Automation System. It serves as the single source of truth "
    "for database schema definitions."
)
add_para(
    "The Order Automation System uses a PostgreSQL 17 database hosted on Supabase. All tables reside "
    "in the 'public' schema and use Row Level Security (RLS) for access control. UUIDs are used as "
    "primary keys across all entities, and timestamps are stored in UTC with timezone awareness."
)

# ============================================================
# TABLE OF CONTENTS
# ============================================================
add_heading("Table of Contents", 1)
entities = [
    "profiles",
    "organizations",
    "organization_members",
    "organization_settings",
    "invitations",
    "orders",
    "order_items",
    "order_drafts",
    "drivers",
    "assignments",
    "events",
    "call_transcripts",
]
for i, entity in enumerate(entities, 1):
    add_para(f"{i}. {entity}")

doc.add_page_break()

# ============================================================
# TABLE DEFINITIONS
# ============================================================

# ---- 1. profiles ----
add_heading("1. profiles", 1)
add_para("Description: ", bold=True)
add_para(
    "Stores user profile information. A profile is automatically created via a database trigger "
    "(handle_new_user) whenever a new user signs up through Supabase Auth. Each profile maps 1:1 "
    "to an auth.users record."
)
add_para(
    "Row Level Security: Enabled — users can only view and update their own profile.",
    italic=True,
)

add_table(
    [
        "#",
        "Attribute",
        "Data Type",
        "Nullable",
        "Default",
        "Constraints",
        "Description",
    ],
    [
        [
            "1",
            "id",
            "uuid",
            "NO",
            "—",
            "PK, FK → auth.users(id) ON DELETE CASCADE",
            "Unique identifier, references the Supabase Auth user ID",
        ],
        [
            "2",
            "email",
            "text",
            "NO",
            "—",
            "UNIQUE",
            "User's email address, must be unique across all profiles",
        ],
        ["3", "full_name", "text", "YES", "NULL", "—", "User's full display name"],
        [
            "4",
            "onboarding_completed",
            "boolean",
            "YES",
            "false",
            "—",
            "Whether the user has completed organization onboarding",
        ],
        [
            "5",
            "created_at",
            "timestamptz",
            "NO",
            "timezone('utc', now())",
            "—",
            "Timestamp when the profile was created (UTC)",
        ],
        [
            "6",
            "updated_at",
            "timestamptz",
            "NO",
            "timezone('utc', now())",
            "—",
            "Timestamp of the last profile update (UTC)",
        ],
    ],
    col_widths=[0.7, 2.5, 1.8, 1.2, 2.5, 3.5, 4.5],
)

# ---- 2. organizations ----
add_heading("2. organizations", 1)
add_para("Description: ", bold=True)
add_para(
    "Represents a business organization. Each organization has an owner, a unique slug for "
    "URL-friendly identification, and serves as the top-level tenant for multi-tenancy."
)
add_para("Row Level Security: Enabled.", italic=True)

add_table(
    [
        "#",
        "Attribute",
        "Data Type",
        "Nullable",
        "Default",
        "Constraints",
        "Description",
    ],
    [
        [
            "1",
            "id",
            "uuid",
            "NO",
            "gen_random_uuid()",
            "PK",
            "Unique identifier for the organization",
        ],
        [
            "2",
            "name",
            "text",
            "NO",
            "—",
            "NOT NULL",
            "Display name of the organization",
        ],
        [
            "3",
            "slug",
            "text",
            "NO",
            "—",
            "UNIQUE, NOT NULL",
            "URL-friendly unique identifier",
        ],
        [
            "4",
            "owner_id",
            "uuid",
            "YES",
            "—",
            "FK → auth.users(id)",
            "The user who owns/created this organization",
        ],
        [
            "5",
            "created_at",
            "timestamptz",
            "NO",
            "now()",
            "NOT NULL",
            "Timestamp when the organization was created",
        ],
        [
            "6",
            "updated_at",
            "timestamptz",
            "NO",
            "now()",
            "NOT NULL",
            "Timestamp of the last update",
        ],
    ],
    col_widths=[0.7, 2.0, 1.8, 1.2, 2.5, 3.0, 4.5],
)

# ---- 3. organization_members ----
add_heading("3. organization_members", 1)
add_para("Description: ", bold=True)
add_para(
    "Junction table establishing the many-to-many relationship between users and organizations. "
    "Each record represents a user's membership with a specific role."
)
add_para("Row Level Security: Enabled.", italic=True)

add_table(
    [
        "#",
        "Attribute",
        "Data Type",
        "Nullable",
        "Default",
        "Constraints",
        "Description",
    ],
    [
        [
            "1",
            "id",
            "uuid",
            "NO",
            "gen_random_uuid()",
            "PK",
            "Unique identifier for the membership",
        ],
        [
            "2",
            "organization_id",
            "uuid",
            "NO",
            "—",
            "FK → organizations(id), NOT NULL",
            "The organization this membership belongs to",
        ],
        [
            "3",
            "user_id",
            "uuid",
            "NO",
            "—",
            "FK → auth.users(id), NOT NULL",
            "The user who is a member",
        ],
        [
            "4",
            "role",
            "text",
            "NO",
            "'member'",
            "NOT NULL",
            "User's role (owner, admin, member)",
        ],
        [
            "5",
            "created_at",
            "timestamptz",
            "YES",
            "now()",
            "—",
            "Timestamp when the membership was created",
        ],
    ],
    col_widths=[0.7, 2.2, 1.8, 1.2, 2.5, 3.5, 4.5],
)

# ---- 4. organization_settings ----
add_heading("4. organization_settings", 1)
add_para("Description: ", bold=True)
add_para(
    "Stores configuration settings for each organization as a flexible JSONB object. "
    "One settings record per organization."
)
add_para("Row Level Security: Enabled.", italic=True)

add_table(
    [
        "#",
        "Attribute",
        "Data Type",
        "Nullable",
        "Default",
        "Constraints",
        "Description",
    ],
    [
        [
            "1",
            "id",
            "uuid",
            "NO",
            "gen_random_uuid()",
            "PK",
            "Unique identifier for the settings record",
        ],
        [
            "2",
            "organization_id",
            "uuid",
            "NO",
            "—",
            "FK → organizations(id), NOT NULL",
            "The organization these settings belong to",
        ],
        [
            "3",
            "settings",
            "jsonb",
            "YES",
            "'{}'::jsonb",
            "—",
            "Flexible JSON object storing configuration",
        ],
        [
            "4",
            "created_at",
            "timestamptz",
            "YES",
            "now()",
            "—",
            "Timestamp when the settings were created",
        ],
        [
            "5",
            "updated_at",
            "timestamptz",
            "YES",
            "now()",
            "—",
            "Timestamp of the last settings update",
        ],
    ],
    col_widths=[0.7, 2.2, 1.8, 1.2, 2.5, 3.5, 4.5],
)

# ---- 5. invitations ----
add_heading("5. invitations", 1)
add_para("Description: ", bold=True)
add_para(
    "Manages team invitations sent by organization admins. Tracks the invitation lifecycle "
    "from pending to accepted/expired."
)
add_para("Row Level Security: Enabled.", italic=True)

add_table(
    [
        "#",
        "Attribute",
        "Data Type",
        "Nullable",
        "Default",
        "Constraints",
        "Description",
    ],
    [
        [
            "1",
            "id",
            "uuid",
            "NO",
            "gen_random_uuid()",
            "PK",
            "Unique identifier for the invitation",
        ],
        [
            "2",
            "organization_id",
            "uuid",
            "NO",
            "—",
            "FK → organizations(id), NOT NULL",
            "Organization the user is being invited to",
        ],
        [
            "3",
            "email",
            "text",
            "NO",
            "—",
            "NOT NULL",
            "Email address of the invited person",
        ],
        ["4", "role", "text", "YES", "'member'", "—", "Role assigned upon acceptance"],
        [
            "5",
            "status",
            "text",
            "YES",
            "'pending'",
            "—",
            "Current status (pending, accepted, expired)",
        ],
        [
            "6",
            "invited_by",
            "uuid",
            "YES",
            "—",
            "FK → auth.users(id)",
            "User who sent the invitation",
        ],
        [
            "7",
            "created_at",
            "timestamptz",
            "YES",
            "now()",
            "—",
            "Timestamp when the invitation was created",
        ],
        [
            "8",
            "expires_at",
            "timestamptz",
            "YES",
            "—",
            "—",
            "Timestamp when the invitation expires",
        ],
    ],
    col_widths=[0.7, 2.2, 1.8, 1.2, 2.0, 3.5, 4.5],
)

doc.add_page_break()

# ---- 6. orders ----
add_heading("6. orders", 1)
add_para("Description: ", bold=True)
add_para(
    "The core entity of the system. Stores all delivery order information including customer details, "
    "pickup and drop-off locations with GPS coordinates, item manifest, time windows for scheduling, "
    "and delivery status. Uses a human-readable auto-incrementing order_number alongside the UUID primary key."
)
add_para(
    "Row Level Security: Enabled — all authenticated users can read, create, and update orders.",
    italic=True,
)
add_para(
    "Triggers: update_orders_updated_at — Automatically sets updated_at to NOW() on every update.",
    italic=True,
)

add_table(
    [
        "#",
        "Attribute",
        "Data Type",
        "Nullable",
        "Default",
        "Constraints",
        "Description",
    ],
    [
        [
            "1",
            "id",
            "uuid",
            "NO",
            "gen_random_uuid()",
            "PK",
            "Unique identifier for the order",
        ],
        [
            "2",
            "order_number",
            "integer",
            "NO",
            "nextval(seq)",
            "UNIQUE, NOT NULL",
            "Human-readable sequential order number",
        ],
        ["3", "status", "text", "NO", "'pending'", "CHECK", "Current delivery status"],
        [
            "4",
            "customer_name",
            "text",
            "NO",
            "—",
            "NOT NULL",
            "Full name of the customer",
        ],
        [
            "5",
            "customer_phone",
            "text",
            "NO",
            "—",
            "NOT NULL",
            "Customer's phone number",
        ],
        [
            "6",
            "customer_email",
            "text",
            "YES",
            "NULL",
            "—",
            "Customer's email (optional)",
        ],
        [
            "7",
            "pickup_address",
            "text",
            "NO",
            "—",
            "NOT NULL",
            "Full text pickup address",
        ],
        [
            "8",
            "pickup_lat",
            "numeric(10,8)",
            "YES",
            "NULL",
            "—",
            "Latitude of pickup location",
        ],
        [
            "9",
            "pickup_lng",
            "numeric(11,8)",
            "YES",
            "NULL",
            "—",
            "Longitude of pickup location",
        ],
        [
            "10",
            "pickup_contact_name",
            "text",
            "YES",
            "NULL",
            "—",
            "Contact person at pickup",
        ],
        [
            "11",
            "pickup_contact_phone",
            "text",
            "YES",
            "NULL",
            "—",
            "Phone at pickup location",
        ],
        [
            "12",
            "dropoff_address",
            "text",
            "NO",
            "—",
            "NOT NULL",
            "Full text drop-off address",
        ],
        [
            "13",
            "dropoff_lat",
            "numeric(10,8)",
            "YES",
            "NULL",
            "—",
            "Latitude of drop-off location",
        ],
        [
            "14",
            "dropoff_lng",
            "numeric(11,8)",
            "YES",
            "NULL",
            "—",
            "Longitude of drop-off location",
        ],
        [
            "15",
            "dropoff_contact_name",
            "text",
            "YES",
            "NULL",
            "—",
            "Contact person at drop-off",
        ],
        [
            "16",
            "dropoff_contact_phone",
            "text",
            "YES",
            "NULL",
            "—",
            "Phone at drop-off location",
        ],
        [
            "17",
            "items",
            "jsonb",
            "NO",
            "'[]'::jsonb",
            "NOT NULL",
            "Array of item objects as JSONB",
        ],
        [
            "18",
            "pickup_time_window_start",
            "timestamptz",
            "YES",
            "NULL",
            "—",
            "Earliest time for pickup",
        ],
        [
            "19",
            "pickup_time_window_end",
            "timestamptz",
            "YES",
            "NULL",
            "—",
            "Latest time for pickup",
        ],
        [
            "20",
            "dropoff_time_window_start",
            "timestamptz",
            "YES",
            "NULL",
            "—",
            "Earliest time for delivery",
        ],
        [
            "21",
            "dropoff_time_window_end",
            "timestamptz",
            "YES",
            "NULL",
            "—",
            "Latest time for delivery",
        ],
        [
            "22",
            "special_instructions",
            "text",
            "YES",
            "NULL",
            "—",
            "Customer-facing special instructions",
        ],
        [
            "23",
            "internal_notes",
            "text",
            "YES",
            "NULL",
            "—",
            "Internal notes for staff only",
        ],
        [
            "24",
            "assigned_driver_id",
            "uuid",
            "YES",
            "NULL",
            "FK → auth.users(id)",
            "Currently assigned driver",
        ],
        [
            "25",
            "organization_id",
            "uuid",
            "YES",
            "NULL",
            "FK → organizations(id)",
            "Organization this order belongs to",
        ],
        [
            "26",
            "created_at",
            "timestamptz",
            "NO",
            "now()",
            "NOT NULL",
            "Timestamp when order was created",
        ],
        [
            "27",
            "updated_at",
            "timestamptz",
            "NO",
            "now()",
            "NOT NULL",
            "Last update (auto-updated via trigger)",
        ],
    ],
    col_widths=[0.7, 2.8, 1.8, 1.0, 2.0, 2.8, 4.0],
)

add_para("Status CHECK Constraint:", bold=True)
add_para(
    "status IN ('pending', 'confirmed', 'assigned', 'picked_up', 'in_transit', 'delivered', 'cancelled')"
)

add_heading("Orders — Indexes", 2)
add_table(
    ["Index Name", "Columns", "Type", "Condition"],
    [
        ["idx_orders_status_created", "status, created_at DESC", "B-tree", "—"],
        [
            "idx_orders_status",
            "status",
            "B-tree",
            "WHERE status NOT IN ('delivered','cancelled')",
        ],
        ["idx_orders_created_at", "created_at DESC", "B-tree", "—"],
        ["idx_orders_order_number", "order_number", "B-tree", "—"],
        ["idx_orders_customer_phone", "customer_phone", "B-tree", "—"],
        ["idx_orders_customer_name", "LOWER(customer_name)", "B-tree", "—"],
        [
            "idx_orders_assigned_driver",
            "assigned_driver_id, status",
            "B-tree",
            "WHERE assigned_driver_id IS NOT NULL",
        ],
        [
            "idx_orders_pickup_time",
            "pickup_time_window_start",
            "B-tree",
            "WHERE pickup_time_window_start IS NOT NULL",
        ],
        ["idx_orders_items_gin", "items", "GIN", "—"],
        [
            "idx_active_orders",
            "status, created_at DESC",
            "B-tree",
            "WHERE status IN ('pending','confirmed','assigned','picked_up','in_transit')",
        ],
    ],
    col_widths=[3.5, 3.5, 1.5, 6.0],
)

doc.add_page_break()

# ---- 7. order_items ----
add_heading("7. order_items", 1)
add_para("Description: ", bold=True)
add_para(
    "Stores individual line items within an order. Supports detailed item-level queries, "
    "reporting, and future features such as item-level pricing and tracking."
)
add_para("Row Level Security: Enabled.", italic=True)

add_table(
    [
        "#",
        "Attribute",
        "Data Type",
        "Nullable",
        "Default",
        "Constraints",
        "Description",
    ],
    [
        [
            "1",
            "id",
            "uuid",
            "NO",
            "gen_random_uuid()",
            "PK",
            "Unique identifier for the order item",
        ],
        [
            "2",
            "order_id",
            "uuid",
            "YES",
            "—",
            "FK → orders(id)",
            "The parent order this item belongs to",
        ],
        ["3", "name", "text", "YES", "—", "—", "Name/description of the item"],
        ["4", "quantity", "integer", "YES", "—", "—", "Number of units of this item"],
        ["5", "price", "numeric", "YES", "—", "—", "Unit price of the item"],
        ["6", "notes", "text", "YES", "—", "—", "Additional notes for this item"],
        [
            "7",
            "organization_id",
            "uuid",
            "YES",
            "—",
            "FK → organizations(id)",
            "Organization this item belongs to",
        ],
        [
            "8",
            "created_at",
            "timestamptz",
            "YES",
            "now()",
            "—",
            "Timestamp when the item was created",
        ],
    ],
    col_widths=[0.7, 2.2, 1.8, 1.2, 2.5, 3.0, 4.5],
)

# ---- 8. order_drafts ----
add_heading("8. order_drafts", 1)
add_para("Description: ", bold=True)
add_para(
    "Stores draft orders received via WhatsApp (Twilio integration). When a customer sends a message, "
    "the system parses it and creates a draft. An admin reviews, modifies, and approves it to convert "
    "into a full order."
)
add_para("Row Level Security: Enabled.", italic=True)

add_table(
    [
        "#",
        "Attribute",
        "Data Type",
        "Nullable",
        "Default",
        "Constraints",
        "Description",
    ],
    [
        [
            "1",
            "id",
            "uuid",
            "NO",
            "gen_random_uuid()",
            "PK",
            "Unique identifier for the draft",
        ],
        [
            "2",
            "customer_phone",
            "text",
            "YES",
            "—",
            "—",
            "Customer's WhatsApp phone number",
        ],
        ["3", "customer_name", "text", "YES", "—", "—", "Customer's name"],
        [
            "4",
            "items",
            "jsonb",
            "YES",
            "'[]'::jsonb",
            "—",
            "Parsed items from the message",
        ],
        [
            "5",
            "status",
            "text",
            "YES",
            "'pending'",
            "—",
            "Draft status (pending, approved, rejected)",
        ],
        [
            "6",
            "raw_message",
            "text",
            "YES",
            "—",
            "—",
            "Original unprocessed WhatsApp message",
        ],
        [
            "7",
            "organization_id",
            "uuid",
            "YES",
            "—",
            "FK → organizations(id)",
            "Organization this draft belongs to",
        ],
        [
            "8",
            "created_at",
            "timestamptz",
            "YES",
            "now()",
            "—",
            "Timestamp when the draft was created",
        ],
        [
            "9",
            "updated_at",
            "timestamptz",
            "YES",
            "now()",
            "—",
            "Timestamp of the last draft update",
        ],
    ],
    col_widths=[0.7, 2.2, 1.8, 1.2, 2.5, 3.0, 4.5],
)

# ---- 9. drivers ----
add_heading("9. drivers", 1)
add_para("Description: ", bold=True)
add_para(
    "Stores driver information including contact details, vehicle information, and availability status. "
    "Each driver may optionally be linked to a Supabase Auth user account for login access."
)
add_para("Row Level Security: Enabled.", italic=True)

add_table(
    [
        "#",
        "Attribute",
        "Data Type",
        "Nullable",
        "Default",
        "Constraints",
        "Description",
    ],
    [
        [
            "1",
            "id",
            "uuid",
            "NO",
            "gen_random_uuid()",
            "PK",
            "Unique identifier for the driver",
        ],
        [
            "2",
            "user_id",
            "uuid",
            "YES",
            "—",
            "FK → auth.users(id)",
            "Associated auth user ID (for driver app login)",
        ],
        ["3", "name", "text", "YES", "—", "—", "Driver's full name"],
        ["4", "phone", "text", "YES", "—", "—", "Driver's phone number"],
        ["5", "email", "text", "YES", "—", "—", "Driver's email address"],
        [
            "6",
            "status",
            "text",
            "YES",
            "'available'",
            "—",
            "Availability (available, busy, offline)",
        ],
        [
            "7",
            "vehicle_type",
            "text",
            "YES",
            "—",
            "—",
            "Type of vehicle (bike, car, van, truck)",
        ],
        ["8", "license_plate", "text", "YES", "—", "—", "Vehicle license plate number"],
        [
            "9",
            "organization_id",
            "uuid",
            "YES",
            "—",
            "FK → organizations(id)",
            "Organization this driver belongs to",
        ],
        [
            "10",
            "created_at",
            "timestamptz",
            "YES",
            "now()",
            "—",
            "Timestamp when created",
        ],
        [
            "11",
            "updated_at",
            "timestamptz",
            "YES",
            "now()",
            "—",
            "Timestamp of last update",
        ],
    ],
    col_widths=[0.7, 2.2, 1.8, 1.2, 2.0, 3.0, 4.5],
)

doc.add_page_break()

# ---- 10. assignments ----
add_heading("10. assignments", 1)
add_para("Description: ", bold=True)
add_para(
    "Records the assignment of a driver to an order. Supports an approval workflow where a driver "
    "can accept or reject an assignment. Tracks who made the assignment and the reason."
)
add_para("Row Level Security: Enabled.", italic=True)

add_table(
    [
        "#",
        "Attribute",
        "Data Type",
        "Nullable",
        "Default",
        "Constraints",
        "Description",
    ],
    [
        [
            "1",
            "id",
            "uuid",
            "NO",
            "gen_random_uuid()",
            "PK",
            "Unique identifier for the assignment",
        ],
        [
            "2",
            "order_id",
            "uuid",
            "YES",
            "—",
            "FK → orders(id)",
            "The order being assigned",
        ],
        [
            "3",
            "driver_id",
            "uuid",
            "YES",
            "—",
            "FK → drivers(id)",
            "The driver being assigned",
        ],
        ["4", "assigned_by", "text", "NO", "—", "NOT NULL", "Who made the assignment"],
        ["5", "reason", "text", "YES", "—", "—", "Reason for selecting this driver"],
        [
            "6",
            "status",
            "text",
            "YES",
            "'pending'",
            "CHECK",
            "Status (pending, accepted, rejected, completed)",
        ],
        [
            "7",
            "organization_id",
            "uuid",
            "YES",
            "—",
            "FK → organizations(id)",
            "Organization this belongs to",
        ],
        [
            "8",
            "created_at",
            "timestamptz",
            "YES",
            "now()",
            "—",
            "Timestamp when created",
        ],
        [
            "9",
            "updated_at",
            "timestamptz",
            "YES",
            "now()",
            "—",
            "Timestamp of last update",
        ],
    ],
    col_widths=[0.7, 2.2, 1.8, 1.2, 2.0, 3.0, 4.5],
)

# ---- 11. events ----
add_heading("11. events", 1)
add_para("Description: ", bold=True)
add_para(
    "An append-only event log that records all significant actions within the system. "
    "Used for audit trails, activity feeds, and order history timelines."
)
add_para("Row Level Security: Enabled.", italic=True)

add_table(
    [
        "#",
        "Attribute",
        "Data Type",
        "Nullable",
        "Default",
        "Constraints",
        "Description",
    ],
    [
        [
            "1",
            "id",
            "uuid",
            "NO",
            "gen_random_uuid()",
            "PK",
            "Unique identifier for the event",
        ],
        [
            "2",
            "order_id",
            "uuid",
            "YES",
            "—",
            "FK → orders(id)",
            "The order this event is associated with",
        ],
        [
            "3",
            "event_type",
            "text",
            "NO",
            "—",
            "NOT NULL",
            "Type of event (e.g., order_created, status_changed)",
        ],
        [
            "4",
            "metadata",
            "jsonb",
            "YES",
            "'{}'::jsonb",
            "—",
            "Additional context as JSON",
        ],
        ["5", "performed_by", "text", "YES", "—", "—", "Who triggered the event"],
        [
            "6",
            "organization_id",
            "uuid",
            "YES",
            "—",
            "FK → organizations(id)",
            "Organization this event belongs to",
        ],
        [
            "7",
            "created_at",
            "timestamptz",
            "YES",
            "now()",
            "—",
            "Timestamp when the event occurred",
        ],
    ],
    col_widths=[0.7, 2.2, 1.8, 1.2, 2.0, 3.0, 4.5],
)

# ---- 12. call_transcripts ----
add_heading("12. call_transcripts", 1)
add_para("Description: ", bold=True)
add_para(
    "Stores transcriptions of Twilio voice calls. When a customer calls the business, Twilio records "
    "and transcribes the call. The transcript can be used to create order drafts automatically."
)
add_para("Row Level Security: Enabled.", italic=True)

add_table(
    [
        "#",
        "Attribute",
        "Data Type",
        "Nullable",
        "Default",
        "Constraints",
        "Description",
    ],
    [
        [
            "1",
            "id",
            "uuid",
            "NO",
            "gen_random_uuid()",
            "PK",
            "Unique identifier for the transcript",
        ],
        [
            "2",
            "call_sid",
            "text",
            "YES",
            "—",
            "—",
            "Twilio Call SID — unique identifier from Twilio",
        ],
        [
            "3",
            "from_number",
            "text",
            "YES",
            "—",
            "—",
            "Caller's phone number (E.164 format)",
        ],
        [
            "4",
            "to_number",
            "text",
            "YES",
            "—",
            "—",
            "Recipient's phone number (business number)",
        ],
        [
            "5",
            "transcript",
            "text",
            "YES",
            "—",
            "—",
            "Full text transcription of the call",
        ],
        [
            "6",
            "status",
            "text",
            "YES",
            "—",
            "—",
            "Processing status (completed, failed, processing)",
        ],
        [
            "7",
            "duration",
            "integer",
            "YES",
            "—",
            "—",
            "Duration of the call in seconds",
        ],
        [
            "8",
            "organization_id",
            "uuid",
            "YES",
            "—",
            "FK → organizations(id)",
            "Organization this belongs to",
        ],
        [
            "9",
            "created_at",
            "timestamptz",
            "YES",
            "now()",
            "—",
            "Timestamp when the transcript was stored",
        ],
    ],
    col_widths=[0.7, 2.2, 1.8, 1.2, 2.0, 3.0, 4.5],
)

doc.add_page_break()

# ============================================================
# ENTITY RELATIONSHIP SUMMARY
# ============================================================
add_heading("Entity Relationship Summary", 1)

add_table(
    ["Relationship", "Type", "Description"],
    [
        [
            "profiles → organization_members",
            "One-to-Many",
            "A user can be a member of multiple organizations",
        ],
        [
            "organizations → organization_members",
            "One-to-Many",
            "An organization has multiple members",
        ],
        [
            "organizations → organization_settings",
            "One-to-One",
            "Each organization has exactly one settings record",
        ],
        [
            "organizations → invitations",
            "One-to-Many",
            "An organization can have multiple pending invitations",
        ],
        [
            "profiles → invitations",
            "One-to-Many",
            "A user can send multiple invitations",
        ],
        [
            "orders → order_items",
            "One-to-Many",
            "An order contains multiple line items",
        ],
        [
            "orders → assignments",
            "One-to-Many",
            "An order can have multiple assignments (reassignment history)",
        ],
        [
            "orders → events",
            "One-to-Many",
            "An order generates multiple events over its lifecycle",
        ],
        [
            "drivers → assignments",
            "One-to-Many",
            "A driver can be assigned to multiple orders",
        ],
        [
            "profiles → drivers",
            "One-to-Zero/One",
            "A user profile may optionally have a driver record",
        ],
        [
            "order_drafts → orders",
            "Zero/One-to-Zero/One",
            "An approved draft may become a full order",
        ],
        [
            "call_transcripts → order_drafts",
            "Zero/One-to-Zero/One",
            "A call transcript may generate an order draft",
        ],
    ],
    col_widths=[4.5, 3.0, 8.0],
)

# ============================================================
# STATUS ENUMERATIONS
# ============================================================
add_heading("Status Enumerations", 1)

add_heading("Order Status Flow", 2)
add_para("pending → confirmed → assigned → picked_up → in_transit → delivered")
add_para(
    "                                                                                          ↘ cancelled"
)

add_table(
    ["Status", "Description"],
    [
        ["pending", "Order created, awaiting confirmation"],
        ["confirmed", "Order verified and ready for driver assignment"],
        ["assigned", "Driver has been assigned to the order"],
        ["picked_up", "Driver has picked up the items"],
        ["in_transit", "Delivery is in progress"],
        ["delivered", "Order successfully delivered"],
        ["cancelled", "Order has been cancelled"],
    ],
    col_widths=[3.0, 12.0],
)

add_heading("Assignment Status", 2)
add_table(
    ["Status", "Description"],
    [
        ["pending", "Assignment created, waiting for driver response"],
        ["accepted", "Driver has accepted the assignment"],
        ["rejected", "Driver has rejected the assignment"],
        ["completed", "Delivery completed successfully"],
    ],
    col_widths=[3.0, 12.0],
)

add_heading("Driver Status", 2)
add_table(
    ["Status", "Description"],
    [
        ["available", "Driver is available for new assignments"],
        ["busy", "Driver is currently on a delivery"],
        ["offline", "Driver is not active/available"],
    ],
    col_widths=[3.0, 12.0],
)

add_heading("Order Draft Status", 2)
add_table(
    ["Status", "Description"],
    [
        ["pending", "Draft awaiting admin review"],
        ["approved", "Draft approved and converted to an order"],
        ["rejected", "Draft rejected by admin"],
    ],
    col_widths=[3.0, 12.0],
)

# ============================================================
# SAVE
# ============================================================
output_path = r"d:\Work\FYP\order-automation\docs\Data_Dictionary.docx"
doc.save(output_path)
print(f"Data Dictionary saved to: {output_path}")
