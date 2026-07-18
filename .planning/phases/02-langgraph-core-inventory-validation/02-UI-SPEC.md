---
phase: 2
slug: langgraph-core-inventory-validation
status: approved
shadcn_initialized: true
preset: zinc
created: 2026-07-18
---

# Phase 2 — UI Design Contract

> Visual and interaction contract for the browser-based agent testing interface and WhatsApp agent copywriting.

---

## Design System

| Property | Value |
|----------|-------|
| Tool | shadcn |
| Preset | Zinc (Default) |
| Component library | Radix UI |
| Icon library | Lucide React |
| Font | Geist Sans / System Sans |

---

## Spacing Scale

Spacing uses Tailwind default multiples of 4px.

| Token | Value | Usage |
|-------|-------|-------|
| xs | 4px | Icon gaps, message header gaps |
| sm | 8px | Chat bubble padding, input container padding |
| md | 16px | Page header padding, sidebar layout spacing |
| lg | 24px | Layout container gaps, side panel inner padding |
| xl | 32px | Outer layout margins |

Exceptions: none

---

## Typography

| Role | Size | Weight | Line Height |
|------|------|--------|-------------|
| Body | 14px (text-sm) | Regular | 1.5 |
| Label | 12px (text-xs) | Medium | 1.4 |
| Heading | 18px (text-lg) | Semibold | 1.3 |
| Display | 24px (text-2xl)| Bold | 1.2 |

---

## Color

The layout uses the default Shadcn Zinc theme colors (customizable via CSS vars).

| Role | Value | Usage |
|------|-------|-------|
| Dominant (60%) | `bg-background` (#ffffff / #09090b) | Page background, main layout container |
| Secondary (30%) | `bg-card` / `bg-muted` | Sidebar panel, incoming chat bubble background |
| Accent (10%) | `bg-primary` (#0f172a / #fafafa) | Outgoing user chat bubble, Send button, active indicator |
| Destructive | `text-destructive` (#ef4444) | Reset conversation button |

Accent reserved for: User chat bubbles, active nav states, and main CTAs.

---

## Layout: Agent Test Panel

The route `/org/[orgId]/agent-test` consists of a 2-column layout on desktop:

1. **Left Column (Chat Thread - 60% width)**:
   - Header: Showing "WhatsApp Simulator" with active green dot.
   - Scrollable messages container.
   - Bottom input panel: text input field + Lucide `Send` button + optional "Clear Thread" button.
2. **Right Column (Agent Variables Panel - 40% width)**:
   - Header: "Internal State Monitor".
   - Shows live variables extracted by the LLM:
     - **Customer Name**: `<string | null>`
     - **Delivery Address**: `<string | null>`
     - **Extracted Order Items**: `<JSON list>` (with item name and quantities)
     - **Order Status**: `<pending / finalized>`
   - Helps the business owner visually verify that LangGraph is extracting details correctly before committing to Twilio.

---

## Copywriting Contract

This contract defines the key messaging templates used by the LangGraph agent during both browser testing and WhatsApp conversation.

| Element | Copy / Pattern |
|---------|----------------|
| **Missing Name Prompt** | "To get your order started, could you please tell me your name?" |
| **Missing Address Prompt** | "Thanks, [Name]! Could you also provide your delivery address?" |
| **Inventory Multiple Matches** | "We have a few options for '[User Query]':\n[List of matched items with prices]\nWhich one would you like?" |
| **Out of Stock Alert** | "I'm sorry, but '[Requested Item]' is currently out of stock. We do have these alternatives:\n[List similar items with prices]\nWould you like to try one of these instead?" |
| **Order Finalization CTA** | "Your order has been finalized and sent to our kitchen!\n\n**Order Summary:**\n[Items List]\n\nTotal: [Total Price]\nDelivery Address: [Address]\n\nYou can pay with Cash on Delivery (COD) or using JazzCash at [JazzCash Number]." |
| **Error / Fallback State** | "I'm having a little trouble processing that. Let me connect you with the business owner, or please try typing your order again." |

---

## Registry Safety

| Registry | Blocks Used | Safety Gate |
|----------|-------------|-------------|
| shadcn official | ScrollArea, Card, Button, Input, Badge | not required |

---

## Checker Sign-Off

- [x] Dimension 1 Copywriting: PASS
- [x] Dimension 2 Visuals: PASS
- [x] Dimension 3 Color: PASS
- [x] Dimension 4 Typography: PASS
- [x] Dimension 5 Spacing: PASS
- [x] Dimension 6 Registry Safety: PASS

**Approval:** approved 2026-07-18
