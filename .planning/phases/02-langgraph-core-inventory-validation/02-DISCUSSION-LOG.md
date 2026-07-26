# Phase 2: LangGraph Core Inventory Validation - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-07-18
**Phase:** 02-langgraph-core-inventory-validation
**Areas discussed:** Dynamic Business Resolution, Customer Information Gathering, Inventory Matching & Out-of-Stock

---

## Dynamic Business Resolution

| Option | Description | Selected |
|--------|-------------|----------|
| Look up 'To' number | Query businesses table by Twilio 'To' number; log error on failure; dev fallback. | ✓ |
| Strict lookup | Fail immediately on unregistered Twilio number. | |
| Env Var Fallback | Fallback to DEFAULT_BUSINESS_ID on unregistered numbers. | ✓ (combined) |

**User's choice:** Mapped to registered Twilio numbers, with environment variable fallback (`DEFAULT_BUSINESS_ID`) for unregistered numbers.
**Notes:** Any business should be able to receive Twilio messages.

---

## Customer Information Gathering

| Option | Description | Selected |
|--------|-------------|----------|
| Natural gathering | Extract name/address naturally; prompt politely for missing info without rigid sequence. | ✓ |
| Strict sequential | Strictly Name first, then Address. | |
| No name prompt | Only prompt for Address; fallback to WhatsApp display name or phone. | |

**User's choice:** Natural gathering.
**Notes:** The agent will extract details mentioned naturally, then prompt for the remaining info politely.

| Option | Description | Selected |
|--------|-------------|----------|
| Implicit acceptance | Accept provided address; ask for clarification only if too short/invalid. | ✓ |
| Explicit confirmation | Ask for confirmation of address before finalization. | |
| Strict checking | Repeatedly prompt until specific components are found. | |

**User's choice:** Implicit acceptance.
**Notes:** Sanity checks for length/validity, otherwise accept the customer's input directly.

---

## Inventory Matching & Out-of-Stock

| Option | Description | Selected |
|--------|-------------|----------|
| Present choices | List matching items/prices and ask to clarify. | ✓ |
| Auto-select | Auto-select first match and inform customer. | |
| Fuzzy best match | Rely on LLM judgment to select. | |

**User's choice:** Present choices.
**Notes:** Ask the user to clarify when multiple partial matches are returned.

| Option | Description | Selected |
|--------|-------------|----------|
| Smart recommendations | Apologize, state out-of-stock, and recommend similar/related items. | ✓ |
| Simple notification | State out-of-stock and ask if they want to choose something else. | |
| Human-in-the-loop | Pause conversation and alert business owner. | |

**User's choice:** Smart recommendations.
**Notes:** Auto-search related products to offer options to the customer.

---

## the agent's Discretion

- Wording of prompts, selection thresholds.
- When to trigger HITL reviews for edge cases.

## Deferred Ideas

- Relational order items table.
- Phase 5 customer updates (delivery status alerts).
- Phase 13 Voice call intake.
