# Pitfalls Research

## Common Mistakes
1. **Webhook Timeout**: Twilio expects a response within 15s. LLMs (Gemini) can sometimes be slow. 
   - *Prevention*: Consider async webhooks (returning 200 OK immediately and sending WhatsApp reply asynchronously).
2. **Offline App Sync**: Drivers mark "Delivered" offline, but close the app before reconnecting. 
   - *Prevention*: Background sync processes or robust service workers / Capacitor Background tasks.
3. **Hallucinating Inventory**: The LLM promises a product that doesn't exist.
   - *Prevention*: Strictly bind the agent's tool to a definitive query of the POS/Spreadsheet database.
