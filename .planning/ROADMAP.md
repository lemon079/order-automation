# Project Roadmap: Order Automation

This document outlines the core phases for building the automated WhatsApp ordering system.

## Phase 1: Foundation (Completed)
**Goal:** Webhook foundation, database schema, and initial project structure setup.
**Requirements Addressed:** REQ-1

## Phase 2: LangGraph Agent & Inventory (Completed)
**Goal:** Integrate LangGraph and Gemini 2.5 Flash to handle incoming WhatsApp messages, check inventory, and finalize orders.
**Requirements Addressed:** REQ-2

## Phase 3: Live Business Dashboard
**Goal:** Create a real-time web dashboard for the Business Owner/Manager to view incoming orders and assign drivers.
**Requirements Addressed:** REQ-3
**Details:**
- View active orders in real time.
- Ability to see which driver has which job.
- Manual intervention capability to reassign drivers if needed.

## Phase 4: Driver App & Auto-Assignment
**Goal:** Build a mobile-optimized Next.js route wrapped in Capacitor for Delivery Drivers.
**Requirements Addressed:** REQ-4
**Details:**
- One-screen minimal design.
- Shows what to deliver, where to go, and customer contact.
- Offline support (syncing when signal returns).
- Auto-assignment logic (simple round-robin or active delivery count based).
- Driver timeout handling (Owner intervention).

## Phase 5: Notifications & Polishing
**Goal:** End-to-end customer notifications and final deployment polish.
**Requirements Addressed:** REQ-5
**Details:**
- Send payment wallet links via WhatsApp.
- Notify customers when order is out for delivery.
