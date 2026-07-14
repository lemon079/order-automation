# Features Research

## Table Stakes
- WhatsApp message webhooks receiving texts.
- LangGraph agent persisting conversation history to a DB to handle multi-turn dialog.
- Order saving logic that pushes real-time (WebSockets) to a dashboard.
- Native mobile app for drivers to view orders.

## Differentiators
- Zero-friction auto-assignment (fewest active orders algorithm).
- AI native check of stock via POS/Spreadsheet integration.
- Offline support in driver app for "Delivered" actions.

## Anti-Features
- Avoid building our own chat interface for the user; strictly WhatsApp.
- Avoid complex routing/geolocation algorithms for drivers (keep it purely count-based).
